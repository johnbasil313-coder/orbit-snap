import { BASE_NEUTRAL_PERKS, ORB_SKINS, SHOP_TRAILS } from './constants';
import type {
  OrbSkinDef,
  OrbSkinId,
  PersistentStats,
  ProfileFrameDef,
  ProfileFrameId,
  ShopTrailDef,
  TrailColorDef,
  TrailColorId,
  TrailStyleId,
} from './types';

export const ORB_RENTAL_COST = 10;
export const ORB_RENTAL_RUNS = 3;
export const AD_TRIAL_RUNS = 3;
export const DAILY_AD_BONUS_SHARDS = 8;
export const MAX_DAILY_DOUBLE_SHARDS = 3;
export const REVIVE_SHARD_COSTS: readonly [number, number] = [25, 50];
export const MAX_REVIVES_PER_RUN = 2;
export const REVIVE_COUNTDOWN_SECONDS = 3.0;

export interface LegendarySetDef {
  id: 'cosmic_sovereign';
  name: string;
  desc: string;
  cost: number;
  orbId: OrbSkinId;
  trailId: TrailStyleId;
  trailColorId: TrailColorId;
  frameId: ProfileFrameId;
}

export const LEGENDARY_SET: LegendarySetDef = {
  id: 'cosmic_sovereign',
  name: 'COSMIC SOVEREIGN SET',
  desc: 'Eclipse Orb + Cosmic Dust Trail + Royal Gold Tint + Solar Halo Frame',
  cost: 250,
  orbId: 'eclipse',
  trailId: 'cosmic_dust',
  trailColorId: 'royal_gold',
  frameId: 'solar_halo',
};

function getClassicBest(stats: PersistentStats): number {
  return Math.max(stats.bestScore, stats.topEndless[0]?.score ?? 0);
}

function getEffectiveHighestRound(stats: PersistentStats): number {
  const fromScore = Math.floor(Math.max(stats.bestScore, stats.dailyBestScore) / 10) + 1;
  return Math.max(stats.highestRoundReached || 1, fromScore);
}

/** 9 new Alpha 1.4-1.5 cosmetic orbs (13 total with the 4 existing milestone perk orbs) */
export const NEW_COSMETIC_ORBS: readonly OrbSkinDef[] = [
  {
    id: 'inferno',
    name: 'INFERNO',
    perkTitle: 'COSMETIC',
    perkDesc: 'Molten crimson-amber core with glowing ember sparks',
    abilityBullets: ['Visual cosmetic orb (neutral physics)', 'Animated molten corona & embers'],
    unlockHint: 'Unlock in Shop for 25 Shards',
    unlockKind: 'shards',
    shardCost: 25,
    coreColor: '#ff5722',
    trailColor: '#ff9800',
    secondaryColor: '#ffd54f',
    perks: BASE_NEUTRAL_PERKS,
    isUnlocked: (s) => s.ownedOrbs.includes('inferno'),
    getProgressText: (s) => (s.ownedOrbs.includes('inferno') ? 'Owned' : '◆ 25'),
  },
  {
    id: 'frost',
    name: 'FROST',
    perkTitle: 'COSMETIC',
    perkDesc: 'Crystalline glacial core with rotating frost prism',
    abilityBullets: ['Visual cosmetic orb (neutral physics)', 'Animated icy diamond facets'],
    unlockHint: 'Unlock in Shop for 40 Shards',
    unlockKind: 'shards',
    shardCost: 40,
    coreColor: '#80e5ff',
    trailColor: '#b8f3ff',
    secondaryColor: '#ffffff',
    perks: BASE_NEUTRAL_PERKS,
    isUnlocked: (s) => s.ownedOrbs.includes('frost'),
    getProgressText: (s) => (s.ownedOrbs.includes('frost') ? 'Owned' : '◆ 40'),
  },
  {
    id: 'terra',
    name: 'TERRA',
    perkTitle: 'COSMETIC',
    perkDesc: 'Emerald biosphere orb with orbiting jade satellites',
    abilityBullets: ['Visual cosmetic orb (neutral physics)', 'Animated jade-cyan biosphere ring'],
    unlockHint: 'Unlock in Shop for 60 Shards',
    unlockKind: 'shards',
    shardCost: 60,
    coreColor: '#2dff9b',
    trailColor: '#00d4aa',
    secondaryColor: '#9cffd0',
    perks: BASE_NEUTRAL_PERKS,
    isUnlocked: (s) => s.ownedOrbs.includes('terra'),
    getProgressText: (s) => (s.ownedOrbs.includes('terra') ? 'Owned' : '◆ 60'),
  },
  {
    id: 'saturn',
    name: 'SATURN',
    perkTitle: 'COSMETIC',
    perkDesc: 'Golden ringed gas giant with tilted luminous rings',
    abilityBullets: ['Visual cosmetic orb (neutral physics)', 'Animated tilted planetary halo'],
    unlockHint: 'Unlock in Shop for 80 Shards',
    unlockKind: 'shards',
    shardCost: 80,
    coreColor: '#ffd166',
    trailColor: '#ffb703',
    secondaryColor: '#ffe8a3',
    perks: BASE_NEUTRAL_PERKS,
    isUnlocked: (s) => s.ownedOrbs.includes('saturn'),
    getProgressText: (s) => (s.ownedOrbs.includes('saturn') ? 'Owned' : '◆ 80'),
  },
  {
    id: 'eclipse',
    name: 'ECLIPSE',
    perkTitle: 'COSMETIC',
    perkDesc: 'Obsidian umbra core with blazing solar-gold corona',
    abilityBullets: ['Visual cosmetic orb (neutral physics)', 'Animated solar eclipse rim'],
    unlockHint: 'Unlock in Shop for 100 Shards',
    unlockKind: 'shards',
    shardCost: 100,
    coreColor: '#ff9f1c',
    trailColor: '#a86bff',
    secondaryColor: '#120826',
    perks: BASE_NEUTRAL_PERKS,
    isUnlocked: (s) => s.ownedOrbs.includes('eclipse'),
    getProgressText: (s) => (s.ownedOrbs.includes('eclipse') ? 'Owned' : '◆ 100'),
  },
  {
    id: 'thunder_god',
    name: 'THUNDER GOD',
    perkTitle: 'AD PREMIUM',
    perkDesc: 'Crackling cobalt-gold lightning orb (3-run trial via 1 rewarded ad)',
    abilityBullets: ['Visual cosmetic orb (neutral physics)', '3 rewarded ads to keep forever'],
    unlockHint: '3 rewarded ads (1 ad = 3-run trial + progress)',
    unlockKind: 'ads',
    adCost: 3,
    coreColor: '#4cc9f0',
    trailColor: '#ffe156',
    secondaryColor: '#ffffff',
    perks: BASE_NEUTRAL_PERKS,
    isUnlocked: (s) =>
      s.ownedOrbs.includes('thunder_god') || (s.adUnlockProgress.thunder_god ?? 0) >= 3,
    getProgressText: (s) => {
      const p = s.adUnlockProgress.thunder_god ?? 0;
      return s.ownedOrbs.includes('thunder_god') || p >= 3 ? 'Owned' : `${p}/3 ads`;
    },
  },
  {
    id: 'galaxy',
    name: 'GALAXY',
    perkTitle: 'AD PREMIUM',
    perkDesc: 'Swirling cosmic spiral nebula core (3-run trial via 1 rewarded ad)',
    abilityBullets: ['Visual cosmetic orb (neutral physics)', '5 rewarded ads to keep forever'],
    unlockHint: '5 rewarded ads (1 ad = 3-run trial + progress)',
    unlockKind: 'ads',
    adCost: 5,
    coreColor: '#c77dff',
    trailColor: '#38f2ff',
    secondaryColor: '#ff4fd8',
    perks: BASE_NEUTRAL_PERKS,
    isUnlocked: (s) => s.ownedOrbs.includes('galaxy') || (s.adUnlockProgress.galaxy ?? 0) >= 5,
    getProgressText: (s) => {
      const p = s.adUnlockProgress.galaxy ?? 0;
      return s.ownedOrbs.includes('galaxy') || p >= 5 ? 'Owned' : `${p}/5 ads`;
    },
  },
  {
    id: 'black_hole',
    name: 'BLACK HOLE',
    perkTitle: '100 CLASSIC',
    perkDesc: 'Void singularity with glowing violet-white accretion disk',
    abilityBullets: ['Visual cosmetic orb (neutral physics)', 'Unlocks at 100 Classic Endless points'],
    unlockHint: 'Score 100 Classic points in Endless',
    unlockKind: 'milestone',
    classicScoreMilestone: 100,
    coreColor: '#a86bff',
    trailColor: '#7b2cbf',
    secondaryColor: '#05020d',
    perks: BASE_NEUTRAL_PERKS,
    isUnlocked: (s) => getClassicBest(s) >= 100 || s.ownedOrbs.includes('black_hole'),
    getProgressText: (s) => {
      const best = getClassicBest(s);
      return best >= 100 || s.ownedOrbs.includes('black_hole') ? 'Unlocked' : `${best}/100 Classic`;
    },
  },
  {
    id: 'celestial_king',
    name: 'CELESTIAL KING',
    perkTitle: '200 CLASSIC',
    perkDesc: 'Sovereign prismatic star core with golden crown halo',
    abilityBullets: ['Visual cosmetic orb (neutral physics)', 'Unlocks at 200 Classic Endless points'],
    unlockHint: 'Score 200 Classic points in Endless',
    unlockKind: 'milestone',
    classicScoreMilestone: 200,
    coreColor: '#ffe156',
    trailColor: '#ff3ef2',
    secondaryColor: '#38f2ff',
    perks: BASE_NEUTRAL_PERKS,
    isUnlocked: (s) => getClassicBest(s) >= 200 || s.ownedOrbs.includes('celestial_king'),
    getProgressText: (s) => {
      const best = getClassicBest(s);
      return best >= 200 || s.ownedOrbs.includes('celestial_king')
        ? 'Unlocked'
        : `${best}/200 Classic`;
    },
  },
];

/** Full 13-orb catalog (4 existing milestone perk orbs + 9 new cosmetic orbs) */
export const ALL_ORBS: readonly OrbSkinDef[] = [...ORB_SKINS, ...NEW_COSMETIC_ORBS];

export const VALID_ORB_IDS = new Set<OrbSkinId>(ALL_ORBS.map((o) => o.id));

export function getAnyOrbDef(id: OrbSkinId): OrbSkinDef {
  return ALL_ORBS.find((o) => o.id === id) ?? ALL_ORBS[0];
}

/** 11 new Alpha 1.4-1.5 trails (15 total with the 4 existing trails) */
export const NEW_SHOP_TRAILS: readonly ShopTrailDef[] = [
  {
    id: 'firestorm',
    name: 'FIRESTORM',
    desc: 'Roaring ember flame ribbon & sparks',
    cost: 15,
    accent: '#ff6d00',
    unlockKind: 'shards',
  },
  {
    id: 'aurora',
    name: 'AURORA',
    desc: 'Northern lights emerald-cyan-violet wave',
    cost: 25,
    accent: '#2dff9b',
    unlockKind: 'shards',
  },
  {
    id: 'ice_shatter',
    name: 'ICE SHATTER',
    desc: 'Crystalline frost shards glimmering behind you',
    cost: 35,
    accent: '#80e5ff',
    unlockKind: 'shards',
  },
  {
    id: 'rainbow_rush',
    name: 'RAINBOW RUSH',
    desc: 'Vivid high-chroma prismatic speed ribbon',
    cost: 50,
    accent: '#ff3ef2',
    unlockKind: 'shards',
  },
  {
    id: 'solar_flare',
    name: 'SOLAR FLARE',
    desc: 'Radiant golden-orange corona pulses',
    cost: 75,
    accent: '#ffb830',
    unlockKind: 'shards',
  },
  {
    id: 'cosmic_dust',
    name: 'COSMIC DUST',
    desc: 'Deep nebula stardust mist & diamond glints',
    cost: 100,
    accent: '#c77dff',
    unlockKind: 'shards',
  },
  {
    id: 'phantom',
    name: 'PHANTOM',
    desc: 'Ethereal spectral afterimage rings (2 rewarded ads)',
    cost: 0,
    accent: '#72efdd',
    unlockKind: 'ads',
    adCost: 2,
  },
  {
    id: 'dragon_breath',
    name: 'DRAGON BREATH',
    desc: 'Twin crimson-jade spiraling flame wake (3 rewarded ads)',
    cost: 0,
    accent: '#ff3864',
    unlockKind: 'ads',
    adCost: 3,
  },
  {
    id: 'supernova',
    name: 'SUPERNOVA',
    desc: 'Radiant magenta-gold starburst shockwaves (5 rewarded ads)',
    cost: 0,
    accent: '#ffe156',
    unlockKind: 'ads',
    adCost: 5,
  },
  {
    id: 'dark_matter',
    name: 'DARK MATTER',
    desc: 'Obsidian void wake with violet rim (Reach Round 10)',
    cost: 0,
    accent: '#a86bff',
    unlockKind: 'milestone',
    roundMilestone: 10,
  },
  {
    id: 'winter_solstice',
    name: 'WINTER SOLSTICE',
    desc: 'Seasonal frost-gold comet snow & starlight',
    cost: 100,
    accent: '#9cf8ff',
    unlockKind: 'seasonal',
    seasonalTag: 'SEASONAL',
  },
];

/** Full 15-trail catalog (4 existing trails with frozen prices + 11 new trails) */
export const ALL_TRAILS: readonly ShopTrailDef[] = [
  ...SHOP_TRAILS.map((t) => ({
    ...t,
    unlockKind: (t.cost === 0 ? 'free' : 'shards') as 'free' | 'shards',
  })),
  {id:'lunar', name:'LUNAR TRAIL', desc:'Twin ribbons of silver stardust • Reach the Moon',accent:'#baeaff', cost:0, unlockKind:'milestone'},
  ...NEW_SHOP_TRAILS,
];

export const VALID_TRAIL_IDS = new Set<TrailStyleId>(ALL_TRAILS.map((t) => t.id));

export function getAnyTrailDef(id: TrailStyleId): ShopTrailDef {
  return ALL_TRAILS.find((t) => t.id === id) ?? ALL_TRAILS[0];
}

/** 20-shard unlockable Trail Color Tints */
export const TRAIL_COLORS: readonly TrailColorDef[] = [
  {
    id: 'default',
    name: 'AUTO MATCH',
    desc: 'Matches your active orb & trail palette',
    cost: 0,
    hex: null,
    swatch: 'linear-gradient(135deg, #38f2ff, #ff3ef2)',
  },
  {
    id: 'neon_cyan',
    name: 'HYPER CYAN',
    desc: 'Pure laser cyan tint on any trail',
    cost: 20,
    hex: '#38f2ff',
    swatch: '#38f2ff',
  },
  {
    id: 'crimson_blaze',
    name: 'CRIMSON BLAZE',
    desc: 'Fiery ruby-red tint on any trail',
    cost: 20,
    hex: '#ff3864',
    swatch: '#ff3864',
  },
  {
    id: 'emerald_pulse',
    name: 'EMERALD PULSE',
    desc: 'Electric mint-emerald tint on any trail',
    cost: 20,
    hex: '#2dff9b',
    swatch: '#2dff9b',
  },
  {
    id: 'royal_gold',
    name: 'ROYAL GOLD',
    desc: 'Luminous sovereign gold tint on any trail',
    cost: 20,
    hex: '#ffe156',
    swatch: '#ffe156',
  },
  {
    id: 'ultraviolet',
    name: 'ULTRAVIOLET',
    desc: 'Electric cosmic violet tint on any trail',
    cost: 20,
    hex: '#b56bff',
    swatch: '#b56bff',
  },
];

export const VALID_TRAIL_COLOR_IDS = new Set<TrailColorId>(TRAIL_COLORS.map((c) => c.id));

export function getTrailColorDef(id: TrailColorId): TrailColorDef {
  return TRAIL_COLORS.find((c) => c.id === id) ?? TRAIL_COLORS[0];
}

/** 50-shard unlockable Animated Profile Frames */
export const PROFILE_FRAMES: readonly ProfileFrameDef[] = [
  {
    id: 'none',
    name: 'STANDARD',
    desc: 'Clean neon border',
    cost: 0,
    accent: '#38f2ff',
    cssClass: '',
  },
  {
    id: 'plasma_pulse',
    name: 'PLASMA PULSE',
    desc: 'Animated cyan-magenta neon shimmer frame',
    cost: 50,
    accent: '#38f2ff',
    cssClass: 'frame-plasma',
  },
  {
    id: 'solar_halo',
    name: 'SOLAR HALO',
    desc: 'Animated golden crown glow frame',
    cost: 50,
    accent: '#ffe156',
    cssClass: 'frame-solar',
  },
  {
    id: 'prism_ring',
    name: 'PRISM SPECTRUM',
    desc: 'Animated full-spectrum orbital frame',
    cost: 50,
    accent: '#ff3ef2',
    cssClass: 'frame-prism',
  },
];

export const VALID_PROFILE_FRAME_IDS = new Set<ProfileFrameId>(PROFILE_FRAMES.map((f) => f.id));

export function getProfileFrameDef(id: ProfileFrameId): ProfileFrameDef {
  return PROFILE_FRAMES.find((f) => f.id === id) ?? PROFILE_FRAMES[0];
}

export function isOrbPermanentlyUnlocked(id: OrbSkinId, stats: PersistentStats): boolean {
  const def = getAnyOrbDef(id);
  return def.isUnlocked(stats);
}

export function isTrailPermanentlyUnlocked(id: TrailStyleId, stats: PersistentStats): boolean {
  if (id === 'lunar') return stats.expeditionJumps >= 10;
  if (stats.ownedTrails.includes(id)) return true;
  const def = getAnyTrailDef(id);
  if (def.unlockKind === 'free') return true;
  if (def.unlockKind === 'ads' && def.adCost) {
    return (stats.adUnlockProgress[id] ?? 0) >= def.adCost;
  }
  if (def.unlockKind === 'milestone' && def.roundMilestone) {
    return getEffectiveHighestRound(stats) >= def.roundMilestone;
  }
  return false;
}

export function getTrailProgressText(id: TrailStyleId, stats: PersistentStats): string {
  if (isTrailPermanentlyUnlocked(id, stats)) return 'Owned';
  if (id === 'lunar') return stats.expeditionJumps + '/10 jumps';
  const def = getAnyTrailDef(id);
  if (def.unlockKind === 'ads' && def.adCost) {
    return `${stats.adUnlockProgress[id] ?? 0}/${def.adCost} ads`;
  }
  if (def.unlockKind === 'milestone' && def.roundMilestone) {
    return `R${getEffectiveHighestRound(stats)}/R${def.roundMilestone}`;
  }
  return `◆ ${def.cost}`;
}

export function getEffectiveOrbId(stats: PersistentStats): OrbSkinId {
  if (
    stats.activeOrbTrial &&
    stats.activeOrbTrial.runsRemaining > 0 &&
    VALID_ORB_IDS.has(stats.activeOrbTrial.itemId as OrbSkinId)
  ) {
    return stats.activeOrbTrial.itemId as OrbSkinId;
  }
  return stats.selectedSkin;
}

export function getEffectiveTrailId(stats: PersistentStats): TrailStyleId {
  if (
    stats.activeTrailTrial &&
    stats.activeTrailTrial.runsRemaining > 0 &&
    VALID_TRAIL_IDS.has(stats.activeTrailTrial.itemId as TrailStyleId)
  ) {
    return stats.activeTrailTrial.itemId as TrailStyleId;
  }
  return stats.selectedTrail;
}
