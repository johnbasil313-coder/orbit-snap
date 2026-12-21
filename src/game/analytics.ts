import { getTodayDateString } from './constants';
import type { FailReason, GameMode } from './types';

const ANALYTICS_STORAGE_KEY = 'orbit_snap_analytics_v1';
const MAX_RECENT_EVENTS = 500;

export type AnalyticsEventName =
  | 'session_start'
  | 'session_end'
  | 'run_start'
  | 'first_jump_attempt'
  | 'first_jump_result'
  | 'free_recovery'
  | 'run_end'
  | 'share'
  | 'challenge_created'
  | 'challenge_completed';

export interface AnalyticsEventRecord {
  name: AnalyticsEventName;
  ts: number;
  date: string;
  props?: Record<string, string | number | boolean>;
}

export interface AnalyticsTransport {
  readonly name: string;
  send(event: AnalyticsEventRecord): void;
}

/** Default privacy-first transport: strictly local-only, zero outbound network traffic */
export class LocalOnlyTransport implements AnalyticsTransport {
  public readonly name = 'local-only';
  public send(_event: AnalyticsEventRecord): void {
    // Intentionally a no-op; persisted locally via GameplayAnalytics ring buffer.
  }
}

export interface FailureBreakdown {
  too_early: number;
  too_late: number;
  missed: number;
  blocker: number;
  decay: number;
  laser: number;
  gravity: number;
}

export interface AnalyticsStore {
  version: 1;
  enabled: boolean;
  firstSeenDate: string;
  lastSeenDate: string;
  activeDates: string[];
  sessionsCount: number;
  totalSessionSeconds: number;
  totalRuns: number;
  retryRuns: number;
  endlessRuns: number;
  dailyRuns: number;
  dailyActiveDates: string[];
  challengeRuns: number;
  challengesCreated: number;
  challengeWins: number;
  firstJumpAttempts: number;
  firstJumpSuccesses: number;
  freeRecoveriesTriggered: number;
  freeRecoveryLandedAfter: number;
  totalScore: number;
  highestRound: number;
  sharesCount: number;
  failReasons: FailureBreakdown;
  recentEvents: AnalyticsEventRecord[];
}

export interface AnalyticsSummary {
  enabled: boolean;
  firstSeenDate: string;
  activeDaysCount: number;
  daysSinceInstall: number;
  d1Retained: boolean;
  d7Retained: boolean;
  sessionsCount: number;
  avgSessionSeconds: number;
  totalRuns: number;
  avgRunsPerSession: number;
  retryRuns: number;
  retryRate: number;
  firstJumpAttempts: number;
  firstJumpSuccesses: number;
  firstJumpSuccessRate: number;
  freeRecoveriesTriggered: number;
  freeRecoveryLandedAfter: number;
  highestRound: number;
  avgScore: number;
  dailyRuns: number;
  dailyParticipationDays: number;
  dailyParticipationRate: number;
  challengeRuns: number;
  challengesCreated: number;
  challengeWins: number;
  sharesCount: number;
  shareRate: number;
  failReasons: FailureBreakdown;
  recentEventCount: number;
}

function emptyFailures(): FailureBreakdown {
  return {
    too_early: 0,
    too_late: 0,
    missed: 0,
    blocker: 0,
    decay: 0,
    laser: 0,
    gravity: 0,
  };
}

function makeDefaultStore(today = getTodayDateString()): AnalyticsStore {
  return {
    version: 1,
    enabled: true,
    firstSeenDate: today,
    lastSeenDate: today,
    activeDates: [today],
    sessionsCount: 0,
    totalSessionSeconds: 0,
    totalRuns: 0,
    retryRuns: 0,
    endlessRuns: 0,
    dailyRuns: 0,
    dailyActiveDates: [],
    challengeRuns: 0,
    challengesCreated: 0,
    challengeWins: 0,
    firstJumpAttempts: 0,
    firstJumpSuccesses: 0,
    freeRecoveriesTriggered: 0,
    freeRecoveryLandedAfter: 0,
    totalScore: 0,
    highestRound: 1,
    sharesCount: 0,
    failReasons: emptyFailures(),
    recentEvents: [],
  };
}

/** Computes whole calendar days between two YYYY-MM-DD strings */
export function daysBetweenDates(startDate: string, endDate: string): number {
  const s = Date.parse(`${startDate}T00:00:00Z`);
  const e = Date.parse(`${endDate}T00:00:00Z`);
  if (!Number.isFinite(s) || !Number.isFinite(e)) return 0;
  return Math.max(0, Math.round((e - s) / 86_400_000));
}

function sanitizeStore(raw: Partial<AnalyticsStore> | null | undefined, today: string): AnalyticsStore {
  const base = makeDefaultStore(today);
  if (!raw || typeof raw !== 'object') return base;

  const num = (v: unknown, fallback = 0): number =>
    typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : fallback;
  const strDate = (v: unknown, fallback: string): string =>
    typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : fallback;
  const dateList = (v: unknown): string[] =>
    Array.isArray(v)
      ? Array.from(new Set(v.filter((d): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)))).sort()
      : [];

  const firstSeenDate = strDate(raw.firstSeenDate, today);
  const lastSeenDate = strDate(raw.lastSeenDate, today);
  const activeDates = dateList(raw.activeDates);
  if (!activeDates.includes(firstSeenDate)) activeDates.unshift(firstSeenDate);

  const rawFail = (raw.failReasons ?? {}) as Partial<FailureBreakdown>;
  const failReasons: FailureBreakdown = {
    too_early: num(rawFail.too_early),
    too_late: num(rawFail.too_late),
    missed: num(rawFail.missed),
    blocker: num(rawFail.blocker),
    decay: num(rawFail.decay),
    laser: num(rawFail.laser),
    gravity: num(rawFail.gravity),
  };

  const recentEvents = Array.isArray(raw.recentEvents)
    ? raw.recentEvents.slice(-MAX_RECENT_EVENTS)
    : [];

  return {
    version: 1,
    enabled: typeof raw.enabled === 'boolean' ? raw.enabled : true,
    firstSeenDate,
    lastSeenDate,
    activeDates,
    sessionsCount: Math.floor(num(raw.sessionsCount)),
    totalSessionSeconds: num(raw.totalSessionSeconds),
    totalRuns: Math.floor(num(raw.totalRuns)),
    retryRuns: Math.floor(num(raw.retryRuns)),
    endlessRuns: Math.floor(num(raw.endlessRuns)),
    dailyRuns: Math.floor(num(raw.dailyRuns)),
    dailyActiveDates: dateList(raw.dailyActiveDates),
    challengeRuns: Math.floor(num(raw.challengeRuns)),
    challengesCreated: Math.floor(num(raw.challengesCreated)),
    challengeWins: Math.floor(num(raw.challengeWins)),
    firstJumpAttempts: Math.floor(num(raw.firstJumpAttempts)),
    firstJumpSuccesses: Math.floor(num(raw.firstJumpSuccesses)),
    freeRecoveriesTriggered: Math.floor(num(raw.freeRecoveriesTriggered)),
    freeRecoveryLandedAfter: Math.floor(num(raw.freeRecoveryLandedAfter)),
    totalScore: Math.floor(num(raw.totalScore)),
    highestRound: Math.max(1, Math.floor(num(raw.highestRound, 1))),
    sharesCount: Math.floor(num(raw.sharesCount)),
    failReasons,
    recentEvents,
  };
}

export interface AnalyticsOptions {
  persist?: boolean;
  transport?: AnalyticsTransport;
  nowFn?: () => number;
  todayFn?: () => string;
}

export class GameplayAnalytics {
  private store: AnalyticsStore;
  private persist: boolean;
  private transport: AnalyticsTransport;
  private nowFn: () => number;
  private todayFn: () => string;
  private sessionActiveStartMs: number | null = null;
  private currentSessionAccumSec = 0;
  private pendingFirstJumpAttempt = false;
  private pendingFreeRecoveryFollowup = false;

  constructor(options: AnalyticsOptions = {}) {
    this.persist = options.persist ?? true;
    this.transport = options.transport ?? new LocalOnlyTransport();
    this.nowFn = options.nowFn ?? (() => Date.now());
    this.todayFn = options.todayFn ?? getTodayDateString;
    this.store = this.load();
  }

  public isEnabled(): boolean {
    return this.store.enabled;
  }

  public setEnabled(enabled: boolean): void {
    this.store.enabled = enabled;
    if (!enabled) {
      this.pauseSession();
    }
    this.save();
  }

  public getTransportName(): string {
    return this.transport.name;
  }

  public startSession(): void {
    const today = this.todayFn();
    this.touchActiveDate(today);
    if (!this.store.enabled) {
      this.save();
      return;
    }
    this.store.sessionsCount += 1;
    this.sessionActiveStartMs = this.nowFn();
    this.currentSessionAccumSec = 0;
    this.recordEvent('session_start', { activeDays: this.store.activeDates.length });
    this.save();
  }

  public pauseSession(): void {
    if (this.sessionActiveStartMs === null) return;
    const elapsedSec = Math.max(0, (this.nowFn() - this.sessionActiveStartMs) / 1000);
    // Guard against sleep-clock jumps > 30 minutes in a single idle span
    const clamped = Math.min(elapsedSec, 1800);
    this.currentSessionAccumSec += clamped;
    this.store.totalSessionSeconds = Math.round((this.store.totalSessionSeconds + clamped) * 10) / 10;
    this.sessionActiveStartMs = null;
    this.save();
  }

  public resumeSession(): void {
    if (!this.store.enabled) return;
    this.touchActiveDate(this.todayFn());
    if (this.sessionActiveStartMs === null) {
      this.sessionActiveStartMs = this.nowFn();
    }
  }

  public flushSession(): void {
    if (this.sessionActiveStartMs !== null) {
      this.pauseSession();
      this.recordEvent('session_end', {
        sessionSeconds: Math.round(this.currentSessionAccumSec * 10) / 10,
      });
      this.save();
    }
  }

  public trackRunStart(mode: GameMode, isRetry: boolean): void {
    if (!this.store.enabled) return;
    const today = this.todayFn();
    this.touchActiveDate(today);
    this.store.totalRuns += 1;
    if (isRetry) this.store.retryRuns += 1;
    if (mode === 'daily') {
      this.store.dailyRuns += 1;
      if (!this.store.dailyActiveDates.includes(today)) {
        this.store.dailyActiveDates.push(today);
        this.store.dailyActiveDates.sort();
      }
    } else if (mode === 'challenge') {
      this.store.challengeRuns += 1;
    } else {
      this.store.endlessRuns += 1;
    }
    this.pendingFirstJumpAttempt = false;
    this.pendingFreeRecoveryFollowup = false;
    this.recordEvent('run_start', { mode, isRetry });
    this.save();
  }

  public trackFirstJumpLaunch(): void {
    if (!this.store.enabled || this.pendingFirstJumpAttempt) return;
    this.pendingFirstJumpAttempt = true;
    this.store.firstJumpAttempts += 1;
    this.recordEvent('first_jump_attempt');
    this.save();
  }

  public trackFirstJumpLanded(): void {
    if (!this.store.enabled) return;
    if (this.pendingFirstJumpAttempt) {
      this.pendingFirstJumpAttempt = false;
      this.store.firstJumpSuccesses += 1;
      this.recordEvent('first_jump_result', { success: true });
    }
    if (this.pendingFreeRecoveryFollowup) {
      this.pendingFreeRecoveryFollowup = false;
      this.store.freeRecoveryLandedAfter += 1;
    }
    this.save();
  }

  public trackFreeRecovery(reason: FailReason): void {
    if (!this.store.enabled) return;
    this.store.freeRecoveriesTriggered += 1;
    this.pendingFreeRecoveryFollowup = true;
    this.recordEvent('free_recovery', { reason });
    this.save();
  }

  public trackRunEnd(params: {
    mode: GameMode;
    score: number;
    round: number;
    failReason: FailReason;
    challengeOutcome?: 'win' | 'tie' | 'loss' | null;
  }): void {
    if (!this.store.enabled) return;
    if (this.pendingFirstJumpAttempt) {
      this.pendingFirstJumpAttempt = false;
      this.recordEvent('first_jump_result', { success: false, failReason: params.failReason });
    }
    this.pendingFreeRecoveryFollowup = false;
    this.store.totalScore += Math.max(0, params.score);
    this.store.highestRound = Math.max(this.store.highestRound, Math.max(1, params.round));
    this.store.failReasons[params.failReason] = (this.store.failReasons[params.failReason] ?? 0) + 1;

    if (params.mode === 'challenge' && params.challengeOutcome) {
      if (params.challengeOutcome === 'win') {
        this.store.challengeWins += 1;
      }
      this.recordEvent('challenge_completed', {
        outcome: params.challengeOutcome,
        score: params.score,
      });
    }

    this.recordEvent('run_end', {
      mode: params.mode,
      score: params.score,
      round: params.round,
      failReason: params.failReason,
    });
    this.save();
  }

  public trackShare(kind: 'score_card' | 'challenge_link', mode: GameMode): void {
    if (!this.store.enabled) return;
    this.store.sharesCount += 1;
    if (kind === 'challenge_link') {
      this.store.challengesCreated += 1;
      this.recordEvent('challenge_created', { mode });
    }
    this.recordEvent('share', { kind, mode });
    this.save();
  }

  public getSummary(): AnalyticsSummary {
    const today = this.todayFn();
    const liveDelta =
      this.sessionActiveStartMs !== null
        ? Math.min(Math.max(0, (this.nowFn() - this.sessionActiveStartMs) / 1000), 1800)
        : 0;
    const totalSec = this.store.totalSessionSeconds + liveDelta;
    const sessions = Math.max(1, this.store.sessionsCount);
    const daysSinceInstall = daysBetweenDates(this.store.firstSeenDate, today);

    let d1Retained = false;
    let d7Retained = false;
    for (const d of this.store.activeDates) {
      const diff = daysBetweenDates(this.store.firstSeenDate, d);
      if (diff >= 1) d1Retained = true;
      if (diff >= 7) d7Retained = true;
    }

    const totalRuns = this.store.totalRuns;
    return {
      enabled: this.store.enabled,
      firstSeenDate: this.store.firstSeenDate,
      activeDaysCount: this.store.activeDates.length,
      daysSinceInstall,
      d1Retained,
      d7Retained,
      sessionsCount: this.store.sessionsCount,
      avgSessionSeconds: this.store.sessionsCount > 0 ? totalSec / sessions : liveDelta,
      totalRuns,
      avgRunsPerSession: this.store.sessionsCount > 0 ? totalRuns / sessions : totalRuns,
      retryRuns: this.store.retryRuns,
      retryRate: totalRuns > 0 ? this.store.retryRuns / totalRuns : 0,
      firstJumpAttempts: this.store.firstJumpAttempts,
      firstJumpSuccesses: this.store.firstJumpSuccesses,
      firstJumpSuccessRate:
        this.store.firstJumpAttempts > 0
          ? this.store.firstJumpSuccesses / this.store.firstJumpAttempts
          : 0,
      freeRecoveriesTriggered: this.store.freeRecoveriesTriggered,
      freeRecoveryLandedAfter: this.store.freeRecoveryLandedAfter,
      highestRound: this.store.highestRound,
      avgScore: totalRuns > 0 ? this.store.totalScore / totalRuns : 0,
      dailyRuns: this.store.dailyRuns,
      dailyParticipationDays: this.store.dailyActiveDates.length,
      dailyParticipationRate: totalRuns > 0 ? this.store.dailyRuns / totalRuns : 0,
      challengeRuns: this.store.challengeRuns,
      challengesCreated: this.store.challengesCreated,
      challengeWins: this.store.challengeWins,
      sharesCount: this.store.sharesCount,
      shareRate: totalRuns > 0 ? this.store.sharesCount / totalRuns : 0,
      failReasons: { ...this.store.failReasons },
      recentEventCount: this.store.recentEvents.length,
    };
  }

  public exportJson(): string {
    return JSON.stringify(
      {
        exportedAt: new Date(this.nowFn()).toISOString(),
        privacy: 'local-first-zero-pii',
        summary: this.getSummary(),
        store: this.store,
      },
      null,
      2
    );
  }

  public exportCsv(): string {
    const s = this.getSummary();
    const rows: [string, string | number | boolean][] = [
      ['first_seen_date', s.firstSeenDate],
      ['active_days', s.activeDaysCount],
      ['d1_retained', s.d1Retained],
      ['d7_retained', s.d7Retained],
      ['sessions', s.sessionsCount],
      ['avg_session_seconds', s.avgSessionSeconds.toFixed(1)],
      ['total_runs', s.totalRuns],
      ['retry_runs', s.retryRuns],
      ['retry_rate_pct', (s.retryRate * 100).toFixed(1)],
      ['first_jump_attempts', s.firstJumpAttempts],
      ['first_jump_successes', s.firstJumpSuccesses],
      ['first_jump_success_pct', (s.firstJumpSuccessRate * 100).toFixed(1)],
      ['free_recoveries', s.freeRecoveriesTriggered],
      ['highest_round', s.highestRound],
      ['avg_score', s.avgScore.toFixed(2)],
      ['daily_runs', s.dailyRuns],
      ['daily_participation_days', s.dailyParticipationDays],
      ['challenge_runs', s.challengeRuns],
      ['challenges_created', s.challengesCreated],
      ['challenge_wins', s.challengeWins],
      ['shares_count', s.sharesCount],
      ['fail_too_early', s.failReasons.too_early],
      ['fail_too_late', s.failReasons.too_late],
      ['fail_missed', s.failReasons.missed],
      ['fail_blocker', s.failReasons.blocker],
      ['fail_decay', s.failReasons.decay],
      ['fail_laser', s.failReasons.laser],
      ['fail_gravity', s.failReasons.gravity],
    ];
    return ['metric,value', ...rows.map(([k, v]) => `${k},${v}`)].join('\n');
  }

  public reset(): void {
    const enabled = this.store.enabled;
    this.store = makeDefaultStore(this.todayFn());
    this.store.enabled = enabled;
    this.sessionActiveStartMs = enabled ? this.nowFn() : null;
    this.currentSessionAccumSec = 0;
    this.pendingFirstJumpAttempt = false;
    this.pendingFreeRecoveryFollowup = false;
    this.save();
  }

  private touchActiveDate(today: string): void {
    this.store.lastSeenDate = today;
    if (!this.store.activeDates.includes(today)) {
      this.store.activeDates.push(today);
      this.store.activeDates.sort();
    }
  }

  private recordEvent(
    name: AnalyticsEventName,
    props?: Record<string, string | number | boolean>
  ): void {
    const rec: AnalyticsEventRecord = {
      name,
      ts: this.nowFn(),
      date: this.todayFn(),
      ...(props ? { props } : {}),
    };
    this.store.recentEvents.push(rec);
    if (this.store.recentEvents.length > MAX_RECENT_EVENTS) {
      this.store.recentEvents.splice(0, this.store.recentEvents.length - MAX_RECENT_EVENTS);
    }
    this.transport.send(rec);
  }

  private load(): AnalyticsStore {
    const today = this.todayFn();
    if (!this.persist) return makeDefaultStore(today);
    try {
      if (typeof window === 'undefined' || !window.localStorage) {
        return makeDefaultStore(today);
      }
      const raw = window.localStorage.getItem(ANALYTICS_STORAGE_KEY);
      if (!raw) return makeDefaultStore(today);
      return sanitizeStore(JSON.parse(raw) as Partial<AnalyticsStore>, today);
    } catch {
      return makeDefaultStore(today);
    }
  }

  private save(): void {
    if (!this.persist) return;
    try {
      if (typeof window === 'undefined' || !window.localStorage) return;
      window.localStorage.setItem(ANALYTICS_STORAGE_KEY, JSON.stringify(this.store));
    } catch {
      // Ignore quota / private-mode storage errors
    }
  }
}
