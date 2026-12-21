export type GamePhase = 'title' | 'playing' | 'gameover';

export type GameMode = 'endless' | 'daily' | 'challenge';

export type OrbMode = 'orbit' | 'flying';

export type RingKind = 'normal' | 'turbo' | 'glitch' | 'warp';

export type OrbSkinId = 'pulse' | 'solar' | 'ghost' | 'prism';

export type TrailStyleId = 'ribbon' | 'lightning' | 'starburst' | 'matrix';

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
  unlockHint: string;
  coreColor: string;
  trailColor: string;
  perks: SkinPerks;
  isUnlocked: (stats: PersistentStats) => boolean;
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
  depth: number; // parallax factor 0.15..0.6
  alpha: number;
}

export interface ShopTrailDef {
  id: TrailStyleId;
  name: string;
  desc: string;
  cost: number;
  accent: string;
}

export interface ShopAudioDef {
  id: AudioThemeId;
  name: string;
  desc: string;
  cost: number;
  accent: string;
}

export interface PersistentStats {
  bestScore: number;
  dailyBestScore: number;
  dailyDate: string;
  bestStreak: number;
  totalRuns: number;
  totalPerfects: number;
  shards: number;
  bestGhost: GhostPoint[];
  dailyBestGhost: GhostPoint[];
  selectedSkin: OrbSkinId;
  ownedTrails: TrailStyleId[];
  selectedTrail: TrailStyleId;
  ownedAudioThemes: AudioThemeId[];
  selectedAudioTheme: AudioThemeId;
  muted: boolean;
  musicMuted: boolean;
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
  audioTheme: AudioThemeId;
  shards: number;
  runShards: number;
  score: number;
  tier: number;
  tierLabel: string;
  bestScore: number;
  dailyBestScore: number;
  isNewBest: boolean;
  streak: number;
  maxRunStreak: number;
  feverActive: boolean;
  feverShield: boolean;
  medal: MedalTier;
  failReason: FailReason | null;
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
  | 'shieldSave'
  | 'freeRecovery'
  | 'timingFeedback'
  | 'pauseChange'
  | 'newBest'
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
  snapshot?: GameSnapshot;
}
