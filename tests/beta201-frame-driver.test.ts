import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { OrbitSnapEngine } from '../src/game/engine';
import { GameFrameDriver } from '../src/game/frameDriver';
import { computePerfectLaunchAngle, getOrbitPosition } from '../src/game/math';
import { formatAppVersionLabel } from '../src/game/nativeAds';

function createSeededPlayingEngine(): OrbitSnapEngine {
  const engine = new OrbitSnapEngine({ todayFn: () => '2026-12-22' });
  engine.stats.onboardingCompleted = true;
  engine.stats.firstRunRecoveryUsed = true;
  engine.startRunInMode('daily'); // deterministic course & orbit angular velocity
  return engine;
}

describe('Beta 2.1.3 — Post-Ad Lifecycle & Bounded-Substep Frame Driver', () => {
  it('matches normal 60fps orbital motion under alternating slow frames (16ms / 96ms) without half-speed slow-mo', () => {
    const normalEngine = createSeededPlayingEngine();
    const alternatingEngine = createSeededPlayingEngine();
    const rawClampedEngine = createSeededPlayingEngine();

    const normalDriver = new GameFrameDriver({ enableBoundedSubsteps: true });
    const altDriver = new GameFrameDriver({ enableBoundedSubsteps: true });

    // Initial rebase frame at t = 1000ms
    normalDriver.tick(1000, { step: (dt) => normalEngine.update(dt), render: () => {} });
    altDriver.tick(1000, { step: (dt) => alternatingEngine.update(dt), render: () => {} });

    // Simulate 2.24s total wall-clock time:
    // - normalEngine: 140 steady 16ms frames (140 * 16 = 2240ms)
    let tNormal = 1000;
    for (let i = 0; i < 140; i++) {
      tNormal += 16;
      const res = normalDriver.tick(tNormal, {
        step: (dt) => normalEngine.update(dt),
        render: () => {},
      });
      // Normal frames <= 50ms ALWAYS take exact 1-step path
      expect(res.stepsRun).toBe(1);
    }

    // - alternatingEngine & rawClampedEngine: 20 pairs of (16ms + 96ms = 112ms, 20 * 112 = 2240ms)
    let tAlt = 1000;
    for (let i = 0; i < 20; i++) {
      // Normal 16ms frame
      tAlt += 16;
      altDriver.tick(tAlt, { step: (dt) => alternatingEngine.update(dt), render: () => {} });
      rawClampedEngine.update(0.016);

      // Modest slow 96ms frame (post-AdActivity WebView compositor stall)
      tAlt += 96;
      const res = altDriver.tick(tAlt, {
        step: (dt) => alternatingEngine.update(dt),
        render: () => {},
      });
      expect(res.stepsRun).toBeGreaterThan(1);
      expect(res.stepsRun).toBeLessThanOrEqual(12);
      rawClampedEngine.update(0.096); // engine.update clamps to 0.05s, discarding 46ms!
    }

    // Bounded substeps match steady 60fps orbital angle & elapsed time accurately
    expect(Math.abs(alternatingEngine.elapsed - normalEngine.elapsed)).toBeLessThan(0.001);
    expect(Math.abs(alternatingEngine.orb.angle - normalEngine.orb.angle)).toBeLessThan(0.01);

    // Confirm raw clamped engine lost ~0.92s (41%) of real time, reproducing the reported half-speed bug
    expect(normalEngine.elapsed - rawClampedEngine.elapsed).toBeGreaterThan(0.85);
  });

  it('prevents duplicate RAF loops, suspends rendering under real ads, and rebases timestamps across repeated ad cycles and fresh runs', () => {
    const scheduled = new Map<number, (nowMs: number) => void>();
    let nextId = 1;
    let cancelCount = 0;

    const driver = new GameFrameDriver({
      enableBoundedSubsteps: true,
      requestAnimationFrameFn: (cb) => {
        const id = nextId++;
        scheduled.set(id, cb);
        return id;
      },
      cancelAnimationFrameFn: (id) => {
        if (scheduled.delete(id)) cancelCount += 1;
      },
    });

    const engine = createSeededPlayingEngine();
    let renderCount = 0;
    let stepCount = 0;
    const cbs = {
      step: (dt: number) => {
        stepCount += 1;
        engine.update(dt);
      },
      render: () => {
        renderCount += 1;
      },
    };

    // Calling start() multiple times never creates duplicate RAF loops
    driver.start(cbs);
    driver.start(cbs);
    expect(scheduled.size).toBe(1);

    // Run 2 normal frames
    const runNextRaf = (nowMs: number) => {
      expect(scheduled.size).toBe(1);
      const [[id, cb]] = Array.from(scheduled.entries());
      scheduled.delete(id);
      cb(nowMs);
    };
    runNextRaf(1000); // rebase
    runNextRaf(1016);
    expect(stepCount).toBe(1);
    const elapsedBeforeAd = engine.elapsed;

    // Repeated AdMob lifecycle cycles (3x: show -> 30s fullscreen ad -> dismiss -> play -> fresh run)
    for (let cycle = 0; cycle < 3; cycle++) {
      const baseNow = 5000 + cycle * 40000;
      driver.suspendForAd();
      expect(driver.isSuspended()).toBe(true);
      expect(scheduled.size).toBe(0);
      expect(cancelCount).toBeGreaterThanOrEqual(cycle + 1);

      // While ad is showing, manual tick does nothing (no rendering, no simulation)
      const rendersBefore = renderCount;
      const stepsBefore = stepCount;
      const duringAd = driver.tick(baseNow + 15000, cbs);
      expect(duringAd.skipped).toBe('suspended');
      expect(renderCount).toBe(rendersBefore);
      expect(stepCount).toBe(stepsBefore);

      // Ad dismissed 30s later => resumes single RAF loop and rebases timestamp (0s ad time simulated!)
      driver.resumeAfterAd();
      driver.resumeAfterAd(); // idempotent, still 1 loop
      expect(scheduled.size).toBe(1);
      const elapsedAtReturn = engine.elapsed;
      runNextRaf(baseNow + 30000); // rebased frame
      expect(engine.elapsed).toBe(elapsedAtReturn);

      // Next 16ms frame advances normally by 16ms
      runNextRaf(baseNow + 30016);
      expect(engine.elapsed - elapsedAtReturn).toBeCloseTo(0.016, 4);
    }

    // Start a fresh run after repeated ads and verify clean motion
    engine.startRunInMode('daily');
    const elapsedBeforeGap = engine.elapsed;
    runNextRaf(130000); // > 200ms gap => gap_rebased, never simulated!
    expect(engine.elapsed).toBe(elapsedBeforeGap);
    runNextRaf(130016);
    expect(engine.elapsed - elapsedBeforeGap).toBeCloseTo(0.016, 4);
    expect(elapsedBeforeAd).toBeCloseTo(0.016, 4);
    expect(scheduled.size).toBe(1);

    // Standalone blur -> focus restores single RAF loop, while respecting ad suspension
    driver.onBackground();
    expect(scheduled.size).toBe(0);
    driver.onForeground();
    expect(scheduled.size).toBe(1);
    driver.suspendForAd();
    driver.onForeground(); // must NOT restart RAF while fullscreen ad is still showing
    expect(scheduled.size).toBe(0);
    driver.resumeAfterAd();
    expect(scheduled.size).toBe(1);
  });

  it('stops substepping immediately on crash, pause, or 3s revive countdown transition and preserves non-beta single-step path', () => {
    // 1) Crash stops remaining substeps immediately
    const crashEngine = createSeededPlayingEngine();
    for (let s = 0; s < 30; s++) crashEngine.update(0.02); // clear 450ms startGuardTimer
    const driver = new GameFrameDriver({ enableBoundedSubsteps: true });
    driver.tick(1000, { step: (dt) => crashEngine.update(dt), render: () => {} });

    // Launch away so orb crashes during a modest 140ms frame
    const ring = crashEngine.getCurrentRing();
    const next = crashEngine.rings[crashEngine.currentRingIndex + 1];
    const ideal = computePerfectLaunchAngle(ring.x, ring.y, ring.radius, ring.direction, next.x, next.y) ?? 0;
    const away = ideal + Math.PI;
    crashEngine.orb.mode = 'orbit';
    crashEngine.orb.angle = away;
    const pos = getOrbitPosition(ring.x, ring.y, ring.radius, away);
    crashEngine.orb.x = pos.x;
    crashEngine.orb.y = pos.y;
    crashEngine.handleTap();

    let startPhase = crashEngine.phase;
    let startCountdown = crashEngine.reviveCountdown > 0;
    let stoppedOnCrash = false;
    let t = 1000;
    for (let f = 0; f < 30 && crashEngine.phase === 'playing'; f++) {
      t += 120;
      const res = driver.tick(t, {
        beforeSteps: () => {
          startPhase = crashEngine.phase;
          startCountdown = crashEngine.reviveCountdown > 0;
        },
        step: (dt) => crashEngine.update(dt),
        canContinueSubstep: () =>
          !crashEngine.paused &&
          crashEngine.phase === startPhase &&
          (crashEngine.reviveCountdown > 0) === startCountdown,
        render: () => {},
      });
      if ((crashEngine.phase as string) === 'gameover') {
        expect(res.stepsRun).toBeLessThanOrEqual(Math.ceil(0.12 / (1 / 60)));
        stoppedOnCrash = true;
      }
    }
    expect(stoppedOnCrash).toBe(true);

    // 2) Pause stops substepping immediately
    const pauseDriver = new GameFrameDriver({ enableBoundedSubsteps: true });
    let pauseSteps = 0;
    let isPaused = false;
    pauseDriver.tick(1000, { step: () => {}, render: () => {} });
    const pauseRes = pauseDriver.tick(1120, {
      step: () => {
        pauseSteps += 1;
        if (pauseSteps === 2) isPaused = true;
      },
      canContinueSubstep: () => !isPaused,
      render: () => {},
    });
    expect(pauseRes.stepsRun).toBe(2);

    // 3) 3s revive countdown boundary stops substepping immediately
    const cdDriver = new GameFrameDriver({ enableBoundedSubsteps: true });
    let countdown = 0.03; // will cross 0 on 2nd substep
    cdDriver.tick(1000, { step: () => {}, render: () => {} });
    const cdRes = cdDriver.tick(1120, {
      step: (dt) => {
        countdown = Math.max(0, countdown - dt);
      },
      canContinueSubstep: () => countdown > 0,
      render: () => {},
    });
    expect(cdRes.stepsRun).toBeLessThan(8);
    expect(countdown).toBe(0);

    // 4) Non-beta web build preserves exact single-step path (no substepping)
    const webDriver = new GameFrameDriver({ enableBoundedSubsteps: false });
    let webSteps = 0;
    webDriver.tick(1000, { step: () => {}, render: () => {} });
    const webRes = webDriver.tick(1100, {
      step: () => {
        webSteps += 1;
      },
      render: () => {},
    });
    expect(webSteps).toBe(1);
    expect(webRes.stepsRun).toBe(1);

    // 5) Version label reports Beta 2.1.3 ONLY on native adsBeta; main.ts uses public reviveCountdown + focus/pageshow recovery
    expect(formatAppVersionLabel('Alpha 1.9.7', true)).toBe('Orbit Snap • Beta 2.1.3 • Google TEST Ads');
    expect(formatAppVersionLabel('Alpha 1.9.7', false)).toBe('Orbit Snap • Alpha 1.9.7');
    const mainSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/main.ts'), 'utf8');
    expect(mainSrc).toContain("window.addEventListener('focus'");
    expect(mainSrc).toContain("window.addEventListener('pageshow'");
    expect(mainSrc).toContain('engine.reviveCountdown > 0');
    const frameBlock = mainSrc.slice(mainSrc.indexOf('frameDriver.start({'));
    expect(frameBlock).not.toContain('engine.getSnapshot()');
  });
});
