import {destinationFor,tempo,voyage} from './voyage';
import {
  AIM_ASSIST_JUMP_COUNT,
  AIM_GREEN_COLOR,
  BASE_CAPTURE_MULTIPLIER,
  BASE_NEUTRAL_PERKS,
  BULLET_TIME_DURATION,
  BULLET_TIME_SCALE,
  BULLET_TIME_ZOOM,
  CHRONO_COLOR,
  CHRONO_COOLDOWN_JUMPS,
  CHRONO_DURATION_JUMPS,
  CHRONO_ORBIT_SPEED_MULT,
  CHRONO_SPAWN_CHANCE,
  FEVER_CAPTURE_MULTIPLIER,
  FEVER_COLOR,
  GAMEOVER_LOCKOUT_SECONDS,
  GLITCH_RING_COLOR,
  GRAVITY_WELL_COLOR,
  GRAZE_MARGIN,
  HITSTOP_CRASH_SECONDS,
  HITSTOP_PERFECT_SECONDS,
  LAUNCH_SPEED,
  MAX_COMBO_MULTIPLIER,
  MAX_PARTICLES,
  ORB_RADIUS,
  OUT_OF_BOUNDS_X,
  RESUME_INPUT_GUARD_SECONDS,
  SNAP_EASE_DURATION,
  START_INPUT_GUARD_SECONDS,
  TURBO_RING_COLOR,
  WARP_RING_COLOR,
  createSeededRngFromString,
  getAudioThemeDef,
  getMedalForScore,
  getPaletteForScore,
  getTierForScore,
  getTierLabel,
  getTodayDateString,
} from './constants';
import {
  AD_TRIAL_RUNS,
  DAILY_AD_BONUS_SHARDS,
  LEGENDARY_SET,
  MAX_DAILY_DOUBLE_SHARDS,
  MAX_REVIVES_PER_RUN,
  ORB_RENTAL_COST,
  ORB_RENTAL_RUNS,
  REVIVE_COUNTDOWN_SECONDS,
  REVIVE_SHARD_COSTS,
  getAnyOrbDef,
  getAnyTrailDef,
  getEffectiveOrbId,
  getEffectiveTrailId,
  getProfileFrameDef,
  getTrailColorDef,
  isOrbPermanentlyUnlocked,
  isTrailPermanentlyUnlocked,
} from './cosmetics';
import { generateRunSeed, isEndlessCourseSeed } from './challenge';
import {
  clamp,
  closestPointOnSegment,
  computePerfectLaunchAngle,
  createChronoCrystalBetween,
  createGravityWellBetween,
  createLaserGateBetween,
  evaluateLaunchTiming,
  generateNextRing,
  getDifficultyForIndex,
  getEndlessJumpDifficulty,
  getLaserGateState,
  getOrbitPosition,
  getSatellitePosition,
  getTangentVector,
  lerp,
  rayToPointDistance,
  segmentToHorizontalSegmentDistance,
  upgradeRingForScore,
} from './math';
import {
  ACHIEVEMENTS,
  applyRunProgression,
  ensureDailyMissionsForDate,
  getLevelProgress,
  getNextUnlockInfo,
  isAuraUnlocked,
  sanitizeGuestNickname,
} from './progression';
import { sanitizeCountryCode } from './cloudConfig';
import {
  insertLeaderboardEntry,
  loadStats,
  makeDefaultStats,
  pruneDailyTopMap,
  sanitizeStats,
  saveStats,
} from './storage';
import type {
  AimAssistInfo,
  AssistReason,
  AudioThemeId,
  ChallengeData,
  ChronoCrystal,
  CosmeticAuraId,
  EnergyShard,
  FailReason,
  FloatingText,
  GameEvent,
  GameMode,
  GamePhase,
  GameSnapshot,
  GhostPoint,
  GhostState,
  GravityWell,
  LaserGate,
  LaunchTimingFeedback,
  LeaderboardEntry,
  Orb,
  OrbSkinId,
  Palette,
  Particle,
  PersistentStats,
  ProfileFrameId,
  Ring,
  RunProgressionSnapshot,
  Shockwave,
  ShootingStar,
  ShotOutcome,
  SkinPerks,
  Star,
  TrailColorId,
  TrailStyleId,
  WarpBeam,
} from './types';

export type EventListener = (event: GameEvent) => void;

export interface RunObserver {
  start(mode: GameMode, seed: string, orb: OrbSkinId, recovery?: boolean): void;
  input(value: number): void;
}
export interface EngineOptions {
  observer?: RunObserver;
  replaySeed?: string;
  rng?: () => number;
  /** Optional dedicated RNG for Endless pickup spawns (never touches seeded course RNG) */
  pickupRng?: () => number;
  /** Optional date supplier for deterministic daily rollover tests */
  todayFn?: () => string;
  persist?: boolean;
  /** Enables first-game one-time Endless free recovery (defaults to true in persisted production runs) */
  enableFirstRunRecovery?: boolean;
  /** Enables post-start/retry input guard to prevent double-tap deaths (defaults to true in persisted runs) */
  enableStartInputGuard?: boolean;
  /** Custom start/retry guard duration in seconds (defaults to START_INPUT_GUARD_SECONDS = 0.40s) */
  startInputGuardSeconds?: number;
  /** When true, handleTap() on title never starts a run; only explicit startSelectedMode/startRunInMode can start */
  requireExplicitPlayStart?: boolean;
}

export function createCourseRng(seed: string): () => number {
  if (seed.startsWith('daily-')) {
    return createSeededRngFromString(`orbit-snap-${seed}`);
  }
  return createSeededRngFromString(`orbit-snap-course-${seed}`);
}

export function formatPaceLabel(delta: number): string {
  const rounded = Math.round(delta * 10) / 10;
  if (rounded >= 0) {
    return `+${Math.abs(rounded).toFixed(1)}s AHEAD`;
  }
  return `-${Math.abs(rounded).toFixed(1)}s BEHIND`;
}

export class OrbitSnapEngine {
  public phase: GamePhase = 'title';
  public paused = false;
  public mode: GameMode = 'endless';
  public rings: Ring[] = [];
  public shards: EnergyShard[] = [];
  public chronoCrystals: ChronoCrystal[] = [];
  public laserGates: LaserGate[] = [];
  public gravityWells: GravityWell[] = [];
  public particles: Particle[] = [];
  public shockwaves: Shockwave[] = [];
  public warpBeams: WarpBeam[] = [];
  public floatingTexts: FloatingText[] = [];
  public stars: Star[] = [];
  public shootingStars: ShootingStar[] = [];
  public orb!: Orb;

  public currentRingIndex = 0;
  public expedition = false;
  public replayStop:number|null=null;
  public flightStop=0;
  private orbitAge=0;
  public get warningPulse(){return Math.sin(Math.PI*((this.orbitAge%3.2)-.4)/.85)}
  public get weatherWarning(){
    const t=this.orbitAge%3.2;
    return this.exploring&&(this.flightStop===2||this.flightStop===3)&&t>=.4&&t<1.25;
  }
  private orbitRate(){
    if(!this.exploring)return 1;
    const i=this.flightStop,t=this.orbitAge%3.2;
    if(i===2||i===3)return tempo[i]+Math.sin(Math.PI*Math.max(0,Math.min(1,(t-1.25)/1.2)))**2*(i===2?.22:.16);
    if(i===8&&(this.successfulJumps+1)%3===0)return .72;
    if(i===9)return .84+.32*Math.min(1,this.orbitAge/2.5);
    return tempo[i];
  }
  public get exploring(){return this.expedition && this.mode==='endless'}
  public selectStop(stop:number|null){
    if(this.phase!=='title'||(stop!==null && destinationFor(this.stats.expeditionJumps,stop)!==stop))return false;
    this.replayStop=stop===voyage(this.stats.expeditionJumps).index?null:stop;
    this.flightStop=destinationFor(this.stats.expeditionJumps,this.replayStop);
    return true;
  }
  public successfulJumps = 0;
  public score = 0;
  public runShards = 0;
  public runPerfects = 0;
  public runGrazes = 0;
  public runMidflightShards = 0;
  public lastRunProgression: RunProgressionSnapshot | null = null;
  public tier = 0;
  public streak = 0;
  public maxRunStreak = 0;
  public novaCharge=0;
  public novaLeft=0;
  public feverActive = false;
  public feverShield = false;
  public isNewBest = false;
  public runStartBestScore = 0;
  public runRank: 1 | 2 | 3 | null = null;
  public revivedRunRank: 1 | 2 | 3 | null = null;
  public failReason: FailReason | null = null;
  /** Phase 2 Endless Revive state (max 2 revives after tutorial; Endless only; zero post-revive jump shield) */
  public revivesUsedThisRun = 0;
  public reviveCountdown = 0;
  public reviveJumpShield = false;
  public classicRunScore: number | null = null;
  private classicRecordedThisRun = false;
  private currentRunToken = '';
  private trialConsumedThisRun = false;
  public runShardsDoubled = false;
  private runSeq = 0;
  /** Delta-progression cursors to guarantee zero duplicate XP/missions/shards across revives */
  private appliedProgJumps = 0;
  private appliedProgPerfects = 0;
  private appliedProgGrazes = 0;
  private appliedProgShards = 0;
  private appliedProgScore = 0;
  private appliedProgRound = 1;
  public wasAlmostMiss = false;
  public lastLaunchTiming: LaunchTimingFeedback | null = null;
  public freeRecoveryAvailable = false;
  public freeRecoveryUsedThisRun = false;
  public flightTrace:{x:number,y:number,perfect:boolean}[]=[];
  public shotHistory: ShotOutcome[] = [];
  public runElapsed = 0;
  public runSeed = '';
  public activeChallenge: ChallengeData | null = null;
  public runGhostTimeline: GhostPoint[] = [];
  public activeGhostTimeline: GhostPoint[] = [];
  public paceDelta: number | null = null;

  /** Alpha 1.1 / Endless Balance Test Chrono Crystal state */
  public chronoJumpsRemaining = 0;
  public chronoCollectedCount = 0;
  /** Guaranteed first Chrono Crystal target ring index in jumps 8–12 (Endless only; -1 in Daily/Challenge) */
  public guaranteedChronoRingIndex = -1;
  private guaranteedChronoSpawned = false;
  private chronoPendingLand = false;
  private chronoTrackingActive = false;
  private chronoJumpsSincePickup = 0;
  private lastChronoSpawnRingIndex = -999;

  /** Personal-best chase threshold flags (prevent duplicate alerts on skipped thresholds) */
  private pbCueFiveFired = false;
  private pbCueOneFired = false;
  private pbCueNewBestFired = false;

  /** Input anti-double-tap & post-resume guards */
  public startGuardTimer = 0;
  public resumeGuardTimer = 0;
  private lastLaunchAlmost = false;

  public maxParticles = MAX_PARTICLES;
  public particleScale = 1.0;

  public cameraY = 0;
  public targetCameraY = 0;
  public cameraZoom = 1;
  public timeScale = 1;
  public bulletTimeTimer = 0;
  public grazeEdgeFlash = 0;
  public shakeTime = 0;
  public shakeMagnitude = 0;
  public hitStopTimer = 0;
  public gameOverTimer = 0;
  public elapsed = 0;
  public flashAlpha = 0;
  public flashColor = '#ffffff';
  public palette: Palette = getPaletteForScore(0);

  public stats: PersistentStats;

  private hasCustomRng: boolean;
  private customPickupRng?: () => number;
  private todayFn: () => string;
  private enableFirstRunRecovery: boolean;
  private enableStartInputGuard: boolean;
  private startInputGuardSeconds: number;
  private requireExplicitPlayStart: boolean;
  /** True only for runs that began before onboarding was completed (stops repeated prompts on later runs) */
  private runHadOnboardingPending = false;
  private baseRng: () => number;
  private rng: () => number;
  private pickupRng: () => number;
  private persist: boolean;
  private nextRingId = 1;
  private decayWarnTick = -1;
  private shootingStarCooldown = 6.5;
  private listeners = new Set<EventListener>();

  private readonly observer?: RunObserver;
  private readonly replaySeed?: string;
  constructor(options: EngineOptions = {}) {
    this.observer = options.observer;
    this.replaySeed = options.replaySeed;
    this.hasCustomRng = typeof options.rng === 'function';
    this.customPickupRng = options.pickupRng;
    this.todayFn = options.todayFn ?? getTodayDateString;
    this.baseRng = options.rng ?? Math.random;
    this.rng = this.baseRng;
    this.pickupRng = options.pickupRng ?? createSeededRngFromString('orbit-snap-pickup-init');
    this.persist = options.persist ?? true;
    this.enableFirstRunRecovery = options.enableFirstRunRecovery ?? this.persist;
    this.enableStartInputGuard = options.enableStartInputGuard ?? this.persist;
    this.startInputGuardSeconds = options.startInputGuardSeconds ?? START_INPUT_GUARD_SECONDS;
    this.requireExplicitPlayStart = options.requireExplicitPlayStart ?? this.persist;
    this.stats = this.persist ? loadStats() : makeDefaultStats(this.todayFn());
    this.mode = this.stats.selectedMode;

    this.initStars();
    this.resetWorld('title');
  }

  public onEvent(listener: EventListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(event: GameEvent): void {
    for (const listener of this.listeners) {
      listener(event);
    }
  }

  public getActiveBestScore(): number {
    if (this.mode === 'challenge' && this.activeChallenge) {
      return this.activeChallenge.targetScore;
    }
    return this.exploring ? this.stats.expeditionBest : this.mode === 'daily' ? this.stats.dailyBestScore : this.stats.bestScore;
  }

  public getChallengeOutcome(): 'win' | 'tie' | 'loss' | null {
    if (this.mode !== 'challenge' || !this.activeChallenge || this.phase !== 'gameover') {
      return null;
    }
    if (this.score > this.activeChallenge.targetScore) return 'win';
    if (this.score === this.activeChallenge.targetScore) return 'tie';
    return 'loss';
  }

  public getAssistReasons(): AssistReason[] {
    const reasons: AssistReason[] = [];
    if (this.freeRecoveryUsedThisRun) reasons.push('recovery');
    if (this.chronoCollectedCount > 0) reasons.push('chrono');
    if (this.revivesUsedThisRun > 0) reasons.push('revive');
    return reasons;
  }

  public canReviveCurrentRun(): boolean {
    return (
      this.phase === 'gameover' &&
      this.mode === 'endless' &&
      this.stats.onboardingCompleted &&
      this.score > 0 &&
      this.revivesUsedThisRun < MAX_REVIVES_PER_RUN
    );
  }

  public getNextReviveShardCost(): number | null {
    if (!this.canReviveCurrentRun()) return null;
    return REVIVE_SHARD_COSTS[this.revivesUsedThisRun] ?? null;
  }

  public getDailyDoubleShardsUsed(): number {
    const today = this.todayFn();
    if (this.stats.dailyDoubleShardsDate !== today) return 0;
    return Math.min(MAX_DAILY_DOUBLE_SHARDS, Math.max(0, this.stats.dailyDoubleShardsCount));
  }

  public getDailyDoubleShardsRemaining(): number {
    return Math.max(0, MAX_DAILY_DOUBLE_SHARDS - this.getDailyDoubleShardsUsed());
  }

  public canDoubleCurrentRunShards(): boolean {
    return (
      this.phase === 'gameover' &&
      this.runShards > 0 &&
      !this.runShardsDoubled &&
      this.getDailyDoubleShardsRemaining() > 0
    );
  }

  public hasRentedOrb(id: OrbSkinId): boolean {
    return this.stats.rentedOrbIds.includes(id);
  }

  public getPbRemaining(): number | null {
    if (this.mode === 'challenge' || this.runStartBestScore <= 0 || this.isNewBest) {
      return null;
    }
    const rem = this.runStartBestScore - this.score;
    return rem >= 1 && rem <= 5 ? rem : null;
  }

  public getSnapshot(): GameSnapshot {
    const ghostKind: 'best' | 'rival' | null =
      this.activeGhostTimeline.length >= 2
        ? this.mode === 'challenge'
          ? 'rival'
          : 'best'
        : null;
    const assistReasons = this.getAssistReasons();
    const todayDailyTop = (this.stats.dailyTopByDate[this.stats.dailyDate] ?? []).map((e) => ({
      ...e,
    }));
    const lvl = getLevelProgress(this.stats.xp);
    const nextUnlock = getNextUnlockInfo(this.stats);
    return {
      phase: this.phase,
      paused: this.paused,
      mode: this.mode,
      dailyDate: this.stats.dailyDate,
      runSeed: this.runSeed,
      skin: getEffectiveOrbId(this.stats),
      trail: getEffectiveTrailId(this.stats),
      trailColor: this.stats.selectedTrailColor,
      profileFrame: this.stats.selectedProfileFrame,
      aura: this.stats.selectedAura,
      audioTheme: this.stats.selectedAudioTheme,
      activeOrbTrial: this.stats.activeOrbTrial ? { ...this.stats.activeOrbTrial } : null,
      activeTrailTrial: this.stats.activeTrailTrial ? { ...this.stats.activeTrailTrial } : null,
      profileId: this.stats.profileId,
      guestNickname: this.stats.guestNickname,
      countryCode: this.stats.countryCode,
      leaderboardOptIn: this.stats.leaderboardOptIn,
      welcomeChoiceCompleted: this.stats.welcomeChoiceCompleted,
      hapticsEnabled: this.stats.hapticsEnabled,
      saveRevision: this.stats.saveRevision,
      xp: this.stats.xp,
      level: lvl.level,
      xpIntoLevel: lvl.xpIntoLevel,
      xpForNext: lvl.xpForNext,
      pilotTitle: lvl.pilotTitle,
      dailyMissions: this.stats.dailyMissions.missions.map((m) => ({ ...m })),
      unlockedAchievementsCount: this.stats.unlockedAchievements.length,
      totalAchievementsCount: ACHIEVEMENTS.length,
      nextUnlockLabel: nextUnlock.label,
      nextUnlockDetail: nextUnlock.detail,
      nextUnlockRatio: nextUnlock.progressRatio,
      lastRunProgression: this.lastRunProgression
        ? {
            ...this.lastRunProgression,
            newlyUnlockedAuras: [...this.lastRunProgression.newlyUnlockedAuras],
            completedMissionTitles: [...this.lastRunProgression.completedMissionTitles],
            unlockedAchievementNames: [...this.lastRunProgression.unlockedAchievementNames],
          }
        : null,
      shards: this.stats.shards,
      runShards: this.runShards,
      score: this.score,
      runElapsed: this.runElapsed,
      tier: this.tier,
      tierLabel: getTierLabel(this.tier),
      bestScore: this.stats.bestScore,
      dailyBestScore: this.stats.dailyBestScore,
      runStartBestScore: this.runStartBestScore,
      pbRemaining: this.getPbRemaining(),
      isNewBest: this.isNewBest,
      runRank: this.runRank,
      revivedRunRank: this.revivedRunRank,
      topEndless: this.stats.topEndless.map((e) => ({ ...e })),
      topRevivedEndless: this.stats.topRevivedEndless.map((e) => ({ ...e })),
      todayDailyTop,
      revivesUsed: this.revivesUsedThisRun,
      maxRevives: MAX_REVIVES_PER_RUN,
      canRevive: this.canReviveCurrentRun(),
      nextReviveShardCost: this.getNextReviveShardCost(),
      reviveCountdown: this.reviveCountdown,
      reviveShieldActive: false,
      classicRunScore: this.classicRunScore,
      canDoubleRunShards: this.canDoubleCurrentRunShards(),
      runShardsDoubled: this.runShardsDoubled,
      dailyDoubleShardsUsed: this.getDailyDoubleShardsUsed(),
      dailyDoubleShardsLimit: MAX_DAILY_DOUBLE_SHARDS,
      dailyDoubleShardsRemaining: this.getDailyDoubleShardsRemaining(),
      streak: this.streak,
      maxRunStreak: this.maxRunStreak,
      feverActive: this.feverActive,
      feverShield: this.feverShield,
      chronoJumpsRemaining: this.chronoJumpsRemaining,
      chronoActive: this.chronoJumpsRemaining > 0,
      chronoCollectedCount: this.chronoCollectedCount,
      runAssisted: assistReasons.length > 0,
      assistReasons,
      medal: getMedalForScore(this.score),
      failReason: this.failReason,
      wasAlmostMiss: this.wasAlmostMiss,
      lastLaunchTiming: this.lastLaunchTiming,
      successfulJumps: this.successfulJumps,
      tutorialActive:
        this.phase === 'playing' && !this.stats.onboardingCompleted && this.successfulJumps === 0,
      aimAssistActive:
        this.phase === 'playing' &&
        this.runHadOnboardingPending &&
        this.successfulJumps < AIM_ASSIST_JUMP_COUNT,
      freeRecoveryAvailable: this.freeRecoveryAvailable,
      freeRecoveryUsedThisRun: this.freeRecoveryUsedThisRun,
      shotHistory: [...this.shotHistory],
      paceDelta: this.paceDelta,
      paceLabel: this.paceDelta !== null ? formatPaceLabel(this.paceDelta) : null,
      ghostKind,
      challenge: this.activeChallenge ? { ...this.activeChallenge } : null,
      challengeOutcome: this.getChallengeOutcome(),
      paletteName: this.palette.name,
      canRestart: this.phase === 'gameover' && this.gameOverTimer >= GAMEOVER_LOCKOUT_SECONDS,
      startGuardActive: this.startGuardTimer > 0 || this.resumeGuardTimer > 0,
      pbCuesAudioHaptics: this.stats.pbCuesAudioHaptics,
    };
  }

  public setPerformanceProfile(maxParticles: number, particleScale: number): void {
    this.maxParticles = Math.max(20, maxParticles);
    this.particleScale = clamp(particleScale, 0.25, 1);
  }

  public pause(): void {
    if (this.phase !== 'playing' || this.paused) return;
    this.paused = true;
    this.emit({ type: 'pauseChange', paused: true, snapshot: this.getSnapshot() });
  }

  public resume(): void {
    if (!this.paused) return;
    this.paused = false;
    // Brief post-resume launch guard ensures tapping/pressing resume never fires the orb
    this.resumeGuardTimer = Math.max(this.resumeGuardTimer, RESUME_INPUT_GUARD_SECONDS);
    this.emit({ type: 'pauseChange', paused: false, snapshot: this.getSnapshot() });
  }

  public startChallenge(challenge: ChallengeData, nextPhase: GamePhase = 'playing'): void {
    this.activeChallenge = {
      ...challenge,
      timeline: challenge.timeline.map((pt) => ({ ...pt })),
    };
    this.mode = 'challenge';
    this.paused = false;
    this.resetWorld(nextPhase);
  }

  public exitChallenge(): void {
    this.activeChallenge = null;
    this.mode = 'endless';
    this.stats.selectedMode = 'endless';
    if (this.persist) saveStats(this.stats);
    this.paused = false;
    this.resetWorld('title');
  }

  public buyOrEquipTrail(id: TrailStyleId): { ok: boolean; bought: boolean; reason?: string } {
    const def = getAnyTrailDef(id);
    if(id==='lunar' && this.stats.expeditionJumps<10) return {ok:false,bought:false,reason:'Reach the Moon at 10 landings'};
    if (isTrailPermanentlyUnlocked(id, this.stats)) {
      if (!this.stats.ownedTrails.includes(id)) this.stats.ownedTrails.push(id);
      this.stats.selectedTrail = id;
      this.stats.activeTrailTrial = null;
      if (this.persist) saveStats(this.stats);
      this.emit({ type: 'stateChange', snapshot: this.getSnapshot() });
      return { ok: true, bought: false };
    }
    if (def.unlockKind === 'ads') {
      const done = this.stats.adUnlockProgress[id] ?? 0;
      return {
        ok: false,
        bought: false,
        reason: `Unlock via ${def.adCost} rewarded ads (${done}/${def.adCost})`,
      };
    }
    if (def.unlockKind === 'milestone') {
      return {
        ok: false,
        bought: false,
        reason: `Reach Round ${def.roundMilestone ?? 10} to unlock`,
      };
    }
    if (this.stats.shards < def.cost) {
      return { ok: false, bought: false, reason: `Need ${def.cost - this.stats.shards} more ◆` };
    }
    this.stats.shards -= def.cost;
    this.stats.ownedTrails.push(id);
    this.stats.selectedTrail = id;
    this.stats.activeTrailTrial = null;
    if (this.persist) saveStats(this.stats);
    this.emit({ type: 'stateChange', snapshot: this.getSnapshot() });
    return { ok: true, bought: true };
  }

  public buyOrEquipOrb(id: OrbSkinId): { ok: boolean; bought: boolean; reason?: string } {
    const def = getAnyOrbDef(id);
    if (isOrbPermanentlyUnlocked(id, this.stats)) {
      if (!this.stats.ownedOrbs.includes(id)) this.stats.ownedOrbs.push(id);
      this.stats.selectedSkin = id;
      this.stats.activeOrbTrial = null;
      if (this.phase === 'title') {
        this.feverShield = this.getActivePerks().startWithShield;
      }
      if (this.persist) saveStats(this.stats);
      this.emit({ type: 'stateChange', snapshot: this.getSnapshot() });
      return { ok: true, bought: false };
    }
    if (def.unlockKind === 'shards' && typeof def.shardCost === 'number') {
      if (this.stats.shards < def.shardCost) {
        return {
          ok: false,
          bought: false,
          reason: `Need ${def.shardCost - this.stats.shards} more ◆`,
        };
      }
      this.stats.shards -= def.shardCost;
      this.stats.ownedOrbs.push(id);
      this.stats.selectedSkin = id;
      this.stats.activeOrbTrial = null;
      if (this.phase === 'title') {
        this.feverShield = this.getActivePerks().startWithShield;
      }
      if (this.persist) saveStats(this.stats);
      this.emit({ type: 'stateChange', snapshot: this.getSnapshot() });
      return { ok: true, bought: true };
    }
    return { ok: false, bought: false, reason: def.unlockHint };
  }

  /** Rent any locked orb for 10 shards (3 runs, strictly ONCE per orb per profile) */
  public rentOrbForShards(id: OrbSkinId): { ok: boolean; reason?: string } {
    if (isOrbPermanentlyUnlocked(id, this.stats)) {
      this.selectSkin(id);
      return { ok: true };
    }
    if (this.stats.rentedOrbIds.includes(id)) {
      return {
        ok: false,
        reason: '10 ◆ rental already used for this orb (0/1 left)',
      };
    }
    if (this.stats.shards < ORB_RENTAL_COST) {
      return { ok: false, reason: `Need ${ORB_RENTAL_COST - this.stats.shards} more ◆ to rent` };
    }
    this.stats.shards -= ORB_RENTAL_COST;
    this.stats.rentedOrbIds.push(id);
    this.stats.activeOrbTrial = {
      itemId: id,
      runsRemaining: ORB_RENTAL_RUNS,
      source: 'shard_rental',
    };
    if (this.phase === 'title') {
      this.feverShield = this.getActivePerks().startWithShield;
    }
    if (this.persist) saveStats(this.stats);
    this.emit({ type: 'stateChange', snapshot: this.getSnapshot() });
    return { ok: true };
  }

  /** Grants 1 simulated ad credit toward an ad-unlock orb + activates a 3-run trial if still locked */
  public creditSimulatedAdForOrb(
    id: OrbSkinId
  ): { ok: boolean; permanentlyUnlocked: boolean; progress: number; required: number } {
    const def = getAnyOrbDef(id);
    if (def.unlockKind !== 'ads' || !def.adCost) {
      return { ok: false, permanentlyUnlocked: false, progress: 0, required: 0 };
    }
    const next = Math.min(def.adCost, (this.stats.adUnlockProgress[id] ?? 0) + 1);
    this.stats.adUnlockProgress[id] = next;
    const unlocked = next >= def.adCost;
    if (unlocked) {
      if (!this.stats.ownedOrbs.includes(id)) this.stats.ownedOrbs.push(id);
      this.stats.selectedSkin = id;
      if (this.stats.activeOrbTrial?.itemId === id) {
        this.stats.activeOrbTrial = null;
      }
    } else {
      this.stats.activeOrbTrial = {
        itemId: id,
        runsRemaining: AD_TRIAL_RUNS,
        source: 'ad_trial',
      };
    }
    if (this.persist) saveStats(this.stats);
    this.emit({ type: 'stateChange', snapshot: this.getSnapshot() });
    return { ok: true, permanentlyUnlocked: unlocked, progress: next, required: def.adCost };
  }

  /** Grants 1 simulated ad credit toward an ad-unlock trail + activates a 3-run trial if still locked */
  public creditSimulatedAdForTrail(
    id: TrailStyleId
  ): { ok: boolean; permanentlyUnlocked: boolean; progress: number; required: number } {
    const def = getAnyTrailDef(id);
    if (def.unlockKind !== 'ads' || !def.adCost) {
      return { ok: false, permanentlyUnlocked: false, progress: 0, required: 0 };
    }
    const next = Math.min(def.adCost, (this.stats.adUnlockProgress[id] ?? 0) + 1);
    this.stats.adUnlockProgress[id] = next;
    const unlocked = next >= def.adCost;
    if (unlocked) {
      if (!this.stats.ownedTrails.includes(id)) this.stats.ownedTrails.push(id);
      this.stats.selectedTrail = id;
      if (this.stats.activeTrailTrial?.itemId === id) {
        this.stats.activeTrailTrial = null;
      }
    } else {
      this.stats.activeTrailTrial = {
        itemId: id,
        runsRemaining: AD_TRIAL_RUNS,
        source: 'ad_trial',
      };
    }
    if (this.persist) saveStats(this.stats);
    this.emit({ type: 'stateChange', snapshot: this.getSnapshot() });
    return { ok: true, permanentlyUnlocked: unlocked, progress: next, required: def.adCost };
  }

  public buyOrEquipTrailColor(
    id: TrailColorId
  ): { ok: boolean; bought: boolean; reason?: string } {
    const def = getTrailColorDef(id);
    if (this.stats.ownedTrailColors.includes(id)) {
      this.stats.selectedTrailColor = id;
      if (this.persist) saveStats(this.stats);
      this.emit({ type: 'stateChange', snapshot: this.getSnapshot() });
      return { ok: true, bought: false };
    }
    if (this.stats.shards < def.cost) {
      return { ok: false, bought: false, reason: `Need ${def.cost - this.stats.shards} more ◆` };
    }
    this.stats.shards -= def.cost;
    this.stats.ownedTrailColors.push(id);
    this.stats.selectedTrailColor = id;
    if (this.persist) saveStats(this.stats);
    this.emit({ type: 'stateChange', snapshot: this.getSnapshot() });
    return { ok: true, bought: true };
  }

  public buyOrEquipProfileFrame(
    id: ProfileFrameId
  ): { ok: boolean; bought: boolean; reason?: string } {
    const def = getProfileFrameDef(id);
    if (this.stats.ownedProfileFrames.includes(id)) {
      this.stats.selectedProfileFrame = id;
      if (this.persist) saveStats(this.stats);
      this.emit({ type: 'stateChange', snapshot: this.getSnapshot() });
      return { ok: true, bought: false };
    }
    if (this.stats.shards < def.cost) {
      return { ok: false, bought: false, reason: `Need ${def.cost - this.stats.shards} more ◆` };
    }
    this.stats.shards -= def.cost;
    this.stats.ownedProfileFrames.push(id);
    this.stats.selectedProfileFrame = id;
    if (this.persist) saveStats(this.stats);
    this.emit({ type: 'stateChange', snapshot: this.getSnapshot() });
    return { ok: true, bought: true };
  }

  /** Purchase Legendary Set Bundle (250 shards): Eclipse + Cosmic Dust + Royal Gold + Solar Halo Frame */
  public buyLegendarySet(): { ok: boolean; bought: boolean; reason?: string } {
    if (this.stats.legendarySetOwned) {
      this.stats.selectedSkin = LEGENDARY_SET.orbId;
      this.stats.selectedTrail = LEGENDARY_SET.trailId;
      this.stats.selectedTrailColor = LEGENDARY_SET.trailColorId;
      this.stats.selectedProfileFrame = LEGENDARY_SET.frameId;
      this.stats.activeOrbTrial = null;
      this.stats.activeTrailTrial = null;
      if (this.persist) saveStats(this.stats);
      this.emit({ type: 'stateChange', snapshot: this.getSnapshot() });
      return { ok: true, bought: false };
    }
    if (this.stats.shards < LEGENDARY_SET.cost) {
      return {
        ok: false,
        bought: false,
        reason: `Need ${LEGENDARY_SET.cost - this.stats.shards} more ◆`,
      };
    }
    this.stats.shards -= LEGENDARY_SET.cost;
    this.stats.legendarySetOwned = true;
    if (!this.stats.ownedOrbs.includes(LEGENDARY_SET.orbId)) {
      this.stats.ownedOrbs.push(LEGENDARY_SET.orbId);
    }
    if (!this.stats.ownedTrails.includes(LEGENDARY_SET.trailId)) {
      this.stats.ownedTrails.push(LEGENDARY_SET.trailId);
    }
    if (!this.stats.ownedTrailColors.includes(LEGENDARY_SET.trailColorId)) {
      this.stats.ownedTrailColors.push(LEGENDARY_SET.trailColorId);
    }
    if (!this.stats.ownedProfileFrames.includes(LEGENDARY_SET.frameId)) {
      this.stats.ownedProfileFrames.push(LEGENDARY_SET.frameId);
    }
    this.stats.selectedSkin = LEGENDARY_SET.orbId;
    this.stats.selectedTrail = LEGENDARY_SET.trailId;
    this.stats.selectedTrailColor = LEGENDARY_SET.trailColorId;
    this.stats.selectedProfileFrame = LEGENDARY_SET.frameId;
    this.stats.activeOrbTrial = null;
    this.stats.activeTrailTrial = null;
    if (this.persist) saveStats(this.stats);
    this.emit({ type: 'stateChange', snapshot: this.getSnapshot() });
    return { ok: true, bought: true };
  }

  /** Optional daily simulated rewarded ad shard bonus (strictly once per calendar day) */
  public canClaimDailyAdBonus(): boolean {
    return this.stats.dailyBonusDate !== this.todayFn();
  }

  public claimDailyAdBonus(): { ok: boolean; amount: number; reason?: string } {
    const today = this.todayFn();
    if (this.stats.dailyBonusDate === today) {
      return { ok: false, amount: 0, reason: 'Daily bonus already claimed today' };
    }
    this.stats.dailyBonusDate = today;
    this.stats.shards += DAILY_AD_BONUS_SHARDS;
    this.stats.lifetimeShardsCollected += DAILY_AD_BONUS_SHARDS;
    if (this.persist) saveStats(this.stats);
    this.emit({ type: 'stateChange', snapshot: this.getSnapshot() });
    return { ok: true, amount: DAILY_AD_BONUS_SHARDS };
  }

  /** Optional post-run shard doubling via 1 simulated rewarded ad (strictly once per run, max 3/local day) */
  public doubleCurrentRunShards(): { ok: boolean; bonusAdded: number; reason?: string } {
    if (this.phase !== 'gameover' || this.runShards <= 0) {
      return { ok: false, bonusAdded: 0, reason: 'No run shards to double' };
    }
    if (this.runShardsDoubled) {
      return { ok: false, bonusAdded: 0, reason: 'Run shards already doubled' };
    }
    const today = this.todayFn();
    const usedToday =
      this.stats.dailyDoubleShardsDate === today ? this.stats.dailyDoubleShardsCount : 0;
    if (usedToday >= MAX_DAILY_DOUBLE_SHARDS) {
      return {
        ok: false,
        bonusAdded: 0,
        reason: `Daily ×2 shards limit reached (0/${MAX_DAILY_DOUBLE_SHARDS} left)`,
      };
    }
    const bonus = this.runShards;
    this.runShardsDoubled = true;
    this.runShards += bonus;
    this.stats.shards += bonus;
    this.stats.lifetimeShardsCollected += bonus;
    this.stats.dailyDoubleShardsDate = today;
    this.stats.dailyDoubleShardsCount = usedToday + 1;
    if (this.persist) saveStats(this.stats);
    this.emit({ type: 'stateChange', snapshot: this.getSnapshot() });
    return { ok: true, bonusAdded: bonus };
  }

  /** Decrements active temporary orb/trail trial or rental runs strictly once per completed run */
  private consumeActiveTrialsOnce(): void {
    if (this.stats.activeOrbTrial) {
      const rem = this.stats.activeOrbTrial.runsRemaining - 1;
      this.stats.activeOrbTrial =
        rem > 0 ? { ...this.stats.activeOrbTrial, runsRemaining: rem } : null;
    }
    if (this.stats.activeTrailTrial) {
      const rem = this.stats.activeTrailTrial.runsRemaining - 1;
      this.stats.activeTrailTrial =
        rem > 0 ? { ...this.stats.activeTrailTrial, runsRemaining: rem } : null;
    }
  }

  /**
   * Phase 2 Endless Revive: Endless only after tutorial, max 2 per run (15 then 30 shards OR 1 sim ad).
   * Restores orb to last safe orbit, retains score, and starts 3s frozen countdown.
   * No automatic first-jump protection and never replenishes Prism shield; next miss counts immediately.
   * Never alters Classic best/ghost/Top 3 or increments totalRuns/trials.
   */
  public reviveRun(payment: 'shards' | 'ad'): { ok: boolean; revivesUsed: number; reason?: string } {
    if (!this.canReviveCurrentRun()) {
      return {
        ok: false,
        revivesUsed: this.revivesUsedThisRun,
        reason:
          this.mode !== 'endless'
            ? 'Only Classic and Expedition allow revivals'
            : !this.stats.onboardingCompleted
              ? 'Complete tutorial first to unlock Revive'
              : this.revivesUsedThisRun >= MAX_REVIVES_PER_RUN
                ? 'Maximum 2 revives used this run'
                : 'Revive unavailable',
      };
    }
    const cost = REVIVE_SHARD_COSTS[this.revivesUsedThisRun];
    if (payment === 'shards') {
      if (this.stats.shards < cost) {
        return {
          ok: false,
          revivesUsed: this.revivesUsedThisRun,
          reason: `Need ${cost - this.stats.shards} more ◆`,
        };
      }
      this.stats.shards -= cost;
    }

    if (!this.exploring) this.observer?.input(-2); // Successful revive, before the countdown begins
    this.revivesUsedThisRun += 1;
    this.phase = 'playing';
    this.paused = false;
    this.failReason = null;
    this.wasAlmostMiss = false;
    this.gameOverTimer = 0;
    this.hitStopTimer = 0;
    this.bulletTimeTimer = 0;
    this.timeScale = 1;
    this.grazeEdgeFlash = 0;
    this.novaCharge=this.novaLeft=0;
    this.feverActive = false;
    this.feverShield = false; // Explicitly never replenish Prism starting shield on revive
    this.reviveCountdown = REVIVE_COUNTDOWN_SECONDS;
    this.reviveJumpShield = false; // No automatic first-jump protection after ad or shard revival

    // Restore orb cleanly onto the last safe orbit, resetting decay and clearing immediate fatal blockers
    const ring = this.getCurrentRing();
    const next = this.getNextRing();
    ring.decayRemaining = ring.decayTotal;
    this.decayWarnTick = -1;
    let safeAngle = -Math.PI * 0.6;
    if (next) {
      const perfectAngle = computePerfectLaunchAngle(
        ring.x,
        ring.y,
        ring.radius,
        ring.direction,
        next.x,
        next.y
      );
      if (perfectAngle !== null) {
        safeAngle = perfectAngle - ring.direction * 1.25;
      }
    }
    const pos = getOrbitPosition(ring.x, ring.y, ring.radius, safeAngle);
    this.orb.mode = 'orbit';
    this.orb.alive = true;
    this.orb.x = pos.x;
    this.orb.y = pos.y;
    this.orb.vx = 0;
    this.orb.vy = 0;
    this.orb.angle = safeAngle;
    this.orb.ringId = ring.id;
    this.orb.snapFromRadius = ring.radius;
    this.orb.snapTimer = SNAP_EASE_DURATION;
    this.orb.snapDuration = SNAP_EASE_DURATION;
    this.orb.enteredRingId = null;
    this.orb.minDistToEnteredRing = Number.POSITIVE_INFINITY;
    this.orb.minFlightDistToNext = Number.POSITIVE_INFINITY;
    this.orb.trail = [];
    this.cameraY = ring.y;
    this.targetCameraY = ring.y;

    this.flashAlpha = 0.25;
    this.flashColor = '#38f2ff';
    this.floatingTexts.push({
      x: ring.x,
      y: ring.y - ring.radius - 32,
      vy: -30,
      text: `REVIVE ${this.revivesUsedThisRun}/${MAX_REVIVES_PER_RUN}`,
      subtext: 'SAFE ORBIT • SCORE KEPT',
      color: '#38f2ff',
      scale: 1.12,
      age: 0,
      maxAge: 1.4,
    });

    if (this.persist) saveStats(this.stats);
    const snap = this.getSnapshot();
    this.emit({ type: 'reviveStart', score: this.score, snapshot: snap });
    this.emit({ type: 'stateChange', snapshot: snap });
    return { ok: true, revivesUsed: this.revivesUsedThisRun };
  }

  public buyOrEquipAudioTheme(
    id: AudioThemeId
  ): { ok: boolean; bought: boolean; reason?: string } {
    const def = getAudioThemeDef(id);
    if (this.stats.ownedAudioThemes.includes(id)) {
      this.stats.selectedAudioTheme = id;
      if (this.persist) saveStats(this.stats);
      this.emit({ type: 'stateChange', snapshot: this.getSnapshot() });
      return { ok: true, bought: false };
    }
    if (this.stats.shards < def.cost) {
      return { ok: false, bought: false, reason: `Need ${def.cost - this.stats.shards} more ◆` };
    }
    this.stats.shards -= def.cost;
    this.stats.ownedAudioThemes.push(id);
    this.stats.selectedAudioTheme = id;
    if (this.persist) saveStats(this.stats);
    this.emit({ type: 'stateChange', snapshot: this.getSnapshot() });
    return { ok: true, bought: true };
  }

  public setMode(mode: GameMode): void {
    if (this.mode === mode && (mode !== 'challenge' || this.activeChallenge)) return;
    if (mode !== 'challenge') {
      this.activeChallenge = null;
      this.stats.selectedMode = mode;
      if (this.persist) saveStats(this.stats);
    }
    this.mode = mode;
    this.paused = false;
    this.resetWorld(this.phase === 'gameover' ? 'title' : this.phase);
  }

  public startRunInMode(mode: 'endless' | 'daily'): void {
    this.activeChallenge = null;
    this.mode = mode;
    this.stats.selectedMode = mode;
    this.paused = false;
    this.stats.totalRuns += 1;
    if (this.persist) saveStats(this.stats);
    this.resetWorld('playing');
  }

  /** Explicitly starts a run in the currently selected mode (Endless, Daily, or queued Challenge) */
  public startSelectedMode(): void {
    if (this.mode === 'challenge' && this.activeChallenge) {
      this.paused = false;
      this.stats.totalRuns += 1;
      if (this.persist) saveStats(this.stats);
      this.resetWorld('playing');
      return;
    }
    this.startRunInMode(this.mode === 'daily' ? 'daily' : 'endless');
  }

  public selectSkin(skin: OrbSkinId): boolean {
    if (!isOrbPermanentlyUnlocked(skin, this.stats)) return false;
    this.stats.selectedSkin = skin;
    this.stats.activeOrbTrial = null;
    if (this.phase === 'title') {
      this.feverShield = this.getActivePerks().startWithShield;
    }
    if (this.persist) saveStats(this.stats);
    this.emit({ type: 'stateChange', snapshot: this.getSnapshot() });
    return true;
  }

  public selectAura(aura: CosmeticAuraId): boolean {
    const level = getLevelProgress(this.stats.xp).level;
    if (!isAuraUnlocked(aura, level)) return false;
    this.stats.selectedAura = aura;
    if (this.persist) saveStats(this.stats);
    this.emit({ type: 'stateChange', snapshot: this.getSnapshot() });
    return true;
  }

  public setGuestNickname(rawName: string): string {
    const clean = sanitizeGuestNickname(rawName);
    this.stats.guestNickname = clean;
    if (this.persist) saveStats(this.stats);
    this.emit({ type: 'stateChange', snapshot: this.getSnapshot() });
    return clean;
  }

  public setCountryCode(rawCountry: string): string {
    const clean = sanitizeCountryCode(rawCountry);
    this.stats.countryCode = clean;
    if (this.persist) saveStats(this.stats);
    this.emit({ type: 'stateChange', snapshot: this.getSnapshot() });
    return clean;
  }

  /** Explicit player opt-in for Global Top 10 sharing (strict boolean: private/false by default) */
  public setLeaderboardOptIn(optIn: boolean): boolean {
    const next = optIn === true;
    this.stats.leaderboardOptIn = next;
    if (this.persist) saveStats(this.stats);
    this.emit({ type: 'stateChange', snapshot: this.getSnapshot() });
    return next;
  }

  /** Records local completion of the first-launch Welcome screen (never persists auth tokens) */
  public setWelcomeChoice(choice: 'guest' | 'google'): void {
    this.stats.welcomeChoiceCompleted = true;
    this.stats.welcomeChoice = choice;
    if (this.persist) saveStats(this.stats);
    this.emit({ type: 'stateChange', snapshot: this.getSnapshot() });
  }

  /** Independent persistent Haptics setting */
  public setHapticsEnabled(enabled: boolean): boolean {
    const next = enabled === true;
    this.stats.hapticsEnabled = next;
    if (this.persist) saveStats(this.stats);
    this.emit({ type: 'stateChange', snapshot: this.getSnapshot() });
    return next;
  }

  /**
   * Atomically replaces the active local profile stats with a validated snapshot
   * (used by Cloud Restore / Conflict Resolution — strictly replaces, never merges/stacks currencies).
   */
  public replaceStatsFromSnapshot(nextStats: PersistentStats): void {
    const clean = sanitizeStats(nextStats, true);
    this.stats = clean;
    if (this.phase === 'title') {
      this.mode = clean.selectedMode;
      this.feverShield = this.getActivePerks().startWithShield;
    }
    if (this.persist) saveStats(this.stats, false);
    this.emit({ type: 'stateChange', snapshot: this.getSnapshot() });
  }

  /**
   * Determines whether ring generation uses the jump-based Endless curve.
   * Endless and Daily keep their frozen originals; Friend Challenge mirrors its
   * source course via the original seed pattern (`isEndlessCourseSeed`: pure base-36
   * Endless seed -> Endless curve; `daily-...` or legacy hyphenated seed -> Daily curve),
   * while preserving neutral perks, no Chrono Crystals, no Free Save, and no revives.
   */
  private usesEndlessCourseCurve(): boolean {
    if (this.mode === 'endless') return true;
    if (this.mode === 'challenge' && this.activeChallenge) {
      return isEndlessCourseSeed(this.activeChallenge.seed);
    }
    return false;
  }

  public getActivePerks(): SkinPerks {
    // Keep Daily Challenge & Friend Challenges 100% skin-neutral for fair competition
    if (this.mode === 'daily' || this.mode === 'challenge') return BASE_NEUTRAL_PERKS;
    const perks=getAnyOrbDef(getEffectiveOrbId(this.stats)).perks;
    return this.exploring&&this.flightStop===1?{...perks,perfectRadiusMult:perks.perfectRadiusMult*1.22,launchSpeedMult:perks.launchSpeedMult*.87}:perks;
  }

  public setMuted(muted: boolean): void {
    this.stats.muted = muted;
    if (this.persist) saveStats(this.stats);
  }

  public setMusicMuted(musicMuted: boolean): void {
    this.stats.musicMuted = musicMuted;
    if (this.persist) saveStats(this.stats);
  }

  public setPbCuesAudioHaptics(enabled: boolean): void {
    this.stats.pbCuesAudioHaptics = enabled;
    if (this.persist) saveStats(this.stats);
    this.emit({ type: 'stateChange', snapshot: this.getSnapshot() });
  }

  private initStars(): void {
    this.stars = [];
    const layerConfig: readonly { count: number; minSize: number; maxSize: number; minDepth: number; maxDepth: number; minAlpha: number; maxAlpha: number; tints: readonly string[] }[] = [
      { count: 38, minSize: 0.65, maxSize: 1.15, minDepth: 0.08, maxDepth: 0.16, minAlpha: 0.14, maxAlpha: 0.34, tints: ['#c8dcff', '#e4e9ff', '#b8f0ff'] },
      { count: 28, minSize: 1.1, maxSize: 1.75, minDepth: 0.2, maxDepth: 0.36, minAlpha: 0.26, maxAlpha: 0.54, tints: ['#d8f6ff', '#f2e8ff', '#fff0d6'] },
      { count: 14, minSize: 1.65, maxSize: 2.35, minDepth: 0.42, maxDepth: 0.62, minAlpha: 0.44, maxAlpha: 0.78, tints: ['#ffffff', '#cceeff', '#ffe8f8'] },
    ];
    layerConfig.forEach((cfg, idx) => {
      const layer = idx as 0 | 1 | 2;
      for (let i = 0; i < cfg.count; i++) {
        const tint = cfg.tints[Math.floor(this.baseRng() * cfg.tints.length)] ?? '#d8f6ff';
        this.stars.push({
          x: this.baseRng(),
          y: this.baseRng(),
          size: lerp(cfg.minSize, cfg.maxSize, this.baseRng()),
          depth: lerp(cfg.minDepth, cfg.maxDepth, this.baseRng()),
          alpha: lerp(cfg.minAlpha, cfg.maxAlpha, this.baseRng()),
          layer,
          tint,
        });
      }
    });
  }

  public resetWorld(nextPhase: GamePhase): void {
    if(this.exploring)this.flightStop=destinationFor(this.stats.expeditionJumps,this.replayStop);
    // Refresh daily date rollover cleanly while preserving per-date Top 3 history & rolling daily missions
    const today = this.todayFn();
    let statsChanged = false;
    if (this.stats.dailyDate !== today) {
      this.stats.dailyDate = today;
      this.stats.dailyBestScore = this.stats.dailyTopByDate[today]?.[0]?.score ?? 0;
      this.stats.dailyBestGhost = [];
      statsChanged = true;
    }
    if (this.stats.dailyMissions.date !== today) {
      this.stats.dailyMissions = ensureDailyMissionsForDate(this.stats.dailyMissions, today);
      statsChanged = true;
    }
    if (this.stats.dailyDoubleShardsDate && this.stats.dailyDoubleShardsDate !== today) {
      this.stats.dailyDoubleShardsDate = today;
      this.stats.dailyDoubleShardsCount = 0;
      statsChanged = true;
    }
    if (statsChanged && this.persist) saveStats(this.stats);

    // Deterministic seeded PRNG for Daily, Friend Challenge, and shareable Endless runs
    if (this.mode === 'challenge' && this.activeChallenge) {
      this.runSeed = this.activeChallenge.seed;
      this.rng = createCourseRng(this.runSeed);
    } else if (this.mode === 'daily') {
      this.runSeed = `daily-${this.stats.dailyDate}`;
      this.rng = createCourseRng(this.runSeed);
    } else {
      this.runSeed = this.replaySeed ?? generateRunSeed(this.baseRng);
      this.rng = this.hasCustomRng ? this.baseRng : createCourseRng(this.runSeed);
    }

    // Separate pickup PRNG so Chrono Crystal spawns NEVER alter the seeded course RNG
    this.pickupRng =
      this.customPickupRng ?? createSeededRngFromString(`orbit-snap-pickup-${this.runSeed}`);

    if (nextPhase === 'playing' && !this.exploring) this.observer?.start(this.mode, this.runSeed, getEffectiveOrbId(this.stats),
      this.mode === 'endless' && this.enableFirstRunRecovery && !this.stats.firstRunRecoveryUsed);
    this.phase = nextPhase;
    this.paused = false;
    this.runHadOnboardingPending = !this.stats.onboardingCompleted;
    this.rings = [];
    this.shards = [];
    this.chronoCrystals = [];
    this.laserGates = [];
    this.gravityWells = [];
    this.particles = [];
    this.shockwaves = [];
    this.warpBeams = [];
    this.floatingTexts = [];
    this.nextRingId = 1;

    this.orbitAge=0;
    this.currentRingIndex = 0;
    this.successfulJumps = 0;
    this.score = 0;
    this.runShards = 0;
    this.runPerfects = 0;
    this.runGrazes = 0;
    this.runMidflightShards = 0;
    this.lastRunProgression = null;
    this.tier = 0;
    this.streak = 0;
    this.maxRunStreak = 0;
    this.novaCharge=this.novaLeft=0;
    this.feverActive = false;
    this.feverShield = this.getActivePerks().startWithShield;
    this.isNewBest = false;
    this.runStartBestScore = this.getActiveBestScore();
    this.runRank = null;
    this.revivedRunRank = null;
    this.revivesUsedThisRun = 0;
    this.reviveCountdown = 0;
    this.reviveJumpShield = false;
    this.classicRunScore = null;
    this.classicRecordedThisRun = false;
    this.trialConsumedThisRun = false;
    this.runShardsDoubled = false;
    this.runSeq += 1;
    this.currentRunToken = `${this.runSeed}-${this.runSeq}`;
    this.appliedProgJumps = 0;
    this.appliedProgPerfects = 0;
    this.appliedProgGrazes = 0;
    this.appliedProgShards = 0;
    this.appliedProgScore = 0;
    this.appliedProgRound = 1;
    this.pbCueFiveFired = false;
    this.pbCueOneFired = false;
    this.pbCueNewBestFired = false;

    this.chronoJumpsRemaining = 0;
    this.chronoCollectedCount = 0;
    this.guaranteedChronoRingIndex =
      this.mode === 'endless' ? 8 + Math.floor(this.pickupRng() * 5) : -1;
    this.guaranteedChronoSpawned = false;
    this.chronoPendingLand = false;
    this.chronoTrackingActive = false;
    this.chronoJumpsSincePickup = 0;
    this.lastChronoSpawnRingIndex = -999;

    this.failReason = null;
    this.wasAlmostMiss = false;
    this.lastLaunchTiming = null;
    this.lastLaunchAlmost = false;
    this.freeRecoveryUsedThisRun = false;
    this.freeRecoveryAvailable =
      this.enableFirstRunRecovery &&
      !this.stats.firstRunRecoveryUsed &&
      this.mode === 'endless';
    this.flightTrace=[];
    this.shotHistory = [];
    this.runElapsed = 0;
    this.runGhostTimeline = [{ ringIndex: 0, x: 0, y: 0, t: 0 }];
    const savedGhost =
      this.mode === 'challenge' && this.activeChallenge
        ? this.activeChallenge.timeline
        : this.mode === 'daily'
          ? this.stats.dailyBestGhost
          : this.exploring ? [] : this.stats.bestGhost;
    this.activeGhostTimeline = savedGhost.map((pt) => ({ ...pt }));
    this.paceDelta = null;
    this.shakeTime = 0;
    this.shakeMagnitude = 0;
    this.hitStopTimer = 0;
    this.gameOverTimer = 0;
    this.flashAlpha = 0;
    this.timeScale = 1;
    this.bulletTimeTimer = 0;
    this.cameraZoom = 1;
    this.grazeEdgeFlash = 0;
    this.decayWarnTick = -1;
    this.palette = getPaletteForScore(0);

    // Arm start/retry anti-double-tap guard whenever entering active play
    this.startGuardTimer =
      nextPhase === 'playing' && this.enableStartInputGuard ? this.startInputGuardSeconds : 0;
    this.resumeGuardTimer = 0;

    const startDiff =
      this.usesEndlessCourseCurve() ? getEndlessJumpDifficulty(0) : getDifficultyForIndex(0, 0);
    const startRing: Ring = {
      id: this.nextRingId++,
      index: 0,
      kind: 'normal',
      baseX: 0,
      baseY: 0,
      x: 0,
      y: 0,
      baseRadius: startDiff.radius,
      radius: startDiff.radius,
      captureRadius: startDiff.radius * BASE_CAPTURE_MULTIPLIER,
      perfectRadius: startDiff.radius * 0.42,
      direction: 1,
      angularSpeed: startDiff.angularSpeed,
      driftAmp: 0,
      driftAmpY: 0,
      driftSpeed: 0,
      driftPhase: 0,
      pulseAmp: 0,
      pulseSpeed: 0,
      pulsePhase: 0,
      flipInterval: 0,
      flipTimer: 0,
      flipWarned: false,
      decayTotal: Number.POSITIVE_INFINITY,
      decayRemaining: Number.POSITIVE_INFINITY,
      blockers: [],
      captured: true,
      pulse: 0,
    };
    this.rings.push(startRing);

    for (let i = 0; i < 4; i++) {
      this.spawnNextRing();
    }

    const nextRing = this.rings[1];
    const idealAngle = computePerfectLaunchAngle(
      startRing.x,
      startRing.y,
      startRing.radius,
      startRing.direction,
      nextRing.x,
      nextRing.y
    );
    const startAngle =
      idealAngle !== null ? idealAngle - startRing.direction * 1.35 : -Math.PI * 0.6;
    const pos = getOrbitPosition(startRing.x, startRing.y, startRing.radius, startAngle);

    this.orb = {
      mode: 'orbit',
      x: pos.x,
      y: pos.y,
      vx: 0,
      vy: 0,
      radius: ORB_RADIUS,
      angle: startAngle,
      ringId: startRing.id,
      snapFromRadius: startRing.radius,
      snapTimer: SNAP_EASE_DURATION,
      snapDuration: SNAP_EASE_DURATION,
      enteredRingId: null,
      minDistToEnteredRing: Number.POSITIVE_INFINITY,
      minFlightDistToNext: Number.POSITIVE_INFINITY,
      grazedIds: new Set<number>(),
      trail: [],
      alive: true,
    };

    this.cameraY = startRing.y;
    this.targetCameraY = startRing.y;

    this.emit({ type: 'stateChange', snapshot: this.getSnapshot() });
  }

  private maybeSpawnChronoCrystal(
    prevRing: Ring,
    nextRing: Ring,
    hasLaserGate: boolean,
    hasShard: boolean
  ): void {
    // Strictly Endless only; never in Daily or Friend Challenge
    if (this.mode !== 'endless') return;

    // 1. Guarantee first visible reachable Chrono Crystal opportunity on jumps 8–12 (no auto-award)
    if (!this.guaranteedChronoSpawned) {
      if (nextRing.index < this.guaranteedChronoRingIndex) return;
      if (nextRing.index === this.guaranteedChronoRingIndex) {
        const frac = hasShard ? 0.58 : 0.48;
        const crystal = createChronoCrystalBetween(
          prevRing,
          nextRing,
          nextRing.id * 100 + 7,
          this.pickupRng,
          frac
        );
        if (crystal) {
          this.chronoCrystals.push(crystal);
          this.lastChronoSpawnRingIndex = nextRing.index;
          this.guaranteedChronoSpawned = true;
          this.emit({
            type: 'chronoSpawn',
            ringIndex: nextRing.index,
            tier: this.tier,
          });
        }
        return;
      }
    }

    // 2. Random thereafter with cooldown (10% per eligible transition, 5-jump cooldown)
    if (hasLaserGate) return;
    if (this.chronoJumpsRemaining > 0) return;
    if (this.chronoCrystals.some((c) => !c.collected)) return;
    if (nextRing.index - this.lastChronoSpawnRingIndex < CHRONO_COOLDOWN_JUMPS) return;

    if (this.pickupRng() < CHRONO_SPAWN_CHANCE) {
      const crystal = createChronoCrystalBetween(
        prevRing,
        nextRing,
        nextRing.id * 100 + 7,
        this.pickupRng,
        hasShard ? 0.58 : undefined
      );
      if (crystal) {
        this.chronoCrystals.push(crystal);
        this.lastChronoSpawnRingIndex = nextRing.index;
        this.emit({
          type: 'chronoSpawn',
          ringIndex: nextRing.index,
          tier: this.tier,
        });
      }
    }
  }

  private spawnNextRing(): void {
    const prev = this.rings[this.rings.length - 1];
    const generated = generateNextRing(
      prev,
      this.nextRingId++,
      this.rng,
      this.score,
      this.usesEndlessCourseCurve()
    );
    if(this.exploring){
      const r=generated.ring,i=this.flightStop;
      if(i===4||i===5||i===10){
        r.driftAmp=i===4?32:i===5?17:23;
        r.driftAmpY=i===4?0:i===5?12:18;
        r.driftSpeed=i===4?1.55:i===5?.96:1.75;
        r.driftPhase=r.id*1.7;
        r.baseX*=.78;
        r.x=r.baseX+Math.sin(r.driftPhase)*r.driftAmp;
      }
      if(i===6||i===7&&r.index%5===0){
        r.pulseAmp=r.baseRadius*(i===6?.18:.22);
        r.pulseSpeed=i===6?2.45:1.7;
        r.pulsePhase=0;
      }
    }
    this.rings.push(generated.ring);
    if (generated.shard) this.shards.push(generated.shard);
    if (generated.laserGate) this.laserGates.push(generated.laserGate);
    if (generated.gravityWell) this.gravityWells.push(generated.gravityWell);
    this.maybeSpawnChronoCrystal(
      prev,
      generated.ring,
      Boolean(generated.laserGate),
      Boolean(generated.shard)
    );
  }

  public getCurrentRing(): Ring {
    return this.rings[this.currentRingIndex];
  }

  public getNextRing(): Ring | null {
    return this.rings[this.currentRingIndex + 1] ?? null;
  }

  public getAimAssistInfo(): AimAssistInfo {
    const active =
      this.phase === 'playing' &&
      this.runHadOnboardingPending && this.successfulJumps < AIM_ASSIST_JUMP_COUNT;
    if (this.orb.mode !== 'orbit' || !this.orb.alive) {
      return {
        active,
        aligned: false,
        perfectAligned: false,
        perfectAngle: null,
        windowHalfAngle: 0.25,
        signedErrorRad: null,
        jumpsCompleted: this.successfulJumps,
      };
    }
    const current = this.getCurrentRing();
    const next = this.getNextRing();
    if (!next) {
      return {
        active,
        aligned: false,
        perfectAligned: false,
        perfectAngle: null,
        windowHalfAngle: 0.25,
        signedErrorRad: null,
        jumpsCompleted: this.successfulJumps,
      };
    }

    const perks = this.getActivePerks();
    const captureMult =
      (this.feverActive || this.feverShield ? FEVER_CAPTURE_MULTIPLIER : BASE_CAPTURE_MULTIPLIER) *
      perks.captureRadiusMult;
    const effectiveCapture = next.radius * captureMult;

    const timing = evaluateLaunchTiming(
      current.x,
      current.y,
      current.radius,
      current.direction,
      this.orb.angle,
      next.x,
      next.y,
      effectiveCapture
    );

    const tangent = getTangentVector(this.orb.angle, current.direction);
    const { dist, forwardDist } = rayToPointDistance(
      this.orb.x,
      this.orb.y,
      tangent.x,
      tangent.y,
      next.x,
      next.y
    );
    const aligned = forwardDist > 0 && dist <= effectiveCapture;
    const perfectAligned =
      forwardDist > 0 && dist <= next.perfectRadius * perks.perfectRadiusMult;

    return {
      active,
      aligned,
      perfectAligned,
      perfectAngle: timing.perfectAngle,
      windowHalfAngle: timing.windowHalfAngle,
      signedErrorRad: timing.signedErrorRad,
      jumpsCompleted: this.successfulJumps,
    };
  }

  public getAimAlignment(): { aligned: boolean; perfectAligned: boolean } {
    const info = this.getAimAssistInfo();
    return { aligned: info.aligned, perfectAligned: info.perfectAligned };
  }

  public handleTap(): void {
    if (this.paused) {
      // Explicit resume only (never silently resume on stray taps or tab-refocus clicks)
      return;
    }

    if (this.phase === 'title') {
      if (this.requireExplicitPlayStart) {
        return;
      }
      this.phase = 'playing';
      this.stats.totalRuns += 1;
      this.startGuardTimer = this.enableStartInputGuard ? this.startInputGuardSeconds : 0;
      if (this.persist) saveStats(this.stats);
      this.emit({ type: 'stateChange', snapshot: this.getSnapshot() });
      return;
    }

    if (this.phase === 'gameover') {
      if (this.gameOverTimer >= GAMEOVER_LOCKOUT_SECONDS) {
        this.stats.totalRuns += 1;
        if (this.persist) saveStats(this.stats);
        this.resetWorld('playing');
      }
      return;
    }

    // Prevent accidental double-tap launch right after start/retry, resume, or during revive 3s countdown
    if (this.startGuardTimer > 0 || this.resumeGuardTimer > 0 || this.reviveCountdown > 0) {
      return;
    }

    if (this.orb.mode === 'orbit' && this.orb.alive) {
      this.launchOrb();
    }
  }

  public launchOrb(): void {
    if (!this.exploring) this.observer?.input(-1);
    const ring = this.getCurrentRing();
    const next = this.getNextRing();
    const tangent = getTangentVector(this.orb.angle, ring.direction);
    const perks = this.getActivePerks();
    const launchSpeed = LAUNCH_SPEED * perks.launchSpeedMult;

    // Classify exact launch timing (ON TARGET / TOO EARLY / TOO LATE / OFF AXIS + ALMOST)
    if (next) {
      const captureMult =
        (this.feverActive || this.feverShield
          ? FEVER_CAPTURE_MULTIPLIER
          : BASE_CAPTURE_MULTIPLIER) * perks.captureRadiusMult;
      const evalRes = evaluateLaunchTiming(
        ring.x,
        ring.y,
        ring.radius,
        ring.direction,
        this.orb.angle,
        next.x,
        next.y,
        next.radius * captureMult
      );
      this.lastLaunchTiming = evalRes.timing;
      this.lastLaunchAlmost = evalRes.almostMiss;
      if (evalRes.timing === 'too_early' || evalRes.timing === 'too_late') {
        this.emit({ type: 'timingFeedback', timing: evalRes.timing });
      }
    } else {
      this.lastLaunchTiming = null;
      this.lastLaunchAlmost = false;
    }

    const launchOrigin = getOrbitPosition(ring.x, ring.y, ring.radius, this.orb.angle);
    this.orb.x = launchOrigin.x;
    this.orb.y = launchOrigin.y;
    this.orb.mode = 'flying';
    this.orb.vx = tangent.x * launchSpeed;
    this.orb.vy = tangent.y * launchSpeed;
    this.orb.enteredRingId = null;
    this.orb.minDistToEnteredRing = Number.POSITIVE_INFINITY;
    this.orb.minFlightDistToNext = Number.POSITIVE_INFINITY;
    this.orb.grazedIds.clear();
    this.decayWarnTick = -1;

    const color = this.feverActive ? FEVER_COLOR : this.palette.primary;
    this.spawnParticles(this.orb.x, this.orb.y, 10, color, 80, 210, -tangent.x, -tangent.y, 0.9);
    this.emit({
      type: 'launch',
      isFirstJump: this.successfulJumps === 0,
      ringIndex: ring.index,
      timing: this.lastLaunchTiming ?? undefined,
    });
  }

  public update(rawDt: number): void {
    if (this.paused) return;
    const dt = clamp(rawDt, 0, 0.05);
    if (this.phase === 'playing' && dt > 0 && !this.exploring) this.observer?.input(dt);
    this.elapsed += dt;

    if (this.startGuardTimer > 0) {
      this.startGuardTimer = Math.max(0, this.startGuardTimer - dt);
    }
    if (this.resumeGuardTimer > 0) {
      this.resumeGuardTimer = Math.max(0, this.resumeGuardTimer - dt);
    }

    this.updateShootingStars(dt);

    if (this.flashAlpha > 0) {
      this.flashAlpha = Math.max(0, this.flashAlpha - dt * 2.8);
    }
    if (this.grazeEdgeFlash > 0) {
      this.grazeEdgeFlash = Math.max(0, this.grazeEdgeFlash - dt / (BULLET_TIME_DURATION + 0.06));
    }
    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
    }

    // Dilate simulation delta during Bullet-Time Graze while keeping real-time timers exact
    const simDt = dt * this.timeScale;
    this.advanceBulletTime(dt);

    this.updateParticles(simDt);
    this.updateShockwaves(simDt);
    this.updateWarpBeams(simDt);
    this.updateFloatingTexts(simDt);

    // 3-second post-revive countdown freezes orb, rings, decay & hazards cleanly
    if (this.phase === 'playing' && this.reviveCountdown > 0) {
      const prevCeil = Math.ceil(this.reviveCountdown);
      this.reviveCountdown = Math.max(0, this.reviveCountdown - dt);
      const nextCeil = Math.ceil(this.reviveCountdown);
      if (this.reviveCountdown === 0) {
        this.resumeGuardTimer = Math.max(this.resumeGuardTimer, RESUME_INPUT_GUARD_SECONDS);
        this.emit({ type: 'stateChange', snapshot: this.getSnapshot() });
      } else if (nextCeil !== prevCeil) {
        this.emit({ type: 'stateChange', snapshot: this.getSnapshot() });
      }
      return;
    }

    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - dt);
      this.updateCameraZoom(dt);
      return;
    }

    if (this.phase === 'gameover') {
      this.gameOverTimer += dt;
      if (
        this.gameOverTimer >= GAMEOVER_LOCKOUT_SECONDS &&
        this.gameOverTimer - dt < GAMEOVER_LOCKOUT_SECONDS
      ) {
        this.emit({ type: 'stateChange', snapshot: this.getSnapshot() });
      }
      // The replay has no frames during the revive prompt or ad. Keep course physics frozen.
      return;
    } else if (this.phase === 'playing' && this.orb.alive) {
      this.runElapsed += dt;
    }

    this.updateRings(simDt);
    this.updateHazards(simDt);

    for (const shard of this.shards) {
      if (!shard.collected) {
        shard.pulsePhase += simDt * 4.5;
      }
    }
    for (const crystal of this.chronoCrystals) {
      if (!crystal.collected) {
        crystal.pulsePhase += simDt * 3.8;
      }
    }

    if (this.orb.alive) {
      if (this.orb.mode === 'orbit') {
        this.updateOrbitingOrb(simDt);
      } else {
        this.updateFlyingOrb(simDt);
      }
      this.recordTrail(simDt);
    } else {
      this.ageTrail(simDt);
    }

    this.updateCameraZoom(dt);

    const camLerp = 1 - Math.exp(-7.5 * dt);
    this.cameraY = lerp(this.cameraY, this.targetCameraY, camLerp);
  }

  private updateShootingStars(dt: number): void {
    for (let i = this.shootingStars.length - 1; i >= 0; i--) {
      const s = this.shootingStars[i];
      s.age += dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      if (s.age >= s.maxAge) {
        this.shootingStars.splice(i, 1);
      }
    }

    this.shootingStarCooldown -= dt;
    if (this.shootingStarCooldown <= 0 && this.shootingStars.length === 0) {
      // Spawn a rare, subtle shooting star near the upper/outer sky (away from center aiming zone)
      const fromLeft = this.baseRng() < 0.5;
      this.shootingStars.push({
        x: fromLeft ? 0.05 + this.baseRng() * 0.25 : 0.7 + this.baseRng() * 0.25,
        y: 0.06 + this.baseRng() * 0.28,
        vx: (fromLeft ? 1 : -1) * (0.42 + this.baseRng() * 0.22),
        vy: 0.16 + this.baseRng() * 0.14,
        length: 44 + this.baseRng() * 28,
        age: 0,
        maxAge: 0.55 + this.baseRng() * 0.28,
      });
      this.shootingStarCooldown = 7 + this.baseRng() * 9;
    }
  }

  private advanceBulletTime(dt: number): void {
    if (this.bulletTimeTimer <= 0) {
      this.timeScale = 1;
      return;
    }
    this.bulletTimeTimer = Math.max(0, this.bulletTimeTimer - dt);
    if (this.bulletTimeTimer <= 0) {
      this.timeScale = 1;
      return;
    }
    // Hold crisp 0.35x for the first ~45% of the window, then smoothstep cleanly back to 1.0x
    const remaining = this.bulletTimeTimer / BULLET_TIME_DURATION;
    if (remaining >= 0.55) {
      this.timeScale = BULLET_TIME_SCALE;
    } else {
      const t = clamp(1 - remaining / 0.55, 0, 1);
      const smooth = t * t * (3 - 2 * t);
      this.timeScale = lerp(BULLET_TIME_SCALE, 1, smooth);
    }
  }

  private updateCameraZoom(dt: number): void {
    const dilationStrength = clamp((1 - this.timeScale) / (1 - BULLET_TIME_SCALE), 0, 1);
    const targetZoom = 1 + (BULLET_TIME_ZOOM - 1) * dilationStrength;
    const zoomLerp = 1 - Math.exp(-26 * dt);
    this.cameraZoom = lerp(this.cameraZoom, targetZoom, zoomLerp);
    if (this.bulletTimeTimer <= 0 && Math.abs(this.cameraZoom - 1) < 0.0005) {
      this.cameraZoom = 1;
    }
  }

  private updateHazards(dt: number): void {
    for (const gate of this.laserGates) {
      if (gate.alive) {
        gate.phase = (gate.phase + dt) % gate.cyclePeriod;
      }
    }
    for (const well of this.gravityWells) {
      well.spinPhase += dt * 2.6;
    }
  }

  private updateRings(dt: number): void {
    for (const ring of this.rings) {
      if (!ring.captured && !(this.exploring&&this.flightStop>=4&&this.orb.mode==='flying')) {
        if (ring.driftAmp > 0 || ring.driftAmpY > 0) {
          ring.driftPhase += ring.driftSpeed * dt;
          ring.x = ring.baseX + Math.sin(ring.driftPhase) * ring.driftAmp;
          ring.y = ring.baseY + Math.cos(ring.driftPhase * 1.35) * ring.driftAmpY;
        }
        if (ring.pulseAmp > 0) {
          ring.pulsePhase += ring.pulseSpeed * dt;
          const wave=Math.sin(ring.pulsePhase);
          const portal=this.exploring&&this.flightStop===7&&ring.index%5===0;
          ring.radius = ring.baseRadius + (portal?1+wave:wave)*ring.pulseAmp;
          ring.captureRadius = ring.radius * BASE_CAPTURE_MULTIPLIER;
          ring.perfectRadius = ring.radius * 0.42;
        }
      } else if(ring.captured) {
        if (Math.abs(ring.radius - ring.baseRadius) > 0.05) {
          const ease = 1 - Math.exp(-10 * dt);
          ring.radius = lerp(ring.radius, ring.baseRadius, ease);
          ring.captureRadius = ring.radius * BASE_CAPTURE_MULTIPLIER;
          ring.perfectRadius = ring.radius * 0.42;
        }
      }
      for (const blocker of ring.blockers) {
        if (blocker.alive) {
          blocker.angle += blocker.angularSpeed * dt;
        }
      }
      if (ring.pulse > 0) {
        ring.pulse = Math.max(0, ring.pulse - dt * 2.5);
      }
    }
  }

  private updateOrbitingOrb(dt: number): void {
    const ring = this.getCurrentRing();
    const speedFactor = this.phase === 'title' ? 0.72 : 1;

    // Chrono Crystal slows orbital rotation by 30% (0.70x) without stacking with Bullet-Time Graze
    const chronoFactor =
      this.phase === 'playing' && this.chronoJumpsRemaining > 0 && this.bulletTimeTimer <= 0
        ? CHRONO_ORBIT_SPEED_MULT
        : 1;

    // Glitch ring telegraphed spin reversal during active play
    if (this.phase === 'playing' && ring.kind === 'glitch' && ring.flipInterval > 0) {
      ring.flipTimer -= dt;
      if (ring.flipTimer <= 0.45 && ring.flipTimer > 0 && !ring.flipWarned) {
        ring.flipWarned = true;
        this.emit({ type: 'glitchWarn' });
      }
      if (ring.flipTimer <= 0) {
        ring.direction = ring.direction === 1 ? -1 : 1;
        ring.flipTimer = ring.flipInterval;
        ring.flipWarned = false;
        ring.pulse = 0.85;
        this.spawnParticles(ring.x, ring.y, 12, GLITCH_RING_COLOR, 70, 180);
        this.floatingTexts.push({
          x: ring.x,
          y: ring.y - ring.radius - 14,
          vy: -42,
          text: 'FLIP!',
          color: GLITCH_RING_COLOR,
          scale: 0.9,
          age: 0,
          maxAge: 0.55,
        });
        this.emit({ type: 'glitchFlip' });
      }
    }

    if(this.exploring&&this.phase==='playing')this.orbitAge+=dt;
    this.orb.angle += this.orbitRate() * ring.angularSpeed * ring.direction * speedFactor * chronoFactor * dt;

    let displayRadius = ring.radius;
    if (this.orb.snapTimer < this.orb.snapDuration) {
      this.orb.snapTimer = Math.min(this.orb.snapDuration, this.orb.snapTimer + dt);
      const t = this.orb.snapTimer / this.orb.snapDuration;
      const eased = 1 - Math.pow(1 - t, 3);
      displayRadius = lerp(this.orb.snapFromRadius, ring.radius, eased);
    }

    const pos = getOrbitPosition(ring.x, ring.y, displayRadius, this.orb.angle);
    this.orb.x = pos.x;
    this.orb.y = pos.y;

    if (this.phase === 'playing' && Number.isFinite(ring.decayTotal)) {
      const decayRate = 1 / this.getActivePerks().decayMult;
      ring.decayRemaining -= dt * decayRate;
      if (ring.decayRemaining <= 1.25 && ring.decayRemaining > 0) {
        const tick = Math.ceil(ring.decayRemaining * 3);
        if (tick !== this.decayWarnTick) {
          this.decayWarnTick = tick;
          this.emit({ type: 'decayWarn' });
        }
      }
      if (ring.decayRemaining <= 0) {
        ring.decayRemaining = 0;
        this.crash('decay');
      }
    }
  }

  private awardGraze(obstacleId: number, x: number, y: number, label: string): void {
    if (this.orb.grazedIds.has(obstacleId)) return;
    this.orb.grazedIds.add(obstacleId);
    this.runGrazes += 1;
    this.shotHistory.push('graze');
    const base = 2 + this.getActivePerks().grazePointBonus;
    const bonus = this.feverActive ? base * 2 : base;
    this.addScore(bonus);

    // Bullet-Time Graze: smooth 0.35x slow-motion pulse + radial edge flash (never stacks with Chrono)
    this.bulletTimeTimer = BULLET_TIME_DURATION;
    this.timeScale = BULLET_TIME_SCALE;
    this.grazeEdgeFlash = 1;

    this.spawnParticles(x, y, 16, '#38f2ff', 95, 250);
    this.shockwaves.push({
      x,
      y,
      radius: 5,
      maxRadius: 52,
      color: '#38f2ff',
      lineWidth: 2.5,
      age: 0,
      maxAge: 0.32,
    });
    this.floatingTexts.push({
      x,
      y: y - 14,
      vy: -56,
      text: `${label} +${bonus}!`,
      color: '#38f2ff',
      scale: 0.96,
      age: 0,
      maxAge: 0.78,
    });
    this.emit({ type: 'graze', score: this.score, snapshot: this.getSnapshot() });
  }

  private updateFlyingOrb(dt: number): void {
    const perks = this.getActivePerks();
    const targetSpeed = LAUNCH_SPEED * perks.launchSpeedMult;
    const grazeMargin = GRAZE_MARGIN + perks.grazeMarginBonus;

    // Apply smooth Gravity Well deflection (Round 5+) while preserving arcade launch speed
    for (const well of this.gravityWells) {
      const dx = well.x - this.orb.x;
      const dy = well.y - this.orb.y;
      const d = Math.hypot(dx, dy);
      if (d > 1 && d < well.influenceRadius) {
        const falloff = Math.pow(1 - d / well.influenceRadius, 1.3);
        const accel = well.strength * falloff;
        this.orb.vx += (dx / d) * accel * dt;
        this.orb.vy += (dy / d) * accel * dt;
        const speed = Math.hypot(this.orb.vx, this.orb.vy);
        if (speed > 1e-4) {
          this.orb.vx = (this.orb.vx / speed) * targetSpeed;
          this.orb.vy = (this.orb.vy / speed) * targetSpeed;
        }
      }
    }

    const prevX = this.orb.x;
    const prevY = this.orb.y;
    const nextX = prevX + this.orb.vx * dt;
    const nextY = prevY + this.orb.vy * dt;

    // Track closest approach to immediate next ring for accurate ALMOST miss feedback
    const immediateNext = this.getNextRing();
    if (immediateNext) {
      const approach = closestPointOnSegment(
        prevX,
        prevY,
        nextX,
        nextY,
        immediateNext.x,
        immediateNext.y
      );
      if (approach.dist < this.orb.minFlightDistToNext) {
        this.orb.minFlightDistToNext = approach.dist;
      }
    }

    // 1. Energy Shards
    for (const shard of this.shards) {
      if (shard.collected) continue;
      const seg = closestPointOnSegment(prevX, prevY, nextX, nextY, shard.x, shard.y);
      if (seg.dist <= this.orb.radius + shard.radius + 5) {
        shard.collected = true;
        this.runShards += 1;
        this.runMidflightShards += 1;
        this.stats.shards += 1;
        this.stats.lifetimeShardsCollected += 1;
        if (this.persist) saveStats(this.stats);
        const bonus = (this.feverActive ? 6 : 3) + perks.shardWarpBonus;
        this.addScore(bonus);
        this.spawnParticles(shard.x, shard.y, 18, '#ffe156', 90, 260);
        this.shockwaves.push({
          x: shard.x,
          y: shard.y,
          radius: 6,
          maxRadius: 48,
          color: '#ffe156',
          lineWidth: 2.5,
          age: 0,
          maxAge: 0.34,
        });
        this.floatingTexts.push({
          x: shard.x,
          y: shard.y - 12,
          vy: -58,
          text: '+1 ◆',
          subtext: `+${bonus} PTS`,
          color: '#ffe156',
          scale: 1.08,
          age: 0,
          maxAge: 0.88,
        });
        this.emit({
          type: 'shard',
          score: this.score,
          shardAmount: 1,
          shardSource: 'midflight',
          snapshot: this.getSnapshot(),
        });
      }
    }

    // 1b. Chrono Crystals (Endless Round 2+ only — slows orbital rotation 30% for next 3 successful jumps)
    for (const crystal of this.chronoCrystals) {
      if (crystal.collected) continue;
      const seg = closestPointOnSegment(prevX, prevY, nextX, nextY, crystal.x, crystal.y);
      if (seg.dist <= this.orb.radius + crystal.radius + 6) {
        crystal.collected = true;
        this.chronoJumpsRemaining = CHRONO_DURATION_JUMPS;
        this.chronoPendingLand = true;
        this.chronoCollectedCount += 1;
        this.chronoTrackingActive = true;
        this.chronoJumpsSincePickup = 0;
        this.lastChronoSpawnRingIndex = Math.max(
          this.lastChronoSpawnRingIndex,
          crystal.ringIndex
        );
        this.spawnParticles(crystal.x, crystal.y, 20, CHRONO_COLOR, 75, 220);
        this.shockwaves.push({
          x: crystal.x,
          y: crystal.y,
          radius: 6,
          maxRadius: 54,
          color: CHRONO_COLOR,
          lineWidth: 2.5,
          age: 0,
          maxAge: 0.38,
        });
        this.floatingTexts.push({
          x: crystal.x,
          y: crystal.y - 14,
          vy: -54,
          text: 'CHRONO ❄',
          subtext: '3 SLOW ORBITS',
          color: CHRONO_COLOR,
          scale: 1.08,
          age: 0,
          maxAge: 0.95,
        });
        this.emit({
          type: 'chronoCollect',
          ringIndex: crystal.ringIndex,
          tier: this.tier,
          score: this.score,
          snapshot: this.getSnapshot(),
        });
      }
    }

    // 2. Gravity Well core collision + slingshot graze
    for (const well of this.gravityWells) {
      const seg = closestPointOnSegment(prevX, prevY, nextX, nextY, well.x, well.y);
      const hitDist = Math.max(4, this.orb.radius + well.coreRadius - 2 - perks.hazardForgiveness);
      if (seg.dist <= hitDist) {
        if (this.feverShield) {
          this.feverShield = false;
          this.triggerShake(0.18, 7);
          this.spawnParticles(seg.x, seg.y, 24, FEVER_COLOR, 110, 290);
          this.floatingTexts.push({
            x: seg.x,
            y: seg.y - 16,
            vy: -60,
            text: 'SHIELD SAVED!',
            color: FEVER_COLOR,
            scale: 1.08,
            age: 0,
            maxAge: 0.9,
          });
          this.emit({ type: 'shieldSave', snapshot: this.getSnapshot() });
        } else {
          this.orb.x = seg.x;
          this.orb.y = seg.y;
          this.crash('gravity');
          return;
        }
      } else if (seg.dist <= hitDist + grazeMargin + 6) {
        this.awardGraze(well.id, seg.x, seg.y, 'SLINGSHOT');
      }
    }

    // 3. Pulsing Laser Gates (Round 4+) + laser graze
    for (const gate of this.laserGates) {
      if (!gate.alive) continue;
      if (getLaserGateState(gate) !== 'active') continue;
      const d = segmentToHorizontalSegmentDistance(
        prevX,
        prevY,
        nextX,
        nextY,
        gate.x - gate.halfWidth,
        gate.x + gate.halfWidth,
        gate.y
      );
      const hitDist = Math.max(4, this.orb.radius + 3.5 - perks.hazardForgiveness);
      if (d <= hitDist) {
        if (this.feverShield) {
          gate.alive = false;
          this.feverShield = false;
          this.triggerShake(0.18, 7);
          this.spawnParticles(gate.x, gate.y, 28, FEVER_COLOR, 120, 320);
          this.shockwaves.push({
            x: nextX,
            y: gate.y,
            radius: 8,
            maxRadius: 72,
            color: FEVER_COLOR,
            lineWidth: 3.5,
            age: 0,
            maxAge: 0.4,
          });
          this.floatingTexts.push({
            x: nextX,
            y: gate.y - 16,
            vy: -60,
            text: 'SHIELD SAVED!',
            color: FEVER_COLOR,
            scale: 1.1,
            age: 0,
            maxAge: 0.92,
          });
          this.emit({ type: 'shieldSave', snapshot: this.getSnapshot() });
        } else {
          this.orb.x = nextX;
          this.orb.y = gate.y;
          this.crash('laser');
          return;
        }
      } else if (d <= hitDist + grazeMargin) {
        this.awardGraze(gate.id, nextX, gate.y, 'GRAZE');
      }
    }

    // 4. Crimson Satellite Blockers + blocker graze
    for (let i = this.currentRingIndex + 1; i < this.rings.length; i++) {
      const ring = this.rings[i];
      for (const blocker of ring.blockers) {
        if (!blocker.alive) continue;
        const bPos = getSatellitePosition(ring, blocker);
        const seg = closestPointOnSegment(prevX, prevY, nextX, nextY, bPos.x, bPos.y);
        const hitDist = Math.max(4, this.orb.radius + blocker.radius - 1.5 - perks.hazardForgiveness);
        if (seg.dist <= hitDist) {
          if (this.feverShield) {
            blocker.alive = false;
            this.feverShield = false;
            this.triggerShake(0.18, 7);
            this.spawnParticles(bPos.x, bPos.y, 26, FEVER_COLOR, 110, 310);
            this.shockwaves.push({
              x: bPos.x,
              y: bPos.y,
              radius: 8,
              maxRadius: 68,
              color: FEVER_COLOR,
              lineWidth: 3.5,
              age: 0,
              maxAge: 0.4,
            });
            this.floatingTexts.push({
              x: bPos.x,
              y: bPos.y - 16,
              vy: -62,
              text: 'SHIELD SAVED!',
              color: FEVER_COLOR,
              scale: 1.1,
              age: 0,
              maxAge: 0.95,
            });
            this.emit({ type: 'shieldSave', snapshot: this.getSnapshot() });
          } else {
            this.orb.x = seg.x;
            this.orb.y = seg.y;
            this.crash('blocker');
            return;
          }
        } else if (seg.dist <= hitDist + grazeMargin) {
          this.awardGraze(blocker.id, seg.x, seg.y, 'GRAZE');
        }
      }
    }

    // 5. Target Ring Capture
    const captureMult =
      (this.feverActive || this.feverShield ? FEVER_CAPTURE_MULTIPLIER : BASE_CAPTURE_MULTIPLIER) *
      perks.captureRadiusMult;

    for (let i = this.currentRingIndex + 1; i < this.rings.length; i++) {
      const ring = this.rings[i];
      const effectiveCapture = ring.radius * captureMult;
      const effectivePerfect = ring.perfectRadius * perks.perfectRadiusMult;
      const seg = closestPointOnSegment(prevX, prevY, nextX, nextY, ring.x, ring.y);

      if (seg.dist <= effectiveCapture) {
        if (this.orb.enteredRingId === null) {
          this.orb.enteredRingId = ring.id;
          this.orb.minDistToEnteredRing = seg.dist;
        } else if (this.orb.enteredRingId === ring.id) {
          this.orb.minDistToEnteredRing = Math.min(this.orb.minDistToEnteredRing, seg.dist);
        }

        const dotToNext = (nextX - ring.x) * this.orb.vx + (nextY - ring.y) * this.orb.vy;
        const passedClosest =
          seg.t < 0.999 || dotToNext >= 0 || seg.dist <= effectivePerfect * 0.45;

        if (passedClosest && this.orb.enteredRingId === ring.id) {
          const isPerfect = this.orb.minDistToEnteredRing <= effectivePerfect;
          this.completeSnap(i, isPerfect, seg.x, seg.y);
          return;
        }
      } else if (this.orb.enteredRingId === ring.id) {
        const isPerfect = this.orb.minDistToEnteredRing <= effectivePerfect;
        this.completeSnap(i, isPerfect, prevX, prevY);
        return;
      }
    }

    this.orb.x = nextX;
    this.orb.y = nextY;

    // 6. Out-of-bounds failure check (with accurate TOO EARLY / TOO LATE / ALMOST classification)
    const currentRing = this.getCurrentRing();
    const topRing = this.rings[this.rings.length - 1];
    if (
      Math.abs(this.orb.x) > OUT_OF_BOUNDS_X ||
      this.orb.y < topRing.y - 260 ||
      this.orb.y > currentRing.y + 270
    ) {
      const almostFromFlight =
        immediateNext !== null &&
        this.orb.minFlightDistToNext <= immediateNext.radius * captureMult * 1.28;
      this.wasAlmostMiss = this.lastLaunchAlmost || almostFromFlight;
      const missReason: FailReason =
        this.lastLaunchTiming === 'too_early'
          ? 'too_early'
          : this.lastLaunchTiming === 'too_late'
            ? 'too_late'
            : 'missed';
      this.crash(missReason);
    }
  }

  private completeSnap(targetIndex: number, isPerfect: boolean, snapX: number, snapY: number): void {
    const landedRing = this.rings[targetIndex];
    const wasTurbo = landedRing.kind === 'turbo';
    const triggerWarp = landedRing.kind === 'warp' && isPerfect;

    // Ensure enough rings exist ahead before handling Warp hyperspace skip
    while (this.rings.length - 1 - targetIndex < 4) {
      this.spawnNextRing();
    }

    const finalIndex = triggerWarp ? targetIndex + 1 : targetIndex;
    const skipped = finalIndex - this.currentRingIndex - 1;
    const ring = this.rings[finalIndex];

    // Mark landed & warped rings cleanly captured
    for (let k = targetIndex; k <= finalIndex; k++) {
      const r = this.rings[k];
      r.captured = true;
      r.pulse = 1;
      r.decayRemaining = r.decayTotal;
      r.baseX = r.x;
      r.baseY = r.y;
      r.driftAmp = 0;
      r.driftAmpY = 0;
      r.pulseAmp = 0;
      for (const blocker of r.blockers) {
        if (blocker.alive) {
          const bPos = getSatellitePosition(r, blocker);
          this.spawnParticles(bPos.x, bPos.y, 10, this.palette.danger, 50, 160);
          blocker.alive = false;
        }
      }
    }

    const wasFirstJump = this.successfulJumps === 0;
    this.successfulJumps += 1;
    if (this.expedition && this.mode === 'endless') {
      this.flightTrace.push({x:ring.x,y:ring.y,perfect:isPerfect});
      if(this.flightTrace.length>24)this.flightTrace.shift();
      this.stats.expeditionJumps += 1;
      if (this.persist) saveStats(this.stats);
    }
    if (!this.stats.onboardingCompleted) {
      this.stats.onboardingCompleted = true;
      if (this.persist) saveStats(this.stats);
    }

    // Advance Chrono Crystal countdown (active for the next 3 successful jumps after collection)
    if (this.chronoPendingLand) {
      this.chronoPendingLand = false;
    } else if (this.chronoJumpsRemaining > 0) {
      this.chronoJumpsRemaining = Math.max(0, this.chronoJumpsRemaining - 1);
      if (this.chronoTrackingActive) {
        this.chronoJumpsSincePickup += 1;
        if (this.chronoJumpsSincePickup >= CHRONO_DURATION_JUMPS) {
          this.chronoTrackingActive = false;
          this.emit({
            type: 'chronoSurvivedThree',
            tier: this.tier,
            score: this.score,
          });
        }
      }
    }

    this.currentRingIndex = finalIndex;
    this.orbitAge=0;
    this.targetCameraY = ring.y;

    // Re-center any upcoming uncollected Chrono Crystal onto the exact live reachable tangent chord from captured ring
    if (this.mode === 'endless') {
      const upcomingRing = this.rings[finalIndex + 1];
      if (upcomingRing) {
        const upcomingCrystal = this.chronoCrystals.find(
          (c) => !c.collected && c.ringIndex === upcomingRing.index
        );
        if (upcomingCrystal) {
          const nearbyShard = this.shards.some(
            (s) => !s.collected && Math.abs(s.y - upcomingCrystal.y) < 42
          );
          const aligned = createChronoCrystalBetween(
            ring,
            upcomingRing,
            upcomingCrystal.id,
            this.pickupRng,
            nearbyShard ? 0.58 : 0.48
          );
          if (aligned) {
            upcomingCrystal.x = aligned.x;
            upcomingCrystal.y = aligned.y;
          }
        }
      }
    }

    // Record ascent timeline keyframe & compute live pace delta vs Best Ghost
    this.runGhostTimeline.push({
      ringIndex: ring.index,
      x: Math.round(ring.x * 10) / 10,
      y: Math.round(ring.y * 10) / 10,
      t: Math.round(this.runElapsed * 1000) / 1000,
    });
    this.paceDelta = this.computePaceDelta(ring.index, this.runElapsed);

    const finalSnapX = triggerWarp ? ring.x : snapX;
    const finalSnapY = triggerWarp ? ring.y : snapY;
    const dx = finalSnapX - ring.x;
    const dy = finalSnapY - ring.y;
    const distFromCenter = Math.hypot(dx, dy);
    const entryAngle =
      distFromCenter > 2 ? Math.atan2(dy, dx) : Math.atan2(this.orb.vy, this.orb.vx);

    this.orb.mode = 'orbit';
    this.orb.ringId = ring.id;
    this.orb.x = finalSnapX;
    this.orb.y = finalSnapY;
    this.orb.angle = entryAngle;
    this.orb.vx = 0;
    this.orb.vy = 0;
    this.orb.snapFromRadius = clamp(distFromCenter, 4, ring.captureRadius);
    this.orb.snapTimer = 0;
    this.orb.snapDuration = SNAP_EASE_DURATION;
    this.orb.enteredRingId = null;
    this.orb.minDistToEnteredRing = Number.POSITIVE_INFINITY;
    this.orb.minFlightDistToNext = Number.POSITIVE_INFINITY;
    this.decayWarnTick = -1;

    // Clear stale ribbon trail on Warp skip & fire a crisp hyperspace beam flash
    if (triggerWarp) {
      this.orb.trail = [];
      this.warpBeams.push({
        x1: landedRing.x,
        y1: landedRing.y,
        x2: ring.x,
        y2: ring.y,
        color: WARP_RING_COLOR,
        age: 0,
        maxAge: 0.42,
      });
    }

    const perks = this.getActivePerks();
    const wasFever = this.feverActive;
    // Count physical perfect landings, not turbo streak credits. No overlapping charges.
    const boosted=this.exploring && this.novaLeft>0;
    let ignition=false;
    if(boosted)this.novaLeft--;
    else if(this.exploring){
      this.novaCharge=isPerfect?this.novaCharge+1:0;
      if(this.novaCharge===5){
        this.novaCharge=0;
        this.novaLeft=3;
        ignition=true;
      }
    }
    const finale=boosted && !this.novaLeft;
    if(ignition||finale){
      this.shockwaves.push({x:ring.x,y:ring.y,radius:ring.radius*.3,maxRadius:ring.radius*(ignition?3:2),
        color:ignition?'#ff963c':'#fff4b1',lineWidth:3,age:0,maxAge:.58});
      this.spawnParticles(ring.x,ring.y,ignition?18:10,'#fff2b0',75,210);
    }
    let gained: number;

    // Record compact per-shot outcome for the Game Over strip & Wordle-style share card
    this.shotHistory.push(triggerWarp || wasTurbo ? 'turbo' : isPerfect ? 'perfect' : 'snap');

    if (isPerfect) {
      this.runPerfects += 1;
      this.streak += wasTurbo ? 2 : 1;
      this.maxRunStreak = Math.max(this.maxRunStreak, this.streak);
      if (this.mode !== 'challenge') {
        this.stats.totalPerfects += 1;
        if (this.streak > this.stats.bestStreak) {
          this.stats.bestStreak = this.streak;
        }
      }

      if (this.streak >= perks.feverThreshold) {
        this.feverActive = true;
        this.feverShield = true;
      }

      const comboMult = Math.min(this.streak, MAX_COMBO_MULTIPLIER);
      gained = (this.feverActive ? 2 : 1) + Math.min(comboMult, 3);
      if (wasTurbo) gained *= 2;
      if (triggerWarp) gained += 5 + perks.shardWarpBonus;
      else if (skipped > 0) gained += skipped * 4;

      if(boosted)gained*=2;
      this.addScore(gained);
      this.hitStopTimer = HITSTOP_PERFECT_SECONDS;
      this.triggerShake(0.15, triggerWarp ? 8 : this.feverActive ? 6.5 : 4.5);

      const burstColor = this.exploring ? (ignition||boosted ? "#fff6be" : "#ffd263") : triggerWarp
        ? WARP_RING_COLOR
        : wasTurbo
          ? TURBO_RING_COLOR
          : this.feverActive
            ? FEVER_COLOR
            : this.palette.accent;

      this.spawnParticles(ring.x, ring.y, triggerWarp ? 40 : this.feverActive ? 34 : 24, burstColor, 100, 340);
      this.shockwaves.push({
        x: ring.x,
        y: ring.y,
        radius: 6,
        maxRadius: ring.radius * (triggerWarp ? 2.9 : this.feverActive ? 2.5 : 2.1),
        color: burstColor,
        lineWidth: triggerWarp ? 4.5 : this.feverActive ? 4 : 3,
        age: 0,
        maxAge: 0.48,
      });

      const label = ignition?'SUPERNOVA!':finale?'NOVA FINALE':boosted?'2× PERFECT':this.exploring&&this.novaCharge===4?'ONE MORE!':triggerWarp
        ? 'WARP SKIP!'
        : wasTurbo
          ? 'TURBO PERFECT!'
          : skipped > 0
            ? 'HYPER SKIP!'
            : this.feverActive
              ? `FEVER ×${this.streak}`
              : 'PERFECT!';

      this.floatingTexts.push({
        x: ring.x,
        y: ring.y - ring.radius - 12,
        vy: -64,
        text: label,
        subtext: `+${gained}`,
        color: burstColor,
        scale: triggerWarp || this.feverActive ? 1.25 : 1.12,
        age: 0,
        maxAge: 0.98,
      });

      if (triggerWarp) {
        this.flashAlpha = 0.25;
        this.flashColor = WARP_RING_COLOR;
        this.emit({ type: 'warp', streak: this.streak, score: this.score, isFirstJump: wasFirstJump });
      } else if (!wasFever && this.feverActive) {
        this.flashAlpha = 0.24;
        this.flashColor = FEVER_COLOR;
        this.emit({ type: 'feverStart', streak: this.streak, score: this.score, isFirstJump: wasFirstJump });
      } else {
        this.emit({ type: 'perfect', streak: this.streak, score: this.score, isFirstJump: wasFirstJump });
      }
    } else {
      this.streak = 0;
      this.feverActive = false;
      // End Fever shield when breaking Fever, while preserving Prism's starting shield until used
      if (wasFever) {
        this.feverShield = false;
      }
      gained = (wasTurbo ? 2 : 1) + skipped * 3;
      if(boosted)gained*=2;
      this.addScore(gained);

      const snapColor = boosted ? "#ffcf63" : wasTurbo ? TURBO_RING_COLOR : this.palette.primary;
      this.spawnParticles(snapX, snapY, 14, snapColor, 60, 190);
      this.shockwaves.push({
        x: ring.x,
        y: ring.y,
        radius: ring.radius * 0.75,
        maxRadius: ring.radius * 1.55,
        color: snapColor,
        lineWidth: 2,
        age: 0,
        maxAge: 0.34,
      });
      this.floatingTexts.push({
        x: ring.x,
        y: ring.y - ring.radius - 10,
        vy: -48,
        text: boosted ? (finale?"NOVA FINALE +":"2× SNAP +")+gained : wasTurbo ? `TURBO +${gained}` : skipped > 0 ? `SKIP +${gained}` : `+${gained}`,
        color: snapColor,
        scale: 0.95,
        age: 0,
        maxAge: 0.72,
      });
      this.emit({ type: 'snap', score: this.score, isFirstJump: wasFirstJump });
    }

    while (this.rings.length - 1 - this.currentRingIndex < 4) {
      this.spawnNextRing();
    }

    this.pruneHistory();
    this.emit({ type: 'stateChange', snapshot: this.getSnapshot() });
  }

  private addScore(points: number): void {
    const prevTier = this.tier;
    this.score += points;
    this.tier = getTierForScore(this.score);
    this.palette = getPaletteForScore(this.score);

    // Every 10 points: award +1 bonus shard & round celebration; only Daily/Challenge apply score-based ring upgrades
    if (this.tier > prevTier) {
      this.runShards += 1;
      this.stats.shards += 1;
      this.stats.lifetimeShardsCollected += 1;
      if (this.persist) saveStats(this.stats);
      if (!this.usesEndlessCourseCurve()) {
        for (let i = this.currentRingIndex + 1; i < this.rings.length; i++) {
          const forceSpecial = this.tier === 2 && i === this.currentRingIndex + 1;
          upgradeRingForScore(this.rings[i], this.score, this.rng, forceSpecial);
        }

        const currUpgrade = this.getCurrentRing();
        const nextUpgrade = this.getNextRing();
        if (currUpgrade && nextUpgrade) {
          if (this.tier === 3) {
            // Immediately place a Pulsing Laser Gate in 'open' phase so players are never trapped by decay
            this.laserGates.push(
              createLaserGateBetween(currUpgrade, nextUpgrade, nextUpgrade.id * 1000 + 35, this.tier, this.rng, true)
            );
          } else if (this.tier === 4) {
            // Immediately place a Gravity Well in Round 5 so the player feels curved shots right away!
            this.gravityWells.push(
              createGravityWellBetween(currUpgrade, nextUpgrade, nextUpgrade.id * 1000 + 55, this.tier, this.rng)
            );
          }
        }
      }

      const curr = this.getCurrentRing();

      const tierLabel = getTierLabel(this.tier);
      this.flashAlpha = Math.max(this.flashAlpha, 0.2);
      this.flashColor = this.palette.primary;
      this.shockwaves.push({
        x: curr.x,
        y: curr.y,
        radius: 14,
        maxRadius: 210,
        color: this.palette.primary,
        lineWidth: 3.5,
        age: 0,
        maxAge: 0.62,
      });
      this.floatingTexts.push({
        x: curr.x,
        y: curr.y - curr.radius - 68,
        vy: -46,
        text: `ROUND ${this.tier + 1}`,
        subtext: tierLabel,
        color: this.palette.primary,
        scale: 1.22,
        age: 0,
        maxAge: 1.4,
      });
      this.emit({
        type: 'tierUp',
        tier: this.tier,
        tierLabel,
        score: this.score,
        shardAmount: 1,
        shardSource: 'round_up',
      });
    }

    // Track highest unrevived Round reached (for Round 10 Dark Matter trail unlock)
    if (this.revivesUsedThisRun === 0 && this.tier + 1 > this.stats.highestRoundReached) {
      this.stats.highestRoundReached = this.tier + 1;
    }

    // Challenge mode & revived runs are strictly isolated from Classic Endless/Daily rankings & ghost records
    if(this.exploring){
      if(this.score>this.stats.expeditionBest){
        this.stats.expeditionBest=this.score;
        this.isNewBest=true;
        if(this.persist)saveStats(this.stats);
      }
      return;
    }
    if (this.mode === 'challenge' || this.revivesUsedThisRun > 0) {
      return;
    }

    // Check Personal-Best thresholds cleanly (priority: New Best > 1 Away > 5 Away; never fire duplicates when skipped!)
    const activeBest = this.getActiveBestScore();
    if (this.score > activeBest) {
      if (this.mode === 'daily') {
        this.stats.dailyBestScore = this.score;
        this.stats.dailyBestGhost = this.runGhostTimeline.map((pt) => ({ ...pt }));
      } else {
        this.stats.bestScore = this.score;
        this.stats.bestGhost = this.runGhostTimeline.map((pt) => ({ ...pt }));
      }
      this.isNewBest = true;
      if (this.persist) saveStats(this.stats);

      if (!this.pbCueNewBestFired && this.runStartBestScore > 0) {
        this.pbCueNewBestFired = true;
        this.pbCueOneFired = true;
        this.pbCueFiveFired = true;
        const ring = this.getCurrentRing();
        this.flashAlpha = 0.22;
        this.flashColor = '#ffe156';
        this.shockwaves.push({
          x: ring.x,
          y: ring.y,
          radius: 12,
          maxRadius: 190,
          color: '#ffe156',
          lineWidth: 3.5,
          age: 0,
          maxAge: 0.65,
        });
        this.floatingTexts.push({
          x: ring.x,
          y: ring.y - ring.radius - 44,
          vy: -54,
          text: this.mode === 'daily' ? '★ DAILY BEST ★' : '★ NEW BEST ★',
          color: '#ffe156',
          scale: 1.25,
          age: 0,
          maxAge: 1.25,
        });
        this.emit({ type: 'newBest', score: this.score });
      }
      return;
    }

    if (this.runStartBestScore > 0) {
      const remaining = this.runStartBestScore - this.score;
      if (remaining === 1 && !this.pbCueOneFired) {
        this.pbCueOneFired = true;
        this.pbCueFiveFired = true;
        const ring = this.getCurrentRing();
        this.floatingTexts.push({
          x: ring.x,
          y: ring.y - ring.radius - 42,
          vy: -44,
          text: '1 TO BEST!',
          color: '#ffe156',
          scale: 1.05,
          age: 0,
          maxAge: 0.95,
        });
        this.emit({ type: 'pbClose1', score: this.score, pbRemaining: 1 });
      } else if (remaining >= 2 && remaining <= 5 && !this.pbCueFiveFired) {
        this.pbCueFiveFired = true;
        const ring = this.getCurrentRing();
        this.floatingTexts.push({
          x: ring.x,
          y: ring.y - ring.radius - 42,
          vy: -42,
          text: `${remaining} TO BEST`,
          color: '#ffe156',
          scale: 0.96,
          age: 0,
          maxAge: 0.9,
        });
        this.emit({ type: 'pbClose5', score: this.score, pbRemaining: remaining });
      }
    }
  }

  private pruneHistory(): void {
    const keepBehind = 2;
    if (this.currentRingIndex > keepBehind + 2) {
      const removeCount = this.currentRingIndex - keepBehind;
      this.rings.splice(0, removeCount);
      this.currentRingIndex -= removeCount;
    }
    const maxY = this.getCurrentRing().y + 380;
    this.shards = this.shards.filter((s) => !s.collected && s.y < maxY);
    this.chronoCrystals = this.chronoCrystals.filter((c) => !c.collected && c.y < maxY);
    this.laserGates = this.laserGates.filter((g) => g.alive && g.y < maxY);
    this.gravityWells = this.gravityWells.filter((w) => w.y < maxY);
  }

  private triggerFreeRecovery(reason: FailReason): void {
    this.freeRecoveryAvailable = false;
    this.novaCharge=this.novaLeft=0;
    this.freeRecoveryUsedThisRun = true;
    this.stats.firstRunRecoveryUsed = true;
    if (this.persist) saveStats(this.stats);

    const ring = this.getCurrentRing();
    const next = this.getNextRing();
    ring.decayRemaining = ring.decayTotal;
    this.decayWarnTick = -1;
    this.bulletTimeTimer = 0;
    this.timeScale = 1;
    this.grazeEdgeFlash = 0;

    // Reposition orb smoothly ~0.5s ahead of the optimal green launch angle
    let safeAngle = -Math.PI * 0.6;
    if (next) {
      const perfectAngle = computePerfectLaunchAngle(
        ring.x,
        ring.y,
        ring.radius,
        ring.direction,
        next.x,
        next.y
      );
      if (perfectAngle !== null) {
        safeAngle = perfectAngle - ring.direction * 1.25;
      }
    }

    const pos = getOrbitPosition(ring.x, ring.y, ring.radius, safeAngle);
    this.orb.mode = 'orbit';
    this.orb.alive = true;
    this.orb.x = pos.x;
    this.orb.y = pos.y;
    this.orb.vx = 0;
    this.orb.vy = 0;
    this.orb.angle = safeAngle;
    this.orb.ringId = ring.id;
    this.orb.snapFromRadius = ring.radius * 1.2;
    this.orb.snapTimer = 0;
    this.orb.snapDuration = SNAP_EASE_DURATION;
    this.orb.enteredRingId = null;
    this.orb.minDistToEnteredRing = Number.POSITIVE_INFINITY;
    this.orb.minFlightDistToNext = Number.POSITIVE_INFINITY;
    this.orb.trail = [];

    this.flashAlpha = 0.24;
    this.flashColor = AIM_GREEN_COLOR;
    this.triggerShake(0.16, 5);
    this.spawnParticles(ring.x, ring.y, 24, AIM_GREEN_COLOR, 70, 220);
    this.shockwaves.push({
      x: ring.x,
      y: ring.y,
      radius: 10,
      maxRadius: ring.radius * 2.4,
      color: AIM_GREEN_COLOR,
      lineWidth: 3.5,
      age: 0,
      maxAge: 0.48,
    });

    const headline =
      this.wasAlmostMiss && reason === 'too_early'
        ? 'ALMOST! TOO EARLY'
        : this.wasAlmostMiss && reason === 'too_late'
          ? 'ALMOST! TOO LATE'
          : reason === 'too_early'
            ? 'TOO EARLY!'
            : reason === 'too_late'
              ? 'TOO LATE!'
              : this.wasAlmostMiss
                ? 'ALMOST!'
                : 'FREE RECOVERY!';
    this.wasAlmostMiss = false;
    this.floatingTexts.push({
      x: ring.x,
      y: ring.y - ring.radius - 28,
      vy: -36,
      text: headline,
      subtext: 'FREE SAVE • TAP IN GREEN',
      color: AIM_GREEN_COLOR,
      scale: 1.08,
      age: 0,
      maxAge: 1.35,
    });

    this.emit({ type: 'freeRecovery', failReason: reason, snapshot: this.getSnapshot() });
    this.emit({ type: 'stateChange', snapshot: this.getSnapshot() });
  }

  private crash(reason: FailReason): void {
    if (!this.orb.alive || this.phase === 'gameover') return;

    // One free recovery during the player's very first Endless game (preserved)
    if (this.freeRecoveryAvailable && !this.freeRecoveryUsedThisRun) {
      this.triggerFreeRecovery(reason);
      return;
    }

    // Track Chrono Crystal post-pickup death before clearing state
    if (this.chronoTrackingActive) {
      const jumpsAfter = this.chronoJumpsSincePickup;
      this.chronoTrackingActive = false;
      this.emit({
        type: 'chronoDeathAfter',
        failReason: reason,
        tier: this.tier,
        score: this.score,
        jumpsAfterPickup: jumpsAfter,
      });
    }

    this.orb.alive = false;
    this.phase = 'gameover';
    this.paused = false;
    this.failReason = reason;
    this.shotHistory.push('crash');
    this.gameOverTimer = 0;
    this.hitStopTimer = HITSTOP_CRASH_SECONDS;
    this.bulletTimeTimer = 0;
    this.timeScale = 1;
    this.grazeEdgeFlash = 0;
    this.novaCharge=this.novaLeft=0;
    this.feverActive = false;
    this.feverShield = false;
    this.streak = 0;
    this.chronoJumpsRemaining = 0;
    this.chronoPendingLand = false;
    this.chronoCrystals = [];

    // Only consume the one-time Endless free recovery flag when finishing an Endless run
    if (this.mode === 'endless' && this.enableFirstRunRecovery && !this.stats.firstRunRecoveryUsed) {
      this.stats.firstRunRecoveryUsed = true;
    }

    this.triggerShake(0.32, 11);
    this.flashAlpha = 0.34;
    this.flashColor = reason === 'gravity' ? GRAVITY_WELL_COLOR : this.palette.danger;

    const crashX = clamp(this.orb.x, -OUT_OF_BOUNDS_X + 20, OUT_OF_BOUNDS_X - 20);
    const crashY = this.orb.y;
    const burstColor = reason === 'gravity' ? GRAVITY_WELL_COLOR : this.palette.danger;
    this.spawnParticles(crashX, crashY, 40, burstColor, 90, 360);
    this.spawnParticles(crashX, crashY, 16, '#ffffff', 60, 220);
    this.shockwaves.push({
      x: crashX,
      y: crashY,
      radius: 6,
      maxRadius: 115,
      color: burstColor,
      lineWidth: 4,
      age: 0,
      maxAge: 0.45,
    });

    if (reason === 'too_early' || reason === 'too_late' || (reason === 'missed' && this.wasAlmostMiss)) {
      const curr = this.getCurrentRing();
      const label =
        this.wasAlmostMiss && reason === 'too_early'
          ? 'ALMOST! TOO EARLY'
          : this.wasAlmostMiss && reason === 'too_late'
            ? 'ALMOST! TOO LATE'
            : reason === 'too_early'
              ? 'TOO EARLY!'
              : reason === 'too_late'
                ? 'TOO LATE!'
                : 'ALMOST!';
      this.floatingTexts.push({
        x: curr.x,
        y: curr.y - curr.radius - 22,
        vy: -32,
        text: label,
        color: '#ffb830',
        scale: 1.15,
        age: 0,
        maxAge: 0.95,
      });
    }

    // Decrement active orb/trail trials or rentals STRICTLY ONCE per run (never again after revives!)
    if (!this.trialConsumedThisRun) {
      this.consumeActiveTrialsOnce();
      this.trialConsumedThisRun = true;
    }

    // Record into persistent local Top 3:
    // - First failure (revivesUsedThisRun === 0): lock & save Classic score ONCE (never overwritten by revives)
    // - Post-revive failure (revivesUsedThisRun > 0): save ONLY into separate Revived Endless Top 3 (deduplicated by runToken)
    const today = this.todayFn();
    const effectiveOrb = getEffectiveOrbId(this.stats);
    const snapNickname = sanitizeGuestNickname(this.stats.guestNickname);

    if (this.exploring) this.stats.expeditionBest=Math.max(this.score,this.stats.expeditionBest);
    if (!this.exploring && this.mode !== 'challenge' && this.score > 0) {
      if (this.revivesUsedThisRun === 0) {
        if (!this.classicRecordedThisRun) {
          this.classicRecordedThisRun = true;
          this.classicRunScore = this.score;
          const entry: LeaderboardEntry = {
            score: this.score,
            date: this.mode === 'daily' ? this.stats.dailyDate : today,
            orb: effectiveOrb,
            round: this.tier + 1,
            bestStreak: this.maxRunStreak,
            nickname: snapNickname ? snapNickname : null,
          };
          if (this.mode === 'daily') {
            if (this.score > this.stats.dailyBestScore) {
              this.stats.dailyBestScore = this.score;
              if (this.runGhostTimeline.length >= 2 && this.getAssistReasons().length === 0) {
                this.stats.dailyBestGhost = this.runGhostTimeline.map((pt) => ({ ...pt }));
              }
            }
            const curList = this.stats.dailyTopByDate[this.stats.dailyDate] ?? [];
            const res = insertLeaderboardEntry(curList, entry);
            this.stats.dailyTopByDate[this.stats.dailyDate] = res.entries;
            this.stats.dailyTopByDate = pruneDailyTopMap(this.stats.dailyTopByDate);
            this.runRank = res.rank;
          } else {
            if (this.score > this.stats.bestScore) {
              this.stats.bestScore = this.score;
              if (this.runGhostTimeline.length >= 2 && this.getAssistReasons().length === 0) {
                this.stats.bestGhost = this.runGhostTimeline.map((pt) => ({ ...pt }));
              }
            }
            const res = insertLeaderboardEntry(this.stats.topEndless, entry);
            this.stats.topEndless = res.entries;
            this.runRank = res.rank;
          }
        }
      } else if (this.mode === 'endless') {
        const revivedEntry: LeaderboardEntry = {
          score: this.score,
          date: today,
          orb: effectiveOrb,
          round: this.tier + 1,
          bestStreak: this.maxRunStreak,
          nickname: snapNickname ? snapNickname : null,
          revivesUsed: this.revivesUsedThisRun,
          classicScore: this.classicRunScore ?? 0,
          runToken: this.currentRunToken,
        };
        const res = insertLeaderboardEntry(this.stats.topRevivedEndless, revivedEntry);
        this.stats.topRevivedEndless = res.entries;
        this.revivedRunRank = res.rank;
      }
    }

    // Apply delta-only persistent XP, Daily Missions & Achievements (ZERO duplicate XP or mission credit across revives!)
    const isRevivedCrash = this.revivesUsedThisRun > 0;
    const deltaJumps = Math.max(0, this.successfulJumps - this.appliedProgJumps);
    const deltaPerfects = Math.max(0, this.runPerfects - this.appliedProgPerfects);
    const deltaGrazes = Math.max(0, this.runGrazes - this.appliedProgGrazes);
    const deltaShards = Math.max(0, this.runMidflightShards - this.appliedProgShards);
    const deltaScore = Math.max(0, this.score - this.appliedProgScore);
    const currentRound = this.tier + 1;

    const prog = applyRunProgression(
      this.stats,
      {
        mode: this.mode,
        score: deltaScore,
        round: currentRound,
        successfulJumps: deltaJumps,
        runPerfects: deltaPerfects,
        maxRunStreak: this.maxRunStreak,
        runGrazes: deltaGrazes,
        runMidflightShards: deltaShards,
        countRunMission: !isRevivedCrash,
        priorRoundRewarded: this.appliedProgRound,
      },
      today
    );
    this.appliedProgJumps = this.successfulJumps;
    this.appliedProgPerfects = this.runPerfects;
    this.appliedProgGrazes = this.runGrazes;
    this.appliedProgShards = this.runMidflightShards;
    this.appliedProgScore = this.score;
    this.appliedProgRound = Math.max(this.appliedProgRound, currentRound);

    this.lastRunProgression = {
      runBaseXp: prog.runBaseXp,
      missionXp: prog.missionXp,
      achievementXp: prog.achievementXp,
      totalXpGained: prog.totalXpGained,
      levelBefore: prog.levelBefore,
      levelAfter: prog.levelAfter,
      leveledUp: prog.leveledUp,
      newlyUnlockedAuras: prog.newlyUnlockedAuras,
      completedMissionTitles: prog.completedMissions.map((m) => m.title),
      unlockedAchievementNames: prog.unlockedAchievements.map((a) => a.name),
    };

    if (!this.exploring && this.isNewBest && this.mode !== 'challenge' && this.revivesUsedThisRun === 0) {
      if (this.mode === 'daily') {
        this.stats.dailyBestGhost = this.runGhostTimeline.map((pt) => ({ ...pt }));
      } else {
        this.stats.bestGhost = this.runGhostTimeline.map((pt) => ({ ...pt }));
      }
    }
    if (this.persist) saveStats(this.stats);

    const endSnapshot = this.getSnapshot();
    if (
      prog.totalXpGained > 0 ||
      prog.completedMissions.length > 0 ||
      prog.unlockedAchievements.length > 0
    ) {
      this.emit({
        type: 'progressionUpdated',
        progression: this.lastRunProgression,
        completedMissionIds: prog.completedMissions.map((m) => m.id),
        unlockedAchievementIds: prog.unlockedAchievements.map((a) => a.id),
        snapshot: endSnapshot,
      });
    }
    this.emit({ type: 'crash', score: this.score, failReason: reason, snapshot: endSnapshot });
    this.emit({ type: 'stateChange', snapshot: endSnapshot });
  }

  /** Interpolates the persisted Best-Run Ghost position at the current run elapsed time */
  public getGhostState(): GhostState | null {
    const timeline = this.activeGhostTimeline;
    if (timeline.length < 2 || this.phase === 'title') return null;

    const t = this.runElapsed;
    const first = timeline[0];
    if (t <= first.t) {
      return { x: first.x, y: first.y, ringIndex: first.ringIndex, finished: false };
    }

    const last = timeline[timeline.length - 1];
    if (t >= last.t) {
      return { x: last.x, y: last.y, ringIndex: last.ringIndex, finished: true };
    }

    for (let i = 0; i < timeline.length - 1; i++) {
      const a = timeline[i];
      const b = timeline[i + 1];
      if (t >= a.t && t <= b.t) {
        const span = Math.max(1e-4, b.t - a.t);
        const u = clamp((t - a.t) / span, 0, 1);
        const smooth = u * u * (3 - 2 * u);
        return {
          x: lerp(a.x, b.x, smooth),
          y: lerp(a.y, b.y, smooth),
          ringIndex: u < 0.5 ? a.ringIndex : b.ringIndex,
          finished: false,
        };
      }
    }

    return { x: last.x, y: last.y, ringIndex: last.ringIndex, finished: true };
  }

  /** Computes signed pace split (+ahead / -behind in seconds) vs Best-Run Ghost at ringIndex */
  private computePaceDelta(ringIndex: number, elapsed: number): number | null {
    const timeline = this.activeGhostTimeline;
    if (timeline.length < 2 || ringIndex <= 0) return null;

    const last = timeline[timeline.length - 1];
    if (ringIndex > last.ringIndex) {
      const avgPerRing = Math.max(0.4, last.t / Math.max(1, last.ringIndex));
      const projectedGhostTime = last.t + (ringIndex - last.ringIndex) * avgPerRing;
      return Math.max(0.1, projectedGhostTime - elapsed);
    }

    for (let i = 0; i < timeline.length; i++) {
      const curr = timeline[i];
      if (curr.ringIndex === ringIndex) {
        return curr.t - elapsed;
      }
      if (curr.ringIndex > ringIndex && i > 0) {
        const prev = timeline[i - 1];
        const frac = (ringIndex - prev.ringIndex) / Math.max(1, curr.ringIndex - prev.ringIndex);
        const ghostTime = lerp(prev.t, curr.t, frac);
        return ghostTime - elapsed;
      }
    }

    return null;
  }

  private triggerShake(duration: number, magnitude: number): void {
    this.shakeTime = Math.max(this.shakeTime, duration);
    this.shakeMagnitude = Math.max(this.shakeMagnitude, magnitude);
  }

  private recordTrail(dt: number): void {
    this.ageTrail(dt);
    this.orb.trail.push({
      x: this.orb.x,
      y: this.orb.y,
      age: 0,
      maxAge: this.orb.mode === 'flying' ? 0.25 : 0.16,
      fever: this.feverActive,
      hue: (this.elapsed * 180) % 360,
    });
    if (this.orb.trail.length > 30) {
      this.orb.trail.shift();
    }
  }

  private ageTrail(dt: number): void {
    for (let i = this.orb.trail.length - 1; i >= 0; i--) {
      const pt = this.orb.trail[i];
      pt.age += dt;
      if (pt.age >= pt.maxAge) {
        this.orb.trail.splice(i, 1);
      }
    }
  }

  private spawnParticles(
    x: number,
    y: number,
    count: number,
    color: string,
    minSpeed: number,
    maxSpeed: number,
    biasX = 0,
    biasY = 0,
    spread = Math.PI * 2
  ): void {
    const scaledCount = Math.max(2, Math.round(count * this.particleScale));
    const hasBias = biasX !== 0 || biasY !== 0;
    const baseAngle = hasBias ? Math.atan2(biasY, biasX) : 0;

    for (let i = 0; i < scaledCount; i++) {
      const angle = hasBias
        ? baseAngle + (this.baseRng() - 0.5) * spread * 2
        : this.baseRng() * Math.PI * 2;
      const speed = lerp(minSpeed, maxSpeed, this.baseRng());
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 1.8 + this.baseRng() * 3.4,
        color,
        alpha: 1,
        age: 0,
        maxAge: 0.32 + this.baseRng() * 0.38,
        drag: 3.4,
      });
    }
    if (this.particles.length > this.maxParticles) {
      this.particles.splice(0, this.particles.length - this.maxParticles);
    }
  }

  private updateParticles(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.age += dt;
      if (p.age >= p.maxAge) {
        this.particles.splice(i, 1);
        continue;
      }
      const damp = Math.exp(-p.drag * dt);
      p.vx *= damp;
      p.vy *= damp;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.alpha = 1 - p.age / p.maxAge;
    }
  }

  private updateShockwaves(dt: number): void {
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.age += dt;
      if (sw.age >= sw.maxAge) {
        this.shockwaves.splice(i, 1);
        continue;
      }
      const t = sw.age / sw.maxAge;
      const eased = 1 - Math.pow(1 - t, 3);
      sw.radius = lerp(6, sw.maxRadius, eased);
    }
  }

  private updateWarpBeams(dt: number): void {
    for (let i = this.warpBeams.length - 1; i >= 0; i--) {
      const wb = this.warpBeams[i];
      wb.age += dt;
      if (wb.age >= wb.maxAge) {
        this.warpBeams.splice(i, 1);
      }
    }
  }

  private updateFloatingTexts(dt: number): void {
    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.age += dt;
      if (ft.age >= ft.maxAge) {
        this.floatingTexts.splice(i, 1);
        continue;
      }
      ft.y += ft.vy * dt;
      ft.vy *= Math.exp(-2.2 * dt);
    }
  }
}
