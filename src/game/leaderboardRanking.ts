/**
 * Orbit Snap Alpha 1.9 — Trusted-Side Global Top 10 Ranking Module.
 *
 * Pure, zero-paid-dependency ranking engine intended for execution inside a trusted
 * server / Cloud Function / Worker verification environment (and exercised locally with
 * isolated test fixtures only).
 *
 * Security & fairness invariants:
 * 1. Accepts ONLY server-verified runs (`verifiedByServer === true && source === 'server_verified_run'`).
 *    NEVER trusts client-reported scores or untrusted private cloud save snapshots.
 * 2. Private by default: requires explicit `optInPublic === true` before ranking/sharing any name/score.
 * 3. Rejects assisted runs (revives, Chrono Crystal, introductory free recovery) and Friend Challenge runs.
 * 4. Partitions strictly by mode (`classic_endless` vs `daily_YYYY-MM-DD` in UTC).
 * 5. Keeps strictly ONE best verified entry per user per board.
 * 6. Deterministic tie-breaking: higher score -> earlier verified timestamp -> deterministic opaque tie key.
 * 7. Public projection NEVER exposes emails, Firebase UIDs, internal `profileId`, or raw `runId`.
 */
import { sanitizeCountryCode } from './cloudConfig';
import { sanitizeGuestNickname } from './progression';
import type { AssistReason, GameMode } from './types';

export const GLOBAL_TOP_LIMIT = 10;
export const UTC_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export type CompetitiveBoardId = 'classic_endless' | 'revived_endless' | `daily_${string}`;

export interface VerifiedRunRecord {
  readonly runId: string;
  readonly userId: string;
  /** Must strictly be `'server_verified_run'`; `'client_save'` and `'client_claim'` are ALWAYS rejected */
  readonly source: 'server_verified_run' | 'client_save' | 'client_claim';
  readonly verifiedByServer: boolean;
  readonly mode: GameMode;
  /** UTC calendar date (`YYYY-MM-DD`) */
  readonly utcDate: string;
  readonly verifiedScore: number;
  /** Server-verified ISO-8601 timestamp */
  readonly achievedAtIso: string;
  /** Explicit player opt-in required (private by default) */
  readonly optInPublic: boolean;
  readonly displayName: string;
  readonly countryCode?: string;
  readonly assistReasons: readonly AssistReason[];
  readonly revivesUsed: number;
}

export interface PublicLeaderboardRow {
  readonly rank: number;
  readonly displayName: string;
  readonly score: number;
  readonly countryCode: string;
  readonly boardId: CompetitiveBoardId;
  readonly verified: true;
}

export interface StoredLeaderboardDoc {
  readonly boardId: CompetitiveBoardId;
  readonly displayName: string;
  readonly score: number;
  readonly countryCode: string;
  readonly achievedAt: string;
  readonly tieKey: string;
  readonly verified: true;
}

interface InternalRankedRecord {
  readonly userId: string;
  readonly boardId: CompetitiveBoardId;
  readonly displayName: string;
  readonly score: number;
  readonly countryCode: string;
  readonly achievedAtIso: string;
  readonly achievedAtMs: number;
  readonly tieKey: string;
}

/** Returns current calendar date strictly in UTC (`YYYY-MM-DD`) */
export function getUtcDateString(date: Date = new Date()): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Strict real UTC calendar date validator (rejects impossible dates like 2026-02-30 or 2026-13-01) */
export function isRealUtcCalendarDate(raw: unknown): raw is string {
  if (typeof raw !== 'string' || !UTC_DATE_REGEX.test(raw)) return false;
  const [yStr, mStr, dStr] = raw.split('-');
  const y = Number.parseInt(yStr, 10);
  const m = Number.parseInt(mStr, 10);
  const d = Number.parseInt(dStr, 10);
  if (y < 2020 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function getGlobalBoardId(
  mode: 'endless' | 'daily',
  utcDate: string = getUtcDateString()
): CompetitiveBoardId {
  if (mode === 'endless') return 'classic_endless';
  const cleanDate = isRealUtcCalendarDate(utcDate) ? utcDate : getUtcDateString();
  return `daily_${cleanDate}`;
}

export function isValidGlobalBoardId(boardId: unknown): boardId is CompetitiveBoardId {
  if (typeof boardId !== 'string') return false;
  if (boardId === 'classic_endless' || boardId === 'revived_endless') return true;
  if (boardId.startsWith('daily_')) {
    return isRealUtcCalendarDate(boardId.slice('daily_'.length));
  }
  return false;
}

/**
 * Sanitizes public display name and guarantees NO email address, internal `osp_...` profile ID,
 * or opaque internal UID can ever be rendered publicly on Global Top 10.
 */
export function sanitizePublicDisplayName(raw: unknown): string {
  if (typeof raw !== 'string') return 'PILOT';
  const trimmed = raw.trim();
  if (!trimmed) return 'PILOT';
  // Block emails, local profile IDs, or obvious internal UID prefixes
  if (
    trimmed.includes('@') ||
    /^osp_[a-f0-9]+$/i.test(trimmed) ||
    /^uid[-_:]/i.test(trimmed)
  ) {
    return 'PILOT';
  }
  const clean = sanitizeGuestNickname(trimmed);
  return clean || 'PILOT';
}

/** Deterministic opaque FNV-1a tie-breaker key derived from verified runId (exposes zero PII/UIDs) */
export function computeDeterministicTieKey(runId: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < runId.length; i++) {
    const c = runId.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= (c + i) & 0xff;
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

export interface VerifiedRunValidationResult {
  readonly accepted: boolean;
  readonly boardId?: CompetitiveBoardId;
  readonly reason?: string;
}

export function validateVerifiedRun(run: unknown): VerifiedRunValidationResult {
  if (!run || typeof run !== 'object' || Array.isArray(run)) {
    return { accepted: false, reason: 'Run record missing or malformed' };
  }
  const r = run as Partial<Record<keyof VerifiedRunRecord, unknown>>;

  // Strict boolean checks: rejects string "false", "true", numbers, or truthy objects
  if (r.verifiedByServer !== true || r.source !== 'server_verified_run') {
    return {
      accepted: false,
      reason: 'Untrusted run rejected: Global Top 10 accepts only server-verified runs',
    };
  }
  if (r.optInPublic !== true) {
    return {
      accepted: false,
      reason: 'Private by default: player has not explicitly opted in to Global Top 10',
    };
  }
  if (typeof r.userId !== 'string' || r.userId.trim().length < 2) {
    return { accepted: false, reason: 'Missing verified userId' };
  }
  if (typeof r.runId !== 'string' || r.runId.trim().length < 2) {
    return { accepted: false, reason: 'Missing verified runId' };
  }
  if (r.mode === 'challenge') {
    return { accepted: false, reason: 'Friend Challenge runs are excluded from Global Top 10' };
  }
  if (r.mode !== 'endless' && r.mode !== 'daily') {
    return { accepted: false, reason: 'Unsupported run mode' };
  }
  // Strict zero revives check (rejects negative numbers, NaN, strings, null, and positive counts)
  if (typeof r.revivesUsed !== 'number' || !Number.isInteger(r.revivesUsed) || r.revivesUsed !== 0) {
    return { accepted: false, reason: 'Revived or invalid revive count runs are excluded from Global Top 10' };
  }
  // Strict empty array check (never throws on null/undefined/non-array)
  if (!Array.isArray(r.assistReasons)) {
    return { accepted: false, reason: 'Malformed assistReasons (expected empty array)' };
  }
  if (r.assistReasons.length > 0) {
    return {
      accepted: false,
      reason: `Assisted runs (${r.assistReasons.map(String).join(', ')}) are excluded from Global Top 10`,
    };
  }
  if (
    typeof r.verifiedScore !== 'number' ||
    !Number.isInteger(r.verifiedScore) ||
    r.verifiedScore <= 0 ||
    r.verifiedScore > 100000
  ) {
    return { accepted: false, reason: 'Invalid verified score' };
  }
  if (!isRealUtcCalendarDate(r.utcDate)) {
    return { accepted: false, reason: 'Invalid UTC calendar date partition (expected real YYYY-MM-DD)' };
  }
  if (typeof r.achievedAtIso !== 'string' || r.achievedAtIso.trim().length < 10) {
    return { accepted: false, reason: 'Invalid achievedAtIso timestamp' };
  }
  const achievedMs = Date.parse(r.achievedAtIso);
  if (!Number.isFinite(achievedMs)) {
    return { accepted: false, reason: 'Invalid achievedAtIso timestamp' };
  }

  const boardId = getGlobalBoardId(r.mode, r.utcDate);
  return { accepted: true, boardId };
}

function compareRankedRecords(a: InternalRankedRecord, b: InternalRankedRecord): number {
  if (b.score !== a.score) return b.score - a.score;
  if (a.achievedAtMs !== b.achievedAtMs) return a.achievedAtMs - b.achievedAtMs;
  return a.tieKey.localeCompare(b.tieKey);
}

/**
 * Trusted-side ranking engine partitioned by board (`classic_endless` or `daily_YYYY-MM-DD`).
 * Enforces: verified-only runs, explicit opt-in, best-per-user, deterministic tie-breaking,
 * and Top-10 privacy-safe projection (zero emails/UIDs/profileIds).
 */
export class TrustedLeaderboardRanker {
  private readonly boards = new Map<CompetitiveBoardId, Map<string, InternalRankedRecord>>();

  public ingestVerifiedRun(run: VerifiedRunRecord | unknown): {
    accepted: boolean;
    updatedBest: boolean;
    boardId?: CompetitiveBoardId;
    reason?: string;
  } {
    const check = validateVerifiedRun(run);
    if (!check.accepted || !check.boardId) {
      return { accepted: false, updatedBest: false, reason: check.reason };
    }
    const validRun = run as VerifiedRunRecord;

    const boardId = check.boardId;
    let boardMap = this.boards.get(boardId);
    if (!boardMap) {
      boardMap = new Map<string, InternalRankedRecord>();
      this.boards.set(boardId, boardMap);
    }

    const candidate: InternalRankedRecord = {
      userId: validRun.userId.trim(),
      boardId,
      displayName: sanitizePublicDisplayName(validRun.displayName),
      score: validRun.verifiedScore,
      countryCode: sanitizeCountryCode(validRun.countryCode ?? ''),
      achievedAtIso: new Date(Date.parse(validRun.achievedAtIso)).toISOString(),
      achievedAtMs: Date.parse(validRun.achievedAtIso),
      tieKey: computeDeterministicTieKey(validRun.runId.trim()),
    };

    const existing = boardMap.get(candidate.userId);
    if (!existing) {
      boardMap.set(candidate.userId, candidate);
      return { accepted: true, updatedBest: true, boardId };
    }

    // Best per user: replace ONLY if candidate beats existing (higher score, or equal score with earlier verified time)
    if (compareRankedRecords(candidate, existing) < 0) {
      boardMap.set(candidate.userId, candidate);
      return { accepted: true, updatedBest: true, boardId };
    }

    return { accepted: true, updatedBest: false, boardId };
  }

  /** Returns public Top N (default 10) for a specific board partition with zero internal IDs or emails */
  public getTopEntries(
    boardId: CompetitiveBoardId,
    limit: number = GLOBAL_TOP_LIMIT
  ): PublicLeaderboardRow[] {
    const boardMap = this.boards.get(boardId);
    if (!boardMap) return [];
    const safeLimit = Math.max(1, Math.min(GLOBAL_TOP_LIMIT, Math.floor(limit)));
    return Array.from(boardMap.values())
      .sort(compareRankedRecords)
      .slice(0, safeLimit)
      .map((rec, idx) => ({
        rank: idx + 1,
        displayName: rec.displayName,
        score: rec.score,
        countryCode: rec.countryCode,
        boardId: rec.boardId,
        verified: true as const,
      }));
  }

  /** Produces minimal privacy-safe Firestore documents ready for trusted server writes */
  public getFirestoreDocs(
    boardId: CompetitiveBoardId,
    limit: number = GLOBAL_TOP_LIMIT
  ): StoredLeaderboardDoc[] {
    const boardMap = this.boards.get(boardId);
    if (!boardMap) return [];
    const safeLimit = Math.max(1, Math.min(GLOBAL_TOP_LIMIT, Math.floor(limit)));
    return Array.from(boardMap.values())
      .sort(compareRankedRecords)
      .slice(0, safeLimit)
      .map((rec) => ({
        boardId: rec.boardId,
        displayName: rec.displayName,
        score: rec.score,
        countryCode: rec.countryCode,
        achievedAt: rec.achievedAtIso,
        tieKey: rec.tieKey,
        verified: true as const,
      }));
  }

  public getPartitionIds(): CompetitiveBoardId[] {
    return Array.from(this.boards.keys()).sort();
  }
}

/** Pure helper: ingests a batch of verified runs and returns Top 10 for the target board */
export function rankVerifiedRunsForBoard(
  runs: readonly VerifiedRunRecord[],
  boardId: CompetitiveBoardId,
  limit: number = GLOBAL_TOP_LIMIT
): PublicLeaderboardRow[] {
  const ranker = new TrustedLeaderboardRanker();
  for (const r of runs) {
    ranker.ingestVerifiedRun(r);
  }
  return ranker.getTopEntries(boardId, limit);
}
