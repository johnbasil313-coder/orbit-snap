import { createSeededRngFromString } from './constants';
import type {
  CosmeticAuraDef,
  CosmeticAuraId,
  DailyMissionProgress,
  DailyMissionState,
  GameMode,
  PersistentStats,
} from './types';

/** Strictly visual orb aura cosmetics unlocked through persistent XP levels (zero gameplay advantage) */
export const COSMETIC_AURAS: readonly CosmeticAuraDef[] = [
  {
    id: 'none',
    name: 'CLASSIC',
    desc: 'Clean signature orb glow',
    unlockLevel: 1,
    accent: '#38f2ff',
  },
  {
    id: 'stardust',
    name: 'STARDUST RING',
    desc: 'Orbiting cyan-gold starlight motes around your orb',
    unlockLevel: 2,
    accent: '#ffe156',
  },
  {
    id: 'comet_halo',
    name: 'COMET HALO',
    desc: 'Twin counter-rotating plasma arcs around your orb',
    unlockLevel: 4,
    accent: '#38f2ff',
  },
  {
    id: 'nebula_crown',
    name: 'NEBULA CROWN',
    desc: 'Luminous violet-magenta cosmic aura ring',
    unlockLevel: 6,
    accent: '#ff4fd8',
  },
  {
    id: 'nova_flare',
    name: 'NOVA FLARE',
    desc: 'Radiant solar corona star points around your orb',
    unlockLevel: 9,
    accent: '#ff9f1c',
  },
  {
    id: 'eclipse_ring',
    name: 'ECLIPSE RING',
    desc: 'Dual harmonic prism rings for veteran pilots',
    unlockLevel: 12,
    accent: '#a86bff',
  },
];

export const VALID_AURAS = new Set<CosmeticAuraId>(COSMETIC_AURAS.map((a) => a.id));

export function getCosmeticAuraDef(id: CosmeticAuraId): CosmeticAuraDef {
  return COSMETIC_AURAS.find((a) => a.id === id) ?? COSMETIC_AURAS[0];
}

export interface PilotTitleDef {
  minLevel: number;
  title: string;
}

export const PILOT_TITLES: readonly PilotTitleDef[] = [
  { minLevel: 1, title: 'CADET' },
  { minLevel: 3, title: 'SLINGSHOT' },
  { minLevel: 5, title: 'STARGAZER' },
  { minLevel: 8, title: 'ORBIT ACE' },
  { minLevel: 12, title: 'SUPERNOVA' },
  { minLevel: 16, title: 'GALACTIC' },
];

export function getPilotTitleForLevel(level: number): string {
  let current = PILOT_TITLES[0].title;
  for (const t of PILOT_TITLES) {
    if (level >= t.minLevel) current = t.title;
  }
  return current;
}

/** Sanitizes optional local guest nickname (never transmitted; max 14 clean chars) */
export function sanitizeGuestNickname(raw?: string | null): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[^A-Za-z0-9 _-]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 14);
}

/** XP required to advance from `level` to `level + 1` */
export function xpForNextLevel(level: number): number {
  const lvl = Math.max(1, Math.floor(level));
  return 80 + (lvl - 1) * 45 + Math.floor((lvl - 1) / 3) * 20;
}

export interface LevelProgressInfo {
  level: number;
  totalXp: number;
  xpIntoLevel: number;
  xpForNext: number;
  ratio: number;
  pilotTitle: string;
}

/** Computes level & within-level XP progress deterministically from total persistent XP */
export function getLevelProgress(totalXp: number): LevelProgressInfo {
  const safeXp = Math.max(0, Math.floor(Number.isFinite(totalXp) ? totalXp : 0));
  let level = 1;
  let remaining = safeXp;
  while (level < 99) {
    const needed = xpForNextLevel(level);
    if (remaining < needed) {
      return {
        level,
        totalXp: safeXp,
        xpIntoLevel: remaining,
        xpForNext: needed,
        ratio: needed > 0 ? remaining / needed : 1,
        pilotTitle: getPilotTitleForLevel(level),
      };
    }
    remaining -= needed;
    level += 1;
  }
  const capNeeded = xpForNextLevel(99);
  return {
    level: 99,
    totalXp: safeXp,
    xpIntoLevel: capNeeded,
    xpForNext: capNeeded,
    ratio: 1,
    pilotTitle: getPilotTitleForLevel(99),
  };
}

export function getUnlockedAurasForLevel(level: number): CosmeticAuraId[] {
  return COSMETIC_AURAS.filter((a) => level >= a.unlockLevel).map((a) => a.id);
}

export function isAuraUnlocked(id: CosmeticAuraId, level: number): boolean {
  const def = getCosmeticAuraDef(id);
  return level >= def.unlockLevel;
}

export interface NextUnlockInfo {
  label: string;
  detail: string;
  progressRatio: number;
  xpNeeded?: number;
}

/** Returns a concise, motivating "Next Unlock" target for uncluttered Home & Game Over UI */
export function getNextUnlockInfo(stats: PersistentStats): NextUnlockInfo {
  const lvl = getLevelProgress(stats.xp);
  const nextAura = COSMETIC_AURAS.find((a) => a.unlockLevel > lvl.level);
  if (nextAura) {
    // Compute exact XP remaining until nextAura.unlockLevel
    let xpRem = lvl.xpForNext - lvl.xpIntoLevel;
    for (let l = lvl.level + 1; l < nextAura.unlockLevel; l++) {
      xpRem += xpForNextLevel(l);
    }
    const levelsSpan = nextAura.unlockLevel - lvl.level;
    const detail =
      levelsSpan === 1
        ? `LVL ${nextAura.unlockLevel} • ${xpRem} XP left`
        : `LVL ${nextAura.unlockLevel} • ${xpRem} XP`;
    return {
      label: nextAura.name,
      detail,
      progressRatio: lvl.ratio,
      xpNeeded: xpRem,
    };
  }

  // Fallback once all level cosmetics are unlocked: show next incomplete daily mission or next level
  const openMission = stats.dailyMissions.missions.find((m) => !m.claimed);
  if (openMission) {
    return {
      label: openMission.title,
      detail: `${openMission.progress}/${openMission.target} • +${openMission.xpReward} XP`,
      progressRatio: Math.min(1, openMission.progress / Math.max(1, openMission.target)),
    };
  }

  return {
    label: `LEVEL ${lvl.level + 1}`,
    detail: `${lvl.xpForNext - lvl.xpIntoLevel} XP left`,
    progressRatio: lvl.ratio,
    xpNeeded: lvl.xpForNext - lvl.xpIntoLevel,
  };
}

export interface AchievementDef {
  id: string;
  name: string;
  desc: string;
  xpReward: number;
  check: (ctx: {
    stats: PersistentStats;
    run: RunProgressionInput;
  }) => boolean;
}

export interface RunProgressionInput {
  mode: GameMode;
  score: number;
  round: number;
  successfulJumps: number;
  runPerfects: number;
  maxRunStreak: number;
  runGrazes: number;
  runMidflightShards: number;
  /** When false (delta progression after a revive), do not increment "Complete N runs" mission again */
  countRunMission?: boolean;
  /** Optional round already rewarded on an earlier crash of the same run (prevents duplicate round XP) */
  priorRoundRewarded?: number;
}

export const ACHIEVEMENTS: readonly AchievementDef[] = [
  {
    id: 'first_orbit',
    name: 'FIRST LIFTOFF',
    desc: 'Land your first orbit jump',
    xpReward: 50,
    check: ({ run }) => run.successfulJumps >= 1,
  },
  {
    id: 'combo_spark',
    name: 'IN THE GROOVE',
    desc: 'Land 3 Perfect snaps in a single run',
    xpReward: 60,
    check: ({ run }) => run.runPerfects >= 3,
  },
  {
    id: 'moving_target',
    name: 'MOVING TARGET',
    desc: 'Reach Round 2 (10+ pts)',
    xpReward: 70,
    check: ({ run, stats }) => run.round >= 2 || Math.max(stats.bestScore, stats.dailyBestScore) >= 10,
  },
  {
    id: 'shard_hunter',
    name: 'SHARD HUNTER',
    desc: 'Collect 10 total Energy Shards across runs',
    xpReward: 75,
    check: ({ stats }) => stats.lifetimeShardsCollected >= 10,
  },
  {
    id: 'daily_pilot',
    name: 'DAILY PILOT',
    desc: 'Complete a Daily Challenge run with at least 1 jump',
    xpReward: 75,
    check: ({ run }) => run.mode === 'daily' && run.successfulJumps >= 1,
  },
  {
    id: 'dedicated_pilot',
    name: 'ORBIT REGULAR',
    desc: 'Complete 10 runs across any mode',
    xpReward: 90,
    check: ({ stats }) => stats.totalRuns >= 10,
  },
  {
    id: 'neon_master',
    name: 'NEON RHYTHM',
    desc: 'Reach Round 3 (20+ pts)',
    xpReward: 100,
    check: ({ run, stats }) => run.round >= 3 || Math.max(stats.bestScore, stats.dailyBestScore) >= 20,
  },
  {
    id: 'perfect_legend',
    name: 'PERFECT LEGEND',
    desc: 'Land 25 lifetime Perfect snaps',
    xpReward: 120,
    check: ({ stats }) => stats.totalPerfects >= 25,
  },
];

export const VALID_ACHIEVEMENT_IDS = new Set(ACHIEVEMENTS.map((a) => a.id));

export type DailyMissionKind =
  | 'jumps'
  | 'runs'
  | 'perfects'
  | 'streak'
  | 'points'
  | 'daily_run'
  | 'shards'
  | 'round2';

interface MissionTemplate {
  id: string;
  kind: DailyMissionKind;
  title: string;
  target: number;
  xpReward: number;
}

const SLOT_1_TEMPLATES: readonly MissionTemplate[] = [
  { id: 'm_jumps_8', kind: 'jumps', title: 'Land 8 orbit jumps', target: 8, xpReward: 50 },
  { id: 'm_jumps_12', kind: 'jumps', title: 'Land 12 orbit jumps', target: 12, xpReward: 55 },
  { id: 'm_runs_3', kind: 'runs', title: 'Complete 3 runs today', target: 3, xpReward: 50 },
];

const SLOT_2_TEMPLATES: readonly MissionTemplate[] = [
  { id: 'm_perfects_3', kind: 'perfects', title: 'Land 3 Perfect snaps', target: 3, xpReward: 60 },
  { id: 'm_streak_2', kind: 'streak', title: 'Hit a 2× Perfect streak', target: 2, xpReward: 60 },
  { id: 'm_points_15', kind: 'points', title: 'Score 15 total points', target: 15, xpReward: 60 },
];

const SLOT_3_TEMPLATES: readonly MissionTemplate[] = [
  { id: 'm_daily_1', kind: 'daily_run', title: 'Play 1 Daily Challenge run', target: 1, xpReward: 65 },
  { id: 'm_shards_2', kind: 'shards', title: 'Collect 2 Energy Shards', target: 2, xpReward: 65 },
  { id: 'm_round2_1', kind: 'round2', title: 'Reach Round 2 once', target: 1, xpReward: 70 },
];

/** Generates 3 deterministic, genuinely achievable daily missions for `date` (YYYY-MM-DD) */
export function generateDailyMissionsForDate(date: string): DailyMissionState {
  const rng = createSeededRngFromString(`orbit-snap-missions-${date}`);
  const pick = (pool: readonly MissionTemplate[]): DailyMissionProgress => {
    const idx = Math.floor(rng() * pool.length) % pool.length;
    const tpl = pool[idx];
    return {
      id: `${date}:${tpl.id}`,
      kind: tpl.kind,
      title: tpl.title,
      target: tpl.target,
      progress: 0,
      xpReward: tpl.xpReward,
      claimed: false,
    };
  };
  return {
    date,
    missions: [pick(SLOT_1_TEMPLATES), pick(SLOT_2_TEMPLATES), pick(SLOT_3_TEMPLATES)],
  };
}

/** Ensures daily missions roll over cleanly when the calendar date changes */
export function ensureDailyMissionsForDate(
  existing: DailyMissionState | null | undefined,
  today: string
): DailyMissionState {
  if (
    existing &&
    existing.date === today &&
    Array.isArray(existing.missions) &&
    existing.missions.length === 3
  ) {
    return {
      date: today,
      missions: existing.missions.map((m) => ({
        ...m,
        progress: Math.max(0, Math.min(m.target, Math.floor(m.progress))),
        claimed: Boolean(m.claimed),
      })),
    };
  }
  return generateDailyMissionsForDate(today);
}

/** Computes run XP strictly from successful play actions (0 XP for zero-jump instant deaths) */
export function computeRunBaseXp(run: RunProgressionInput): number {
  if (run.successfulJumps <= 0 && run.score <= 0) return 0;
  const jumpXp = run.successfulJumps * 6;
  const perfectXp = run.runPerfects * 8;
  const grazeXp = run.runGrazes * 6;
  const shardXp = run.runMidflightShards * 5;
  const baseRound = Math.max(1, run.priorRoundRewarded ?? 1);
  const roundBonus = Math.max(0, run.round - baseRound) * 10;
  return jumpXp + perfectXp + grazeXp + shardXp + roundBonus;
}

export interface RunProgressionSummary {
  runBaseXp: number;
  missionXp: number;
  achievementXp: number;
  totalXpGained: number;
  levelBefore: number;
  levelAfter: number;
  leveledUp: boolean;
  newlyUnlockedAuras: CosmeticAuraId[];
  completedMissions: DailyMissionProgress[];
  unlockedAchievements: AchievementDef[];
}

/**
 * Applies post-run XP, Daily Mission progress, Permanent Achievements, and Level cosmetic unlocks.
 * Strictly deduplicated: claimed missions and unlocked achievements can NEVER award XP twice.
 */
export function applyRunProgression(
  stats: PersistentStats,
  run: RunProgressionInput,
  today: string
): RunProgressionSummary {
  stats.dailyMissions = ensureDailyMissionsForDate(stats.dailyMissions, today);
  const levelBefore = getLevelProgress(stats.xp).level;

  // 1. Base XP from successful gameplay
  const runBaseXp = computeRunBaseXp(run);

  // 2. Daily Missions update (strictly once-claimed per mission per date)
  let missionXp = 0;
  const completedMissions: DailyMissionProgress[] = [];
  const hasRealPlay = run.successfulJumps >= 1 || run.score > 0;

  for (const mission of stats.dailyMissions.missions) {
    if (mission.claimed) continue;

    let delta = 0;
    switch (mission.kind) {
      case 'jumps':
        delta = run.successfulJumps;
        break;
      case 'runs':
        delta = run.countRunMission === false ? 0 : hasRealPlay ? 1 : 0;
        break;
      case 'perfects':
        delta = run.runPerfects;
        break;
      case 'streak':
        if (run.maxRunStreak > mission.progress) {
          mission.progress = Math.min(mission.target, run.maxRunStreak);
        }
        break;
      case 'points':
        delta = Math.max(0, run.score);
        break;
      case 'daily_run':
        delta = run.mode === 'daily' && hasRealPlay ? 1 : 0;
        break;
      case 'shards':
        delta = Math.max(0, run.runMidflightShards);
        break;
      case 'round2':
        delta = run.round >= 2 ? 1 : 0;
        break;
    }

    if (delta > 0) {
      mission.progress = Math.min(mission.target, mission.progress + delta);
    }

    if (mission.progress >= mission.target && !mission.claimed) {
      mission.claimed = true;
      missionXp += mission.xpReward;
      completedMissions.push({ ...mission });
    }
  }

  // 3. Permanent Achievements (strictly one-time per achievement ID)
  let achievementXp = 0;
  const unlockedAchievements: AchievementDef[] = [];
  for (const ach of ACHIEVEMENTS) {
    if (stats.unlockedAchievements.includes(ach.id)) continue;
    if (ach.check({ stats, run })) {
      stats.unlockedAchievements.push(ach.id);
      achievementXp += ach.xpReward;
      unlockedAchievements.push(ach);
    }
  }

  // 4. Commit XP & detect level ups + newly unlocked visual auras
  const totalXpGained = runBaseXp + missionXp + achievementXp;
  stats.xp = Math.max(0, Math.floor(stats.xp + totalXpGained));
  const levelAfter = getLevelProgress(stats.xp).level;
  const leveledUp = levelAfter > levelBefore;

  const newlyUnlockedAuras = COSMETIC_AURAS.filter(
    (a) => a.unlockLevel > levelBefore && a.unlockLevel <= levelAfter
  ).map((a) => a.id);

  return {
    runBaseXp,
    missionXp,
    achievementXp,
    totalXpGained,
    levelBefore,
    levelAfter,
    leveledUp,
    newlyUnlockedAuras,
    completedMissions,
    unlockedAchievements,
  };
}
