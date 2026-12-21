import {
  AIM_ASSIST_JUMP_COUNT,
  AIM_GREEN_COLOR,
  BASE_CAPTURE_MULTIPLIER,
  BASE_NEUTRAL_PERKS,
  BULLET_TIME_DURATION,
  BULLET_TIME_SCALE,
  BULLET_TIME_ZOOM,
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
  SNAP_EASE_DURATION,
  TURBO_RING_COLOR,
  WARP_RING_COLOR,
  createSeededRngFromString,
  getAudioThemeDef,
  getMedalForScore,
  getPaletteForScore,
  getSkinDef,
  getTierForScore,
  getTierLabel,
  getTodayDateString,
  getTrailDef,
} from './constants';
import { generateRunSeed } from './challenge';
import {
  clamp,
  closestPointOnSegment,
  computePerfectLaunchAngle,
  createGravityWellBetween,
  createLaserGateBetween,
  evaluateLaunchTiming,
  generateNextRing,
  getDifficultyForIndex,
  getLaserGateState,
  getOrbitPosition,
  getSatellitePosition,
  getTangentVector,
  lerp,
  rayToPointDistance,
  segmentToHorizontalSegmentDistance,
  upgradeRingForScore,
} from './math';
import { loadStats, saveStats } from './storage';
import type {
  AimAssistInfo,
  AudioThemeId,
  ChallengeData,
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
  Orb,
  OrbSkinId,
  Palette,
  Particle,
  PersistentStats,
  Ring,
  Shockwave,
  ShotOutcome,
  SkinPerks,
  Star,
  TrailStyleId,
  WarpBeam,
} from './types';

export type EventListener = (event: GameEvent) => void;

export interface EngineOptions {
  rng?: () => number;
  persist?: boolean;
  /** Enables first-game one-time free recovery (defaults to true in persisted production runs) */
  enableFirstRunRecovery?: boolean;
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
  public laserGates: LaserGate[] = [];
  public gravityWells: GravityWell[] = [];
  public particles: Particle[] = [];
  public shockwaves: Shockwave[] = [];
  public warpBeams: WarpBeam[] = [];
  public floatingTexts: FloatingText[] = [];
  public stars: Star[] = [];
  public orb!: Orb;

  public currentRingIndex = 0;
  public successfulJumps = 0;
  public score = 0;
  public runShards = 0;
  public tier = 0;
  public streak = 0;
  public maxRunStreak = 0;
  public feverActive = false;
  public feverShield = false;
  public isNewBest = false;
  public runStartBestScore = 0;
  public failReason: FailReason | null = null;
  public lastLaunchTiming: LaunchTimingFeedback | null = null;
  public freeRecoveryAvailable = false;
  public freeRecoveryUsedThisRun = false;
  public shotHistory: ShotOutcome[] = [];
  public runElapsed = 0;
  public runSeed = '';
  public activeChallenge: ChallengeData | null = null;
  public runGhostTimeline: GhostPoint[] = [];
  public activeGhostTimeline: GhostPoint[] = [];
  public paceDelta: number | null = null;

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
  private enableFirstRunRecovery: boolean;
  private baseRng: () => number;
  private rng: () => number;
  private persist: boolean;
  private nextRingId = 1;
  private decayWarnTick = -1;
  private listeners = new Set<EventListener>();

  constructor(options: EngineOptions = {}) {
    this.hasCustomRng = typeof options.rng === 'function';
    this.baseRng = options.rng ?? Math.random;
    this.rng = this.baseRng;
    this.persist = options.persist ?? true;
    this.enableFirstRunRecovery = options.enableFirstRunRecovery ?? this.persist;
    this.stats = this.persist
      ? loadStats()
      : {
          bestScore: 0,
          dailyBestScore: 0,
          dailyDate: getTodayDateString(),
          bestStreak: 0,
          totalRuns: 0,
          totalPerfects: 0,
          shards: 0,
          bestGhost: [],
          dailyBestGhost: [],
          selectedSkin: 'pulse',
          ownedTrails: ['ribbon'],
          selectedTrail: 'ribbon',
          ownedAudioThemes: ['synthwave'],
          selectedAudioTheme: 'synthwave',
          muted: false,
          musicMuted: false,
          onboardingCompleted: false,
          firstRunRecoveryUsed: false,
        };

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
    return this.mode === 'daily' ? this.stats.dailyBestScore : this.stats.bestScore;
  }

  public getChallengeOutcome(): 'win' | 'tie' | 'loss' | null {
    if (this.mode !== 'challenge' || !this.activeChallenge || this.phase !== 'gameover') {
      return null;
    }
    if (this.score > this.activeChallenge.targetScore) return 'win';
    if (this.score === this.activeChallenge.targetScore) return 'tie';
    return 'loss';
  }

  public getSnapshot(): GameSnapshot {
    const ghostKind: 'best' | 'rival' | null =
      this.activeGhostTimeline.length >= 2
        ? this.mode === 'challenge'
          ? 'rival'
          : 'best'
        : null;
    return {
      phase: this.phase,
      paused: this.paused,
      mode: this.mode,
      dailyDate: this.stats.dailyDate,
      runSeed: this.runSeed,
      skin: this.stats.selectedSkin,
      trail: this.stats.selectedTrail,
      audioTheme: this.stats.selectedAudioTheme,
      shards: this.stats.shards,
      runShards: this.runShards,
      score: this.score,
      tier: this.tier,
      tierLabel: getTierLabel(this.tier),
      bestScore: this.stats.bestScore,
      dailyBestScore: this.stats.dailyBestScore,
      isNewBest: this.isNewBest,
      streak: this.streak,
      maxRunStreak: this.maxRunStreak,
      feverActive: this.feverActive,
      feverShield: this.feverShield,
      medal: getMedalForScore(this.score),
      failReason: this.failReason,
      lastLaunchTiming: this.lastLaunchTiming,
      successfulJumps: this.successfulJumps,
      tutorialActive:
        this.phase === 'playing' && !this.stats.onboardingCompleted && this.successfulJumps === 0,
      aimAssistActive: this.phase === 'playing' && this.successfulJumps < AIM_ASSIST_JUMP_COUNT,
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
    this.paused = false;
    this.resetWorld('title');
  }

  public buyOrEquipTrail(id: TrailStyleId): { ok: boolean; bought: boolean; reason?: string } {
    const def = getTrailDef(id);
    if (this.stats.ownedTrails.includes(id)) {
      this.stats.selectedTrail = id;
      if (this.persist) saveStats(this.stats);
      this.emit({ type: 'stateChange', snapshot: this.getSnapshot() });
      return { ok: true, bought: false };
    }
    if (this.stats.shards < def.cost) {
      return { ok: false, bought: false, reason: `Need ${def.cost - this.stats.shards} more ◆` };
    }
    this.stats.shards -= def.cost;
    this.stats.ownedTrails.push(id);
    this.stats.selectedTrail = id;
    if (this.persist) saveStats(this.stats);
    this.emit({ type: 'stateChange', snapshot: this.getSnapshot() });
    return { ok: true, bought: true };
  }

  public buyOrEquipAudioTheme(id: AudioThemeId): { ok: boolean; bought: boolean; reason?: string } {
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
    }
    this.mode = mode;
    this.paused = false;
    this.resetWorld(this.phase === 'gameover' ? 'title' : this.phase);
  }

  public selectSkin(skin: OrbSkinId): boolean {
    const def = getSkinDef(skin);
    if (!def.isUnlocked(this.stats)) return false;
    this.stats.selectedSkin = skin;
    if (this.phase === 'title') {
      this.feverShield = this.getActivePerks().startWithShield;
    }
    if (this.persist) saveStats(this.stats);
    this.emit({ type: 'stateChange', snapshot: this.getSnapshot() });
    return true;
  }

  public getActivePerks(): SkinPerks {
    // Keep Daily Challenge & Friend Challenges 100% skin-neutral for fair competition
    if (this.mode === 'daily' || this.mode === 'challenge') return BASE_NEUTRAL_PERKS;
    return getSkinDef(this.stats.selectedSkin).perks;
  }

  public setMuted(muted: boolean): void {
    this.stats.muted = muted;
    if (this.persist) saveStats(this.stats);
  }

  public setMusicMuted(musicMuted: boolean): void {
    this.stats.musicMuted = musicMuted;
    if (this.persist) saveStats(this.stats);
  }

  private initStars(): void {
    this.stars = [];
    for (let i = 0; i < 64; i++) {
      this.stars.push({
        x: this.baseRng(),
        y: this.baseRng(),
        size: 0.9 + this.baseRng() * 1.9,
        depth: 0.14 + this.baseRng() * 0.45,
        alpha: 0.18 + this.baseRng() * 0.55,
      });
    }
  }

  public resetWorld(nextPhase: GamePhase): void {
    // Refresh daily date rollover cleanly
    const today = getTodayDateString();
    if (this.stats.dailyDate !== today) {
      this.stats.dailyDate = today;
      this.stats.dailyBestScore = 0;
      this.stats.dailyBestGhost = [];
      if (this.persist) saveStats(this.stats);
    }

    // Deterministic seeded PRNG for Daily, Friend Challenge, and shareable Endless runs
    if (this.mode === 'challenge' && this.activeChallenge) {
      this.runSeed = this.activeChallenge.seed;
      this.rng = createCourseRng(this.runSeed);
    } else if (this.mode === 'daily') {
      this.runSeed = `daily-${this.stats.dailyDate}`;
      this.rng = createCourseRng(this.runSeed);
    } else {
      this.runSeed = generateRunSeed(this.baseRng);
      this.rng = this.hasCustomRng ? this.baseRng : createCourseRng(this.runSeed);
    }

    this.phase = nextPhase;
    this.paused = false;
    this.rings = [];
    this.shards = [];
    this.laserGates = [];
    this.gravityWells = [];
    this.particles = [];
    this.shockwaves = [];
    this.warpBeams = [];
    this.floatingTexts = [];
    this.nextRingId = 1;

    this.currentRingIndex = 0;
    this.successfulJumps = 0;
    this.score = 0;
    this.runShards = 0;
    this.tier = 0;
    this.streak = 0;
    this.maxRunStreak = 0;
    this.feverActive = false;
    this.feverShield = this.getActivePerks().startWithShield;
    this.isNewBest = false;
    this.runStartBestScore = this.getActiveBestScore();
    this.failReason = null;
    this.lastLaunchTiming = null;
    this.freeRecoveryUsedThisRun = false;
    this.freeRecoveryAvailable =
      this.enableFirstRunRecovery &&
      !this.stats.firstRunRecoveryUsed &&
      this.mode !== 'challenge';
    this.shotHistory = [];
    this.runElapsed = 0;
    this.runGhostTimeline = [{ ringIndex: 0, x: 0, y: 0, t: 0 }];
    const savedGhost =
      this.mode === 'challenge' && this.activeChallenge
        ? this.activeChallenge.timeline
        : this.mode === 'daily'
          ? this.stats.dailyBestGhost
          : this.stats.bestGhost;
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

    const startDiff = getDifficultyForIndex(0, 0);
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
      grazedIds: new Set<number>(),
      trail: [],
      alive: true,
    };

    this.cameraY = startRing.y;
    this.targetCameraY = startRing.y;

    this.emit({ type: 'stateChange', snapshot: this.getSnapshot() });
  }

  private spawnNextRing(): void {
    const prev = this.rings[this.rings.length - 1];
    const generated = generateNextRing(prev, this.nextRingId++, this.rng, this.score);
    this.rings.push(generated.ring);
    if (generated.shard) this.shards.push(generated.shard);
    if (generated.laserGate) this.laserGates.push(generated.laserGate);
    if (generated.gravityWell) this.gravityWells.push(generated.gravityWell);
  }

  public getCurrentRing(): Ring {
    return this.rings[this.currentRingIndex];
  }

  public getNextRing(): Ring | null {
    return this.rings[this.currentRingIndex + 1] ?? null;
  }

  public getAimAssistInfo(): AimAssistInfo {
    const active = this.phase === 'playing' && this.successfulJumps < AIM_ASSIST_JUMP_COUNT;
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
      this.resume();
      return;
    }

    if (this.phase === 'title') {
      this.phase = 'playing';
      this.stats.totalRuns += 1;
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

    if (this.orb.mode === 'orbit' && this.orb.alive) {
      this.launchOrb();
    }
  }

  public launchOrb(): void {
    const ring = this.getCurrentRing();
    const next = this.getNextRing();
    const tangent = getTangentVector(this.orb.angle, ring.direction);
    const perks = this.getActivePerks();
    const launchSpeed = LAUNCH_SPEED * perks.launchSpeedMult;

    // Classify exact launch timing (ON TARGET / TOO EARLY / TOO LATE / OFF AXIS)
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
      if (evalRes.timing === 'too_early' || evalRes.timing === 'too_late') {
        this.emit({ type: 'timingFeedback', timing: evalRes.timing });
      }
    } else {
      this.lastLaunchTiming = null;
    }

    const launchOrigin = getOrbitPosition(ring.x, ring.y, ring.radius, this.orb.angle);
    this.orb.x = launchOrigin.x;
    this.orb.y = launchOrigin.y;
    this.orb.mode = 'flying';
    this.orb.vx = tangent.x * launchSpeed;
    this.orb.vy = tangent.y * launchSpeed;
    this.orb.enteredRingId = null;
    this.orb.minDistToEnteredRing = Number.POSITIVE_INFINITY;
    this.orb.grazedIds.clear();
    this.decayWarnTick = -1;

    const color = this.feverActive ? FEVER_COLOR : this.palette.primary;
    this.spawnParticles(this.orb.x, this.orb.y, 10, color, 80, 210, -tangent.x, -tangent.y, 0.9);
    this.emit({ type: 'launch', isFirstJump: this.successfulJumps === 0, ringIndex: ring.index });
  }

  public update(rawDt: number): void {
    if (this.paused) return;
    const dt = clamp(rawDt, 0, 0.05);
    this.elapsed += dt;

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
      if (!ring.captured) {
        if (ring.driftAmp > 0 || ring.driftAmpY > 0) {
          ring.driftPhase += ring.driftSpeed * dt;
          ring.x = ring.baseX + Math.sin(ring.driftPhase) * ring.driftAmp;
          ring.y = ring.baseY + Math.cos(ring.driftPhase * 1.35) * ring.driftAmpY;
        }
        if (ring.pulseAmp > 0) {
          ring.pulsePhase += ring.pulseSpeed * dt;
          ring.radius = ring.baseRadius + Math.sin(ring.pulsePhase) * ring.pulseAmp;
          ring.captureRadius = ring.radius * BASE_CAPTURE_MULTIPLIER;
          ring.perfectRadius = ring.radius * 0.42;
        }
      } else {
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

    this.orb.angle += ring.angularSpeed * ring.direction * speedFactor * dt;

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
    this.shotHistory.push('graze');
    const base = 2 + this.getActivePerks().grazePointBonus;
    const bonus = this.feverActive ? base * 2 : base;
    this.addScore(bonus);

    // Bullet-Time Graze: smooth 0.35x slow-motion pulse + radial edge flash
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

    // 1. Energy Shards
    for (const shard of this.shards) {
      if (shard.collected) continue;
      const seg = closestPointOnSegment(prevX, prevY, nextX, nextY, shard.x, shard.y);
      if (seg.dist <= this.orb.radius + shard.radius + 5) {
        shard.collected = true;
        this.runShards += 1;
        this.stats.shards += 1;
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
          text: `+1 ◆`,
          subtext: `+${bonus} PTS`,
          color: '#ffe156',
          scale: 1.08,
          age: 0,
          maxAge: 0.88,
        });
        this.emit({ type: 'shard', score: this.score, snapshot: this.getSnapshot() });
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

    // 6. Out-of-bounds failure check (with accurate TOO EARLY / TOO LATE classification)
    const currentRing = this.getCurrentRing();
    const topRing = this.rings[this.rings.length - 1];
    if (
      Math.abs(this.orb.x) > OUT_OF_BOUNDS_X ||
      this.orb.y < topRing.y - 260 ||
      this.orb.y > currentRing.y + 270
    ) {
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
    if (!this.stats.onboardingCompleted) {
      this.stats.onboardingCompleted = true;
      if (this.persist) saveStats(this.stats);
    }

    this.currentRingIndex = finalIndex;
    this.targetCameraY = ring.y;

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
    let gained: number;

    // Record compact per-shot outcome for the Game Over strip & Wordle-style share card
    this.shotHistory.push(triggerWarp || wasTurbo ? 'turbo' : isPerfect ? 'perfect' : 'snap');

    if (isPerfect) {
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

      this.addScore(gained);
      this.hitStopTimer = HITSTOP_PERFECT_SECONDS;
      this.triggerShake(0.15, triggerWarp ? 8 : this.feverActive ? 6.5 : 4.5);

      const burstColor = triggerWarp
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

      const label = triggerWarp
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
      this.addScore(gained);

      const snapColor = wasTurbo ? TURBO_RING_COLOR : this.palette.primary;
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
        text: wasTurbo ? `TURBO +${gained}` : skipped > 0 ? `SKIP +${gained}` : `+${gained}`,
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
    const prevBestCrossed = this.isNewBest;
    const prevTier = this.tier;
    this.score += points;
    this.tier = getTierForScore(this.score);
    this.palette = getPaletteForScore(this.score);

    // Every 10 points: immediately upgrade upcoming orbits, award +1 bonus shard, & inject new Round mechanic!
    if (this.tier > prevTier) {
      this.runShards += 1;
      this.stats.shards += 1;
      if (this.persist) saveStats(this.stats);
      for (let i = this.currentRingIndex + 1; i < this.rings.length; i++) {
        const forceSpecial = this.tier === 2 && i === this.currentRingIndex + 1;
        upgradeRingForScore(this.rings[i], this.score, this.rng, forceSpecial);
      }

      const curr = this.getCurrentRing();
      const next = this.getNextRing();
      if (curr && next) {
        if (this.tier === 3) {
          // Immediately place a Pulsing Laser Gate in 'open' phase so players are never trapped by decay
          this.laserGates.push(
            createLaserGateBetween(curr, next, next.id * 1000 + 35, this.tier, this.rng, true)
          );
        } else if (this.tier === 4) {
          // Immediately place a Gravity Well in Round 5 so the player feels curved shots right away!
          this.gravityWells.push(
            createGravityWellBetween(curr, next, next.id * 1000 + 55, this.tier, this.rng)
          );
        }
      }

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
      });
    }

    // Challenge mode is strictly isolated from Endless/Daily competitive rankings & ghost records
    if (this.mode === 'challenge') {
      return;
    }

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

      if (!prevBestCrossed && this.runStartBestScore > 0) {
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
    this.laserGates = this.laserGates.filter((g) => g.alive && g.y < maxY);
    this.gravityWells = this.gravityWells.filter((w) => w.y < maxY);
  }

  private triggerFreeRecovery(reason: FailReason): void {
    this.freeRecoveryAvailable = false;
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
      reason === 'too_early'
        ? 'TOO EARLY!'
        : reason === 'too_late'
          ? 'TOO LATE!'
          : 'FREE RECOVERY!';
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

    // One free recovery during the player's very first game
    if (this.freeRecoveryAvailable && !this.freeRecoveryUsedThisRun) {
      this.triggerFreeRecovery(reason);
      return;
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
    this.feverActive = false;
    this.feverShield = false;
    this.streak = 0;

    if (this.enableFirstRunRecovery && !this.stats.firstRunRecoveryUsed) {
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

    if (reason === 'too_early' || reason === 'too_late') {
      const curr = this.getCurrentRing();
      this.floatingTexts.push({
        x: curr.x,
        y: curr.y - curr.radius - 22,
        vy: -32,
        text: reason === 'too_early' ? 'TOO EARLY!' : 'TOO LATE!',
        color: '#ffb830',
        scale: 1.15,
        age: 0,
        maxAge: 0.95,
      });
    }

    if (this.isNewBest && this.mode !== 'challenge') {
      if (this.mode === 'daily') {
        this.stats.dailyBestGhost = this.runGhostTimeline.map((pt) => ({ ...pt }));
      } else {
        this.stats.bestGhost = this.runGhostTimeline.map((pt) => ({ ...pt }));
      }
    }
    if (this.persist) saveStats(this.stats);
    this.emit({ type: 'crash', score: this.score, failReason: reason, snapshot: this.getSnapshot() });
    this.emit({ type: 'stateChange', snapshot: this.getSnapshot() });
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
        ? baseAngle + (this.rng() - 0.5) * spread * 2
        : this.rng() * Math.PI * 2;
      const speed = lerp(minSpeed, maxSpeed, this.rng());
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 1.8 + this.rng() * 3.4,
        color,
        alpha: 1,
        age: 0,
        maxAge: 0.32 + this.rng() * 0.38,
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
