import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildRevivalDialogModel } from '../src/game/revivalDialog';
import {
  ADMOB_TEST_APP_ID,
  ADMOB_TEST_REWARDED_UNIT_ID,
  NativeRewardedFlow,
  describeNativeAdFailure,
  formatAdCopyForBeta,
  formatAppVersionLabel,
  isNativeAdMobBetaBuild,
  isSafeTestStatus,
  type NativeAdStateEvent,
  type NativeAdsPlugin,
  type NativeAdsStatus,
  type NativeRewardedResult,
} from '../src/game/nativeAds';

const SAFE_STATUS: NativeAdsStatus = {
  available: true,
  mode: 'google-test-beta',
  appId: ADMOB_TEST_APP_ID,
  adUnitId: ADMOB_TEST_REWARDED_UNIT_ID,
  initialized: false,
};

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (v: T) => void;
  reject: (e: unknown) => void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

class FakePlugin implements NativeAdsPlugin {
  public status: NativeAdsStatus = SAFE_STATUS;
  public showCalls: { sessionId: string; placement: string }[] = [];
  public cancelCalls: string[] = [];
  public pending: Deferred<NativeRewardedResult> | null = null;
  private listener: ((e: NativeAdStateEvent) => void) | null = null;

  async getStatus(): Promise<NativeAdsStatus> {
    return this.status;
  }
  showRewarded(options: { sessionId: string; placement: string }): Promise<NativeRewardedResult> {
    this.showCalls.push({ sessionId: options.sessionId, placement: options.placement });
    this.pending = deferred<NativeRewardedResult>();
    return this.pending.promise;
  }
  async cancel(options: { sessionId: string }): Promise<void> {
    this.cancelCalls.push(options.sessionId);
  }
  async addListener(_name: 'adState', listener: (e: NativeAdStateEvent) => void) {
    this.listener = listener;
    return { remove: async () => undefined };
  }
  emit(event: NativeAdStateEvent): void {
    this.listener?.(event);
  }
  lastSession(): string {
    return this.showCalls[this.showCalls.length - 1].sessionId;
  }
}

async function flush(): Promise<void> {
  for (let i = 0; i < 6; i++) await Promise.resolve();
}

function makeTimers() {
  const tasks = new Map<number, () => void>();
  let id = 0;
  return {
    setTimeoutFn: (fn: () => void) => {
      id += 1;
      tasks.set(id, fn);
      return id as unknown as ReturnType<typeof setTimeout>;
    },
    clearTimeoutFn: (t: ReturnType<typeof setTimeout>) => {
      tasks.delete(t as unknown as number);
    },
    pendingCount: () => tasks.size,
    fireAll: () => {
      const fns = Array.from(tasks.values());
      tasks.clear();
      fns.forEach((fn) => fn());
    },
  };
}

type Settled = { outcome: string; earned: boolean; failureKind?: string };

function startFlow(flow: NativeRewardedFlow, settled: Settled[], placement = 'endless_revive') {
  return flow.start({
    placement,
    onSettled: (r) => settled.push(r),
  });
}

describe('Beta 2.0 — Native Google TEST rewarded ad flow (logic with fake native plugin)', () => {
  it('accepts only Google sample IDs in test mode and refuses anything else without requesting an ad', async () => {
    expect(isSafeTestStatus(SAFE_STATUS)).toBe(true);
    expect(isSafeTestStatus({ ...SAFE_STATUS, mode: 'live' })).toBe(false);
    expect(isSafeTestStatus({ ...SAFE_STATUS, appId: 'ca-app-pub-1234567890123456~1234567890' })).toBe(
      false
    );
    expect(
      isSafeTestStatus({ ...SAFE_STATUS, adUnitId: 'ca-app-pub-1234567890123456/1234567890' })
    ).toBe(false);
    expect(isSafeTestStatus(null)).toBe(false);
    expect(ADMOB_TEST_APP_ID).toBe('ca-app-pub-3940256099942544~3347511713');
    expect(ADMOB_TEST_REWARDED_UNIT_ID).toBe('ca-app-pub-3940256099942544/5224354917');

    const plugin = new FakePlugin();
    plugin.status = { ...SAFE_STATUS, adUnitId: 'ca-app-pub-1111111111111111/2222222222' };
    const flow = new NativeRewardedFlow(plugin, makeTimers());
    const settled: Settled[] = [];
    expect(startFlow(flow, settled)).not.toBeNull();
    await flush();
    expect(plugin.showCalls.length).toBe(0); // NO ad request with an unsafe config
    expect(flow.requestCount).toBe(0);
    expect(settled).toEqual([
      expect.objectContaining({ outcome: 'failed', earned: false, failureKind: 'unsafe_config' }),
    ]);
  });

  it('grants exactly once ONLY for earned+dismissed, ignoring late/duplicate/foreign results', async () => {
    const plugin = new FakePlugin();
    const flow = new NativeRewardedFlow(plugin, makeTimers());
    const settled: Settled[] = [];
    const sid = startFlow(flow, settled, 'double_run_shards');
    expect(sid).toBe('native-test-ad-1');
    await flush();
    expect(plugin.showCalls).toEqual([{ sessionId: sid!, placement: 'double_run_shards' }]);
    expect(flow.requestCount).toBe(1);

    // Foreign session result is ignored
    flow.handleResult({ sessionId: 'someone-else', outcome: 'earned', earned: true });
    expect(settled.length).toBe(0);

    plugin.pending!.resolve({ sessionId: sid!, outcome: 'earned', earned: true });
    await flush();
    expect(settled).toEqual([expect.objectContaining({ outcome: 'earned', earned: true })]);

    // Late duplicate callback never grants again
    flow.handleResult({ sessionId: sid!, outcome: 'earned', earned: true });
    flow.handleResult({ sessionId: sid!, outcome: 'earned', earned: true });
    expect(settled.length).toBe(1);
    expect(flow.isActive()).toBe(false);
  });

  it('does not grant on early dismiss, inconsistent earned flags, cancel, or late earned after cancel', async () => {
    const plugin = new FakePlugin();
    const flow = new NativeRewardedFlow(plugin, makeTimers());

    // 1) Dismissed before earning
    let settled: Settled[] = [];
    let sid = startFlow(flow, settled)!;
    await flush();
    plugin.pending!.resolve({ sessionId: sid, outcome: 'dismissed', earned: false });
    await flush();
    expect(settled).toEqual([expect.objectContaining({ outcome: 'dismissed', earned: false })]);

    // 2) Inconsistent flags: outcome earned but earned=false, and earned=true but outcome dismissed
    settled = [];
    sid = startFlow(flow, settled)!;
    await flush();
    plugin.pending!.resolve({ sessionId: sid, outcome: 'earned', earned: false });
    await flush();
    expect(settled[0].earned).toBe(false);

    settled = [];
    sid = startFlow(flow, settled)!;
    await flush();
    plugin.pending!.resolve({ sessionId: sid, outcome: 'dismissed', earned: true });
    await flush();
    expect(settled[0].earned).toBe(false);

    // 3) User cancels while loading, then a LATE native earned result arrives => ignored (no grant)
    settled = [];
    sid = startFlow(flow, settled)!;
    await flush();
    flow.cancel();
    expect(plugin.cancelCalls).toContain(sid);
    expect(settled).toEqual([expect.objectContaining({ outcome: 'cancelled', earned: false })]);
    plugin.pending!.resolve({ sessionId: sid, outcome: 'earned', earned: true });
    await flush();
    expect(settled.length).toBe(1);
    expect(settled[0].earned).toBe(false);
  });

  it('maps offline / no-fill / plugin errors to failures with no reward and allows a free retry', async () => {
    const plugin = new FakePlugin();
    const flow = new NativeRewardedFlow(plugin, makeTimers());

    let settled: Settled[] = [];
    let sid = startFlow(flow, settled)!;
    await flush();
    plugin.pending!.resolve({
      sessionId: sid,
      outcome: 'failed',
      earned: false,
      failureKind: 'network',
      errorCode: 2,
    });
    await flush();
    expect(settled).toEqual([
      expect.objectContaining({ outcome: 'failed', earned: false, failureKind: 'network' }),
    ]);
    expect(describeNativeAdFailure('network')).toContain('offline');
    expect(describeNativeAdFailure('no_fill')).toContain('No Google test ad');

    // Free retry => a fresh session id and a fresh request
    settled = [];
    sid = startFlow(flow, settled)!;
    expect(sid).toBe('native-test-ad-2');
    await flush();
    plugin.pending!.resolve({ sessionId: sid, outcome: 'failed', earned: false, failureKind: 'no_fill' });
    await flush();
    expect(settled[0]).toEqual(expect.objectContaining({ failureKind: 'no_fill', earned: false }));

    // Thrown bridge error => failed, no reward
    settled = [];
    sid = startFlow(flow, settled)!;
    await flush();
    plugin.pending!.reject(new Error('bridge exploded'));
    await flush();
    expect(settled).toEqual([
      expect.objectContaining({ outcome: 'failed', earned: false, failureKind: 'unknown' }),
    ]);
  });

  it('rejects duplicate starts while active (no double requests / double spend) and counts exactly one request', async () => {
    const plugin = new FakePlugin();
    const flow = new NativeRewardedFlow(plugin, makeTimers());
    const settled: Settled[] = [];
    const sid = startFlow(flow, settled)!;
    expect(startFlow(flow, settled)).toBeNull();
    expect(startFlow(flow, settled)).toBeNull();
    await flush();
    expect(plugin.showCalls.length).toBe(1);
    plugin.pending!.resolve({ sessionId: sid, outcome: 'dismissed', earned: false });
    await flush();
    expect(settled.length).toBe(1);
    expect(flow.requestCount).toBe(1);
  });

  it('times out safely during load, cancels native load, and ignores a later earned result; watchdog stops once shown', async () => {
    const plugin = new FakePlugin();
    const timers = makeTimers();
    const flow = new NativeRewardedFlow(plugin, { ...timers, watchdogMs: 9000 });

    // Timeout path
    let settled: Settled[] = [];
    let sid = startFlow(flow, settled)!;
    await flush();
    expect(timers.pendingCount()).toBe(1);
    timers.fireAll();
    await flush();
    expect(settled).toEqual([
      expect.objectContaining({ outcome: 'timeout', earned: false, failureKind: 'timeout' }),
    ]);
    expect(plugin.cancelCalls).toContain(sid);
    plugin.pending!.resolve({ sessionId: sid, outcome: 'earned', earned: true });
    await flush();
    expect(settled.length).toBe(1);

    // Shown path: watchdog is cleared so a long ad is never cut off
    settled = [];
    sid = startFlow(flow, settled)!;
    await flush();
    const states: string[] = [];
    plugin.emit({ sessionId: sid, state: 'loading' });
    plugin.emit({ sessionId: sid, state: 'shown' });
    states.push('shown');
    expect(timers.pendingCount()).toBe(0);
    timers.fireAll();
    await flush();
    expect(settled.length).toBe(0);
    plugin.pending!.resolve({ sessionId: sid, outcome: 'earned', earned: true });
    await flush();
    expect(settled).toEqual([expect.objectContaining({ outcome: 'earned', earned: true })]);
  });

  it('is inactive on web/guest and non-beta builds (no native plugin => simulated flow only)', () => {
    // Vitest runs in plain Node: Capacitor reports a non-native platform
    expect(isNativeAdMobBetaBuild()).toBe(false);
  });

  it('keeps the simulated label by default and shows GOOGLE TEST AD in the beta revival dialog', () => {
    const snap = {
      score: 12,
      tier: 1,
      shards: 30,
      revivesUsed: 0,
      maxRevives: 2,
      nextReviveShardCost: 25,
      topRevivedEndless: [],
      classicRunScore: 12,
    };
    expect(buildRevivalDialogModel(snap).adButtonLabel).toContain('SIMULATED');
    const beta = buildRevivalDialogModel(snap, { adTag: 'GOOGLE TEST AD' });
    expect(beta.adButtonLabel).toBe('▶ WATCH 1 AD & CONTINUE (GOOGLE TEST AD)');
    // Prices/limits unchanged
    expect(beta.shardCost).toBe(25);
    expect(beta.retryButtonLabel).toBe('TRY AGAIN (FREE)');
    // Settings version label: Beta 2.0 Google TEST Ads ONLY on native adsBeta, Alpha preserved elsewhere
    expect(formatAppVersionLabel('Alpha 1.9.7', true)).toBe(
      'Orbit Snap • Beta 2.2.4 • Google TEST Ads'
    );
    expect(formatAppVersionLabel('Alpha 1.9.7', false)).toBe('Orbit Snap • Alpha 1.9.7');
    expect(formatAdCopyForBeta('3 simulated rewarded ads to keep forever', true)).toBe(
      '3 Google test ads to keep forever'
    );
    expect(formatAdCopyForBeta('Ethereal spectral afterimage rings (2 sim ads)', true)).toBe(
      'Ethereal spectral afterimage rings (2 Google test ads)'
    );
    expect(formatAdCopyForBeta('3 simulated rewarded ads to keep forever', false)).toBe(
      '3 simulated rewarded ads to keep forever'
    );
  });
});

describe('Beta 2.0 — build isolation & source safety (static)', () => {
  const root = process.cwd();
  const read = (rel: string) => fs.readFileSync(path.resolve(root, rel), 'utf8');

  function walk(dir: string, out: string[] = []): string[] {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (['node_modules', 'build', '.gradle', 'dist', 'release', '.git', 'public'].includes(entry.name)) {
        continue;
      }
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full, out);
      else if (/\.(ts|java|xml|gradle|json|html)$/.test(entry.name)) out.push(full);
    }
    return out;
  }

  it('allows the Orbit Snap UMP app ID but only the demo rewarded unit in active builds', () => {
    const files = [
      ...walk(path.resolve(root, 'src')),
      ...walk(path.resolve(root, 'android/app/src')),
      path.resolve(root, 'android/app/build.gradle'),
      path.resolve(root, 'index.html'),
    ];
    const idPattern = /ca-app-pub-\d{16}[~/]\d{10}/g;
    const found = new Set<string>();
    for (const file of files) {
      const text = fs.readFileSync(file, 'utf8');
      for (const m of text.matchAll(idPattern)) found.add(m[0]);
    }
    expect(Array.from(found).sort()).toEqual(
      [ADMOB_TEST_APP_ID, ADMOB_TEST_REWARDED_UNIT_ID, 'ca-app-pub-9159243050695528~6726743060'].sort()
    );
  });

  it('isolates the Mobile Ads SDK, manifest app id and plugin to the explicit adsBeta build type only', () => {
    const gradle = read('android/app/build.gradle');
    expect(gradle).toContain('adsBeta {');
    expect(gradle).toContain('initWith debug');
    expect(gradle).toContain('adsBetaImplementation "com.google.android.gms:play-services-ads:25.6.0"');
    // never a plain/global dependency
    expect(gradle).not.toMatch(/\n\s*(implementation|api)\s+"com\.google\.android\.gms:play-services-ads/);

    const mainManifest = read('android/app/src/main/AndroidManifest.xml');
    expect(mainManifest).not.toContain('com.google.android.gms.ads.APPLICATION_ID');
    const betaManifest = read('android/app/src/adsBeta/AndroidManifest.xml');
    expect(betaManifest).toContain('com.google.android.gms.ads.APPLICATION_ID');
    expect(betaManifest).toContain(ADMOB_TEST_APP_ID);

    // Plugin source exists only under src/adsBeta; main source set never references the Ads SDK
    expect(fs.existsSync(path.resolve(root, 'android/app/src/adsBeta/java/com/orbitsnap/game/OrbitSnapAdMobBetaPlugin.java'))).toBe(true);
    const mainJavaDir = path.resolve(root, 'android/app/src/main/java');
    for (const file of walk(mainJavaDir)) {
      expect(fs.readFileSync(file, 'utf8')).not.toContain('com.google.android.gms.ads');
    }
    const activity = read('android/app/src/main/java/com/orbitsnap/game/MainActivity.java');
    expect(activity).toContain('Class.forName("com.orbitsnap.game.OrbitSnapAdMobBetaPlugin")');
  });

  it('native plugin enforces sample IDs, lazy init, one session, earned-only reward and single resolution', () => {
    const java = read('android/app/src/adsBeta/java/com/orbitsnap/game/OrbitSnapAdMobBetaPlugin.java');
    expect(java).toContain(`TEST_APP_ID = "${ADMOB_TEST_APP_ID}"`);
    expect(java).toContain(`TEST_REWARDED_UNIT_ID = "${ADMOB_TEST_REWARDED_UNIT_ID}"`);
    // lazy init inside showRewarded flow only (never in onCreate/load())
    expect(java).not.toMatch(/public void load\(\)/);
    expect(java.match(/MobileAds\.initialize\(/g)?.length).toBe(1);
    expect(java).toContain('Lazy init');
    // earned flag only set in the reward listener; finish() resolves once
    expect(java).toContain('session.earned = true');
    expect(java).toContain('if (s.finished) return;');
    expect(java).toContain('boolean earned = "earned".equals(outcome) && s.earned;');
    // never grants on its own: no auto-show path outside showRewarded
    expect(java).toContain('Nothing is ever pre-loaded or auto-shown');
  });

  it('wires every existing opt-in placement through one native-only gate with no beta mock fallback', () => {
    const main = read('src/main.ts');
    expect(main).toContain("const nativeAdsBeta = import.meta.env.MODE !== 'expedition' && isNativeAdMobBetaBuild();");
    expect(main).toMatch(/if \(nativeAdsBeta\) \{\s*openNativeTestAd\(params\);\s*return;\s*\}/);
    // beta claim button can never grant without Google's earned callback
    const claim=main.slice(main.indexOf("simAdClaimBtn.addEventListener('click'"),main.indexOf("simAdCancelBtn.addEventListener('click'"));
    expect(claim).toContain('nativeAdRetry');
    expect(claim).not.toContain('simAds.complete');
    expect(main).not.toContain('simAdReady');
    // all five existing placements still go through openSimulatedAd
    for (const placement of [
      'orb_trial_unlock',
      'trail_trial_unlock',
      'daily_shard_bonus',
      'double_run_shards',
      'endless_revive',
    ]) {
      expect(main).toContain(`placement: '${placement}'`);
    }
    // No auto-show: native flow starts only inside the user-initiated openNativeTestAd
    expect(main.match(/nativeAdFlow\.start\(/g)?.length).toBe(1);
    // Expedition has its own version and neutral copy. SDK sample IDs remain mandatory.
    expect(main).toContain('2.3.1 · Build 36');
    expect(main).toContain("TRY 3R (1 AD)");
    expect(main).toContain("simAdBadge.textContent = 'REWARDED AD'");
    expect(main).not.toContain("'SIM AD'");
    expect(main).not.toContain("'GOOGLE TEST AD'");
    expect(main).toContain("new NativeRewardedFlow(getNativeAdsPlugin())");
  });
});

it('uses Orbit Snap consent with demo ads only for closed testing', () => {
  const appId = 'ca-app-pub-9159243050695528~6726743060';
  const status = { ...SAFE_STATUS, appId, mode: 'google-test-ump' };
  expect(isSafeTestStatus(status)).toBe(true);
  expect(isSafeTestStatus({ ...status, mode: 'google-test-beta' })).toBe(false);
  expect(isSafeTestStatus({ ...status, appId: ADMOB_TEST_APP_ID })).toBe(false);
  const manifest = fs.readFileSync('android/app/src/playTest/AndroidManifest.xml', 'utf8');
  expect(manifest).toContain(appId);
  const bridge = fs.readFileSync('android/app/src/adsBeta/java/com/orbitsnap/game/OrbitSnapAdMobBetaPlugin.java', 'utf8');
  expect(bridge).toContain('RewardedAd.load(activity, TEST_REWARDED_UNIT_ID,');
  // Keep the live placement map outside the public repo. Also run this test against it locally.
  const pathToUnits = 'android/production-prep/ProductionRewardedUnits.java';
  const staged = fs.existsSync(pathToUnits) ? fs.readFileSync(pathToUnits, 'utf8')
    : [appId, ...[1,2,3].map(n => 'ca-app-pub-0000000000000000/' + String(n).padStart(10,'0'))].join(' ');
  expect(bridge.match(/ca-app-pub-\d+\/\d+/g)?.every(id => id === ADMOB_TEST_REWARDED_UNIT_ID)).toBe(true);
  expect(staged).toContain(appId);
  const units = staged.match(/ca-app-pub-\d+\/\d+/g) ?? [];
  expect(new Set(units).size).toBe(3);
  for (const adUnitId of units) expect(isSafeTestStatus({ ...status, adUnitId })).toBe(false);
  expect(fs.readFileSync('android/app/build.gradle','utf8')).not.toContain('production-prep');
});
