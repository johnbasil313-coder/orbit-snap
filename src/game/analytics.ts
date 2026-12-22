import { getTodayDateString } from './constants';
import type { ShareOutcomeStatus } from './share';
import type { FailReason, GameMode, LaunchTimingFeedback, OrbSkinId } from './types';

const ANALYTICS_STORAGE_KEY = 'orbit_snap_analytics_v1';
const MAX_RECENT_EVENTS = 600;

export type AnalyticsEventName =
  | 'session_start'
  | 'session_end'
  | 'run_start'
  | 'second_game_started'
  | 'first_jump_attempt'
  | 'first_launch_result'
  | 'free_recovery'
  | 'run_end'
  | 'share_clicked'
  | 'challenge_created'
  | 'challenge_opened'
  | 'challenge_started'
  | 'challenge_beaten'
  | 'challenge_completed'
  | 'shards_earned'
  | 'shards_spent'
  | 'powerup_spawned'
  | 'powerup_collected'
  | 'death_after_powerup'
  | 'powerup_survived_three'
  | 'xp_earned'
  | 'level_up'
  | 'daily_mission_completed'
  | 'achievement_unlocked'
  | 'cosmetic_equipped'
  | 'record_set'
  | 'session_after_record';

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

export interface CohortComparisonBucket {
  runs: number;
  totalScore: number;
  totalDurationSec: number;
  totalRound: number;
}

export interface ShareOutcomeCounts {
  shared: number;
  copied: number;
  cancelled: number;
  downloaded: number;
  error: number;
}

export interface AnalyticsStore {
  version: 2;
  enabled: boolean;
  firstSeenDate: string;
  lastSeenDate: string;
  activeDates: string[];
  sessionsCount: number;
  totalSessionSeconds: number;
  totalRuns: number;
  retryRuns: number;
  secondGameSessions: number;
  endlessRuns: number;
  dailyRuns: number;
  dailyActiveDates: string[];
  challengeRuns: number;
  challengesCreated: number;
  challengesOpened: number;
  challengesOpenedInvalid: number;
  challengesStarted: number;
  challengesFinished: number;
  challengeWins: number;
  challengeTies: number;
  challengeLosses: number;
  firstRunDate: string | null;
  secondRunDate: string | null;
  /** Exact return-to-play retention anchored strictly on first completed run + subsequent play dates */
  completedRunsCount: number;
  firstCompletedRunDate: string | null;
  secondCompletedRunDate: string | null;
  playDates: string[];
  exactD1Returned: boolean;
  exactD7Returned: boolean;
  shareOutcomes: ShareOutcomeCounts;
  highlightCardsShared: number;
  highlightCardsDownloaded: number;
  firstJumpAttempts: number;
  firstJumpSuccesses: number;
  freeRecoveriesTriggered: number;
  freeRecoveryLandedAfter: number;
  totalScore: number;
  highestRound: number;
  sharesCount: number;
  shardsEarnedTotal: number;
  shardsSpentTotal: number;
  purchasesCount: number;
  /** Cumulative active seconds at time of very first shop purchase (null until purchased) */
  firstPurchaseActiveSeconds: number | null;
  powerupSpawned: number;
  powerupCollected: number;
  powerupSurvivedThree: number;
  powerupDeathsWithinThree: number;
  /** Fair cohort comparison: Endless runs reaching Round 2+ with vs without Chrono Crystal */
  r2PlusWithPickup: CohortComparisonBucket;
  r2PlusWithoutPickup: CohortComparisonBucket;
  /** Alpha 1.2 anonymized progression & post-record retention (zero PII, no fabricated data) */
  xpEarnedTotal: number;
  highestLevel: number;
  dailyMissionsCompletedTotal: number;
  achievementsUnlockedTotal: number;
  recordSetSessionIndex: number | null;
  sessionsAfterRecord: number;
  runsAfterRecordSameSession: number;
  failReasons: FailureBreakdown;
  recentEvents: AnalyticsEventRecord[];
}

export interface CohortSummary {
  runs: number;
  avgScore: number;
  avgDurationSeconds: number;
  avgRound: number;
}

export interface AnalyticsSummary {
  enabled: boolean;
  firstSeenDate: string;
  activeDaysCount: number;
  daysSinceInstall: number;
  d1Retained: boolean;
  d3Retained: boolean;
  d7Retained: boolean;
  d14Retained: boolean;
  d30Retained: boolean;
  consecutiveActiveDays: number;
  longestActiveDayStreak: number;
  returningSessionsCount: number;
  sessionsCount: number;
  totalActiveSeconds: number;
  avgSessionSeconds: number;
  totalRuns: number;
  avgRunsPerSession: number;
  retryRuns: number;
  retryRate: number;
  secondGameSessions: number;
  secondGameRate: number;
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
  challengesOpened: number;
  challengesOpenedInvalid: number;
  challengesStarted: number;
  challengesFinished: number;
  challengeWins: number;
  challengeTies: number;
  challengeLosses: number;
  firstRunCompleted: boolean;
  firstRunDate: string | null;
  secondRunCompleted: boolean;
  secondRunDate: string | null;
  secondRunSameDay: boolean;
  /** Exact return-to-play retention (diff === 1 and diff === 7 from first completed run) */
  completedRunsCount: number;
  firstCompletedRunDate: string | null;
  daysSinceFirstCompletedRun: number | null;
  playDaysCount: number;
  exactD1Returned: boolean;
  exactD7Returned: boolean;
  shareOutcomes: ShareOutcomeCounts;
  highlightCardsShared: number;
  highlightCardsDownloaded: number;
  sharesCount: number;
  shareRate: number;
  shardsEarnedTotal: number;
  shardsSpentTotal: number;
  shardsPerActiveHour: number;
  purchasesCount: number;
  firstPurchaseActiveSeconds: number | null;
  powerupSpawned: number;
  powerupCollected: number;
  powerupCollectRate: number;
  powerupSurvivedThree: number;
  powerupDeathsWithinThree: number;
  powerupThreeJumpSurvivalRate: number;
  r2PlusWithPickup: CohortSummary;
  r2PlusWithoutPickup: CohortSummary;
  xpEarnedTotal: number;
  highestLevel: number;
  dailyMissionsCompletedTotal: number;
  achievementsUnlockedTotal: number;
  sessionsAfterRecord: number;
  returnedAfterRecord: boolean;
  runsAfterRecordSameSession: number;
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

function emptyCohort(): CohortComparisonBucket {
  return { runs: 0, totalScore: 0, totalDurationSec: 0, totalRound: 0 };
}

function emptyShareOutcomes(): ShareOutcomeCounts {
  return { shared: 0, copied: 0, cancelled: 0, downloaded: 0, error: 0 };
}

function summarizeCohort(b: CohortComparisonBucket): CohortSummary {
  if (b.runs <= 0) {
    return { runs: 0, avgScore: 0, avgDurationSeconds: 0, avgRound: 0 };
  }
  return {
    runs: b.runs,
    avgScore: b.totalScore / b.runs,
    avgDurationSeconds: b.totalDurationSec / b.runs,
    avgRound: b.totalRound / b.runs,
  };
}

function makeDefaultStore(today = getTodayDateString()): AnalyticsStore {
  return {
    version: 2,
    enabled: true,
    firstSeenDate: today,
    lastSeenDate: today,
    activeDates: [today],
    sessionsCount: 0,
    totalSessionSeconds: 0,
    totalRuns: 0,
    retryRuns: 0,
    secondGameSessions: 0,
    endlessRuns: 0,
    dailyRuns: 0,
    dailyActiveDates: [],
    challengeRuns: 0,
    challengesCreated: 0,
    challengesOpened: 0,
    challengesOpenedInvalid: 0,
    challengesStarted: 0,
    challengesFinished: 0,
    challengeWins: 0,
    challengeTies: 0,
    challengeLosses: 0,
    firstRunDate: null,
    secondRunDate: null,
    completedRunsCount: 0,
    firstCompletedRunDate: null,
    secondCompletedRunDate: null,
    playDates: [],
    exactD1Returned: false,
    exactD7Returned: false,
    shareOutcomes: emptyShareOutcomes(),
    highlightCardsShared: 0,
    highlightCardsDownloaded: 0,
    firstJumpAttempts: 0,
    firstJumpSuccesses: 0,
    freeRecoveriesTriggered: 0,
    freeRecoveryLandedAfter: 0,
    totalScore: 0,
    highestRound: 1,
    sharesCount: 0,
    shardsEarnedTotal: 0,
    shardsSpentTotal: 0,
    purchasesCount: 0,
    firstPurchaseActiveSeconds: null,
    powerupSpawned: 0,
    powerupCollected: 0,
    powerupSurvivedThree: 0,
    powerupDeathsWithinThree: 0,
    r2PlusWithPickup: emptyCohort(),
    r2PlusWithoutPickup: emptyCohort(),
    xpEarnedTotal: 0,
    highestLevel: 1,
    dailyMissionsCompletedTotal: 0,
    achievementsUnlockedTotal: 0,
    recordSetSessionIndex: null,
    sessionsAfterRecord: 0,
    runsAfterRecordSameSession: 0,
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

function sanitizeCohort(raw: unknown): CohortComparisonBucket {
  if (!raw || typeof raw !== 'object') return emptyCohort();
  const r = raw as Partial<CohortComparisonBucket>;
  const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0);
  return {
    runs: Math.floor(n(r.runs)),
    totalScore: n(r.totalScore),
    totalDurationSec: n(r.totalDurationSec),
    totalRound: n(r.totalRound),
  };
}

function sanitizeStore(
  raw: Partial<AnalyticsStore> | null | undefined,
  today: string
): AnalyticsStore {
  const base = makeDefaultStore(today);
  if (!raw || typeof raw !== 'object') return base;

  const num = (v: unknown, fallback = 0): number =>
    typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : fallback;
  const strDate = (v: unknown, fallback: string): string =>
    typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : fallback;
  const dateList = (v: unknown): string[] =>
    Array.isArray(v)
      ? Array.from(
          new Set(
            v.filter((d): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d))
          )
        ).sort()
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

  const firstPurchaseActiveSeconds =
    typeof raw.firstPurchaseActiveSeconds === 'number' &&
    Number.isFinite(raw.firstPurchaseActiveSeconds) &&
    raw.firstPurchaseActiveSeconds >= 0
      ? raw.firstPurchaseActiveSeconds
      : null;

  const rawShareOutcomes = (raw.shareOutcomes ?? {}) as Partial<ShareOutcomeCounts>;
  const shareOutcomes: ShareOutcomeCounts = {
    shared: Math.floor(num(rawShareOutcomes.shared)),
    copied: Math.floor(num(rawShareOutcomes.copied)),
    cancelled: Math.floor(num(rawShareOutcomes.cancelled)),
    downloaded: Math.floor(num(rawShareOutcomes.downloaded)),
    error: Math.floor(num(rawShareOutcomes.error)),
  };
  const optDate = (v: unknown): string | null =>
    typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null;

  const firstCompletedRunDate = optDate(raw.firstCompletedRunDate);
  const secondCompletedRunDate = optDate(raw.secondCompletedRunDate);
  const playDates = dateList(raw.playDates);
  if (firstCompletedRunDate && !playDates.includes(firstCompletedRunDate)) {
    playDates.push(firstCompletedRunDate);
    playDates.sort();
  }
  let exactD1Returned = raw.exactD1Returned === true;
  let exactD7Returned = raw.exactD7Returned === true;
  if (firstCompletedRunDate) {
    for (const d of playDates) {
      const diff = daysBetweenDates(firstCompletedRunDate, d);
      if (diff === 1) exactD1Returned = true;
      if (diff === 7) exactD7Returned = true;
    }
  } else {
    exactD1Returned = false;
    exactD7Returned = false;
  }

  return {
    version: 2,
    enabled: typeof raw.enabled === 'boolean' ? raw.enabled : true,
    firstSeenDate,
    lastSeenDate,
    activeDates,
    sessionsCount: Math.floor(num(raw.sessionsCount)),
    totalSessionSeconds: num(raw.totalSessionSeconds),
    totalRuns: Math.floor(num(raw.totalRuns)),
    retryRuns: Math.floor(num(raw.retryRuns)),
    secondGameSessions: Math.floor(num(raw.secondGameSessions)),
    endlessRuns: Math.floor(num(raw.endlessRuns)),
    dailyRuns: Math.floor(num(raw.dailyRuns)),
    dailyActiveDates: dateList(raw.dailyActiveDates),
    challengeRuns: Math.floor(num(raw.challengeRuns)),
    challengesCreated: Math.floor(num(raw.challengesCreated)),
    challengesOpened: Math.floor(num(raw.challengesOpened)),
    challengesOpenedInvalid: Math.floor(num(raw.challengesOpenedInvalid)),
    challengesStarted: Math.floor(num(raw.challengesStarted)),
    challengesFinished: Math.floor(num(raw.challengesFinished)),
    challengeWins: Math.floor(num(raw.challengeWins)),
    challengeTies: Math.floor(num(raw.challengeTies)),
    challengeLosses: Math.floor(num(raw.challengeLosses)),
    firstRunDate: optDate(raw.firstRunDate),
    secondRunDate: optDate(raw.secondRunDate),
    completedRunsCount: Math.floor(num(raw.completedRunsCount)),
    firstCompletedRunDate,
    secondCompletedRunDate,
    playDates,
    exactD1Returned,
    exactD7Returned,
    shareOutcomes,
    highlightCardsShared: Math.floor(num(raw.highlightCardsShared)),
    highlightCardsDownloaded: Math.floor(num(raw.highlightCardsDownloaded)),
    firstJumpAttempts: Math.floor(num(raw.firstJumpAttempts)),
    firstJumpSuccesses: Math.floor(num(raw.firstJumpSuccesses)),
    freeRecoveriesTriggered: Math.floor(num(raw.freeRecoveriesTriggered)),
    freeRecoveryLandedAfter: Math.floor(num(raw.freeRecoveryLandedAfter)),
    totalScore: Math.floor(num(raw.totalScore)),
    highestRound: Math.max(1, Math.floor(num(raw.highestRound, 1))),
    sharesCount: Math.floor(num(raw.sharesCount)),
    shardsEarnedTotal: Math.floor(num(raw.shardsEarnedTotal)),
    shardsSpentTotal: Math.floor(num(raw.shardsSpentTotal)),
    purchasesCount: Math.floor(num(raw.purchasesCount)),
    firstPurchaseActiveSeconds,
    powerupSpawned: Math.floor(num(raw.powerupSpawned)),
    powerupCollected: Math.floor(num(raw.powerupCollected)),
    powerupSurvivedThree: Math.floor(num(raw.powerupSurvivedThree)),
    powerupDeathsWithinThree: Math.floor(num(raw.powerupDeathsWithinThree)),
    r2PlusWithPickup: sanitizeCohort(raw.r2PlusWithPickup),
    r2PlusWithoutPickup: sanitizeCohort(raw.r2PlusWithoutPickup),
    xpEarnedTotal: Math.floor(num(raw.xpEarnedTotal)),
    highestLevel: Math.max(1, Math.floor(num(raw.highestLevel, 1))),
    dailyMissionsCompletedTotal: Math.floor(num(raw.dailyMissionsCompletedTotal)),
    achievementsUnlockedTotal: Math.floor(num(raw.achievementsUnlockedTotal)),
    recordSetSessionIndex:
      typeof raw.recordSetSessionIndex === 'number' &&
      Number.isFinite(raw.recordSetSessionIndex) &&
      raw.recordSetSessionIndex >= 1
        ? Math.floor(raw.recordSetSessionIndex)
        : null,
    sessionsAfterRecord: Math.floor(num(raw.sessionsAfterRecord)),
    runsAfterRecordSameSession: Math.floor(num(raw.runsAfterRecordSameSession)),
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
  private runsInCurrentSession = 0;
  private pendingFirstJumpAttempt = false;
  private pendingFirstLaunchMeta: {
    mode: GameMode;
    orb: OrbSkinId;
    timing?: LaunchTimingFeedback;
  } | null = null;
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

  private getCurrentActiveSeconds(): number {
    const liveDelta =
      this.sessionActiveStartMs !== null
        ? Math.min(Math.max(0, (this.nowFn() - this.sessionActiveStartMs) / 1000), 1800)
        : 0;
    return this.store.totalSessionSeconds + liveDelta;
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
    this.runsInCurrentSession = 0;
    this.recordEvent('session_start', { activeDays: this.store.activeDates.length });
    if (
      this.store.recordSetSessionIndex !== null &&
      this.store.sessionsCount > this.store.recordSetSessionIndex
    ) {
      this.store.sessionsAfterRecord += 1;
      this.recordEvent('session_after_record', {
        sessionNumber: this.store.sessionsCount,
        sessionsSinceRecord: this.store.sessionsCount - this.store.recordSetSessionIndex,
      });
    }
    this.save();
  }

  public pauseSession(): void {
    if (this.sessionActiveStartMs === null) return;
    const elapsedSec = Math.max(0, (this.nowFn() - this.sessionActiveStartMs) / 1000);
    // Guard against sleep-clock jumps > 30 minutes in a single idle span
    const clamped = Math.min(elapsedSec, 1800);
    this.currentSessionAccumSec += clamped;
    this.store.totalSessionSeconds =
      Math.round((this.store.totalSessionSeconds + clamped) * 10) / 10;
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

  public trackRunStart(mode: GameMode, isRetry: boolean, orb: OrbSkinId = 'pulse'): void {
    if (!this.store.enabled) return;
    const today = this.todayFn();
    this.touchActiveDate(today);
    this.store.totalRuns += 1;
    this.runsInCurrentSession += 1;
    if (this.store.firstRunDate === null) {
      this.store.firstRunDate = today;
    } else if (this.store.secondRunDate === null && this.store.totalRuns >= 2) {
      this.store.secondRunDate = today;
    }
    // Subsequent return-to-play dates count ONLY after a first completed run exists
    if (this.store.firstCompletedRunDate !== null) {
      this.recordSubsequentPlayDate(today);
    }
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
    this.pendingFirstLaunchMeta = null;
    this.pendingFreeRecoveryFollowup = false;

    this.recordEvent('run_start', { mode, isRetry, orb });
    if (this.runsInCurrentSession === 2) {
      this.store.secondGameSessions += 1;
      this.recordEvent('second_game_started', { mode, isRetry, totalRuns: this.store.totalRuns });
    }
    if (
      this.store.recordSetSessionIndex !== null &&
      this.store.recordSetSessionIndex === this.store.sessionsCount
    ) {
      this.store.runsAfterRecordSameSession += 1;
    }
    this.save();
  }

  public trackFirstJumpLaunch(
    mode: GameMode = 'endless',
    orb: OrbSkinId = 'pulse',
    timing?: LaunchTimingFeedback
  ): void {
    if (!this.store.enabled || this.pendingFirstJumpAttempt) return;
    this.pendingFirstJumpAttempt = true;
    this.pendingFirstLaunchMeta = { mode, orb, timing };
    this.store.firstJumpAttempts += 1;
    this.recordEvent('first_jump_attempt', { mode, orb, ...(timing ? { timing } : {}) });
    this.save();
  }

  public trackFirstJumpLanded(): void {
    if (!this.store.enabled) return;
    if (this.pendingFirstJumpAttempt) {
      this.pendingFirstJumpAttempt = false;
      this.store.firstJumpSuccesses += 1;
      const meta = this.pendingFirstLaunchMeta;
      this.pendingFirstLaunchMeta = null;
      this.recordEvent('first_launch_result', {
        success: true,
        ...(meta ? { mode: meta.mode, orb: meta.orb } : {}),
        ...(meta?.timing ? { timing: meta.timing } : {}),
      });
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
    durationSeconds?: number;
    orb?: OrbSkinId;
    chronoCollectedCount?: number;
    challengeId?: string;
    challengeTargetScore?: number;
    challengeOutcome?: 'win' | 'tie' | 'loss' | null;
  }): void {
    if (!this.store.enabled) return;
    const orb = params.orb ?? 'pulse';
    const duration = Math.round(Math.max(0, params.durationSeconds ?? 0) * 10) / 10;
    const deathRound = Math.max(1, params.round);
    const pickupCount = Math.max(0, Math.floor(params.chronoCollectedCount ?? 0));

    if (this.pendingFirstJumpAttempt) {
      this.pendingFirstJumpAttempt = false;
      const meta = this.pendingFirstLaunchMeta;
      this.pendingFirstLaunchMeta = null;
      this.recordEvent('first_launch_result', {
        success: false,
        reason: params.failReason,
        mode: meta?.mode ?? params.mode,
        orb: meta?.orb ?? orb,
        ...(meta?.timing ? { timing: meta.timing } : {}),
      });
    }
    this.pendingFreeRecoveryFollowup = false;
    const today = this.todayFn();
    this.touchActiveDate(today);
    this.store.completedRunsCount += 1;
    if (this.store.firstCompletedRunDate === null) {
      this.store.firstCompletedRunDate = today;
    } else if (this.store.secondCompletedRunDate === null && this.store.completedRunsCount >= 2) {
      this.store.secondCompletedRunDate = today;
    }
    this.recordSubsequentPlayDate(today);

    this.store.totalScore += Math.max(0, params.score);
    this.store.highestRound = Math.max(this.store.highestRound, deathRound);
    this.store.failReasons[params.failReason] =
      (this.store.failReasons[params.failReason] ?? 0) + 1;

    // Fair cohort comparison: Endless runs reaching Round 2+ with vs without Chrono Crystal
    if (params.mode === 'endless' && deathRound >= 2) {
      const bucket =
        pickupCount > 0 ? this.store.r2PlusWithPickup : this.store.r2PlusWithoutPickup;
      bucket.runs += 1;
      bucket.totalScore += Math.max(0, params.score);
      bucket.totalDurationSec += duration;
      bucket.totalRound += deathRound;
    }

    if (params.mode === 'challenge' && params.challengeOutcome) {
      this.store.challengesFinished += 1;
      if (params.challengeOutcome === 'win') {
        this.store.challengeWins += 1;
        this.recordEvent('challenge_beaten', {
          score: params.score,
          ...(typeof params.challengeTargetScore === 'number'
            ? {
                targetScore: params.challengeTargetScore,
                margin: params.score - params.challengeTargetScore,
              }
            : {}),
        });
      } else if (params.challengeOutcome === 'tie') {
        this.store.challengeTies += 1;
      } else {
        this.store.challengeLosses += 1;
      }
      this.recordEvent('challenge_completed', {
        outcome: params.challengeOutcome,
        score: params.score,
      });
    }

    this.recordEvent('run_end', {
      mode: params.mode,
      score: params.score,
      duration,
      death_round: deathRound,
      reason: params.failReason,
      orb,
      had_pickup: pickupCount > 0,
      pickup_count: pickupCount,
    });
    this.save();
  }

  public trackShare(
    kind: 'score_card' | 'challenge_link' | 'highlight_card',
    mode: GameMode,
    outcome: ShareOutcomeStatus = 'copied'
  ): void {
    if (!this.store.enabled) return;
    if (outcome in this.store.shareOutcomes) {
      this.store.shareOutcomes[outcome] += 1;
    }
    if (outcome === 'shared' || outcome === 'copied' || outcome === 'downloaded') {
      this.store.sharesCount += 1;
      if (kind === 'challenge_link') {
        this.store.challengesCreated += 1;
        this.recordEvent('challenge_created', { mode, outcome });
      } else if (kind === 'highlight_card') {
        if (outcome === 'downloaded') this.store.highlightCardsDownloaded += 1;
        else this.store.highlightCardsShared += 1;
      }
    }
    this.recordEvent('share_clicked', { kind, mode, outcome });
    this.save();
  }

  public trackChallengeOpened(params: {
    valid: boolean;
    source: 'url' | 'deep_link' | 'manual';
    challengeId?: string;
    targetScore?: number;
  }): void {
    if (!this.store.enabled) return;
    if (params.valid) {
      this.store.challengesOpened += 1;
    } else {
      this.store.challengesOpenedInvalid += 1;
    }
    // Strictly zero identifiers recorded in local retention events
    this.recordEvent('challenge_opened', {
      valid: params.valid,
      source: params.source,
      ...(typeof params.targetScore === 'number' ? { targetScore: params.targetScore } : {}),
    });
    this.save();
  }

  public trackChallengeStarted(source: 'invite' | 'rematch' | 'play'): void {
    if (!this.store.enabled) return;
    this.store.challengesStarted += 1;
    this.recordEvent('challenge_started', { source });
    this.save();
  }

  public trackShardsEarned(
    amount: number,
    source: 'midflight' | 'round_up',
    mode: GameMode,
    balance: number
  ): void {
    if (!this.store.enabled || amount <= 0) return;
    this.store.shardsEarnedTotal += Math.floor(amount);
    this.recordEvent('shards_earned', { amount: Math.floor(amount), source, mode, balance });
    this.save();
  }

  public trackShardsSpent(
    amount: number,
    itemType:
      | 'trail'
      | 'audio'
      | 'orb'
      | 'orb_rental'
      | 'trail_color'
      | 'profile_frame'
      | 'bundle'
      | 'revive',
    itemId: string,
    balance: number
  ): void {
    if (!this.store.enabled || amount <= 0) return;
    this.store.shardsSpentTotal += Math.floor(amount);
    this.store.purchasesCount += 1;
    const activeSec = Math.round(this.getCurrentActiveSeconds() * 10) / 10;
    if (this.store.firstPurchaseActiveSeconds === null) {
      this.store.firstPurchaseActiveSeconds = activeSec;
    }
    this.recordEvent('shards_spent', {
      amount: Math.floor(amount),
      itemType,
      itemId,
      balance,
      activeSeconds: activeSec,
    });
    this.save();
  }

  public trackPowerupSpawned(round: number, ringIndex: number): void {
    if (!this.store.enabled) return;
    this.store.powerupSpawned += 1;
    this.recordEvent('powerup_spawned', { kind: 'chrono_crystal', round, ringIndex });
    this.save();
  }

  public trackPowerupCollected(round: number, ringIndex: number, score: number): void {
    if (!this.store.enabled) return;
    this.store.powerupCollected += 1;
    this.recordEvent('powerup_collected', { kind: 'chrono_crystal', round, ringIndex, score });
    this.save();
  }

  public trackPowerupSurvivedThree(round: number, score: number): void {
    if (!this.store.enabled) return;
    this.store.powerupSurvivedThree += 1;
    this.recordEvent('powerup_survived_three', { kind: 'chrono_crystal', round, score });
    this.save();
  }

  public trackDeathAfterPowerup(params: {
    jumpsAfterPickup: number;
    reason: FailReason;
    round: number;
    score: number;
  }): void {
    if (!this.store.enabled) return;
    this.store.powerupDeathsWithinThree += 1;
    this.recordEvent('death_after_powerup', {
      kind: 'chrono_crystal',
      jumpsAfterPickup: params.jumpsAfterPickup,
      reason: params.reason,
      round: params.round,
      score: params.score,
    });
    this.save();
  }

  public trackRecordSet(mode: GameMode, score: number): void {
    if (!this.store.enabled || mode === 'challenge') return;
    if (this.store.recordSetSessionIndex === null || this.store.sessionsCount > this.store.recordSetSessionIndex) {
      this.store.recordSetSessionIndex = Math.max(1, this.store.sessionsCount);
    }
    this.recordEvent('record_set', { mode, score, sessionNumber: Math.max(1, this.store.sessionsCount) });
    this.save();
  }

  public trackProgression(params: {
    mode: GameMode;
    runBaseXp: number;
    missionXp: number;
    achievementXp: number;
    levelBefore: number;
    levelAfter: number;
    totalXp: number;
    completedMissionIds: string[];
    unlockedAchievementIds: string[];
  }): void {
    if (!this.store.enabled) return;
    const totalAdded = Math.max(0, params.runBaseXp + params.missionXp + params.achievementXp);
    if (totalAdded > 0) {
      this.store.xpEarnedTotal += totalAdded;
      this.recordEvent('xp_earned', {
        amount: totalAdded,
        runXp: params.runBaseXp,
        missionXp: params.missionXp,
        achievementXp: params.achievementXp,
        level: params.levelAfter,
        mode: params.mode,
      });
    }
    if (params.levelAfter > this.store.highestLevel) {
      this.store.highestLevel = params.levelAfter;
    }
    if (params.levelAfter > params.levelBefore) {
      this.recordEvent('level_up', {
        newLevel: params.levelAfter,
        totalXp: params.totalXp,
      });
    }
    for (const missionId of params.completedMissionIds) {
      this.store.dailyMissionsCompletedTotal += 1;
      this.recordEvent('daily_mission_completed', { missionId });
    }
    for (const achievementId of params.unlockedAchievementIds) {
      this.store.achievementsUnlockedTotal += 1;
      this.recordEvent('achievement_unlocked', { achievementId });
    }
    this.save();
  }

  public trackCosmeticEquipped(kind: 'aura' | 'trail' | 'audio' | 'orb', id: string): void {
    if (!this.store.enabled) return;
    this.recordEvent('cosmetic_equipped', { kind, id });
    this.save();
  }

  public getSummary(): AnalyticsSummary {
    const today = this.todayFn();
    const totalActiveSeconds = this.getCurrentActiveSeconds();
    const sessions = Math.max(1, this.store.sessionsCount);
    const daysSinceInstall = daysBetweenDates(this.store.firstSeenDate, today);

    let d1Retained = false;
    let d3Retained = false;
    let d7Retained = false;
    let d14Retained = false;
    let d30Retained = false;
    for (const d of this.store.activeDates) {
      const diff = daysBetweenDates(this.store.firstSeenDate, d);
      if (diff >= 1) d1Retained = true;
      if (diff >= 3) d3Retained = true;
      if (diff >= 7) d7Retained = true;
      if (diff >= 14) d14Retained = true;
      if (diff >= 30) d30Retained = true;
    }

    // Local privacy-safe consecutive active-day streak (purely YYYY-MM-DD dates, zero PII)
    const sortedDates = [...this.store.activeDates].sort();
    let longestActiveDayStreak = sortedDates.length > 0 ? 1 : 0;
    let runStreak = sortedDates.length > 0 ? 1 : 0;
    for (let i = 1; i < sortedDates.length; i++) {
      if (daysBetweenDates(sortedDates[i - 1], sortedDates[i]) === 1) {
        runStreak += 1;
        if (runStreak > longestActiveDayStreak) longestActiveDayStreak = runStreak;
      } else {
        runStreak = 1;
      }
    }
    let consecutiveActiveDays = 0;
    if (sortedDates.length > 0) {
      const lastDate = sortedDates[sortedDates.length - 1];
      const gapToToday = daysBetweenDates(lastDate, today);
      if (gapToToday <= 1) {
        consecutiveActiveDays = 1;
        for (let i = sortedDates.length - 2; i >= 0; i--) {
          if (daysBetweenDates(sortedDates[i], sortedDates[i + 1]) === 1) {
            consecutiveActiveDays += 1;
          } else {
            break;
          }
        }
      }
    }
    const returningSessionsCount = Math.max(0, this.store.sessionsCount - 1);

    const totalRuns = this.store.totalRuns;
    const resolvedPickups =
      this.store.powerupSurvivedThree + this.store.powerupDeathsWithinThree;
    const activeHours = totalActiveSeconds / 3600;
    const shardsPerActiveHour =
      activeHours >= 1 / 120 ? this.store.shardsEarnedTotal / activeHours : 0;

    return {
      enabled: this.store.enabled,
      firstSeenDate: this.store.firstSeenDate,
      activeDaysCount: this.store.activeDates.length,
      daysSinceInstall,
      d1Retained,
      d3Retained,
      d7Retained,
      d14Retained,
      d30Retained,
      consecutiveActiveDays,
      longestActiveDayStreak,
      returningSessionsCount,
      sessionsCount: this.store.sessionsCount,
      totalActiveSeconds,
      avgSessionSeconds: this.store.sessionsCount > 0 ? totalActiveSeconds / sessions : totalActiveSeconds,
      totalRuns,
      avgRunsPerSession: this.store.sessionsCount > 0 ? totalRuns / sessions : totalRuns,
      retryRuns: this.store.retryRuns,
      retryRate: totalRuns > 0 ? this.store.retryRuns / totalRuns : 0,
      secondGameSessions: this.store.secondGameSessions,
      secondGameRate:
        this.store.sessionsCount > 0 ? this.store.secondGameSessions / this.store.sessionsCount : 0,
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
      challengesOpened: this.store.challengesOpened,
      challengesOpenedInvalid: this.store.challengesOpenedInvalid,
      challengesStarted: this.store.challengesStarted,
      challengesFinished: this.store.challengesFinished,
      challengeWins: this.store.challengeWins,
      challengeTies: this.store.challengeTies,
      challengeLosses: this.store.challengeLosses,
      firstRunCompleted: this.store.firstCompletedRunDate !== null,
      firstRunDate: this.store.firstCompletedRunDate ?? this.store.firstRunDate,
      secondRunCompleted: this.store.secondCompletedRunDate !== null,
      secondRunDate: this.store.secondCompletedRunDate ?? this.store.secondRunDate,
      secondRunSameDay:
        this.store.firstCompletedRunDate !== null &&
        this.store.secondCompletedRunDate !== null &&
        this.store.firstCompletedRunDate === this.store.secondCompletedRunDate,
      completedRunsCount: this.store.completedRunsCount,
      firstCompletedRunDate: this.store.firstCompletedRunDate,
      daysSinceFirstCompletedRun:
        this.store.firstCompletedRunDate !== null
          ? daysBetweenDates(this.store.firstCompletedRunDate, today)
          : null,
      playDaysCount: this.store.playDates.length,
      exactD1Returned: this.store.exactD1Returned,
      exactD7Returned: this.store.exactD7Returned,
      shareOutcomes: { ...this.store.shareOutcomes },
      highlightCardsShared: this.store.highlightCardsShared,
      highlightCardsDownloaded: this.store.highlightCardsDownloaded,
      sharesCount: this.store.sharesCount,
      shareRate: totalRuns > 0 ? this.store.sharesCount / totalRuns : 0,
      shardsEarnedTotal: this.store.shardsEarnedTotal,
      shardsSpentTotal: this.store.shardsSpentTotal,
      shardsPerActiveHour,
      purchasesCount: this.store.purchasesCount,
      firstPurchaseActiveSeconds: this.store.firstPurchaseActiveSeconds,
      powerupSpawned: this.store.powerupSpawned,
      powerupCollected: this.store.powerupCollected,
      powerupCollectRate:
        this.store.powerupSpawned > 0
          ? this.store.powerupCollected / this.store.powerupSpawned
          : 0,
      powerupSurvivedThree: this.store.powerupSurvivedThree,
      powerupDeathsWithinThree: this.store.powerupDeathsWithinThree,
      powerupThreeJumpSurvivalRate:
        resolvedPickups > 0 ? this.store.powerupSurvivedThree / resolvedPickups : 0,
      r2PlusWithPickup: summarizeCohort(this.store.r2PlusWithPickup),
      r2PlusWithoutPickup: summarizeCohort(this.store.r2PlusWithoutPickup),
      xpEarnedTotal: this.store.xpEarnedTotal,
      highestLevel: this.store.highestLevel,
      dailyMissionsCompletedTotal: this.store.dailyMissionsCompletedTotal,
      achievementsUnlockedTotal: this.store.achievementsUnlockedTotal,
      sessionsAfterRecord: this.store.sessionsAfterRecord,
      returnedAfterRecord: this.store.sessionsAfterRecord > 0,
      runsAfterRecordSameSession: this.store.runsAfterRecordSameSession,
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
      ['consecutive_active_days', s.consecutiveActiveDays],
      ['longest_active_day_streak', s.longestActiveDayStreak],
      ['returning_sessions', s.returningSessionsCount],
      ['d1_retained', s.d1Retained],
      ['d3_retained', s.d3Retained],
      ['d7_retained', s.d7Retained],
      ['d14_retained', s.d14Retained],
      ['d30_retained', s.d30Retained],
      ['rolling_d1_plus_retained', s.d1Retained],
      ['rolling_d7_plus_retained', s.d7Retained],
      ['first_completed_run_date', s.firstCompletedRunDate ?? 'none'],
      ['completed_runs_count', s.completedRunsCount],
      ['play_days_count', s.playDaysCount],
      ['exact_d1_returned', s.exactD1Returned],
      ['exact_d7_returned', s.exactD7Returned],
      ['sessions', s.sessionsCount],
      ['total_active_seconds', s.totalActiveSeconds.toFixed(1)],
      ['avg_session_seconds', s.avgSessionSeconds.toFixed(1)],
      ['total_runs', s.totalRuns],
      ['second_game_sessions', s.secondGameSessions],
      ['second_game_rate_pct', (s.secondGameRate * 100).toFixed(1)],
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
      ['challenges_opened', s.challengesOpened],
      ['challenges_opened_invalid', s.challengesOpenedInvalid],
      ['challenges_started', s.challengesStarted],
      ['challenges_finished', s.challengesFinished],
      ['challenge_wins', s.challengeWins],
      ['challenge_ties', s.challengeTies],
      ['challenge_losses', s.challengeLosses],
      ['first_run_completed', s.firstRunCompleted],
      ['second_run_completed', s.secondRunCompleted],
      ['second_run_same_day', s.secondRunSameDay],
      ['share_outcome_shared', s.shareOutcomes.shared],
      ['share_outcome_copied', s.shareOutcomes.copied],
      ['share_outcome_cancelled', s.shareOutcomes.cancelled],
      ['share_outcome_downloaded', s.shareOutcomes.downloaded],
      ['share_outcome_error', s.shareOutcomes.error],
      ['highlight_cards_shared', s.highlightCardsShared],
      ['highlight_cards_downloaded', s.highlightCardsDownloaded],
      ['shares_count', s.sharesCount],
      ['shards_earned_total', s.shardsEarnedTotal],
      ['shards_spent_total', s.shardsSpentTotal],
      ['shards_per_active_hour', s.shardsPerActiveHour.toFixed(1)],
      ['purchases_count', s.purchasesCount],
      [
        'first_purchase_active_seconds',
        s.firstPurchaseActiveSeconds !== null ? s.firstPurchaseActiveSeconds.toFixed(1) : 'none',
      ],
      ['chrono_spawned', s.powerupSpawned],
      ['chrono_collected', s.powerupCollected],
      ['chrono_collect_rate_pct', (s.powerupCollectRate * 100).toFixed(1)],
      ['chrono_survived_3_jumps', s.powerupSurvivedThree],
      ['chrono_deaths_within_3_jumps', s.powerupDeathsWithinThree],
      ['chrono_3_jump_survival_pct', (s.powerupThreeJumpSurvivalRate * 100).toFixed(1)],
      ['r2plus_with_pickup_runs', s.r2PlusWithPickup.runs],
      ['r2plus_with_pickup_avg_score', s.r2PlusWithPickup.avgScore.toFixed(2)],
      ['r2plus_without_pickup_runs', s.r2PlusWithoutPickup.runs],
      ['r2plus_without_pickup_avg_score', s.r2PlusWithoutPickup.avgScore.toFixed(2)],
      ['xp_earned_total', s.xpEarnedTotal],
      ['highest_level', s.highestLevel],
      ['daily_missions_completed', s.dailyMissionsCompletedTotal],
      ['achievements_unlocked', s.achievementsUnlockedTotal],
      ['sessions_after_record', s.sessionsAfterRecord],
      ['returned_after_record', s.returnedAfterRecord],
      ['runs_after_record_same_session', s.runsAfterRecordSameSession],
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
    this.runsInCurrentSession = 0;
    this.pendingFirstJumpAttempt = false;
    this.pendingFirstLaunchMeta = null;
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

  /**
   * Records a play date and updates exact Day 1 (`diff === 1`) and Day 7 (`diff === 7`)
   * return-to-play flags relative to `firstCompletedRunDate`. Never sets D1 on D7,
   * never sets either on D8+, and never triggers before a first run has completed.
   */
  private recordSubsequentPlayDate(today: string): void {
    if (!this.store.playDates.includes(today)) {
      this.store.playDates.push(today);
      this.store.playDates.sort();
    }
    if (this.store.firstCompletedRunDate === null) return;
    const diff = daysBetweenDates(this.store.firstCompletedRunDate, today);
    if (diff === 1) {
      this.store.exactD1Returned = true;
    } else if (diff === 7) {
      this.store.exactD7Returned = true;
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
