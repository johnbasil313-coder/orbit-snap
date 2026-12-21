import { getTodayDateString } from './constants';
import {
  VALID_ACHIEVEMENT_IDS,
  VALID_AURAS,
  ensureDailyMissionsForDate,
  generateDailyMissionsForDate,
  getLevelProgress,
  isAuraUnlocked,
  sanitizeGuestNickname,
} from './progression';
import type {
  AudioThemeId,
  CosmeticAuraId,
  GhostPoint,
  LeaderboardEntry,
  OrbSkinId,
  PersistentStats,
  TrailStyleId,
} from './types';

const LEGACY_STORAGE_KEY = 'orbit_snap_stats_v1';
export const STATS_STORAGE_KEY = 'orbit_snap_stats_v2';

const VALID_SKINS = new Set<OrbSkinId>(['pulse', 'solar', 'ghost', 'prism']);
const VALID_TRAILS = new Set<TrailStyleId>(['ribbon', 'lightning', 'starburst', 'matrix']);
const VALID_AUDIO = new Set<AudioThemeId>(['synthwave', 'chiptune', 'deepspace']);
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const MAX_TOP_ENTRIES = 3;
const MAX_DAILY_DATES_STORED = 60;

export function makeDefaultStats(today = getTodayDateString()): PersistentStats {
  return {
    bestScore: 0,
    dailyBestScore: 0,
    dailyDate: today,
    bestStreak: 0,
    totalRuns: 0,
    totalPerfects: 0,
    shards: 0,
    bestGhost: [],
    dailyBestGhost: [],
    topEndless: [],
    dailyTopByDate: {},
    selectedSkin: 'pulse',
    ownedTrails: ['ribbon'],
    selectedTrail: 'ribbon',
    ownedAudioThemes: ['synthwave'],
    selectedAudioTheme: 'synthwave',
    guestNickname: '',
    xp: 0,
    selectedAura: 'none',
    unlockedAchievements: [],
    lifetimeShardsCollected: 0,
    dailyMissions: generateDailyMissionsForDate(today),
    muted: false,
    musicMuted: false,
    pbCuesAudioHaptics: true,
    onboardingCompleted: false,
    firstRunRecoveryUsed: false,
  };
}

function sanitizeGhostTimeline(raw: unknown): GhostPoint[] {
  if (!Array.isArray(raw)) return [];
  const cleaned: GhostPoint[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const pt = item as Partial<GhostPoint>;
    if (
      typeof pt.ringIndex === 'number' &&
      Number.isFinite(pt.ringIndex) &&
      typeof pt.y === 'number' &&
      Number.isFinite(pt.y) &&
      typeof pt.t === 'number' &&
      Number.isFinite(pt.t) &&
      pt.t >= 0
    ) {
      cleaned.push({
        ringIndex: Math.max(0, Math.floor(pt.ringIndex)),
        x: typeof pt.x === 'number' && Number.isFinite(pt.x) ? pt.x : 0,
        y: pt.y,
        t: pt.t,
      });
    }
    if (cleaned.length >= 400) break;
  }
  return cleaned;
}

function compareLeaderboardEntries(a: LeaderboardEntry, b: LeaderboardEntry): number {
  if (b.score !== a.score) return b.score - a.score;
  const streakDiff = (b.bestStreak ?? -1) - (a.bestStreak ?? -1);
  if (streakDiff !== 0) return streakDiff;
  const roundDiff = (b.round ?? -1) - (a.round ?? -1);
  if (roundDiff !== 0) return roundDiff;
  return (b.date ?? '').localeCompare(a.date ?? '');
}

function sanitizeLeaderboardList(raw: unknown): LeaderboardEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: LeaderboardEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const e = item as Partial<LeaderboardEntry>;
    if (typeof e.score !== 'number' || !Number.isFinite(e.score) || e.score <= 0) continue;
    const date = typeof e.date === 'string' && DATE_REGEX.test(e.date) ? e.date : null;
    const orb = e.orb && VALID_SKINS.has(e.orb) ? e.orb : null;
    const round =
      typeof e.round === 'number' && Number.isFinite(e.round) && e.round >= 1
        ? Math.floor(e.round)
        : null;
    const bestStreak =
      typeof e.bestStreak === 'number' && Number.isFinite(e.bestStreak) && e.bestStreak >= 0
        ? Math.floor(e.bestStreak)
        : null;
    out.push({
      score: Math.floor(e.score),
      date,
      orb,
      round,
      bestStreak,
      ...(e.legacy ? { legacy: true } : {}),
    });
  }
  return out.sort(compareLeaderboardEntries).slice(0, MAX_TOP_ENTRIES);
}

function sanitizeDailyTopMap(raw: unknown): Record<string, LeaderboardEntry[]> {
  if (!raw || typeof raw !== 'object') return {};
  const entries = Object.entries(raw as Record<string, unknown>)
    .filter(([date]) => DATE_REGEX.test(date))
    .sort(([a], [b]) => b.localeCompare(a))
    .slice(0, MAX_DAILY_DATES_STORED);

  const map: Record<string, LeaderboardEntry[]> = {};
  for (const [date, list] of entries) {
    const cleaned = sanitizeLeaderboardList(list);
    if (cleaned.length > 0) {
      map[date] = cleaned;
    }
  }
  return map;
}

/**
 * Inserts a finished run into a Top 3 list and returns its rank (1..3) or null if outside Top 3.
 */
export function insertLeaderboardEntry(
  list: readonly LeaderboardEntry[],
  candidate: LeaderboardEntry
): { entries: LeaderboardEntry[]; rank: 1 | 2 | 3 | null } {
  if (candidate.score <= 0) {
    return { entries: list.map((e) => ({ ...e })), rank: null };
  }
  const tagged = [
    ...list.map((e) => ({ entry: { ...e }, isNew: false })),
    { entry: { ...candidate }, isNew: true },
  ];
  tagged.sort((a, b) => {
    const cmp = compareLeaderboardEntries(a.entry, b.entry);
    if (cmp !== 0) return cmp;
    // Prefer newer entry on exact tie so the player gets rank feedback cleanly
    return a.isNew ? -1 : b.isNew ? 1 : 0;
  });
  const top = tagged.slice(0, MAX_TOP_ENTRIES);
  const idx = top.findIndex((item) => item.isNew);
  const rank: 1 | 2 | 3 | null = idx === 0 ? 1 : idx === 1 ? 2 : idx === 2 ? 3 : null;
  return {
    entries: top.map((item) => item.entry),
    rank,
  };
}

/** Prunes daily leaderboard history to the most recent 60 dates */
export function pruneDailyTopMap(
  map: Record<string, LeaderboardEntry[]>
): Record<string, LeaderboardEntry[]> {
  const keys = Object.keys(map)
    .filter((d) => DATE_REGEX.test(d))
    .sort((a, b) => b.localeCompare(a))
    .slice(0, MAX_DAILY_DATES_STORED);
  const next: Record<string, LeaderboardEntry[]> = {};
  for (const k of keys) {
    if (map[k] && map[k].length > 0) {
      next[k] = map[k];
    }
  }
  return next;
}

export function sanitizeStats(
  parsed: Partial<PersistentStats>,
  preserveMuteFlags: boolean,
  todayOverride?: string
): PersistentStats {
  const today = todayOverride && DATE_REGEX.test(todayOverride) ? todayOverride : getTodayDateString();
  const parsedDate =
    typeof parsed.dailyDate === 'string' && DATE_REGEX.test(parsed.dailyDate)
      ? parsed.dailyDate
      : today;
  const sameDay = parsedDate === today;

  const skin: OrbSkinId =
    parsed.selectedSkin && VALID_SKINS.has(parsed.selectedSkin) ? parsed.selectedSkin : 'pulse';

  const ownedTrailsRaw = Array.isArray(parsed.ownedTrails)
    ? parsed.ownedTrails.filter((t): t is TrailStyleId => VALID_TRAILS.has(t))
    : [];
  if (!ownedTrailsRaw.includes('ribbon')) ownedTrailsRaw.unshift('ribbon');
  const ownedTrails = Array.from(new Set(ownedTrailsRaw));
  const selectedTrail: TrailStyleId =
    parsed.selectedTrail && ownedTrails.includes(parsed.selectedTrail)
      ? parsed.selectedTrail
      : 'ribbon';

  const ownedAudioRaw = Array.isArray(parsed.ownedAudioThemes)
    ? parsed.ownedAudioThemes.filter((a): a is AudioThemeId => VALID_AUDIO.has(a))
    : [];
  if (!ownedAudioRaw.includes('synthwave')) ownedAudioRaw.unshift('synthwave');
  const ownedAudioThemes = Array.from(new Set(ownedAudioRaw));
  const selectedAudioTheme: AudioThemeId =
    parsed.selectedAudioTheme && ownedAudioThemes.includes(parsed.selectedAudioTheme)
      ? parsed.selectedAudioTheme
      : 'synthwave';

  const bestScore =
    typeof parsed.bestScore === 'number' && parsed.bestScore >= 0 ? Math.floor(parsed.bestScore) : 0;
  const rawDailyBest =
    typeof parsed.dailyBestScore === 'number' && parsed.dailyBestScore >= 0
      ? Math.floor(parsed.dailyBestScore)
      : 0;
  const dailyBestScore = sameDay ? rawDailyBest : 0;

  // Preserve existing pre-1.1 records cleanly into Top 3 WITHOUT inventing missing date/orb/round/streak
  let topEndless = sanitizeLeaderboardList(parsed.topEndless);
  if (bestScore > 0 && !topEndless.some((e) => e.score >= bestScore)) {
    topEndless = insertLeaderboardEntry(topEndless, {
      score: bestScore,
      date: null,
      orb: null,
      round: null,
      bestStreak: null,
      legacy: true,
    }).entries;
  }

  const dailyTopByDate = sanitizeDailyTopMap(parsed.dailyTopByDate);
  if (rawDailyBest > 0) {
    const existingForDate = dailyTopByDate[parsedDate] ?? [];
    if (!existingForDate.some((e) => e.score >= rawDailyBest)) {
      dailyTopByDate[parsedDate] = insertLeaderboardEntry(existingForDate, {
        score: rawDailyBest,
        date: parsedDate,
        orb: null,
        round: null,
        bestStreak: null,
        legacy: true,
      }).entries;
    }
  }

  const shards =
    typeof parsed.shards === 'number' && parsed.shards >= 0 ? Math.floor(parsed.shards) : 0;
  const xp =
    typeof parsed.xp === 'number' && Number.isFinite(parsed.xp) && parsed.xp >= 0
      ? Math.floor(parsed.xp)
      : 0;
  const currentLevel = getLevelProgress(xp).level;
  const selectedAura: CosmeticAuraId =
    parsed.selectedAura &&
    VALID_AURAS.has(parsed.selectedAura) &&
    isAuraUnlocked(parsed.selectedAura, currentLevel)
      ? parsed.selectedAura
      : 'none';
  const unlockedAchievements = Array.isArray(parsed.unlockedAchievements)
    ? Array.from(
        new Set(
          parsed.unlockedAchievements.filter(
            (id): id is string => typeof id === 'string' && VALID_ACHIEVEMENT_IDS.has(id)
          )
        )
      )
    : [];
  const lifetimeShardsCollected =
    typeof parsed.lifetimeShardsCollected === 'number' &&
    Number.isFinite(parsed.lifetimeShardsCollected) &&
    parsed.lifetimeShardsCollected >= 0
      ? Math.max(shards, Math.floor(parsed.lifetimeShardsCollected))
      : shards;
  const dailyMissions = ensureDailyMissionsForDate(parsed.dailyMissions, today);

  return {
    bestScore: Math.max(bestScore, topEndless[0]?.score ?? 0),
    dailyBestScore: Math.max(dailyBestScore, dailyTopByDate[today]?.[0]?.score ?? 0),
    dailyDate: today,
    bestStreak:
      typeof parsed.bestStreak === 'number' && parsed.bestStreak >= 0
        ? Math.floor(parsed.bestStreak)
        : 0,
    totalRuns:
      typeof parsed.totalRuns === 'number' && parsed.totalRuns >= 0
        ? Math.floor(parsed.totalRuns)
        : 0,
    totalPerfects:
      typeof parsed.totalPerfects === 'number' && parsed.totalPerfects >= 0
        ? Math.floor(parsed.totalPerfects)
        : 0,
    shards,
    bestGhost: sanitizeGhostTimeline(parsed.bestGhost),
    dailyBestGhost: sameDay ? sanitizeGhostTimeline(parsed.dailyBestGhost) : [],
    topEndless,
    dailyTopByDate: pruneDailyTopMap(dailyTopByDate),
    selectedSkin: skin,
    ownedTrails,
    selectedTrail,
    ownedAudioThemes,
    selectedAudioTheme,
    guestNickname: sanitizeGuestNickname(parsed.guestNickname),
    xp,
    selectedAura,
    unlockedAchievements,
    lifetimeShardsCollected,
    dailyMissions,
    muted: preserveMuteFlags && typeof parsed.muted === 'boolean' ? parsed.muted : false,
    musicMuted:
      preserveMuteFlags && typeof parsed.musicMuted === 'boolean' ? parsed.musicMuted : false,
    pbCuesAudioHaptics:
      typeof parsed.pbCuesAudioHaptics === 'boolean' ? parsed.pbCuesAudioHaptics : true,
    onboardingCompleted:
      typeof parsed.onboardingCompleted === 'boolean'
        ? parsed.onboardingCompleted
        : (typeof parsed.bestScore === 'number' && parsed.bestScore > 0) ||
          (typeof parsed.totalRuns === 'number' && parsed.totalRuns > 1),
    firstRunRecoveryUsed:
      typeof parsed.firstRunRecoveryUsed === 'boolean'
        ? parsed.firstRunRecoveryUsed
        : typeof parsed.totalRuns === 'number' && parsed.totalRuns > 0,
  };
}

export function loadStats(): PersistentStats {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return makeDefaultStats();
    }
    const raw = window.localStorage.getItem(STATS_STORAGE_KEY);
    if (raw) {
      return sanitizeStats(JSON.parse(raw) as Partial<PersistentStats>, true);
    }

    const legacyRaw = window.localStorage.getItem(LEGACY_STORAGE_KEY);
    if (legacyRaw) {
      const migrated = sanitizeStats(JSON.parse(legacyRaw) as Partial<PersistentStats>, false);
      window.localStorage.setItem(STATS_STORAGE_KEY, JSON.stringify(migrated));
      return migrated;
    }

    return makeDefaultStats();
  } catch {
    return makeDefaultStats();
  }
}

export function saveStats(stats: PersistentStats): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(STATS_STORAGE_KEY, JSON.stringify(stats));
  } catch {
    // Ignore storage quota or private-mode errors gracefully
  }
}
