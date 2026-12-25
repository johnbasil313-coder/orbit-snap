/**
 * Orbit Snap Alpha 1.8 — Validated, versioned private cloud save snapshot envelope
 * and strict conflict detector (never silently merges or stacks currencies).
 */
import { sanitizeStats } from './storage';
import type { PersistentStats } from './types';

export const CLOUD_SAVE_SCHEMA_VERSION = 1;

export interface CloudSaveEnvelopeV1 {
  schemaVersion: typeof CLOUD_SAVE_SCHEMA_VERSION;
  ownerUid: string;
  profileId: string;
  revision: number;
  updatedAt: string;
  checksum: string;
  payload: PersistentStats;
}

export interface SnapshotSummary {
  profileId: string;
  nickname: string;
  bestScore: number;
  shards: number;
  xp: number;
  totalRuns: number;
  revision: number;
  updatedAt: string | null;
}

export type SaveConflictKind =
  | 'no_cloud'
  | 'in_sync'
  | 'cloud_newer'
  | 'local_newer'
  | 'diverged';

export interface SaveConflictReport {
  kind: SaveConflictKind;
  requiresExplicitChoice: boolean;
  reason: string;
  localSummary: SnapshotSummary;
  cloudSummary: SnapshotSummary | null;
}

/** Deterministic FNV-1a 64-bit-split hex checksum over canonical JSON payload (zero external crypto deps) */
export function computeStatsChecksum(stats: PersistentStats): string {
  // Exclude volatile/sync & device-local UX metadata so Alpha 1.9.1 backups hash identically
  // and restoring never loses local device settings (welcome choice, haptics).
  const {
    lastSavedAt: _ts,
    saveRevision: _rev,
    lastSyncedUid: _uid,
    welcomeChoiceCompleted: _wDone,
    welcomeChoice: _wChoice,
    hapticsEnabled: _haptics,
    ...core
  } = stats;
  // Preserve the Build 30 checksum for saves without Expedition activity.
  const {expeditionJumps, expeditionBest, ...legacy} = core;
  const canonical = stableStringify(!expeditionJumps && !expeditionBest ? legacy : core);
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < canonical.length; i++) {
    const c = canonical.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= (c + i) & 0xff;
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

function stableStringify(val: unknown): string {
  if (val === null || typeof val !== 'object') return JSON.stringify(val);
  if (Array.isArray(val)) return `[${val.map((v) => stableStringify(v)).join(',')}]`;
  const obj = val as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`).join(',')}}`;
}

export function buildCloudEnvelope(
  ownerUid: string,
  stats: PersistentStats,
  nowIso = new Date().toISOString()
): CloudSaveEnvelopeV1 {
  const uid = ownerUid.trim();
  if (!uid) throw new Error('Authenticated ownerUid is required to build a cloud snapshot');
  const payloadDate =
    typeof stats.dailyDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(stats.dailyDate)
      ? stats.dailyDate
      : undefined;
  const cleanPayload = sanitizeStats(stats, true, payloadDate);
  cleanPayload.lastSavedAt = cleanPayload.lastSavedAt ?? nowIso;
  const revision = Math.max(1, cleanPayload.saveRevision || 1);
  cleanPayload.saveRevision = revision;
  return {
    schemaVersion: CLOUD_SAVE_SCHEMA_VERSION,
    ownerUid: uid,
    profileId: cleanPayload.profileId,
    revision,
    updatedAt: nowIso,
    checksum: computeStatsChecksum(cleanPayload),
    payload: cleanPayload,
  };
}

export function validateCloudEnvelope(
  raw: unknown,
  expectedOwnerUid: string
): { ok: true; envelope: CloudSaveEnvelopeV1 } | { ok: false; reason: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, reason: 'Cloud snapshot is missing or malformed' };
  }
  const obj = raw as Partial<CloudSaveEnvelopeV1>;
  if (obj.schemaVersion !== CLOUD_SAVE_SCHEMA_VERSION) {
    return {
      ok: false,
      reason: `Unsupported cloud snapshot schema version (${String(obj.schemaVersion)})`,
    };
  }
  if (typeof obj.ownerUid !== 'string' || obj.ownerUid.trim() === '') {
    return { ok: false, reason: 'Cloud snapshot missing ownerUid' };
  }
  if (obj.ownerUid !== expectedOwnerUid) {
    return { ok: false, reason: 'Cross-user access blocked: snapshot owner mismatch' };
  }
  if (typeof obj.profileId !== 'string' || obj.profileId.trim().length < 4) {
    return { ok: false, reason: 'Cloud snapshot missing valid profileId' };
  }
  if (typeof obj.revision !== 'number' || !Number.isFinite(obj.revision) || obj.revision < 1) {
    return { ok: false, reason: 'Cloud snapshot has invalid revision' };
  }
  if (typeof obj.updatedAt !== 'string' || Number.isNaN(Date.parse(obj.updatedAt))) {
    return { ok: false, reason: 'Cloud snapshot has invalid timestamp' };
  }
  if (typeof obj.checksum !== 'string' || !/^[0-9a-f]{16}$/.test(obj.checksum)) {
    return { ok: false, reason: 'Cloud snapshot has invalid integrity checksum' };
  }
  if (!obj.payload || typeof obj.payload !== 'object') {
    return { ok: false, reason: 'Cloud snapshot payload missing' };
  }

  // Sanitize payload anchored to its own dailyDate so prior-day backups are NOT mutated
  // by today's calendar rollover before verifying checksum integrity (tampering still fails strictly).
  const rawDailyDate =
    typeof (obj.payload as Partial<PersistentStats>).dailyDate === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test((obj.payload as Partial<PersistentStats>).dailyDate as string)
      ? ((obj.payload as Partial<PersistentStats>).dailyDate as string)
      : undefined;
  const sanitized = sanitizeStats(obj.payload, true, rawDailyDate);
  const recomputed = computeStatsChecksum(sanitized);
  if (recomputed !== obj.checksum) {
    return { ok: false, reason: 'Cloud snapshot failed integrity checksum verification' };
  }

  return {
    ok: true,
    envelope: {
      schemaVersion: CLOUD_SAVE_SCHEMA_VERSION,
      ownerUid: obj.ownerUid,
      profileId: obj.profileId,
      revision: Math.floor(obj.revision),
      updatedAt: obj.updatedAt,
      checksum: obj.checksum,
      payload: sanitized,
    },
  };
}

export function summarizeLocalStats(stats: PersistentStats): SnapshotSummary {
  return {
    profileId: stats.profileId,
    nickname: stats.guestNickname,
    bestScore: stats.bestScore,
    shards: stats.shards,
    xp: stats.xp,
    totalRuns: stats.totalRuns,
    revision: stats.saveRevision,
    updatedAt: stats.lastSavedAt,
  };
}

export function summarizeCloudEnvelope(env: CloudSaveEnvelopeV1): SnapshotSummary {
  return {
    profileId: env.profileId,
    nickname: env.payload.guestNickname,
    bestScore: env.payload.bestScore,
    shards: env.payload.shards,
    xp: env.payload.xp,
    totalRuns: env.payload.totalRuns,
    revision: env.revision,
    updatedAt: env.updatedAt,
  };
}

export function isEffectivelyFreshLocalSave(stats: PersistentStats): boolean {
  return (
    stats.totalRuns === 0 &&
    stats.bestScore === 0 &&
    stats.shards === 0 &&
    stats.xp === 0 &&
    stats.topEndless.length === 0 &&
    stats.topRevivedEndless.length === 0 &&
    stats.ownedOrbs.length <= 1 &&
    stats.ownedTrails.length <= 1 &&
    Object.keys(stats.adUnlockProgress).length === 0
  );
}

/**
 * Classifies local vs cloud save state.
 * Whenever BOTH local and cloud contain non-identical progress, ALWAYS requires an
 * explicit user conflict choice (never silently merges/stacks shards or overwrites).
 */
export function detectSaveConflict(
  localStats: PersistentStats,
  cloudEnvelope: CloudSaveEnvelopeV1 | null
): SaveConflictReport {
  const localSummary = summarizeLocalStats(localStats);
  if (!cloudEnvelope) {
    return {
      kind: 'no_cloud',
      requiresExplicitChoice: false,
      reason: 'No cloud backup exists yet for this account.',
      localSummary,
      cloudSummary: null,
    };
  }

  const cloudSummary = summarizeCloudEnvelope(cloudEnvelope);
  const localHash = computeStatsChecksum(localStats);
  const cloudNormalizedHash = computeStatsChecksum(
    sanitizeStats(cloudEnvelope.payload, true, localStats.dailyDate)
  );
  if (localHash === cloudEnvelope.checksum || localHash === cloudNormalizedHash) {
    return {
      kind: 'in_sync',
      requiresExplicitChoice: false,
      reason: 'Local device and private cloud backup are already identical.',
      localSummary,
      cloudSummary,
    };
  }

  // Fresh brand-new device restoring an existing cloud backup still surfaces clear confirmation or clean restore
  if (isEffectivelyFreshLocalSave(localStats)) {
    return {
      kind: 'cloud_newer',
      requiresExplicitChoice: true,
      reason: 'Cloud backup found for this account. Choose whether to restore it onto this device.',
      localSummary,
      cloudSummary,
    };
  }

  if (localStats.profileId !== cloudEnvelope.profileId) {
    return {
      kind: 'diverged',
      requiresExplicitChoice: true,
      reason:
        'This device and cloud backup come from different local profiles. Choose which snapshot to keep (no shards are merged).',
      localSummary,
      cloudSummary,
    };
  }

  if (cloudEnvelope.revision > localStats.saveRevision) {
    return {
      kind: 'cloud_newer',
      requiresExplicitChoice: true,
      reason: 'Cloud backup has a newer revision than this device. Choose which snapshot to keep.',
      localSummary,
      cloudSummary,
    };
  }

  if (localStats.saveRevision > cloudEnvelope.revision) {
    return {
      kind: 'local_newer',
      requiresExplicitChoice: true,
      reason: 'This device has newer progress than the cloud backup. Choose which snapshot to keep.',
      localSummary,
      cloudSummary,
    };
  }

  return {
    kind: 'diverged',
    requiresExplicitChoice: true,
    reason: 'Local and cloud saves differ at the same revision. Choose which snapshot to keep.',
    localSummary,
    cloudSummary,
  };
}
