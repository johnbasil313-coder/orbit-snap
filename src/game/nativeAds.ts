/**
 * Orbit Snap rewarded test ads. adsBeta uses Google's sample app for consent.
 * playTest uses Orbit Snap's published UMP message. Both require the demo rewarded unit.
 * The native plugin checks the manifest independently before UMP or ad requests.
 * Production placement routing is staged outside the Android build.
 * - In the beta build there is NO simulated/mock fallback: failures return to the originating screen with
 *   nothing charged and a free retry.
 * - Rewards are granted exactly once, ONLY when the native `onUserEarnedRewardListener` reported `earned: true`
 *   and the ad has been dismissed (so gameplay/UI resumes safely). Late, duplicate or foreign-session results
 *   are ignored.
 */
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

export const ADMOB_TEST_APP_ID = 'ca-app-pub-3940256099942544~3347511713';
export const ADMOB_TEST_REWARDED_UNIT_ID = 'ca-app-pub-3940256099942544/5224354917';
export const NATIVE_ADS_PLUGIN_NAME = 'OrbitSnapAdMobBeta';
export const UMP_APP_ID = 'ca-app-pub-9159243050695528~6726743060';
export const NATIVE_ADS_MODE = 'google-test-beta';
/** JS-side watchdog for the load phase only (the native plugin has its own load timeout). */
export const NATIVE_AD_WATCHDOG_MS = 30000;

export type NativeAdOutcome =
  | 'earned'
  | 'dismissed'
  | 'failed'
  | 'timeout'
  | 'cancelled'
  | 'busy';

export type NativeAdFailureKind =
  | 'privacy'
  | 'no_fill'
  | 'network'
  | 'timeout'
  | 'show_failed'
  | 'unsafe_config'
  | 'busy'
  | 'unknown';

export interface NativeAdsStatus {
  available: boolean;
  mode: string;
  appId: string;
  adUnitId: string;
  initialized: boolean;
}

export interface NativeRewardedResult {
  sessionId: string;
  outcome: NativeAdOutcome;
  earned: boolean;
  errorCode?: number;
  errorMessage?: string;
  failureKind?: NativeAdFailureKind;
}

export interface NativeAdStateEvent {
  sessionId: string;
  state: 'initializing' | 'loading' | 'loaded' | 'shown' | 'dismissed' | 'failed';
}

export interface NativeAdsPlugin {
  adPrivacy?(options: {action:'refresh'|'form'|'options'}): Promise<import('./adPrivacy').PrivacyStatus>;
  getStatus(): Promise<NativeAdsStatus>;
  showRewarded(options: {
    sessionId: string;
    placement: string;
    loadTimeoutMs?: number;
  }): Promise<NativeRewardedResult>;
  cancel(options: { sessionId: string }): Promise<void>;
  addListener(
    eventName: 'adState',
    listener: (event: NativeAdStateEvent) => void
  ): Promise<PluginListenerHandle>;
}

let cachedPlugin: NativeAdsPlugin | null = null;

export function getNativeAdsPlugin(): NativeAdsPlugin {
  if (!cachedPlugin) {
    cachedPlugin = registerPlugin<NativeAdsPlugin>(NATIVE_ADS_PLUGIN_NAME);
  }
  return cachedPlugin;
}

/**
 * Synchronous: true ONLY on a native Android build that was compiled with the explicit AdMob beta plugin.
 * Web (guest/PWA) and all other builds return false and keep the simulated ad flow.
 */
export function isNativeAdMobBetaBuild(): boolean {
  try {
    return (
      Capacitor.isNativePlatform() && Capacitor.isPluginAvailable(NATIVE_ADS_PLUGIN_NAME)
    );
  } catch {
    return false;
  }
}

/** True only when the status reports an approved consent configuration and the sample ad unit. */
export function isSafeTestStatus(status: NativeAdsStatus | null | undefined): boolean {
  return (
    !!status &&
    status.available === true &&
    ((status.mode === NATIVE_ADS_MODE && status.appId === ADMOB_TEST_APP_ID) ||
      (status.mode === 'google-test-ump' && status.appId === UMP_APP_ID)) &&
    status.adUnitId === ADMOB_TEST_REWARDED_UNIT_ID
  );
}

export interface NativeRewardedStartParams {
  placement: string;
  onState?: (state: NativeAdStateEvent['state']) => void;
  /** Called exactly once per started flow. `earned` is true only for a verified earned+dismissed result. */
  onSettled: (result: {
    outcome: NativeAdOutcome;
    earned: boolean;
    failureKind?: NativeAdFailureKind;
    message?: string;
  }) => void;
}

interface ActiveFlow {
  sessionId: string;
  settled: boolean;
  shown: boolean;
  params: NativeRewardedStartParams;
  watchdog: ReturnType<typeof setTimeout> | null;
}

export interface NativeRewardedFlowDeps {
  watchdogMs?: number;
  setTimeoutFn?: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clearTimeoutFn?: (id: ReturnType<typeof setTimeout>) => void;
}

/**
 * One-at-a-time native rewarded ad flow with idempotent settlement.
 * Guarantees: single start, single settle, no grant on cancel/failure/timeout, ignore late/duplicate callbacks.
 */
export class NativeRewardedFlow {
  private seq = 0;
  private active: ActiveFlow | null = null;
  private listener: PluginListenerHandle | null = null;
  private readonly watchdogMs: number;
  private readonly setTimeoutFn: NonNullable<NativeRewardedFlowDeps['setTimeoutFn']>;
  private readonly clearTimeoutFn: NonNullable<NativeRewardedFlowDeps['clearTimeoutFn']>;
  public requestCount = 0;

  constructor(
    private readonly plugin: NativeAdsPlugin,
    deps: NativeRewardedFlowDeps = {}
  ) {
    this.watchdogMs = deps.watchdogMs ?? NATIVE_AD_WATCHDOG_MS;
    this.setTimeoutFn = deps.setTimeoutFn ?? ((fn, ms) => setTimeout(fn, ms));
    this.clearTimeoutFn = deps.clearTimeoutFn ?? ((id) => clearTimeout(id));
  }

  public isActive(): boolean {
    return this.active !== null && !this.active.settled;
  }

  public getActiveSessionId(): string | null {
    return this.active && !this.active.settled ? this.active.sessionId : null;
  }

  /** Starts a flow. Returns the session id, or null if another flow is already active (duplicate tap). */
  public start(params: NativeRewardedStartParams): string | null {
    if (this.isActive()) return null;
    this.seq += 1;
    const sessionId = `native-test-ad-${this.seq}`;
    const flow: ActiveFlow = {
      sessionId,
      settled: false,
      shown: false,
      params,
      watchdog: null,
    };
    this.active = flow;
    flow.watchdog = this.setTimeoutFn(() => {
      if (!flow.shown) {
        void this.plugin.cancel({ sessionId }).catch(() => undefined);
        this.settle(sessionId, { outcome: 'timeout', earned: false, failureKind: 'timeout' });
      }
    }, this.watchdogMs);
    void this.run(flow);
    return sessionId;
  }

  /** User cancel while loading (or after failure). Never grants. Safe to call any time. */
  public cancel(): void {
    const flow = this.active;
    if (!flow || flow.settled) return;
    void this.plugin.cancel({ sessionId: flow.sessionId }).catch(() => undefined);
    this.settle(flow.sessionId, { outcome: 'cancelled', earned: false });
  }

  private async run(flow: ActiveFlow): Promise<void> {
    try {
      const status = await this.plugin.getStatus();
      if (flow.settled) return;
      if (!isSafeTestStatus(status)) {
        this.settle(flow.sessionId, {
          outcome: 'failed',
          earned: false,
          failureKind: 'unsafe_config',
          message: 'Native ads are not configured with Google test IDs; refusing to request an ad.',
        });
        return;
      }
      if (!this.listener) {
        try {
          this.listener = await this.plugin.addListener('adState', (event) => {
            this.handleState(event);
          });
        } catch {
          this.listener = null;
        }
      }
      if (flow.settled) return;
      this.requestCount += 1;
      const result = await this.plugin.showRewarded({
        sessionId: flow.sessionId,
        placement: flow.params.placement,
        loadTimeoutMs: Math.max(1000, this.watchdogMs - 5000),
      });
      this.handleResult(result);
    } catch (err) {
      this.settle(flow.sessionId, {
        outcome: 'failed',
        earned: false,
        failureKind: 'unknown',
        message: err instanceof Error ? err.message : String(err),
      });
    }
  }

  private handleState(event: NativeAdStateEvent): void {
    const flow = this.active;
    if (!flow || flow.settled || !event || event.sessionId !== flow.sessionId) return;
    if (event.state === 'shown') {
      flow.shown = true;
      if (flow.watchdog !== null) {
        this.clearTimeoutFn(flow.watchdog);
        flow.watchdog = null;
      }
    }
    flow.params.onState?.(event.state);
  }

  /** Strictly validates a native result before settling (late/foreign/duplicate results are ignored). */
  public handleResult(result: NativeRewardedResult | null | undefined): void {
    if (!result || typeof result.sessionId !== 'string') return;
    const flow = this.active;
    if (!flow || flow.settled || flow.sessionId !== result.sessionId) return;
    const earned = result.earned === true && result.outcome === 'earned';
    if (earned) {
      this.settle(flow.sessionId, { outcome: 'earned', earned: true });
      return;
    }
    const outcome: NativeAdOutcome =
      result.outcome === 'dismissed' || result.outcome === 'cancelled'
        ? result.outcome
        : result.outcome === 'timeout'
          ? 'timeout'
          : 'failed';
    this.settle(flow.sessionId, {
      outcome,
      earned: false,
      failureKind: result.failureKind ?? (outcome === 'failed' ? 'unknown' : undefined),
      message: result.errorMessage,
    });
  }

  private settle(
    sessionId: string,
    result: {
      outcome: NativeAdOutcome;
      earned: boolean;
      failureKind?: NativeAdFailureKind;
      message?: string;
    }
  ): void {
    const flow = this.active;
    if (!flow || flow.settled || flow.sessionId !== sessionId) return;
    flow.settled = true;
    if (flow.watchdog !== null) {
      this.clearTimeoutFn(flow.watchdog);
      flow.watchdog = null;
    }
    this.active = null;
    flow.params.onSettled(result);
  }
}

/** Human-readable, non-alarming explanation shown when a Google test ad fails (nothing is ever charged). */
export function describeNativeAdFailure(kind: NativeAdFailureKind | undefined): string {
  switch (kind) {
    case 'privacy': return 'Ads are off. Check Ad privacy in Settings.';
    case 'no_fill':
      return 'No Google test ad was available right now.';
    case 'network':
      return 'Could not reach Google (offline or network problem).';
    case 'timeout':
      return 'The Google test ad took too long to load.';
    case 'show_failed':
      return 'The Google test ad could not be displayed.';
    case 'unsafe_config':
      return 'Test ads are not configured safely, so none was requested.';
    case 'busy':
      return 'Another test ad is already in progress.';
    default:
      return 'The Google test ad could not be completed.';
  }
}

/**
 * Settings version footer: shows Beta 2.0 Google TEST Ads ONLY on native `adsBeta` builds,
 * preserving the frozen Alpha label on web/guest and all non-adsBeta Android builds.
 */
export function formatAppVersionLabel(baseVersionLabel: string, isNativeBeta: boolean): string {
  return isNativeBeta
    ? 'Orbit Snap • Beta 2.2.4 • Google TEST Ads'
    : `Orbit Snap • ${baseVersionLabel}`;
}

/**
 * Rewrites static cosmetic "simulated / sim ad" copy ONLY when running in the native `adsBeta`
 * build so users never see stale simulated-ad wording in Beta 2.0 while frozen `cosmetics.ts` stays untouched.
 */
export function formatAdCopyForBeta(text: string, isNativeBeta: boolean): string {
  if (!isNativeBeta) return text;
  return text
    .replace(/simulated rewarded ads/gi, 'Google test ads')
    .replace(/simulated rewarded ad/gi, 'Google test ad')
    .replace(/\bsim ads\b/gi, 'Google test ads')
    .replace(/\bsim ad\b/gi, 'Google test ad');
}
