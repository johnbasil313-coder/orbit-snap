import { describe, expect, it } from 'vitest';
import {
  AIM_ASSIST_JUMP_COUNT,
  CHRONO_COOLDOWN_JUMPS,
  CHRONO_SPAWN_CHANCE,
  getTierForScore,
} from '../src/game/constants';
import { OrbitSnapEngine } from '../src/game/engine';
import { computePerfectLaunchAngle, getOrbitPosition } from '../src/game/math';
import { sanitizeStats } from '../src/game/storage';

function createSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

function landOneJump(engine: OrbitSnapEngine, clearHazards = true): boolean {
  for (let s = 0; s < 30; s++) engine.update(0.02);
  const cur = engine.getCurrentRing();
  const next = engine.getNextRing();
  if (!next) return false;
  if (clearHazards) {
    next.driftAmp = 0;
    next.blockers = [];
    engine.laserGates = [];
    engine.gravityWells = [];
  }
  const ideal = computePerfectLaunchAngle(
    cur.x,
    cur.y,
    cur.radius,
    cur.direction,
    next.x,
    next.y
  );
  if (ideal === null) return false;
  engine.orb.angle = ideal;
  const pos = getOrbitPosition(cur.x, cur.y, cur.radius, ideal);
  engine.orb.x = pos.x;
  engine.orb.y = pos.y;
  engine.handleTap();
  for (let step = 0; step < 180 && engine.orb.mode === 'flying'; step++) {
    engine.update(1 / 60);
  }
  return engine.phase === 'playing' && engine.orb.mode === 'orbit';
}

function crashCleanly(engine: OrbitSnapEngine): void {
  for (let s = 0; s < 30; s++) engine.update(0.02);
  engine.feverShield = false;
  engine.freeRecoveryAvailable = false;
  const cur = engine.getCurrentRing();
  const next = engine.getNextRing()!;
  const ideal = computePerfectLaunchAngle(
    cur.x,
    cur.y,
    cur.radius,
    cur.direction,
    next.x,
    next.y
  )!;
  engine.orb.angle = ideal + Math.PI / 2;
  const pos = getOrbitPosition(cur.x, cur.y, cur.radius, engine.orb.angle);
  engine.orb.x = pos.x;
  engine.orb.y = pos.y;
  engine.handleTap();
  for (let step = 0; step < 300 && engine.phase === 'playing'; step++) {
    engine.update(1 / 60);
  }
}

describe('Local QA Sprint (from 1.2.1): Top 3 Nicknames, Mode Persistence, Pause, Tutorial & Chrono Audit', () => {
  it('snapshots sanitized nickname per Top 3 Endless & Daily run, preserves history across rename/reload, and keeps neutral fallback on legacy scores', () => {
    const engine = new OrbitSnapEngine({
      rng: createSeededRng(12101),
      persist: false,
      requireExplicitPlayStart: true,
      todayFn: () => '2026-12-21',
    });
    engine.stats.firstRunRecoveryUsed = true;

    // 1. Seed a legacy entry with no nickname (simulating Alpha 1.0/1.1 record)
    engine.stats.topEndless = [
      { score: 3, date: '2026-12-19', orb: 'pulse', round: 1, bestStreak: 1, legacy: true },
    ];

    // 2. Play Endless as "Basil" (score higher than 3)
    engine.setGuestNickname('Basil');
    engine.setMode('endless');
    engine.startSelectedMode();
    for (let j = 0; j < 3; j++) landOneJump(engine);
    const basilEndlessScore = engine.score;
    expect(basilEndlessScore).toBeGreaterThan(3);
    crashCleanly(engine);

    expect(engine.stats.topEndless[0].score).toBe(basilEndlessScore);
    expect(engine.stats.topEndless[0].nickname).toBe('Basil');
    expect(engine.stats.topEndless[1].score).toBe(3);
    expect(engine.stats.topEndless[1].nickname ?? null).toBeNull();

    // 3. Play Daily as "Basil"
    engine.setMode('daily');
    engine.startSelectedMode();
    for (let j = 0; j < 2; j++) landOneJump(engine);
    const basilDailyScore = engine.score;
    crashCleanly(engine);
    expect(engine.stats.dailyTopByDate['2026-12-21'][0].nickname).toBe('Basil');
    expect(engine.stats.dailyTopByDate['2026-12-21'][0].score).toBe(basilDailyScore);

    // 4. Rename to sanitized nickname (with unsafe chars) & simulate full reload via JSON + sanitizeStats
    engine.setGuestNickname('  <Nova_2>!  ');
    expect(engine.stats.guestNickname).toBe('Nova_2');
    const serialized = JSON.stringify(engine.stats);
    const reloadedStats = sanitizeStats(JSON.parse(serialized), true, '2026-12-21');

    // Historical "Basil" entries MUST stay "Basil", legacy stays null (rendered as GUEST), new nickname is "Nova_2"
    expect(reloadedStats.guestNickname).toBe('Nova_2');
    expect(reloadedStats.topEndless[0].nickname).toBe('Basil');
    expect(reloadedStats.topEndless[1].nickname).toBeNull();
    expect(reloadedStats.dailyTopByDate['2026-12-21'][0].nickname).toBe('Basil');

    // 5. Play another Endless run after reload as "Nova_2" -> new entry snapshots "Nova_2" without mutating "Basil"
    engine.stats = reloadedStats;
    engine.setMode('endless');
    engine.startSelectedMode();
    for (let j = 0; j < 2; j++) landOneJump(engine);
    crashCleanly(engine);

    const names = engine.stats.topEndless.map((e) => e.nickname);
    expect(names).toContain('Basil');
    expect(names).toContain('Nova_2');
  });

  it('persists selected Endless/Daily mode across reloads and keeps mode-specific active best score', () => {
    const engine = new OrbitSnapEngine({
      rng: createSeededRng(12102),
      persist: false,
      requireExplicitPlayStart: true,
      todayFn: () => '2026-12-21',
    });
    engine.stats.bestScore = 42;
    engine.stats.dailyBestScore = 11;

    expect(engine.mode).toBe('endless');
    expect(engine.getActiveBestScore()).toBe(42);

    // Select Daily -> mode updates without starting, HUD best reflects Daily, persisted in stats.selectedMode
    engine.setMode('daily');
    expect(engine.phase).toBe('title');
    expect(engine.mode).toBe('daily');
    expect(engine.stats.selectedMode).toBe('daily');
    expect(engine.getActiveBestScore()).toBe(11);

    // Simulate reload -> sanitizeStats preserves selectedMode = 'daily'
    const reloaded = sanitizeStats(JSON.parse(JSON.stringify(engine.stats)), true, '2026-12-21');
    expect(reloaded.selectedMode).toBe('daily');

    // Switching back to Endless restores Endless best and updates selectedMode
    engine.setMode('endless');
    expect(engine.stats.selectedMode).toBe('endless');
    expect(engine.getActiveBestScore()).toBe(42);
  });

  it('requires explicit resume after background/app pause (stray handleTap does not resume)', () => {
    const engine = new OrbitSnapEngine({
      rng: createSeededRng(12103),
      persist: false,
      requireExplicitPlayStart: true,
      enableStartInputGuard: true,
    });
    engine.startSelectedMode();
    for (let s = 0; s < 30; s++) engine.update(0.02);

    engine.pause();
    expect(engine.paused).toBe(true);
    const angleFrozen = engine.orb.angle;
    const elapsedFrozen = engine.runElapsed;

    // Stray taps (e.g. clicking back into browser tab) must NOT resume or launch!
    engine.handleTap();
    engine.handleTap();
    for (let i = 0; i < 20; i++) engine.update(0.05);
    expect(engine.paused).toBe(true);
    expect(engine.orb.mode).toBe('orbit');
    expect(engine.orb.angle).toBe(angleFrozen);
    expect(engine.runElapsed).toBe(elapsedFrozen);

    // Explicit resume unpauses safely without launching
    engine.resume();
    expect(engine.paused).toBe(false);
    expect(engine.orb.mode).toBe('orbit');
  });

  it('stops repeating tutorial and green aim prompts on subsequent runs once onboarding is completed', () => {
    const engine = new OrbitSnapEngine({
      rng: createSeededRng(12104),
      persist: false,
      requireExplicitPlayStart: true,
    });
    engine.stats.firstRunRecoveryUsed = true;

    // Run 1 (brand new player): tutorial + green aim assist active on first 3 jumps
    engine.startSelectedMode();
    expect(engine.getSnapshot().tutorialActive).toBe(true);
    expect(engine.getSnapshot().aimAssistActive).toBe(true);
    expect(engine.getAimAssistInfo().active).toBe(true);

    for (let j = 1; j <= AIM_ASSIST_JUMP_COUNT; j++) {
      expect(landOneJump(engine)).toBe(true);
      expect(engine.stats.onboardingCompleted).toBe(true);
      expect(engine.getSnapshot().tutorialActive).toBe(false);
      expect(engine.getSnapshot().aimAssistActive).toBe(j < AIM_ASSIST_JUMP_COUNT);
    }
    crashCleanly(engine);

    // Run 2 (onboarding already completed!): NO tutorial or green aim prompt should repeat!
    engine.resetWorld('title');
    engine.startSelectedMode();
    expect(engine.successfulJumps).toBe(0);
    expect(engine.getSnapshot().tutorialActive).toBe(false);
    expect(engine.getSnapshot().aimAssistActive).toBe(false);
    expect(engine.getAimAssistInfo().active).toBe(false);

    // Same in Daily mode after onboarding is completed
    engine.resetWorld('title');
    engine.setMode('daily');
    engine.startSelectedMode();
    expect(engine.getSnapshot().tutorialActive).toBe(false);
    expect(engine.getSnapshot().aimAssistActive).toBe(false);
  });

  it('audits Chrono Crystal eligible vs spawned vs visible vs collected funnel including 4-ring lookahead across 60 seeded runs', () => {
    const SEEDS = 60;
    const LONG_RUN_JUMPS = 22;
    const EARLY_R2_STOP_JUMPS = 8;
    // Exact visible world-Y bounds on 375x667 phone (anchorScreenY = 0.68*h, scale = 375/420 ≈ 0.893)
    const VIEW_TOP_OFFSET = 508;
    const VIEW_BOTTOM_OFFSET = 239;

    function runAuditCohort(maxJumps: number, seedBase: number, pickupSeedBase: number) {
      let reachedR2 = 0;
      let eligible = 0;
      let spawned = 0;
      let visible = 0;
      let collected = 0;
      const lookaheadGaps: number[] = [];

      for (let s = 0; s < SEEDS; s++) {
        const engine = new OrbitSnapEngine({
          rng: createSeededRng(seedBase + s),
          pickupRng: createSeededRng(pickupSeedBase + s),
          persist: false,
          requireExplicitPlayStart: true,
        });
        engine.stats.onboardingCompleted = true;
        engine.stats.firstRunRecoveryUsed = true;

        const seenVisibleIds = new Set<number>();
        let lastTrackedRingId = 0;
        let lastSpawnRingIdx = -999;

        const recordVisibility = () => {
          for (const c of engine.chronoCrystals) {
            if (seenVisibleIds.has(c.id)) continue;
            if (c.y >= engine.cameraY - VIEW_TOP_OFFSET && c.y <= engine.cameraY + VIEW_BOTTOM_OFFSET) {
              seenVisibleIds.add(c.id);
              visible += 1;
            }
          }
        };

        engine.onEvent((ev) => {
          if (ev.type === 'chronoSpawn' && typeof ev.ringIndex === 'number') {
            spawned += 1;
            lastSpawnRingIdx = ev.ringIndex;
            const curRingIdx = engine.rings[engine.currentRingIndex]?.index ?? 0;
            lookaheadGaps.push(ev.ringIndex - curRingIdx);
          } else if (ev.type === 'chronoCollect') {
            collected += 1;
          }
        });

        engine.startSelectedMode();
        lastTrackedRingId = engine.rings[engine.rings.length - 1]?.id ?? 0;

        for (let j = 0; j < maxJumps && engine.phase === 'playing'; j++) {
          for (let k = 0; k < 30; k++) {
            engine.update(0.02);
            recordVisibility();
          }
          const cur = engine.getCurrentRing();
          const next = engine.getNextRing();
          if (!next) break;
          next.driftAmp = 0;
          next.blockers = [];
          engine.laserGates = [];
          engine.gravityWells = [];

          const ideal = computePerfectLaunchAngle(
            cur.x,
            cur.y,
            cur.radius,
            cur.direction,
            next.x,
            next.y
          );
          if (ideal === null) break;
          engine.orb.angle = ideal;
          const pos = getOrbitPosition(cur.x, cur.y, cur.radius, ideal);
          engine.orb.x = pos.x;
          engine.orb.y = pos.y;

          const preScore = engine.score;
          const preChronoRemaining = engine.chronoJumpsRemaining;
          const preHasUncollected = engine.chronoCrystals.some((c) => !c.collected);
          const preLastSpawn = lastSpawnRingIdx;

          engine.handleTap();
          for (let step = 0; step < 180 && engine.orb.mode === 'flying'; step++) {
            engine.update(1 / 60);
            recordVisibility();
          }
          recordVisibility();

          // Count newly pre-generated lookahead rings that satisfied maybeSpawnChronoCrystal preconditions
          for (const r of engine.rings) {
            if (r.id > lastTrackedRingId) {
              lastTrackedRingId = r.id;
              if (
                getTierForScore(preScore) >= 1 &&
                preChronoRemaining === 0 &&
                !preHasUncollected &&
                r.index - preLastSpawn >= CHRONO_COOLDOWN_JUMPS
              ) {
                eligible += 1;
              }
            }
          }
        }

        if (getTierForScore(engine.score) >= 1) reachedR2 += 1;
        crashCleanly(engine);
      }

      return { reachedR2, eligible, spawned, visible, collected, lookaheadGaps };
    }

    const longCohort = runAuditCohort(LONG_RUN_JUMPS, 20_000, 30_000);
    const earlyCohort = runAuditCohort(EARLY_R2_STOP_JUMPS, 40_000, 50_000);

    // Verify frozen constants and strict funnel invariants: eligible >= spawned >= visible >= collected
    expect(CHRONO_SPAWN_CHANCE).toBe(0.1);
    expect(CHRONO_COOLDOWN_JUMPS).toBe(5);
    expect(longCohort.eligible).toBeGreaterThan(0);
    expect(longCohort.spawned).toBeGreaterThan(0);
    expect(longCohort.eligible).toBeGreaterThanOrEqual(longCohort.spawned);
    expect(longCohort.spawned).toBeGreaterThanOrEqual(longCohort.visible);
    expect(longCohort.visible).toBeGreaterThanOrEqual(longCohort.collected);

    // Every Chrono Crystal spawns at >= 4 rings lookahead ahead of the player's current ring
    const minLookahead = Math.min(...longCohort.lookaheadGaps);
    expect(minLookahead).toBeGreaterThanOrEqual(4);

    // Early R2 deaths demonstrate off-screen lookahead spawns never becoming visible before crash
    expect(earlyCohort.reachedR2).toBeGreaterThan(0);
    expect(earlyCohort.spawned).toBeGreaterThanOrEqual(earlyCohort.visible);
    expect(earlyCohort.visible).toBeGreaterThanOrEqual(earlyCohort.collected);

    console.info(
      `[CHRONO AUDIT — ${SEEDS} seeded runs] Long(${LONG_RUN_JUMPS}j): eligible=${longCohort.eligible}, spawned=${longCohort.spawned}, visible=${longCohort.visible}, collected=${longCohort.collected}, minLookahead=${minLookahead} rings | EarlyR2(${EARLY_R2_STOP_JUMPS}j): reachedR2=${earlyCohort.reachedR2}/${SEEDS}, eligible=${earlyCohort.eligible}, spawned=${earlyCohort.spawned}, visible=${earlyCohort.visible}, collected=${earlyCohort.collected}`
    );
  });
});
