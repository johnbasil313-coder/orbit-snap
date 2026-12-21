import type { AudioThemeId, Palette, PersistentStats } from './types';

export type UniverseZoneId =
  | 'earth'
  | 'moon'
  | 'mars'
  | 'jupiter'
  | 'saturn'
  | 'neptune'
  | 'black_hole'
  | 'galaxy';

export interface ZoneMusicProfile {
  /** Fallback synth theme already available in SoundEngine today */
  fallbackTheme: AudioThemeId;
  /** Target musical scale & mood for future dedicated synth/stem production */
  musicalKey: string;
  baseBpm: number;
  mood: string;
  signatureInstrument: string;
}

export interface ZoneMechanicsProfile {
  /** Signature mechanical identity introduced or emphasized in this zone */
  signatureMechanic: string;
  launchSpeedMult: number;
  orbitSpeedMult: number;
  decayMult: number;
  driftWeight: number;
  blockerWeight: number;
  laserGateWeight: number;
  gravityWellWeight: number;
  specialRingWeight: number;
}

export interface ZoneVisualProfile {
  palette: Palette;
  /** Lightweight procedural skybox motif (deferred full art production until retention is validated) */
  skyboxMotif: string;
  parallaxLayers: readonly string[];
  ambientEffect: string;
}

export interface ZoneRewardDef {
  id: string;
  kind: 'trail' | 'skin' | 'audio' | 'badge';
  name: string;
  description: string;
}

export interface ZoneUnlockRule {
  /** Minimum best score OR cumulative progression milestone required */
  minBestScore: number;
  previousZoneId: UniverseZoneId | null;
  summary: string;
}

export interface UniverseZoneDef {
  id: UniverseZoneId;
  order: number;
  name: string;
  subtitle: string;
  status: 'planned' | 'playable';
  unlock: ZoneUnlockRule;
  visuals: ZoneVisualProfile;
  music: ZoneMusicProfile;
  mechanics: ZoneMechanicsProfile;
  reward: ZoneRewardDef;
}

/**
 * Universe Journey Progression Architecture
 * -----------------------------------------
 * 8 celestial environments ordered along a clear mastery curve.
 * Designed as pure data + engine hooks now while deferring expensive art/audio
 * production until D1/D7 retention and first-15s conversion are validated.
 */
export const UNIVERSE_ZONES: readonly UniverseZoneDef[] = [
  {
    id: 'earth',
    order: 1,
    name: 'EARTH',
    subtitle: 'Low Orbit Ascent',
    status: 'playable',
    unlock: {
      minBestScore: 0,
      previousZoneId: null,
      summary: 'Unlocked from start',
    },
    visuals: {
      palette: {
        name: 'Earth Horizon',
        bgTop: '#04091a',
        bgBottom: '#0b1e3d',
        grid: 'rgba(56, 242, 255, 0.06)',
        primary: '#38f2ff',
        secondary: '#4ea8de',
        accent: '#2dff9b',
        danger: '#ff3864',
      },
      skyboxMotif: 'Curved atmospheric blue limb glow & orbital satellite silhouettes',
      parallaxLayers: ['deep-stars', 'atmosphere-curve', 'leo-grid'],
      ambientEffect: 'Soft aurora shimmer ribbons',
    },
    music: {
      fallbackTheme: 'synthwave',
      musicalKey: 'A minor',
      baseBpm: 118,
      mood: 'Uplifting neon launch',
      signatureInstrument: 'Warm analog saw bass & sparkling arp',
    },
    mechanics: {
      signatureMechanic: 'Clean static orbits & green aiming onboarding',
      launchSpeedMult: 1.0,
      orbitSpeedMult: 1.0,
      decayMult: 1.0,
      driftWeight: 0.25,
      blockerWeight: 0.2,
      laserGateWeight: 0,
      gravityWellWeight: 0,
      specialRingWeight: 0.15,
    },
    reward: {
      id: 'badge_earth_pilot',
      kind: 'badge',
      name: 'ESCAPE VELOCITY',
      description: 'Cleared Earth Low Orbit milestone',
    },
  },
  {
    id: 'moon',
    order: 2,
    name: 'MOON',
    subtitle: 'Lunar Drift',
    status: 'planned',
    unlock: {
      minBestScore: 10,
      previousZoneId: 'earth',
      summary: 'Reach 10 pts in Earth',
    },
    visuals: {
      palette: {
        name: 'Lunar Silver',
        bgTop: '#070914',
        bgBottom: '#15192e',
        grid: 'rgba(196, 214, 255, 0.055)',
        primary: '#d9e6ff',
        secondary: '#8ea4d2',
        accent: '#72efdd',
        danger: '#ff4d6d',
      },
      skyboxMotif: 'Cratered silver horizon with Earthrise silhouette in deep space',
      parallaxLayers: ['crisp-starfield', 'earthrise-disc', 'lunar-dust'],
      ambientEffect: 'Low-gravity floating regolith motes',
    },
    music: {
      fallbackTheme: 'deepspace',
      musicalKey: 'D Dorian',
      baseBpm: 104,
      mood: 'Weightless crystalline bounce',
      signatureInstrument: 'Glass bell chimes & buoyant sub-pulse',
    },
    mechanics: {
      signatureMechanic: 'Low-G extended flight hangtime & gentle horizontal orbit drift',
      launchSpeedMult: 0.92,
      orbitSpeedMult: 0.95,
      decayMult: 1.12,
      driftWeight: 0.55,
      blockerWeight: 0.35,
      laserGateWeight: 0,
      gravityWellWeight: 0.1,
      specialRingWeight: 0.25,
    },
    reward: {
      id: 'trail_lunar_halo',
      kind: 'trail',
      name: 'LUNAR HALO',
      description: 'Silver crescent dust rings trailing behind the orb',
    },
  },
  {
    id: 'mars',
    order: 3,
    name: 'MARS',
    subtitle: 'Crimson Dust',
    status: 'planned',
    unlock: {
      minBestScore: 20,
      previousZoneId: 'moon',
      summary: 'Reach 20 pts',
    },
    visuals: {
      palette: {
        name: 'Martian Rust',
        bgTop: '#160705',
        bgBottom: '#2d110a',
        grid: 'rgba(255, 134, 72, 0.06)',
        primary: '#ff8547',
        secondary: '#ff5d73',
        accent: '#ffe156',
        danger: '#ff2e4c',
      },
      skyboxMotif: 'Rust-red canyon haze & Phobos/Deimos twin moons',
      parallaxLayers: ['amber-stars', 'dust-storm-streaks', 'twin-moons'],
      ambientEffect: 'Crosswind amber sand particles',
    },
    music: {
      fallbackTheme: 'synthwave',
      musicalKey: 'E Phrygian',
      baseBpm: 124,
      mood: 'Gritty desert synth drive',
      signatureInstrument: 'Distorted acid bass & punchy tom groove',
    },
    mechanics: {
      signatureMechanic: 'Moving orbits, Crimson Satellite Blockers & periodic solar-wind push',
      launchSpeedMult: 1.03,
      orbitSpeedMult: 1.06,
      decayMult: 0.95,
      driftWeight: 0.8,
      blockerWeight: 0.75,
      laserGateWeight: 0.15,
      gravityWellWeight: 0,
      specialRingWeight: 0.35,
    },
    reward: {
      id: 'skin_red_giant',
      kind: 'skin',
      name: 'RED GIANT',
      description: 'Ember-core orb with warm solar flare halo',
    },
  },
  {
    id: 'jupiter',
    order: 4,
    name: 'JUPITER',
    subtitle: 'Storm Bands',
    status: 'planned',
    unlock: {
      minBestScore: 30,
      previousZoneId: 'mars',
      summary: 'Reach 30 pts',
    },
    visuals: {
      palette: {
        name: 'Jovian Tempest',
        bgTop: '#170c06',
        bgBottom: '#2d1a0f',
        grid: 'rgba(255, 194, 92, 0.06)',
        primary: '#ffb830',
        secondary: '#e07a5f',
        accent: '#38f2ff',
        danger: '#ff3855',
      },
      skyboxMotif: 'Swirling amber/cream cloud bands & Great Red Spot vortex',
      parallaxLayers: ['cloud-bands', 'lightning-sheets', 'storm-vortex'],
      ambientEffect: 'Distant atmospheric lightning flashes',
    },
    music: {
      fallbackTheme: 'chiptune',
      musicalKey: 'C minor',
      baseBpm: 130,
      mood: 'High-voltage storm surge',
      signatureInstrument: 'Propulsive brassy synth stabs & syncopated arps',
    },
    mechanics: {
      signatureMechanic: 'Turbo 2× slipstream rings & fast elliptical jetstream orbits',
      launchSpeedMult: 1.08,
      orbitSpeedMult: 1.12,
      decayMult: 0.9,
      driftWeight: 0.9,
      blockerWeight: 0.7,
      laserGateWeight: 0.35,
      gravityWellWeight: 0.25,
      specialRingWeight: 0.65,
    },
    reward: {
      id: 'trail_cyclone',
      kind: 'trail',
      name: 'JOVIAN CYCLONE',
      description: 'Spiral golden-lightning slipstream wake',
    },
  },
  {
    id: 'saturn',
    order: 5,
    name: 'SATURN',
    subtitle: 'Ringed Horizon',
    status: 'planned',
    unlock: {
      minBestScore: 40,
      previousZoneId: 'jupiter',
      summary: 'Reach 40 pts',
    },
    visuals: {
      palette: {
        name: 'Cassini Gold',
        bgTop: '#0d0c18',
        bgBottom: '#1c192d',
        grid: 'rgba(246, 213, 134, 0.06)',
        primary: '#f6d586',
        secondary: '#64dfdf',
        accent: '#c77dff',
        danger: '#ff3864',
      },
      skyboxMotif: 'Diagonal crystalline ice-ring bands refracting starlight',
      parallaxLayers: ['deep-stars', 'icy-ring-arcs', 'ice-prism-glints'],
      ambientEffect: 'Sparkling ice-crystal ring dust',
    },
    music: {
      fallbackTheme: 'deepspace',
      musicalKey: 'F# minor',
      baseBpm: 122,
      mood: 'Majestic crystalline precision',
      signatureInstrument: 'Shimmering FM bells & polyrhythmic hi-hats',
    },
    mechanics: {
      signatureMechanic: 'Pulsing Laser Gates & Glitch-Flip rings synced to rhythm cycles',
      launchSpeedMult: 1.05,
      orbitSpeedMult: 1.14,
      decayMult: 0.88,
      driftWeight: 0.85,
      blockerWeight: 0.65,
      laserGateWeight: 0.8,
      gravityWellWeight: 0.2,
      specialRingWeight: 0.7,
    },
    reward: {
      id: 'audio_cassini',
      kind: 'audio',
      name: 'CASSINI ECHO',
      description: 'Crystalline polyrhythmic soundtrack theme',
    },
  },
  {
    id: 'neptune',
    order: 6,
    name: 'NEPTUNE',
    subtitle: 'Cryo Vortex',
    status: 'planned',
    unlock: {
      minBestScore: 55,
      previousZoneId: 'saturn',
      summary: 'Reach 55 pts',
    },
    visuals: {
      palette: {
        name: 'Abyssal Azure',
        bgTop: '#020b1c',
        bgBottom: '#062044',
        grid: 'rgba(0, 217, 255, 0.065)',
        primary: '#00d9ff',
        secondary: '#4361ee',
        accent: '#72efdd',
        danger: '#ff3864',
      },
      skyboxMotif: 'Supersonic cobalt ice winds & frozen diamond haze',
      parallaxLayers: ['deep-azure-fog', 'cryo-streaks', 'frost-sparks'],
      ambientEffect: 'High-altitude crystalline wind streaks',
    },
    music: {
      fallbackTheme: 'deepspace',
      musicalKey: 'B minor',
      baseBpm: 128,
      mood: 'Hypnotic sub-zero velocity',
      signatureInstrument: 'Detuned icy plucks & sweeping resonant pads',
    },
    mechanics: {
      signatureMechanic: 'Breathing cryo-orbits, accelerated ring decay & narrow graze corridors',
      launchSpeedMult: 1.1,
      orbitSpeedMult: 1.18,
      decayMult: 0.82,
      driftWeight: 0.95,
      blockerWeight: 0.8,
      laserGateWeight: 0.65,
      gravityWellWeight: 0.45,
      specialRingWeight: 0.65,
    },
    reward: {
      id: 'trail_frostbite',
      kind: 'trail',
      name: 'CRYO SHATTER',
      description: 'Crystalline cyan ice-shard wake',
    },
  },
  {
    id: 'black_hole',
    order: 7,
    name: 'BLACK HOLE',
    subtitle: 'Event Horizon',
    status: 'planned',
    unlock: {
      minBestScore: 75,
      previousZoneId: 'neptune',
      summary: 'Reach 75 pts',
    },
    visuals: {
      palette: {
        name: 'Singularity Violet',
        bgTop: '#05010d',
        bgBottom: '#140526',
        grid: 'rgba(157, 78, 221, 0.075)',
        primary: '#c77dff',
        secondary: '#9d4edd',
        accent: '#ffe156',
        danger: '#ff2a6d',
      },
      skyboxMotif: 'Warped accretion disk halo bending background starlight',
      parallaxLayers: ['lensed-stars', 'accretion-glow', 'horizon-rings'],
      ambientEffect: 'Gravitational lensing pulse on bullet-time graze',
    },
    music: {
      fallbackTheme: 'synthwave',
      musicalKey: 'G harmonic minor',
      baseBpm: 134,
      mood: 'Relativistic high-stakes tension',
      signatureInstrument: 'Deep sub-octave drone & time-stretched arp',
    },
    mechanics: {
      signatureMechanic: 'Curved Gravity Well slingshots & amplified Bullet-Time Graze chains',
      launchSpeedMult: 1.12,
      orbitSpeedMult: 1.22,
      decayMult: 0.8,
      driftWeight: 0.95,
      blockerWeight: 0.85,
      laserGateWeight: 0.6,
      gravityWellWeight: 0.95,
      specialRingWeight: 0.75,
    },
    reward: {
      id: 'skin_singularity',
      kind: 'skin',
      name: 'SINGULARITY',
      description: 'Obsidian event-horizon core with ultraviolet corona',
    },
  },
  {
    id: 'galaxy',
    order: 8,
    name: 'GALAXY',
    subtitle: 'Supercluster Overdrive',
    status: 'planned',
    unlock: {
      minBestScore: 100,
      previousZoneId: 'black_hole',
      summary: 'Reach 100 pts (Prism Medal)',
    },
    visuals: {
      palette: {
        name: 'Prismatic Nebula',
        bgTop: '#070316',
        bgBottom: '#180933',
        grid: 'rgba(255, 62, 242, 0.07)',
        primary: '#ff3ef2',
        secondary: '#38f2ff',
        accent: '#ffe156',
        danger: '#ff2a6d',
      },
      skyboxMotif: 'Spiral supercluster nebula arms & prismatic star clusters',
      parallaxLayers: ['spiral-nebula', 'prismatic-stars', 'hyper-grid'],
      ambientEffect: 'Iridescent nebula shimmer & warp streak parallax',
    },
    music: {
      fallbackTheme: 'synthwave',
      musicalKey: 'E minor (modulating)',
      baseBpm: 140,
      mood: 'Euphoric cosmic mastery',
      signatureInstrument: 'Full layered synthwave/chiptune/space crescendo',
    },
    mechanics: {
      signatureMechanic: 'All mechanics combined with Warp chain cascades & endless prestige scaling',
      launchSpeedMult: 1.15,
      orbitSpeedMult: 1.26,
      decayMult: 0.78,
      driftWeight: 1.0,
      blockerWeight: 0.95,
      laserGateWeight: 0.75,
      gravityWellWeight: 0.85,
      specialRingWeight: 0.85,
    },
    reward: {
      id: 'badge_nova_crown',
      kind: 'badge',
      name: 'GALAXY SOVEREIGN',
      description: 'Prestige crown badge for conquering all 8 cosmic zones',
    },
  },
];

export function getUniverseZone(id: UniverseZoneId): UniverseZoneDef {
  return UNIVERSE_ZONES.find((z) => z.id === id) ?? UNIVERSE_ZONES[0];
}

export function isZoneUnlocked(zone: UniverseZoneDef, stats: Pick<PersistentStats, 'bestScore' | 'dailyBestScore'>): boolean {
  const peak = Math.max(stats.bestScore, stats.dailyBestScore);
  return peak >= zone.unlock.minBestScore;
}

export function getUnlockedZones(stats: Pick<PersistentStats, 'bestScore' | 'dailyBestScore'>): UniverseZoneDef[] {
  return UNIVERSE_ZONES.filter((z) => isZoneUnlocked(z, stats));
}

export function getNextLockedZone(
  stats: Pick<PersistentStats, 'bestScore' | 'dailyBestScore'>
): { zone: UniverseZoneDef; remainingScore: number } | null {
  const peak = Math.max(stats.bestScore, stats.dailyBestScore);
  const next = UNIVERSE_ZONES.find((z) => peak < z.unlock.minBestScore);
  if (!next) return null;
  return { zone: next, remainingScore: Math.max(0, next.unlock.minBestScore - peak) };
}
