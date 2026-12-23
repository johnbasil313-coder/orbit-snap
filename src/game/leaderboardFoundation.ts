/**
 * Orbit Snap Alpha 1.9 — Competitive Leaderboard Foundation & Config-Gated Firestore Global Top 10 Reader.
 *
 * Strictly isolated from untrusted client cloud save snapshots (`/playerSaves/{uid}`):
 * - Client leaderboard writes are ALWAYS denied (`allow create, update, delete: if false;` in Firestore rules).
 * - Client-side Global Top 10 reads are strictly config-gated via `resolveCloudConfig()`.
 * - When unconfigured, returns an honest `not_configured` status with ZERO network calls and ZERO fake live scores.
 * - Strictly sanitizes returned entries so NO emails, Firebase UIDs, or internal `profileId` values ever reach the UI.
 */
import { resolveCloudConfig, sanitizeCountryCode, type CloudConfigStatus } from './cloudConfig';
import {
  GLOBAL_TOP_LIMIT,
  isValidGlobalBoardId,
  sanitizePublicDisplayName,
  type CompetitiveBoardId,
  type PublicLeaderboardRow,
} from './leaderboardRanking';
import type { AssistReason, GameMode, OrbSkinId } from './types';

export type { CompetitiveBoardId, PublicLeaderboardRow };

export interface LeaderboardSubmissionCandidate {
  readonly boardId: CompetitiveBoardId;
  readonly mode: Exclude<GameMode, 'challenge'>;
  readonly score: number;
  readonly round: number;
  readonly maxStreak: number;
  readonly orb: OrbSkinId;
  readonly runSeed: string;
  readonly durationSeconds: number;
  readonly assistReasons: readonly AssistReason[];
  readonly revivesUsed: number;
  readonly nickname: string;
  readonly countryCode: string;
}

export interface LeaderboardValidationResult {
  readonly eligible: boolean;
  readonly reason?: string;
}

/** Strict client-side pre-filter (server verification is still required before live global boards) */
export function validateLeaderboardCandidate(
  candidate: LeaderboardSubmissionCandidate
): LeaderboardValidationResult {
  if (candidate.score <= 0 || !Number.isFinite(candidate.score)) {
    return { eligible: false, reason: 'Score must be greater than zero' };
  }
  if (candidate.revivesUsed > 0 || candidate.assistReasons.includes('revive')) {
    return { eligible: false, reason: 'Revived runs are excluded from Classic/Daily leaderboards' };
  }
  if (candidate.assistReasons.length > 0) {
    return {
      eligible: false,
      reason: `Assisted runs (${candidate.assistReasons.join(', ')}) are excluded from competitive leaderboards`,
    };
  }
  if (!candidate.runSeed || candidate.runSeed.trim().length < 3) {
    return { eligible: false, reason: 'Missing verifiable run seed' };
  }
  if (candidate.durationSeconds < 0.2 || !Number.isFinite(candidate.durationSeconds)) {
    return { eligible: false, reason: 'Invalid run duration' };
  }
  return { eligible: true };
}

export interface CompetitiveLeaderboardEntry {
  readonly rank: number;
  readonly nickname: string;
  readonly countryCode: string;
  readonly score: number;
  readonly round: number;
  readonly orb: OrbSkinId;
  readonly verified: boolean;
}

export type GlobalBoardFetchStatus =
  | 'ready'
  | 'empty'
  | 'not_configured'
  | 'offline'
  | 'unavailable';

export interface GlobalLeaderboardResult {
  readonly status: GlobalBoardFetchStatus;
  readonly boardId: CompetitiveBoardId;
  readonly entries: PublicLeaderboardRow[];
  readonly message: string;
  readonly fetchedAt: string | null;
}

export interface LeaderboardProvider {
  readonly mode: 'local_only' | 'server_verified';
  submitCandidate(
    candidate: LeaderboardSubmissionCandidate
  ): Promise<{ accepted: boolean; reason: string }>;
  fetchTopEntries(boardId: CompetitiveBoardId, limit?: number): Promise<CompetitiveLeaderboardEntry[]>;
}

/** Honest local-only stub — never fabricates remote global leaderboard entries */
export class LocalOnlyLeaderboardProvider implements LeaderboardProvider {
  public readonly mode = 'local_only' as const;

  public async submitCandidate(
    candidate: LeaderboardSubmissionCandidate
  ): Promise<{ accepted: boolean; reason: string }> {
    const check = validateLeaderboardCandidate(candidate);
    if (!check.eligible) {
      return { accepted: false, reason: check.reason ?? 'Ineligible run' };
    }
    return {
      accepted: false,
      reason: 'Global leaderboards are not enabled yet; score remains saved in local Top 3.',
    };
  }

  public async fetchTopEntries(): Promise<CompetitiveLeaderboardEntry[]> {
    return [];
  }
}

export interface FirestoreLeaderboardDeps {
  fetchImpl?: typeof fetch;
  isOnline?: () => boolean;
}

interface FirestoreFieldValue {
  stringValue?: string;
  integerValue?: string;
  doubleValue?: number;
  booleanValue?: boolean;
}

interface FirestoreRunQueryRow {
  document?: {
    fields?: Record<string, FirestoreFieldValue>;
  };
}

function readFirestoreInt(field?: FirestoreFieldValue): number | null {
  if (!field) return null;
  if (typeof field.integerValue === 'string') {
    const n = Number.parseInt(field.integerValue, 10);
    return Number.isFinite(n) ? n : null;
  }
  if (typeof field.doubleValue === 'number' && Number.isFinite(field.doubleValue)) {
    return Math.floor(field.doubleValue);
  }
  return null;
}

/**
 * Config-gated read-only Firestore Global Top 10 client.
 * - Reads `/leaderboards/{boardId}/entries` ordered by `score DESC, achievedAt ASC, tieKey ASC`, capped at 10.
 * - Client writes are strictly denied (`submitCandidate` always returns `accepted: false`).
 * - Returns honest `not_configured` / `offline` / `unavailable` / `empty` / `ready` states with zero fake scores.
 */
export class FirestoreGlobalLeaderboardProvider {
  private readonly status: CloudConfigStatus;
  private readonly fetchImpl: typeof fetch;
  private readonly isOnlineFn: () => boolean;

  constructor(status?: CloudConfigStatus, deps: FirestoreLeaderboardDeps = {}) {
    this.status = status ?? resolveCloudConfig();
    this.fetchImpl = deps.fetchImpl ?? ((...args) => fetch(...args));
    this.isOnlineFn =
      deps.isOnline ??
      (() => (typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean' ? navigator.onLine : true));
  }

  public isConfigured(): boolean {
    return import.meta.env.VITE_ORBIT_RANK_ENABLED==='1' || this.status.configured && this.status.config !== null;
  }

  /** Client writes to global leaderboards are ALWAYS denied */
  public async submitCandidate(): Promise<{ accepted: false; reason: string }> {
    return {
      accepted: false,
      reason:
        'Direct client writes to Global Top 10 are denied. Only server-verified runs can publish global scores.',
    };
  }

  public async fetchGlobalTop10(
    boardId: CompetitiveBoardId,
    limit: number = GLOBAL_TOP_LIMIT
  ): Promise<GlobalLeaderboardResult> {
    if (!isValidGlobalBoardId(boardId)) {
      return {
        status: 'unavailable',
        boardId,
        entries: [],
        message: 'Invalid Global Top 10 board identifier.',
        fetchedAt: null,
      };
    }

    if (!this.isOnlineFn()) {
      return {
        status: 'offline',
        boardId,
        entries: [],
        message: 'You are offline. Reconnect to refresh Global Top 10.',
        fetchedAt: null,
      };
    }

    const safeLimit = Math.max(1, Math.min(GLOBAL_TOP_LIMIT, Math.floor(limit)));
    if(import.meta.env.VITE_ORBIT_RANK_ENABLED==='1'){
      try{
        const resp=await this.fetchImpl('https://orbit-snap-nine.vercel.app/api/leaderboard?board='+encodeURIComponent(boardId),
          {credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000)});
        if(!resp.ok) throw Error();
        const data=await resp.json();
        if(!Array.isArray(data)) throw Error();
        const entries:PublicLeaderboardRow[]=data.filter(d=>d?.verified===true && Number.isInteger(d.score) && d.score>0 && d.score<=100000)
          .slice(0,safeLimit).map((d,i)=>({rank:i+1,displayName:sanitizePublicDisplayName(d.displayName),
            countryCode:sanitizeCountryCode(d.countryCode),score:d.score,boardId,verified:true}));
        return {entries,boardId,status:entries.length?'ready':'empty',message:entries.length?'Verified scores':'No verified scores yet.',fetchedAt:new Date().toISOString()};
      }catch{
        return {entries:[],boardId,status:'unavailable',message:'Global Top 10 is temporarily unavailable.',fetchedAt:null};
      }
    }
    if (!this.status.configured || !this.status.config) {
      return {
        status: 'not_configured',
        boardId,
        entries: [],
        message:
          'Global Top 10 is unavailable in offline mode. Your Local Top 3 continues working offline.',
        fetchedAt: null,
      };
    }

    const { projectId, apiKey } = this.status.config;
    const url =
      `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}` +
      `/databases/(default)/documents/leaderboards/${encodeURIComponent(boardId)}:runQuery` +
      `?key=${encodeURIComponent(apiKey)}`;

    try {
      const resp = await this.fetchImpl(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          structuredQuery: {
            from: [{ collectionId: 'entries' }],
            orderBy: [
              { field: { fieldPath: 'score' }, direction: 'DESCENDING' },
              { field: { fieldPath: 'achievedAt' }, direction: 'ASCENDING' },
              { field: { fieldPath: 'tieKey' }, direction: 'ASCENDING' },
            ],
            limit: safeLimit,
          },
        }),
      });

      if (!resp.ok) {
        return {
          status: 'unavailable',
          boardId,
          entries: [],
          message: `Global Top 10 is temporarily unavailable (HTTP ${resp.status}). Local Top 3 remains available.`,
          fetchedAt: null,
        };
      }

      const rows = (await resp.json()) as unknown;
      const parsed: PublicLeaderboardRow[] = [];
      if (Array.isArray(rows)) {
        for (const item of rows) {
          if (!item || typeof item !== 'object') continue;
          const doc = (item as FirestoreRunQueryRow).document;
          const fields = doc && typeof doc === 'object' ? doc.fields : undefined;
          if (!fields || typeof fields !== 'object') continue;
          const verified = fields.verified?.booleanValue === true;
          if (!verified) continue;
          const score = readFirestoreInt(fields.score);
          if (score === null || !Number.isInteger(score) || score <= 0 || score > 100000) continue;
          const displayName = sanitizePublicDisplayName(fields.displayName?.stringValue ?? '');
          const countryCode = sanitizeCountryCode(fields.countryCode?.stringValue ?? '');
          parsed.push({
            rank: parsed.length + 1,
            displayName,
            score,
            countryCode,
            boardId,
            verified: true,
          });
          if (parsed.length >= safeLimit) break;
        }
      }

      const nowIso = new Date().toISOString();
      if (parsed.length === 0) {
        return {
          status: 'empty',
          boardId,
          entries: [],
          message: 'No verified Global Top 10 scores recorded yet for this board.',
          fetchedAt: nowIso,
        };
      }

      return {
        status: 'ready',
        boardId,
        entries: parsed,
        message: `Loaded ${parsed.length} verified Global Top 10 ${parsed.length === 1 ? 'score' : 'scores'}.`,
        fetchedAt: nowIso,
      };
    } catch {
      const stillOnline = this.isOnlineFn();
      return {
        status: stillOnline ? 'unavailable' : 'offline',
        boardId,
        entries: [],
        message: stillOnline
          ? 'Could not reach Global Top 10 right now. Local Top 3 remains available.'
          : 'You are offline. Reconnect to refresh Global Top 10.',
        fetchedAt: null,
      };
    }
  }
}
