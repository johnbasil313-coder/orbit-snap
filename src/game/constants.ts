import type {
  AudioThemeId,
  MedalTier,
  OrbSkinDef,
  OrbSkinId,
  Palette,
  ShopAudioDef,
  ShopTrailDef,
  SkinPerks,
  TrailStyleId,
} from './types';

/** Logical playfield horizontal span; rings spawn cleanly inside this corridor */
export const WORLD_WIDTH = 420;
export const MAX_RING_X = 112;
export const OUT_OF_BOUNDS_X = 275;

/** Core orb & launch feel */
export const ORB_RADIUS = 9.5;
export const LAUNCH_SPEED = 780;
export const SNAP_EASE_DURATION = 0.095;

/** Capture forgiveness, graze & fever multipliers */
export const BASE_CAPTURE_MULTIPLIER = 1.24;
export const FEVER_CAPTURE_MULTIPLIER = 1.38;
export const PERFECT_RATIO = 0.42;
export const GRAZE_MARGIN = 19;
export const FEVER_STREAK_THRESHOLD = 3;
export const MAX_COMBO_MULTIPLIER = 5;

/** Restart lockout after crash so accidental frantic taps don't skip Game Over */
export const GAMEOVER_LOCKOUT_SECONDS = 0.3;
export const HITSTOP_CRASH_SECONDS = 0.065;
export const HITSTOP_PERFECT_SECONDS = 0.025;

/** First-15-seconds onboarding & green aiming assist */
export const AIM_ASSIST_JUMP_COUNT = 3;
export const AIM_GREEN_COLOR = '#2dff9b';
export const RIVAL_GHOST_COLOR = '#ff4fd8';
export const MAX_PARTICLES = 120;

/** Bullet-Time Graze slow-motion & camera feel */
export const BULLET_TIME_SCALE = 0.35;
export const BULLET_TIME_DURATION = 0.22;
export const BULLET_TIME_ZOOM = 1.06;

/** Special ring accent colors */
export const TURBO_RING_COLOR = '#ff9f1c';
export const GLITCH_RING_COLOR = '#c77dff';
export const WARP_RING_COLOR = '#2dff9b';
export const GRAVITY_WELL_COLOR = '#9d4edd';

/** Visual neon palettes cycling every 10 points */
export const PALETTES: readonly Palette[] = [
  {
    name: 'Cyber Cyan',
    bgTop: '#040714',
    bgBottom: '#0b1026',
    grid: 'rgba(56, 242, 255, 0.06)',
    primary: '#38f2ff',
    secondary: '#7c5cff',
    accent: '#ff3ef2',
    danger: '#ff3864',
  },
  {
    name: 'Neon Magenta',
    bgTop: '#0d0418',
    bgBottom: '#1a092c',
    grid: 'rgba(255, 79, 216, 0.065)',
    primary: '#ff4fd8',
    secondary: '#38f2ff',
    accent: '#ffe156',
    danger: '#ff3855',
  },
  {
    name: 'Solar Pulse',
    bgTop: '#140804',
    bgBottom: '#231008',
    grid: 'rgba(255, 184, 48, 0.06)',
    primary: '#ffb830',
    secondary: '#ff5d73',
    accent: '#38f2ff',
    danger: '#ff2e4c',
  },
  {
    name: 'Emerald Matrix',
    bgTop: '#03120d',
    bgBottom: '#072219',
    grid: 'rgba(45, 255, 155, 0.06)',
    primary: '#2dff9b',
    secondary: '#00d9ff',
    accent: '#ffe156',
    danger: '#ff3864',
  },
  {
    name: 'Hyper Violet',
    bgTop: '#090419',
    bgBottom: '#160a33',
    grid: 'rgba(168, 107, 255, 0.065)',
    primary: '#a86bff',
    secondary: '#38f2ff',
    accent: '#ffe156',
    danger: '#ff3864',
  },
];

export const FEVER_COLOR = '#ffe156';
export const FEVER_GLOW = '#ff8c2e';

/** Round-by-round mechanic milestones (every 10 points) */
export const TIER_LABELS: readonly string[] = [
  'STATIC ORBITS',
  'MOVING ORBITS',
  'SPECIAL RINGS',
  'LASER GATES',
  'GRAVITY WELLS',
  'OVERDRIVE',
];

/** Neutral baseline perks used in Daily Challenge for 100% fair competition */
export const BASE_NEUTRAL_PERKS: SkinPerks = {
  perfectRadiusMult: 1.0,
  captureRadiusMult: 1.0,
  launchSpeedMult: 1.0,
  feverThreshold: FEVER_STREAK_THRESHOLD,
  decayMult: 1.0,
  grazeMarginBonus: 0,
  grazePointBonus: 0,
  hazardForgiveness: 0,
  shardWarpBonus: 0,
  startWithShield: false,
};

/** Unlockable neon orb skins with distinct balanced playstyle perks */
export const ORB_SKINS: readonly OrbSkinDef[] = [
  {
    id: 'pulse',
    name: 'PULSE',
    perkTitle: 'PRECISION',
    perkDesc: '+12% wider Perfect bullseye core',
    unlockHint: 'Default',
    coreColor: '#38f2ff',
    trailColor: '#38f2ff',
    perks: {
      perfectRadiusMult: 1.12,
      captureRadiusMult: 1.0,
      launchSpeedMult: 1.0,
      feverThreshold: FEVER_STREAK_THRESHOLD,
      decayMult: 1.0,
      grazeMarginBonus: 0,
      grazePointBonus: 0,
      hazardForgiveness: 0,
      shardWarpBonus: 0,
      startWithShield: false,
    },
    isUnlocked: () => true,
  },
  {
    id: 'solar',
    name: 'SOLAR',
    perkTitle: 'BLAZE',
    perkDesc: 'Fever at 2× Perfects & +6% shot speed',
    unlockHint: 'Reach 15 pts',
    coreColor: '#ff9f1c',
    trailColor: '#ff4d6d',
    perks: {
      perfectRadiusMult: 1.0,
      captureRadiusMult: 1.0,
      launchSpeedMult: 1.06,
      feverThreshold: 2,
      decayMult: 1.0,
      grazeMarginBonus: 0,
      grazePointBonus: 0,
      hazardForgiveness: 0,
      shardWarpBonus: 0,
      startWithShield: false,
    },
    isUnlocked: (s) => Math.max(s.bestScore, s.dailyBestScore) >= 15,
  },
  {
    id: 'ghost',
    name: 'GHOST',
    perkTitle: 'PHASE',
    perkDesc: '+15% orbit time, slimmer hitbox & bonus Graze',
    unlockHint: '4× Perfect Streak',
    coreColor: '#e0fbfc',
    trailColor: '#72efdd',
    perks: {
      perfectRadiusMult: 1.0,
      captureRadiusMult: 1.0,
      launchSpeedMult: 1.0,
      feverThreshold: FEVER_STREAK_THRESHOLD,
      decayMult: 1.15,
      grazeMarginBonus: 8,
      grazePointBonus: 1,
      hazardForgiveness: 1.5,
      shardWarpBonus: 0,
      startWithShield: false,
    },
    isUnlocked: (s) => s.bestStreak >= 4,
  },
  {
    id: 'prism',
    name: 'PRISM',
    perkTitle: 'HYPER',
    perkDesc: 'Start with Shield, +10% halo & +2 Shard/Warp pts',
    unlockHint: 'Reach 40 pts',
    coreColor: '#ff3ef2',
    trailColor: '#38f2ff',
    perks: {
      perfectRadiusMult: 1.0,
      captureRadiusMult: 1.1,
      launchSpeedMult: 1.0,
      feverThreshold: FEVER_STREAK_THRESHOLD,
      decayMult: 1.0,
      grazeMarginBonus: 0,
      grazePointBonus: 0,
      hazardForgiveness: 0,
      shardWarpBonus: 2,
      startWithShield: true,
    },
    isUnlocked: (s) => Math.max(s.bestScore, s.dailyBestScore) >= 40,
  },
];

export function getSkinDef(id: OrbSkinId): OrbSkinDef {
  return ORB_SKINS.find((s) => s.id === id) ?? ORB_SKINS[0];
}

/** Shard-purchasable cosmetic orb trails */
export const SHOP_TRAILS: readonly ShopTrailDef[] = [
  {
    id: 'ribbon',
    name: 'NEON RIBBON',
    desc: 'Classic smooth glowing comet wake',
    cost: 0,
    accent: '#38f2ff',
  },
  {
    id: 'lightning',
    name: 'LIGHTNING ARC',
    desc: 'Crackling high-voltage electric bolts',
    cost: 8,
    accent: '#7ce8ff',
  },
  {
    id: 'starburst',
    name: 'STARBURST',
    desc: 'Twinkling neon diamond star trail',
    cost: 12,
    accent: '#ffe156',
  },
  {
    id: 'matrix',
    name: 'MATRIX RAIN',
    desc: 'Cascading digital code droplets',
    cost: 18,
    accent: '#2dff9b',
  },
];

/** Shard-purchasable Web Audio synth soundtracks */
export const SHOP_AUDIO_THEMES: readonly ShopAudioDef[] = [
  {
    id: 'synthwave',
    name: 'SYNTHWAVE',
    desc: 'Driving neon bass, arps & retro drums',
    cost: 0,
    accent: '#ff3ef2',
  },
  {
    id: 'chiptune',
    name: 'CHIPTUNE 8-BIT',
    desc: 'Energetic retro square-wave arcade chiptune',
    cost: 10,
    accent: '#ffb830',
  },
  {
    id: 'deepspace',
    name: 'DEEP SPACE',
    desc: 'Hypnotic cosmic pads & crystalline bells',
    cost: 15,
    accent: '#a86bff',
  },
];

export function getTrailDef(id: TrailStyleId): ShopTrailDef {
  return SHOP_TRAILS.find((t) => t.id === id) ?? SHOP_TRAILS[0];
}

export function getAudioThemeDef(id: AudioThemeId): ShopAudioDef {
  return SHOP_AUDIO_THEMES.find((a) => a.id === id) ?? SHOP_AUDIO_THEMES[0];
}

export function getTierForScore(score: number): number {
  return Math.floor(Math.max(0, score) / 10);
}

export function getTierLabel(tier: number): string {
  if (tier < TIER_LABELS.length) return TIER_LABELS[tier];
  return `OVERDRIVE +${tier - TIER_LABELS.length + 1}`;
}

export function getPaletteForScore(score: number): Palette {
  const tier = getTierForScore(score) % PALETTES.length;
  return PALETTES[tier];
}

export function getMedalForScore(score: number): MedalTier {
  if (score >= 100) return 'prism';
  if (score >= 50) return 'gold';
  if (score >= 25) return 'silver';
  if (score >= 10) return 'bronze';
  return 'none';
}

export function getTodayDateString(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Deterministic PRNG seeded from a string (used for Daily Challenge mode) */
export function createSeededRngFromString(seedStr: string): () => number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return () => {
    h = (Math.imul(h, 1664525) + 1013904223) >>> 0;
    return h / 0xffffffff;
  };
}
