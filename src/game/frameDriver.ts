/**
 * Orbit Snap Beta 2.0.1 — Single-Loop Lifecycle & Bounded-Substep Frame Driver.
 *
 * Fixes post-AdMob alternating slow/normal orbit pacing on Android WebView without touching
 * frozen core physics (`engine.ts` still clamps `rawDt` to `0.05s`):
 *  - Maintains at most ONE `requestAnimationFrame` handle (impossible to spawn duplicate loops).
 *  - Suspends RAF & unnecessary rendering while a real fullscreen Google test ad is showing
 *    (`suspendForAd`) and while app is backgrounded (`onBackground`).
 *  - Rebases timestamps (`lastTimestampMs = null`) on return (`resumeAfterAd` / `onForeground`)
 *    so background or ad duration is NEVER simulated.
 *  - In native `adsBeta` ONLY (`enableBoundedSubsteps: true`), splits modest long frames
 *    (`50ms < dt <= 200ms`, e.g. post-AdActivity WebView compositor jank) into bounded small
 *    substeps (`<= 16.67ms`, max 12 substeps) so real elapsed motion stays uniform instead of
 *    discarding time past 50ms. Stops substepping immediately on crash, pause, phase change,
 *    or 3s revive countdown transition.
 *  - Preserves the exact normal single-step frame path for all frames `<= 50ms` and all non-beta builds.
 */

export interface FrameDriverOptions {
  enableBoundedSubsteps: boolean;
  normalStepMaxSec?: number;
  maxRecoverableFrameSec?: number;
  substepMaxSec?: number;
  maxSubsteps?: number;
  requestAnimationFrameFn?: (cb: (nowMs: number) => void) => number;
  cancelAnimationFrameFn?: (id: number) => void;
}

export interface FrameTickCallbacks {
  /** Called right before simulation step(s) begin for this frame. */
  beforeSteps?: () => void;
  /** Advance simulation by `dtSec` (always `<= 0.05s` when substepped). */
  step: (dtSec: number) => void;
  /** Return false to abort further substeps immediately (crash, pause, phase or countdown boundary). */
  canContinueSubstep?: () => boolean;
  /** Optional hook run once per frame with clean frame delta (ms) when not suspended/rebased. */
  onValidFrameDtMs?: (dtMs: number) => void;
  /** Render the current frame (called once per non-suspended frame). */
  render: (nowMs: number, frameDtSec: number) => void;
}

export interface FrameTickResult {
  stepsRun: number;
  simulatedSec: number;
  skipped: 'none' | 'suspended' | 'rebased' | 'gap_rebased';
}

export class GameFrameDriver {
  private readonly enableBoundedSubsteps: boolean;
  private readonly normalStepMaxSec: number;
  private readonly maxRecoverableFrameSec: number;
  private readonly substepMaxSec: number;
  private readonly maxSubsteps: number;
  private readonly raf: (cb: (nowMs: number) => void) => number;
  private readonly cancelRaf: (id: number) => void;

  private lastTimestampMs: number | null = null;
  private adSuspended = false;
  private backgroundSuspended = false;
  private rafId: number | null = null;
  private tickCallbacks: FrameTickCallbacks | null = null;

  constructor(options: FrameDriverOptions) {
    this.enableBoundedSubsteps = options.enableBoundedSubsteps;
    this.normalStepMaxSec = options.normalStepMaxSec ?? 0.05;
    this.maxRecoverableFrameSec = options.maxRecoverableFrameSec ?? 0.2;
    this.substepMaxSec = options.substepMaxSec ?? 1 / 60;
    this.maxSubsteps = options.maxSubsteps ?? 12;
    this.raf =
      options.requestAnimationFrameFn ??
      ((cb) => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(cb) : 0));
    this.cancelRaf =
      options.cancelAnimationFrameFn ??
      ((id) => {
        if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(id);
      });
  }

  public isSuspended(): boolean {
    return this.adSuspended || this.backgroundSuspended;
  }

  public isAdSuspended(): boolean {
    return this.adSuspended;
  }

  public isRunning(): boolean {
    return this.rafId !== null;
  }

  /** Starts the single RAF loop (idempotent: calling twice never creates a duplicate loop). */
  public start(callbacks: FrameTickCallbacks): void {
    this.tickCallbacks = callbacks;
    if (this.isSuspended() || this.rafId !== null) return;
    this.scheduleNext();
  }

  /** Cancels any pending RAF handle and rebases timestamp. */
  public stop(): void {
    if (this.rafId !== null) {
      this.cancelRaf(this.rafId);
      this.rafId = null;
    }
    this.lastTimestampMs = null;
  }

  /** Rebase timestamp so the next frame does not simulate elapsed gap. */
  public rebaseTimestamp(): void {
    this.lastTimestampMs = null;
  }

  /** Suspend RAF & rendering while a real fullscreen native ad is actively showing. */
  public suspendForAd(): void {
    this.adSuspended = true;
    this.stop();
  }

  /** Resume single RAF loop cleanly after ad dismissal/failure/cancel with timestamp rebased. */
  public resumeAfterAd(): void {
    // Dismissal, settlement and closing the reward sheet can report the same return.
    if (!this.adSuspended) return;
    this.adSuspended = false;
    this.lastTimestampMs = null;
    if (!this.isSuspended() && this.tickCallbacks && this.rafId === null) {
      this.scheduleNext();
    }
  }

  /** Suspend RAF & rendering when app moves to background. */
  public onBackground(): void {
    this.backgroundSuspended = true;
    this.stop();
  }

  /** Resume single RAF loop when app returns to foreground with timestamp rebased. */
  public onForeground(): void {
    if (!this.backgroundSuspended) return;
    this.backgroundSuspended = false;
    this.lastTimestampMs = null;
    if (!this.isSuspended() && this.tickCallbacks && this.rafId === null) {
      this.scheduleNext();
    }
  }

  private scheduleNext(): void {
    if (this.rafId !== null || this.isSuspended() || !this.tickCallbacks) return;
    this.rafId = this.raf((nowMs) => {
      this.rafId = null;
      if (!this.isSuspended() && this.tickCallbacks) {
        this.tick(nowMs, this.tickCallbacks);
        this.scheduleNext();
      }
    });
  }

  /** Executes one frame tick synchronously (also directly callable in unit tests). */
  public tick(nowMs: number, callbacks: FrameTickCallbacks): FrameTickResult {
    if (this.isSuspended()) {
      return { stepsRun: 0, simulatedSec: 0, skipped: 'suspended' };
    }

    if (this.lastTimestampMs === null || !Number.isFinite(nowMs) || nowMs < this.lastTimestampMs) {
      this.lastTimestampMs = Number.isFinite(nowMs) ? nowMs : 0;
      callbacks.render(this.lastTimestampMs, 0);
      return { stepsRun: 0, simulatedSec: 0, skipped: 'rebased' };
    }

    const rawDtMs = nowMs - this.lastTimestampMs;
    this.lastTimestampMs = nowMs;
    const dtSec = rawDtMs / 1000;

    if (dtSec <= 0) {
      callbacks.render(nowMs, 0);
      return { stepsRun: 0, simulatedSec: 0, skipped: 'none' };
    }

    // Large gaps (> 200ms) indicate suspension/background/ad return — NEVER simulate them.
    if (dtSec > this.maxRecoverableFrameSec) {
      callbacks.render(nowMs, 0);
      return { stepsRun: 0, simulatedSec: 0, skipped: 'gap_rebased' };
    }

    callbacks.onValidFrameDtMs?.(rawDtMs);
    callbacks.beforeSteps?.();

    // Normal frame path (<= 50ms) or non-beta build: single exact step, unchanged.
    if (!this.enableBoundedSubsteps || dtSec <= this.normalStepMaxSec) {
      callbacks.step(dtSec);
      callbacks.render(nowMs, dtSec);
      return { stepsRun: 1, simulatedSec: Math.min(dtSec, this.normalStepMaxSec), skipped: 'none' };
    }

    // Native beta modest long frame (50ms < dt <= 200ms): bounded small substeps (<= 16.67ms).
    const count = Math.max(
      2,
      Math.min(this.maxSubsteps, Math.ceil(dtSec / this.substepMaxSec))
    );
    const subDt = dtSec / count;
    let stepsRun = 0;
    let simulatedSec = 0;
    for (let i = 0; i < count; i++) {
      if (i > 0 && callbacks.canContinueSubstep && !callbacks.canContinueSubstep()) {
        break;
      }
      callbacks.step(subDt);
      stepsRun += 1;
      simulatedSec += subDt;
    }

    callbacks.render(nowMs, simulatedSec);
    return { stepsRun, simulatedSec, skipped: 'none' };
  }
}
