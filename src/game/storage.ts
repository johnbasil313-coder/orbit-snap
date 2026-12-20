import { getTodayDateString } from './constants';
import type { OrbSkinId, PersistentStats } from './types';

const LEGACY_STORAGE_KEY = 'orbit_snap_stats_v1';
const STORAGE_KEY = 'orbit_snap_stats_v2';

const VALID_SKINS = new Set<OrbSkinId>(['pulse', 'solar', 'ghost', 'prism']);

function makeDefaultStats(): PersistentStats {
  return {
    bestScore: 0,
    dailyBestScore: 0,
    dailyDate: getTodayDateString(),
    bestStreak: 0,
    totalRuns: 0,
    totalPerfects: 0,
    selectedSkin: 'pulse',
    muted: false,
    musicMuted: false,
  };
}

function sanitizeStats(
  parsed: Partial<PersistentStats>,
  preserveMuteFlags: boolean
): PersistentStats {
  const today = getTodayDateString();
  const sameDay = parsed.dailyDate === today;
  const skin: OrbSkinId =
    parsed.selectedSkin && VALID_SKINS.has(parsed.selectedSkin) ? parsed.selectedSkin : 'pulse';

  return {
    bestScore: typeof parsed.bestScore === 'number' && parsed.bestScore >= 0 ? parsed.bestScore : 0,
    dailyBestScore:
      sameDay && typeof parsed.dailyBestScore === 'number' && parsed.dailyBestScore >= 0
        ? parsed.dailyBestScore
        : 0,
    dailyDate: today,
    bestStreak:
      typeof parsed.bestStreak === 'number' && parsed.bestStreak >= 0 ? parsed.bestStreak : 0,
    totalRuns: typeof parsed.totalRuns === 'number' && parsed.totalRuns >= 0 ? parsed.totalRuns : 0,
    totalPerfects:
      typeof parsed.totalPerfects === 'number' && parsed.totalPerfects >= 0
        ? parsed.totalPerfects
        : 0,
    selectedSkin: skin,
    muted: preserveMuteFlags && typeof parsed.muted === 'boolean' ? parsed.muted : false,
    musicMuted:
      preserveMuteFlags && typeof parsed.musicMuted === 'boolean' ? parsed.musicMuted : false,
  };
}

export function loadStats(): PersistentStats {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return makeDefaultStats();
    }
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      return sanitizeStats(JSON.parse(raw) as Partial<PersistentStats>, true);
    }

    const legacyRaw = window.localStorage.getItem(LEGACY_STORAGE_KEY);
    if (legacyRaw) {
      const migrated = sanitizeStats(JSON.parse(legacyRaw) as Partial<PersistentStats>, false);
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(migrated));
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
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(stats));
  } catch {
    // Ignore storage quota or private-mode errors gracefully
  }
}
