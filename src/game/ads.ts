/**
 * Clearly labeled Simulated Rewarded Ad Controller for local Alpha 1.4-1.5 QA.
 * Zero real ad SDKs, zero network calls, strictly opt-in, cancellable, and idempotent:
 * - Each ad session issues a unique token and credits EXACTLY ONCE on `complete()`.
 * - Calling `complete()` twice, or calling `cancel()` / `fail()`, NEVER grants or duplicates rewards.
 */

export type SimulatedAdPlacement =
  | 'orb_trial_unlock'
  | 'trail_trial_unlock'
  | 'daily_shard_bonus'
  | 'double_run_shards'
  | 'endless_revive';

export type SimulatedAdOutcome = 'completed' | 'cancelled' | 'failed';

export interface SimulatedAdSession {
  readonly sessionId: string;
  readonly placement: SimulatedAdPlacement;
  readonly rewardLabel: string;
  readonly status: 'pending' | SimulatedAdOutcome;
  readonly credited: boolean;
}

export class SimulatedRewardedAdController {
  private seq = 0;
  private activeSession: {
    sessionId: string;
    placement: SimulatedAdPlacement;
    rewardLabel: string;
    status: 'pending' | SimulatedAdOutcome;
    credited: boolean;
    onReward: () => void;
    onSettled?: (outcome: SimulatedAdOutcome) => void;
  } | null = null;

  public getActiveSession(): SimulatedAdSession | null {
    if (!this.activeSession) return null;
    return {
      sessionId: this.activeSession.sessionId,
      placement: this.activeSession.placement,
      rewardLabel: this.activeSession.rewardLabel,
      status: this.activeSession.status,
      credited: this.activeSession.credited,
    };
  }

  /** Begins a new opt-in simulated rewarded ad session. Rejects overlapping sessions safely. */
  public start(params: {
    placement: SimulatedAdPlacement;
    rewardLabel: string;
    onReward: () => void;
    onSettled?: (outcome: SimulatedAdOutcome) => void;
  }): SimulatedAdSession | null {
    if (this.activeSession && this.activeSession.status === 'pending') {
      return null;
    }
    this.seq += 1;
    const sessionId = `sim-ad-${this.seq}`;
    this.activeSession = {
      sessionId,
      placement: params.placement,
      rewardLabel: params.rewardLabel,
      status: 'pending',
      credited: false,
      onReward: params.onReward,
      onSettled: params.onSettled,
    };
    return this.getActiveSession();
  }

  /** Completes the active session and credits the reward callback EXACTLY ONCE. */
  public complete(sessionId?: string): boolean {
    const s = this.activeSession;
    if (!s || s.status !== 'pending' || s.credited) return false;
    if (sessionId && s.sessionId !== sessionId) return false;
    s.status = 'completed';
    s.credited = true;
    const rewardFn = s.onReward;
    const settledFn = s.onSettled;
    this.activeSession = null;
    rewardFn();
    settledFn?.('completed');
    return true;
  }

  /** Cancels the active session without granting any reward. */
  public cancel(sessionId?: string): boolean {
    const s = this.activeSession;
    if (!s || s.status !== 'pending') return false;
    if (sessionId && s.sessionId !== sessionId) return false;
    s.status = 'cancelled';
    const settledFn = s.onSettled;
    this.activeSession = null;
    settledFn?.('cancelled');
    return true;
  }

  /** Simulates an ad load/playback failure without granting any reward. */
  public fail(sessionId?: string): boolean {
    const s = this.activeSession;
    if (!s || s.status !== 'pending') return false;
    if (sessionId && s.sessionId !== sessionId) return false;
    s.status = 'failed';
    const settledFn = s.onSettled;
    this.activeSession = null;
    settledFn?.('failed');
    return true;
  }
}
