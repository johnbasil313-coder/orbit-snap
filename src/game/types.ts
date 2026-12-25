export type GamePhase = 'title' | 'playing' | 'gameover';

export type GameMode = 'endless' | 'daily' | 'challenge';

export type OrbMode = 'orbit' | 'flying';

export type RingKind = 'normal' | 'turbo' | 'glitch' | 'warp';

export type OrbSkinId =
  | 'pulse'
  | 'solar'
  | 'ghost'
  | 'prism'
  | 'inferno'
  | 'frost'
  | 'terra'
  | 'saturn'
  | 'eclipse'
  | 'thunder_god'
  | 'galaxy'
  | 'black_hole'
  | 'celestial_king';

export type TrailStyleId =
  | 'lunar'
  | 'ribbon'
  | 'lightning'
  | 'starburst'
  | 'matrix'
  | 'firestorm'
  | 'aurora'
  | 'ice_shatter'
  | 'rainbow_rush'
  | 'solar_flare'
  | 'cosmic_dust'
  | 'phantom'
  | 'dragon_breath'
  | 'supernova'
  | 'dark_matter'
  | 'winter_solstice';

export type TrailColorId =
  | 'default'
  | 'neon_cyan'
  | 'crimson_blaze'
  | 'emerald_pulse'
  | 'royal_gold'
  | 'ultraviolet';

export type ProfileFrameId = 'none' | 'plasma_pulse' | 'solar_halo' | 'prism_ring';

export type ShopUnlockKind = 'free' | 'milestone' | 'shards' | 'ads' | 'seasonal';

export interface ActiveTrialState {
  itemId: string;
  runsRemaining: number;
  source: 'ad_trial' | 'shard_rental';
}

export type CosmeticAuraId =
  | 'none'
  | 'stardust'
  | 'comet_halo'
  | 'nebula_crown'
  | 'nova_flare'
  | 'eclipse_ring';

export type AudioThemeId = 'synthwave' | 'chiptune' | 'deepspace';

export type FailReason =
  | 'missed'
  | 'too_early'
  | 'too_late'
  | 'blocker'
  | 'decay'
  | 'laser'
  | 'gravity';

export type LaunchTimingFeedback = 'on_target' | 'too_early' | 'too_late' | 'off_axis';

export type MedalTier = 'none' | 'bronze' | 'silver' | 'gold' | 'prism';

export type ShotOutcome = 'perfect' | 'snap' | 'turbo' | 'graze' | 'crash';

export type AssistReason = 'recovery' | 'chrono' | 'revive';

export interface AimAssistInfo {
  active: boolean;
  aligned: boolean;
  perfectAligned: boolean;
  perfectAngle: number | null;
  windowHalfAngle: number;
  signedErrorRad: number | null;
  jumpsCompleted: number;
}

export interface ChallengeData {
  id: string;
  seed: string;
  challengerName: string;
  targetScore: number;
  targetMaxRing: number;
  targetDuration: number;
  timeline: GhostPoint[];
  /** True only if a link was explicitly flagged as assisted (never affects rankings) */
  assisted?: boolean;
}

export interface GhostPoint {
  ringIndex: number;
  x: number;
  y: number;
  t: number;
}

export interface GhostState {
  x: number;
  y: number;
  ringIndex: number;
  finished: boolean;
}

export interface Vec2 {
  x: number;
  y: number;
}

export interface Palette {
  name: string;
  bgTop: string;
  bgBottom: string;
  grid: string;
  primary: string;
  secondary: string;
  accent: string;
  danger: string;
}

export interface SkinPerks {
  perfectRadiusMult: number;
  captureRadiusMult: number;
  launchSpeedMult: number;
  feverThreshold: number;
  decayMult: number;
  grazeMarginBonus: number;
  grazePointBonus: number;
  hazardForgiveness: number;
  shardWarpBonus: number;
  startWithShield: boolean;
}

export interface OrbSkinDef {
  id: OrbSkinId;
  name: string;
  perkTitle: string;
  perkDesc: string;
  /** Detailed bullet-level ability breakdown for the Orbs drawer */
  abilityBullets: readonly string[];
  unlockHint: string;
  unlockKind?: ShopUnlockKind;
  shardCost?: number;
  adCost?: number;
  classicScoreMilestone?: number;
  coreColor: string;
  trailColor: string;
  secondaryColor?: string;
  perks: SkinPerks;
  isUnlocked: (stats: PersistentStats) => boolean;
  getProgressText: (stats: PersistentStats) => string;
}

export interface SatelliteBlocker {
  id: number;
  angle: number;
  angularSpeed: number;
  orbitOffset: number; // radial distance outside ring.radius
  radius: number;
  alive: boolean;
}

export interface EnergyShard {
  id: number;
  x: number;
  y: number;
  radius: number;
  collected: boolean;
  pulsePhase: number;
}

export interface ChronoCrystal {
  id: number;
  x: number;
  y: number;
  radius: number;
  collected: boolean;
  pulsePhase: number;
  ringIndex: number;
}

export interface LaserGate {
  id: number;
  x: number;
  y: number;
  halfWidth: number;
  cyclePeriod: number;
  phase: number; // 0..cyclePeriod
  activeFraction: number; // fraction of cycle when beam is lethal
  warnFraction: number; // fraction before active when warning flickers
  alive: boolean;
}

export interface GravityWell {
  id: number;
  x: number;
  y: number;
  coreRadius: number;
  influenceRadius: number;
  strength: number;
  spinPhase: number;
}

export interface Ring {
  id: number;
  index: number;
  kind: RingKind;
  baseX: number;
  baseY: number;
  x: number;
  y: number;
  baseRadius: number;
  radius: number;
  captureRadius: number;
  perfectRadius: number;
  direction: 1 | -1; // +1 clockwise in canvas coords, -1 counter-clockwise
  angularSpeed: number; // rad/s
  driftAmp: number;
  driftAmpY: number;
  driftSpeed: number;
  driftPhase: number;
  pulseAmp: number; // breathing radius amplitude
  pulseSpeed: number;
  pulsePhase: number;
  flipInterval: number; // >0 for glitch rings (seconds between spin flips)
  flipTimer: number;
  flipWarned: boolean;
  decayTotal: number; // Infinity for ring 0
  decayRemaining: number;
  blockers: SatelliteBlocker[];
  captured: boolean;
  pulse: number; // 0..1 flash animation on capture
}

export interface TrailPoint {
  x: number;
  y: number;
  age: number;
  maxAge: number;
  fever: boolean;
  hue?: number;
}

export interface Orb {
  mode: OrbMode;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  angle: number;
  ringId: number;
  /** Smoothly eases orb radius onto ring.radius right after snapping */
  snapFromRadius: number;
  snapTimer: number;
  snapDuration: number;
  /** Flight capture tracking for closest-approach snapping */
  enteredRingId: number | null;
  minDistToEnteredRing: number;
  /** Tracks closest distance to next target ring during flight for accurate ALMOST feedback */
  minFlightDistToNext: number;
  /** Tracks obstacle IDs already grazed during the current flight */
  grazedIds: Set<number>;
  trail: TrailPoint[];
  alive: boolean;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  age: number;
  maxAge: number;
  drag: number;
}

export interface Shockwave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  lineWidth: number;
  age: number;
  maxAge: number;
}

export interface WarpBeam {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  age: number;
  maxAge: number;
}

export interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  subtext?: string;
  color: string;
  scale: number;
  age: number;
  maxAge: number;
}

export interface Star {
  x: number; // normalized 0..1
  y: number; // normalized 0..1
  size: number;
  depth: number; // parallax factor 0.1..0.6
  alpha: number;
  layer: 0 | 1 | 2;
  tint: string;
}

export interface ShootingStar {
  x: number; // normalized 0..1
  y: number; // normalized 0..1
  vx: number; // normalized/sec
  vy: number; // normalized/sec
  length: number; // px
  age: number;
  maxAge: number;
}

export interface ShopTrailDef {
  id: TrailStyleId;
  name: string;
  desc: string;
  cost: number;
  accent: string;
  unlockKind?: ShopUnlockKind;
  adCost?: number;
  roundMilestone?: number;
  seasonalTag?: string;
}

export interface TrailColorDef {
  id: TrailColorId;
  name: string;
  desc: string;
  cost: number;
  hex: string | null;
  swatch: string;
}

export interface ProfileFrameDef {
  id: ProfileFrameId;
  name: string;
  desc: string;
  cost: number;
  accent: string;
  cssClass: string;
}

export interface ShopAudioDef {
  id: AudioThemeId;
  name: string;
  desc: string;
  cost: number;
  accent: string;
}

export interface CosmeticAuraDef {
  id: CosmeticAuraId;
  name: string;
  desc: string;
  unlockLevel: number;
  accent: string;
}

export interface DailyMissionProgress {
  id: string;
  kind: 'jumps' | 'runs' | 'perfects' | 'streak' | 'points' | 'daily_run' | 'shards' | 'round2';
  title: string;
  target: number;
  progress: number;
  xpReward: number;
  claimed: boolean;
}

export interface DailyMissionState {
  date: string;
  missions: DailyMissionProgress[];
}

export interface RunProgressionSnapshot {
  runBaseXp: number;
  missionXp: number;
  achievementXp: number;
  totalXpGained: number;
  levelBefore: number;
  levelAfter: number;
  leveledUp: boolean;
  newlyUnlockedAuras: CosmeticAuraId[];
  completedMissionTitles: string[];
  unlockedAchievementNames: string[];
}

/** Persistent Top-3 leaderboard entry. Missing fields on migrated legacy saves stay null (never invented). */
export interface LeaderboardEntry {
  score: number;
  date: string | null;
  orb: OrbSkinId | null;
  round: number | null;
  bestStreak: number | null;
  /** Sanitized guest nickname snapshotted at run completion (null for legacy or anonymous runs) */
  nickname?: string | null;
  /** Number of revives used (only populated on topRevivedEndless entries) */
  revivesUsed?: number;
  /** Classic score before first revive (optional metadata for topRevivedEndless entries) */
  classicScore?: number;
  /** Internal deduplication token so reviving twice updates the same run's revived Top 3 slot */
  runToken?: string;
  legacy?: boolean;
}

export interface PersistentStats {
  bestScore: number;
  dailyBestScore: number;
  dailyDate: string;
  bestStreak: number;
  totalRuns: number;
  expeditionJumps: number;
  expeditionBest: number;
  totalPerfects: number;
  shards: number;
  bestGhost: GhostPoint[];
  dailyBestGhost: GhostPoint[];
  /** Local Top 3 Classic Endless scores (strictly unrevived first-failure scores) */
  topEndless: LeaderboardEntry[];
  /** Local Top 3 Revived Endless scores (strictly separated from Classic Top 3) */
  topRevivedEndless: LeaderboardEntry[];
  /** Local Top 3 Daily scores stored separately per YYYY-MM-DD date */
  dailyTopByDate: Record<string, LeaderboardEntry[]>;
  selectedSkin: OrbSkinId;
  /** Permanently purchased or ad-unlocked cosmetic orbs */
  ownedOrbs: OrbSkinId[];
  ownedTrails: TrailStyleId[];
  selectedTrail: TrailStyleId;
  ownedTrailColors: TrailColorId[];
  selectedTrailColor: TrailColorId;
  ownedProfileFrames: ProfileFrameId[];
  selectedProfileFrame: ProfileFrameId;
  legendarySetOwned: boolean;
  /** Persistent simulated rewarded ad credits toward permanent ad-unlock items (keyed by item id) */
  adUnlockProgress: Record<string, number>;
  /** Active temporary orb trial (3-run ad trial or 10-shard rental) */
  activeOrbTrial: ActiveTrialState | null;
  /** Active temporary trail trial (3-run ad trial) */
  activeTrailTrial: ActiveTrialState | null;
  /** YYYY-MM-DD date when optional daily simulated ad shard bonus was last claimed */
  dailyBonusDate: string | null;
  /** Alpha 1.6: YYYY-MM-DD local date and count for post-run ×2 shards daily cap (max 3/day) */
  dailyDoubleShardsDate: string | null;
  dailyDoubleShardsCount: number;
  /** Alpha 1.6: Orbs that have already used their one-time 10-shard 3-run rental on this profile */
  rentedOrbIds: OrbSkinId[];
  /** Highest Round reached (1-indexed, for Round 10 Dark Matter trail unlock) */
  highestRoundReached: number;
  ownedAudioThemes: AudioThemeId[];
  selectedAudioTheme: AudioThemeId;
  /** Last selected non-challenge mode persisted across reloads ('endless' | 'daily') */
  selectedMode: 'endless' | 'daily';
  /** Alpha 1.2 local optional guest nickname (never transmitted; zero PII in analytics) */
  guestNickname: string;
  /** Alpha 1.8 stable local profile ID (generated once, preserved across migrations) */
  profileId: string;
  /** Alpha 1.8 optional 2-letter ISO country code ('' when unset; never sent to analytics) */
  countryCode: string;
  /** Alpha 1.8 monotonic local save revision & ISO timestamp for versioned cloud snapshots */
  saveRevision: number;
  lastSavedAt: string | null;
  /** Alpha 1.8 private cloud owner UID last synced with this device save (blocks cross-account restore/overwrite; never sent to analytics) */
  lastSyncedUid: string | null;
  /** Alpha 1.9 explicit opt-in for Global Top 10 sharing (STRICTLY private/false by default) */
  leaderboardOptIn: boolean;
  /** Alpha 1.9.2 first-launch welcome completion (local device choice only; never pretends signed in on restart) */
  welcomeChoiceCompleted: boolean;
  welcomeChoice: 'guest' | 'google' | null;
  /** Alpha 1.9.2 independent persistent Haptics toggle in Settings */
  hapticsEnabled: boolean;
  /** Alpha 1.2 persistent XP earned from successful play, missions & achievements */
  xp: number;
  /** Alpha 1.2 strictly visual orb aura unlocked by XP level */
  selectedAura: CosmeticAuraId;
  /** Alpha 1.2 one-time permanent achievement IDs */
  unlockedAchievements: string[];
  /** Tracks lifetime shards collected for achievements (preserved on migration) */
  lifetimeShardsCollected: number;
  /** Alpha 1.2 three achievable daily missions (rolls over cleanly per YYYY-MM-DD) */
  dailyMissions: DailyMissionState;
  muted: boolean;
  musicMuted: boolean;
  /** Optional sound/haptics for Personal-Best chase cues (5 away, 1 away, New Best) */
  pbCuesAudioHaptics: boolean;
  onboardingCompleted: boolean;
  firstRunRecoveryUsed: boolean;
}

export interface GameSnapshot {
  phase: GamePhase;
  paused: boolean;
  mode: GameMode;
  dailyDate: string;
  runSeed: string;
  skin: OrbSkinId;
  trail: TrailStyleId;
  trailColor: TrailColorId;
  profileFrame: ProfileFrameId;
  aura: CosmeticAuraId;
  audioTheme: AudioThemeId;
  activeOrbTrial: ActiveTrialState | null;
  activeTrailTrial: ActiveTrialState | null;
  guestNickname: string;
  profileId: string;
  countryCode: string;
  leaderboardOptIn: boolean;
  welcomeChoiceCompleted: boolean;
  hapticsEnabled: boolean;
  saveRevision: number;
  xp: number;
  level: number;
  xpIntoLevel: number;
  xpForNext: number;
  pilotTitle: string;
  dailyMissions: DailyMissionProgress[];
  unlockedAchievementsCount: number;
  totalAchievementsCount: number;
  nextUnlockLabel: string;
  nextUnlockDetail: string;
  nextUnlockRatio: number;
  lastRunProgression: RunProgressionSnapshot | null;
  shards: number;
  runShards: number;
  score: number;
  runElapsed: number;
  tier: number;
  tierLabel: string;
  bestScore: number;
  dailyBestScore: number;
  runStartBestScore: number;
  /** Remaining points to beat personal best, ONLY populated when 1..5 points away (null otherwise) */
  pbRemaining: number | null;
  isNewBest: boolean;
  /** Rank achieved on Game Over in Endless or Today's Daily Top 3 (1 | 2 | 3 | null) */
  runRank: 1 | 2 | 3 | null;
  /** Rank achieved in separate Revived Endless Top 3 (only when revivesUsed > 0) */
  revivedRunRank: 1 | 2 | 3 | null;
  topEndless: LeaderboardEntry[];
  topRevivedEndless: LeaderboardEntry[];
  todayDailyTop: LeaderboardEntry[];
  /** Revive state (Endless after tutorial only; max 2 revives per run) */
  revivesUsed: number;
  maxRevives: number;
  canRevive: boolean;
  nextReviveShardCost: number | null;
  reviveCountdown: number;
  reviveShieldActive: boolean;
  /** First-failure Classic score locked once before any revive */
  classicRunScore: number | null;
  /** Optional post-run shard doubling via 1 simulated rewarded ad (once per run, max 3/day) */
  canDoubleRunShards: boolean;
  runShardsDoubled: boolean;
  dailyDoubleShardsUsed: number;
  dailyDoubleShardsLimit: number;
  dailyDoubleShardsRemaining: number;
  streak: number;
  maxRunStreak: number;
  feverActive: boolean;
  feverShield: boolean;
  /** Remaining slowed jumps from Chrono Crystal (0..3) */
  chronoJumpsRemaining: number;
  /** True while Chrono Crystal orbital slowdown is currently active */
  chronoActive: boolean;
  /** Number of Chrono Crystals collected during the current run */
  chronoCollectedCount: number;
  /** True if this run used Free Recovery or Chrono Crystal (protects Friend Challenge ghost fairness) */
  runAssisted: boolean;
  assistReasons: AssistReason[];
  medal: MedalTier;
  failReason: FailReason | null;
  wasAlmostMiss: boolean;
  lastLaunchTiming: LaunchTimingFeedback | null;
  successfulJumps: number;
  tutorialActive: boolean;
  aimAssistActive: boolean;
  freeRecoveryAvailable: boolean;
  freeRecoveryUsedThisRun: boolean;
  shotHistory: ShotOutcome[];
  paceDelta: number | null;
  paceLabel: string | null;
  ghostKind: 'best' | 'rival' | null;
  challenge: ChallengeData | null;
  challengeOutcome: 'win' | 'tie' | 'loss' | null;
  paletteName: string;
  canRestart: boolean;
  startGuardActive: boolean;
  pbCuesAudioHaptics: boolean;
}

export type GameEventType =
  | 'launch'
  | 'snap'
  | 'perfect'
  | 'feverStart'
  | 'tierUp'
  | 'warp'
  | 'graze'
  | 'glitchWarn'
  | 'glitchFlip'
  | 'shard'
  | 'chronoSpawn'
  | 'chronoCollect'
  | 'chronoSurvivedThree'
  | 'chronoDeathAfter'
  | 'shieldSave'
  | 'freeRecovery'
  | 'reviveStart'
  | 'reviveShieldSave'
  | 'timingFeedback'
  | 'pauseChange'
  | 'pbClose5'
  | 'pbClose1'
  | 'newBest'
  | 'progressionUpdated'
  | 'decayWarn'
  | 'crash'
  | 'stateChange';

export interface GameEvent {
  type: GameEventType;
  streak?: number;
  score?: number;
  tier?: number;
  tierLabel?: string;
  ringIndex?: number;
  failReason?: FailReason;
  timing?: LaunchTimingFeedback;
  paused?: boolean;
  isFirstJump?: boolean;
  shardAmount?: number;
  shardSource?: 'midflight' | 'round_up';
  pbRemaining?: number;
  jumpsAfterPickup?: number;
  progression?: RunProgressionSnapshot;
  completedMissionIds?: string[];
  unlockedAchievementIds?: string[];
  snapshot?: GameSnapshot;
}
