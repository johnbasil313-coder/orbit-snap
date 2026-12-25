import { getTodayDateString } from './constants';
import { sanitizeCountryCode } from './cloudConfig';
import {
  MAX_DAILY_DOUBLE_SHARDS,
  VALID_ORB_IDS,
  VALID_PROFILE_FRAME_IDS,
  VALID_TRAIL_COLOR_IDS,
  VALID_TRAIL_IDS,
} from './cosmetics';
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
  ActiveTrialState,
  AudioThemeId,
  CosmeticAuraId,
  GhostPoint,
  LeaderboardEntry,
  OrbSkinId,
  PersistentStats,
  ProfileFrameId,
  TrailColorId,
  TrailStyleId,
} from './types';

const LEGACY_STORAGE_KEY = 'orbit_snap_stats_v1';
export const STATS_STORAGE_KEY = 'orbit_snap_stats_v2';
export const ROLLBACK_STORAGE_KEY = 'orbit_snap_rollback_v1';

const VALID_AUDIO = new Set<AudioThemeId>(['synthwave', 'chiptune', 'deepspace']);
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const PROFILE_ID_REGEX = /^osp_[a-z0-9]{8,32}$/;
const MAX_TOP_ENTRIES = 3;
const MAX_DAILY_DATES_STORED = 60;

export function generateLocalProfileId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `osp_${crypto.randomUUID().replace(/-/g, '').slice(0, 16).toLowerCase()}`;
    }
  } catch {
    // Fallback below
  }
  const partA = Math.floor(Math.random() * 0xffffffff)
    .toString(16)
    .padStart(8, '0');
  const partB = (Date.now() >>> 0).toString(16).padStart(8, '0');
  return `osp_${partA}${partB}`;
}

export function sanitizeProfileId(raw: unknown): string {
  if (typeof raw === 'string' && PROFILE_ID_REGEX.test(raw.trim())) {
    return raw.trim();
  }
  return generateLocalProfileId();
}

export function makeDefaultStats(today = getTodayDateString()): PersistentStats {
  return {
    bestScore: 0,
    dailyBestScore: 0,
    dailyDate: today,
    bestStreak: 0,
    totalRuns: 0,
    expeditionJumps: 0,
    expeditionBest: 0,
    totalPerfects: 0,
    shards: 0,
    bestGhost: [],
    dailyBestGhost: [],
    topEndless: [],
    topRevivedEndless: [],
    dailyTopByDate: {},
    selectedSkin: 'pulse',
    ownedOrbs: ['pulse'],
    ownedTrails: ['ribbon'],
    selectedTrail: 'ribbon',
    ownedTrailColors: ['default'],
    selectedTrailColor: 'default',
    ownedProfileFrames: ['none'],
    selectedProfileFrame: 'none',
    legendarySetOwned: false,
    adUnlockProgress: {},
    activeOrbTrial: null,
    activeTrailTrial: null,
    dailyBonusDate: null,
    dailyDoubleShardsDate: null,
    dailyDoubleShardsCount: 0,
    rentedOrbIds: [],
    highestRoundReached: 1,
    ownedAudioThemes: ['synthwave'],
    selectedAudioTheme: 'synthwave',
    selectedMode: 'endless',
    guestNickname: '',
    profileId: generateLocalProfileId(),
    countryCode: '',
    saveRevision: 1,
    lastSavedAt: null,
    lastSyncedUid: null,
    leaderboardOptIn: false,
    welcomeChoiceCompleted: false,
    welcomeChoice: null,
    hapticsEnabled: true,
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
    const orb = e.orb && VALID_ORB_IDS.has(e.orb) ? e.orb : null;
    const round =
      typeof e.round === 'number' && Number.isFinite(e.round) && e.round >= 1
        ? Math.floor(e.round)
        : null;
    const bestStreak =
      typeof e.bestStreak === 'number' && Number.isFinite(e.bestStreak) && e.bestStreak >= 0
        ? Math.floor(e.bestStreak)
        : null;
    const cleanNick = sanitizeGuestNickname(e.nickname);
    const revivesUsed =
      typeof e.revivesUsed === 'number' && Number.isFinite(e.revivesUsed) && e.revivesUsed >= 1
        ? Math.min(2, Math.floor(e.revivesUsed))
        : undefined;
    const classicScore =
      typeof e.classicScore === 'number' && Number.isFinite(e.classicScore) && e.classicScore >= 0
        ? Math.floor(e.classicScore)
        : undefined;
    out.push({
      score: Math.floor(e.score),
      date,
      orb,
      round,
      bestStreak,
      nickname: cleanNick ? cleanNick : null,
      ...(revivesUsed !== undefined ? { revivesUsed } : {}),
      ...(classicScore !== undefined ? { classicScore } : {}),
      ...(typeof e.runToken === 'string' && e.runToken.length > 0 ? { runToken: e.runToken } : {}),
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
  // If runToken matches an existing entry (e.g. revived run updated after a 2nd revive), replace it cleanly
  const filtered = candidate.runToken
    ? list.filter((e) => e.runToken !== candidate.runToken)
    : list;
  const tagged = [
    ...filtered.map((e) => ({ entry: { ...e }, isNew: false })),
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

function sanitizeTrial(
  raw: unknown,
  validIds: Set<string>
): ActiveTrialState | null {
  if (!raw || typeof raw !== 'object') return null;
  const t = raw as Partial<ActiveTrialState>;
  if (typeof t.itemId !== 'string' || !validIds.has(t.itemId)) return null;
  if (typeof t.runsRemaining !== 'number' || !Number.isFinite(t.runsRemaining)) return null;
  const runs = Math.floor(t.runsRemaining);
  if (runs <= 0) return null;
  const source: 'ad_trial' | 'shard_rental' =
    t.source === 'shard_rental' ? 'shard_rental' : 'ad_trial';
  return { itemId: t.itemId, runsRemaining: Math.min(runs, 10), source };
}

function sanitizeAdProgress(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (
      (VALID_ORB_IDS.has(k as OrbSkinId) || VALID_TRAIL_IDS.has(k as TrailStyleId)) &&
      typeof v === 'number' &&
      Number.isFinite(v) &&
      v > 0
    ) {
      out[k] = Math.min(50, Math.floor(v));
    }
  }
  return out;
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

  const ownedOrbsRaw = Array.isArray(parsed.ownedOrbs)
    ? parsed.ownedOrbs.filter((o): o is OrbSkinId => VALID_ORB_IDS.has(o))
    : [];
  if (!ownedOrbsRaw.includes('pulse')) ownedOrbsRaw.unshift('pulse');
  const ownedOrbs = Array.from(new Set(ownedOrbsRaw));

  const skin: OrbSkinId =
    parsed.selectedSkin && VALID_ORB_IDS.has(parsed.selectedSkin) ? parsed.selectedSkin : 'pulse';

  const ownedTrailsRaw = Array.isArray(parsed.ownedTrails)
    ? parsed.ownedTrails.filter((t): t is TrailStyleId => VALID_TRAIL_IDS.has(t))
    : [];
  if (!ownedTrailsRaw.includes('ribbon')) ownedTrailsRaw.unshift('ribbon');
  const ownedTrails = Array.from(new Set(ownedTrailsRaw));
  const selectedTrail: TrailStyleId =
    parsed.selectedTrail && VALID_TRAIL_IDS.has(parsed.selectedTrail) && (parsed.selectedTrail !== 'lunar' || (Number.isSafeInteger(parsed.expeditionJumps) && (parsed.expeditionJumps ?? 0)>=10))
      ? parsed.selectedTrail
      : 'ribbon';

  const ownedColorsRaw = Array.isArray(parsed.ownedTrailColors)
    ? parsed.ownedTrailColors.filter((c): c is TrailColorId => VALID_TRAIL_COLOR_IDS.has(c))
    : [];
  if (!ownedColorsRaw.includes('default')) ownedColorsRaw.unshift('default');
  const ownedTrailColors = Array.from(new Set(ownedColorsRaw));
  const selectedTrailColor: TrailColorId =
    parsed.selectedTrailColor && ownedTrailColors.includes(parsed.selectedTrailColor)
      ? parsed.selectedTrailColor
      : 'default';

  const ownedFramesRaw = Array.isArray(parsed.ownedProfileFrames)
    ? parsed.ownedProfileFrames.filter((f): f is ProfileFrameId => VALID_PROFILE_FRAME_IDS.has(f))
    : [];
  if (!ownedFramesRaw.includes('none')) ownedFramesRaw.unshift('none');
  const ownedProfileFrames = Array.from(new Set(ownedFramesRaw));
  const selectedProfileFrame: ProfileFrameId =
    parsed.selectedProfileFrame && ownedProfileFrames.includes(parsed.selectedProfileFrame)
      ? parsed.selectedProfileFrame
      : 'none';

  const legendarySetOwned = Boolean(parsed.legendarySetOwned);
  const adUnlockProgress = sanitizeAdProgress(parsed.adUnlockProgress);
  const activeOrbTrial = sanitizeTrial(parsed.activeOrbTrial, VALID_ORB_IDS as Set<string>);
  const activeTrailTrial = sanitizeTrial(parsed.activeTrailTrial, VALID_TRAIL_IDS as Set<string>);
  const dailyBonusDate =
    typeof parsed.dailyBonusDate === 'string' && DATE_REGEX.test(parsed.dailyBonusDate)
      ? parsed.dailyBonusDate
      : null;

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
      nickname: null,
      legacy: true,
    }).entries;
  }
  const topRevivedEndless = sanitizeLeaderboardList(parsed.topRevivedEndless);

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
        nickname: null,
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
  const derivedBestRound = Math.floor(Math.max(bestScore, rawDailyBest) / 10) + 1;
  const highestRoundReached =
    typeof parsed.highestRoundReached === 'number' &&
    Number.isFinite(parsed.highestRoundReached) &&
    parsed.highestRoundReached >= 1
      ? Math.max(derivedBestRound, Math.floor(parsed.highestRoundReached))
      : Math.max(1, derivedBestRound);

  const rawDoubleDate =
    typeof parsed.dailyDoubleShardsDate === 'string' && DATE_REGEX.test(parsed.dailyDoubleShardsDate)
      ? parsed.dailyDoubleShardsDate
      : null;
  const dailyDoubleShardsDate = rawDoubleDate === today ? today : rawDoubleDate;
  const dailyDoubleShardsCount =
    rawDoubleDate === today &&
    typeof parsed.dailyDoubleShardsCount === 'number' &&
    Number.isFinite(parsed.dailyDoubleShardsCount) &&
    parsed.dailyDoubleShardsCount > 0
      ? Math.min(MAX_DAILY_DOUBLE_SHARDS, Math.floor(parsed.dailyDoubleShardsCount))
      : 0;
  const rentedOrbIds: OrbSkinId[] = Array.isArray(parsed.rentedOrbIds)
    ? Array.from(
        new Set(
          parsed.rentedOrbIds.filter(
            (id): id is OrbSkinId => typeof id === 'string' && VALID_ORB_IDS.has(id as OrbSkinId)
          )
        )
      )
    : [];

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
    expeditionBest: Number.isSafeInteger(parsed.expeditionBest) && (parsed.expeditionBest??0)>0 ? parsed.expeditionBest! : 0,
    expeditionJumps: Number.isSafeInteger(parsed.expeditionJumps) && (parsed.expeditionJumps ?? 0)>0 ? parsed.expeditionJumps! : 0,
    totalPerfects:
      typeof parsed.totalPerfects === 'number' && parsed.totalPerfects >= 0
        ? Math.floor(parsed.totalPerfects)
        : 0,
    shards,
    bestGhost: sanitizeGhostTimeline(parsed.bestGhost),
    dailyBestGhost: sameDay ? sanitizeGhostTimeline(parsed.dailyBestGhost) : [],
    topEndless,
    topRevivedEndless,
    dailyTopByDate: pruneDailyTopMap(dailyTopByDate),
    selectedSkin: skin,
    ownedOrbs,
    ownedTrails,
    selectedTrail,
    ownedTrailColors,
    selectedTrailColor,
    ownedProfileFrames,
    selectedProfileFrame,
    legendarySetOwned,
    adUnlockProgress,
    activeOrbTrial,
    activeTrailTrial,
    dailyBonusDate,
    dailyDoubleShardsDate,
    dailyDoubleShardsCount,
    rentedOrbIds,
    highestRoundReached,
    ownedAudioThemes,
    selectedAudioTheme,
    selectedMode: parsed.selectedMode === 'daily' ? 'daily' : 'endless',
    guestNickname: sanitizeGuestNickname(parsed.guestNickname),
    profileId: sanitizeProfileId(parsed.profileId),
    countryCode: sanitizeCountryCode(parsed.countryCode),
    saveRevision:
      typeof parsed.saveRevision === 'number' &&
      Number.isFinite(parsed.saveRevision) &&
      parsed.saveRevision >= 1
        ? Math.floor(parsed.saveRevision)
        : 1,
    lastSavedAt:
      typeof parsed.lastSavedAt === 'string' && !Number.isNaN(Date.parse(parsed.lastSavedAt))
        ? parsed.lastSavedAt
        : null,
    lastSyncedUid:
      typeof parsed.lastSyncedUid === 'string' &&
      parsed.lastSyncedUid.trim().length > 0 &&
      parsed.lastSyncedUid.trim().length <= 128
        ? parsed.lastSyncedUid.trim()
        : null,
    leaderboardOptIn: typeof parsed.leaderboardOptIn === 'boolean' ? parsed.leaderboardOptIn : false,
    welcomeChoiceCompleted:
      typeof parsed.welcomeChoiceCompleted === 'boolean' ? parsed.welcomeChoiceCompleted : false,
    welcomeChoice:
      parsed.welcomeChoice === 'guest' || parsed.welcomeChoice === 'google'
        ? parsed.welcomeChoice
        : null,
    hapticsEnabled: typeof parsed.hapticsEnabled === 'boolean' ? parsed.hapticsEnabled : true,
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

export function saveStats(stats: PersistentStats, bumpRevision = true): void {
  try {
    if (bumpRevision) {
      stats.saveRevision = Math.max(1, (stats.saveRevision || 0) + 1);
      stats.lastSavedAt = new Date().toISOString();
    }
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(STATS_STORAGE_KEY, JSON.stringify(stats));
  } catch {
    // Ignore storage quota or private-mode errors gracefully
  }
}

/** Saves an atomic local rollback checkpoint prior to cloud conflict restore */
export function writeRollbackSnapshot(stats: PersistentStats): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    window.localStorage.setItem(ROLLBACK_STORAGE_KEY, JSON.stringify(stats));
    return true;
  } catch {
    return false;
  }
}

export function readRollbackSnapshot(): PersistentStats | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(ROLLBACK_STORAGE_KEY);
    if (!raw) return null;
    return sanitizeStats(JSON.parse(raw) as Partial<PersistentStats>, true);
  } catch {
    return null;
  }
}

export function clearRollbackSnapshot(): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.removeItem(ROLLBACK_STORAGE_KEY);
  } catch {
    // Ignore
  }
}
