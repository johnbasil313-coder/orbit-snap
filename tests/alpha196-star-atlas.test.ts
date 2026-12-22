import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { OrbitSnapEngine } from '../src/game/engine';
import { computePerfectLaunchAngle } from '../src/game/math';
import {
  STAR_ATLAS_CONSTELLATIONS,
  STAR_ATLAS_THRESHOLDS,
  buildConstellationSvg,
  detectNewlyCompletedConstellations,
  formatAtlasCelebration,
  getStarAtlasProgress,
} from '../src/game/starAtlas';
import { loadStats } from '../src/game/storage';
import { APP_VERSION_LABEL } from '../src/game/welcomeFlow';

function aimAndLaunchPerfect(engine: OrbitSnapEngine): void {
  const curr = engine.getCurrentRing();
  const next = engine.getNextRing();
  if (!next) throw new Error('Expected next ring');
  const ideal = computePerfectLaunchAngle(
    curr.x,
    curr.y,
    curr.radius,
    curr.direction,
    next.x,
    next.y
  );
  if (ideal === null) throw new Error('No perfect launch angle found');
  engine.orb.angle = ideal;
  engine.orb.x = curr.x + Math.cos(ideal) * curr.radius;
  engine.orb.y = curr.y + Math.sin(ideal) * curr.radius;
  engine.handleTap();
}

function stepUntilLandedOrDead(engine: OrbitSnapEngine, maxSteps = 220): void {
  for (let i = 0; i < maxSteps; i++) {
    engine.update(1 / 60);
    if (engine.phase === 'gameover') return;
    if (engine.orb.mode === 'orbit' && engine.orb.alive) return;
  }
}

describe('Alpha 1.9.6 — Star Atlas Constellations: Boundaries, Real Runs, Reload, Old Saves & Multi-Unlock', () => {
  it('defines 8 unique original constellations with exact cumulative thresholds [3, 8, 16, 30, 50, 80, 125, 200] and handles zero, boundaries, and max cleanly', () => {
    expect(APP_VERSION_LABEL).toMatch(/^Alpha 1\.9\./);
    expect(STAR_ATLAS_CONSTELLATIONS).toHaveLength(8);
    expect(STAR_ATLAS_CONSTELLATIONS.map((c) => c.targetTotal)).toEqual([...STAR_ATLAS_THRESHOLDS]);

    // All 8 names & IDs are unique and every constellation has distinct star paths
    expect(new Set(STAR_ATLAS_CONSTELLATIONS.map((c) => c.id)).size).toBe(8);
    expect(new Set(STAR_ATLAS_CONSTELLATIONS.map((c) => c.name)).size).toBe(8);
    for (const c of STAR_ATLAS_CONSTELLATIONS) {
      expect(c.stars.length).toBeGreaterThanOrEqual(3);
      expect(c.edges.length).toBeGreaterThanOrEqual(2);
    }

    // Zero & negative/NaN defense
    for (const zeroLike of [0, -5, Number.NaN]) {
      const z = getStarAtlasProgress(zeroLike);
      expect(z.totalPerfects).toBe(0);
      expect(z.completedCount).toBe(0);
      expect(z.allCompleted).toBe(false);
      expect(z.latestCompleted).toBeNull();
      expect(z.nextTarget?.def.id).toBe('lyra_spark');
      expect(z.remainingForNext).toBe(3);
      expect(z.items[0].litStars).toBe(0);
    }

    // Progressive lighting before first completion (1 & 2 perfects)
    const p1 = getStarAtlasProgress(1);
    expect(p1.completedCount).toBe(0);
    expect(p1.items[0].active).toBe(true);
    expect(p1.items[0].litStars).toBeGreaterThanOrEqual(1);
    expect(p1.items[0].litStars).toBeLessThan(p1.items[0].totalStars);
    expect(p1.remainingForNext).toBe(2);

    // Exact N-1 vs N boundary check across ALL 8 thresholds
    STAR_ATLAS_THRESHOLDS.forEach((threshold, idx) => {
      const before = getStarAtlasProgress(threshold - 1);
      const exact = getStarAtlasProgress(threshold);
      expect(before.completedCount).toBe(idx);
      expect(before.remainingForNext).toBe(1);
      expect(exact.completedCount).toBe(idx + 1);
      expect(exact.latestCompleted?.targetTotal).toBe(threshold);
      expect(exact.items[idx].completed).toBe(true);
      expect(exact.items[idx].litStars).toBe(exact.items[idx].totalStars);
    });

    // Max & above-max (200 and 350)
    for (const high of [200, 350]) {
      const m = getStarAtlasProgress(high);
      expect(m.completedCount).toBe(8);
      expect(m.allCompleted).toBe(true);
      expect(m.nextTarget).toBeNull();
      expect(m.remainingForNext).toBe(0);
      expect(m.latestCompleted?.id).toBe('supernova_citadel');
      expect(m.compactResultsLabel).toContain('8/8');
    }
  });

  it('lights up constellations across a real persisted run, persists across reload without schema/XP/shard changes, and honors legacy saves', () => {
    const storeMap = new Map<string, string>();
    const prevWindow = globalThis.window;
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: {
        localStorage: {
          getItem: (k: string) => storeMap.get(k) ?? null,
          setItem: (k: string, v: string) => storeMap.set(k, v),
          removeItem: (k: string) => storeMap.delete(k),
        },
      },
    });

    try {
      // 1. Fresh run capturing 3 real Perfect snaps -> completes Lyra Spark (3)
      const eng1 = new OrbitSnapEngine({
        persist: true,
        enableStartInputGuard: false,
        enableFirstRunRecovery: false,
        todayFn: () => '2026-12-22',
      });
      eng1.stats.onboardingCompleted = true;
      const beforeTotal = eng1.stats.totalPerfects;
      expect(beforeTotal).toBe(0);

      eng1.startRunInMode('endless');
      for (let i = 0; i < 3; i++) {
        eng1.update(0.18);
        aimAndLaunchPerfect(eng1);
        stepUntilLandedOrDead(eng1);
      }
      expect(eng1.stats.totalPerfects).toBe(3);

      const newlyLit = detectNewlyCompletedConstellations(beforeTotal, eng1.stats.totalPerfects);
      expect(newlyLit.map((c) => c.id)).toEqual(['lyra_spark']);

      // Crash to persist stats cleanly (Star Atlas adds ZERO bonus shards or XP)
      const curr = eng1.getCurrentRing();
      eng1.orb.angle = curr.direction === 1 ? 0 : Math.PI;
      eng1.handleTap();
      stepUntilLandedOrDead(eng1);
      const shardsAfterRun = eng1.stats.shards;
      const xpAfterRun = eng1.stats.xp;

      // 2. Reload fresh engine from persisted storage -> Lyra Spark stays completed without schema fields
      const eng2 = new OrbitSnapEngine({
        persist: true,
        todayFn: () => '2026-12-22',
      });
      expect(eng2.stats.totalPerfects).toBe(3);
      expect(eng2.stats.shards).toBe(shardsAfterRun);
      expect(eng2.stats.xp).toBe(xpAfterRun);
      const reloadedAtlas = getStarAtlasProgress(eng2.stats.totalPerfects);
      expect(reloadedAtlas.completedCount).toBe(1);
      expect(reloadedAtlas.latestCompleted?.id).toBe('lyra_spark');
      expect(reloadedAtlas.nextTarget?.def.id).toBe('drift_crown');
      expect(reloadedAtlas.remainingForNext).toBe(5);

      // 3. Old pre-1.9.6 legacy v1 save payload (contains only totalPerfects, zero Atlas keys) is honored immediately
      storeMap.clear();
      storeMap.set(
        'orbit_snap_stats_v1',
        JSON.stringify({
          bestScore: 44,
          bestStreak: 6,
          totalRuns: 28,
          totalPerfects: 52,
          shards: 30,
        })
      );
      const legacyStats = loadStats();
      expect(legacyStats.totalPerfects).toBe(52);
      const legacyAtlas = getStarAtlasProgress(legacyStats.totalPerfects);
      expect(legacyAtlas.completedCount).toBe(5); // 3, 8, 16, 30, 50
      expect(legacyAtlas.latestCompleted?.id).toBe('prism_serpent');
      expect(legacyAtlas.nextTarget?.def.id).toBe('astral_phoenix');
      expect(legacyAtlas.remainingForNext).toBe(28); // 80 - 52
    } finally {
      Object.defineProperty(globalThis, 'window', {
        configurable: true,
        value: prevWindow,
      });
    }
  });

  it('supports multi-unlocks in one run, prevents duplicate awards on revive/reopen, and renders crisp constellation SVG art', () => {
    // Crossing 3, 8, and 16 in a single marathon run returns all 3 in exact order
    const multi = detectNewlyCompletedConstellations(2, 17);
    expect(multi.map((c) => c.id)).toEqual(['lyra_spark', 'drift_crown', 'solar_kite']);

    const celebMulti = formatAtlasCelebration({
      newlyCompleted: multi,
      isMeaningfulNewBest: true,
      score: 60,
      previousBest: 40,
      mode: 'endless',
    });
    expect(celebMulti?.kind).toBe('constellation');
    expect(celebMulti?.title).toContain('3 CONSTELLATIONS LIT');
    expect(celebMulti?.title).toContain('LYRA SPARK');
    expect(celebMulti?.title).toContain('SOLAR KITE');

    // Re-checking after baseline advances (e.g. revive or modal reopen) yields ZERO duplicates
    expect(detectNewlyCompletedConstellations(17, 17)).toEqual([]);

    // Meaningful Personal Best celebration when no new constellation completed
    const celebBest = formatAtlasCelebration({
      newlyCompleted: [],
      isMeaningfulNewBest: true,
      score: 48,
      previousBest: 40,
      mode: 'endless',
    });
    expect(celebBest?.kind).toBe('best');
    expect(celebBest?.title).toBe('★ NEW PERSONAL BEST • +8 OVER RECORD');

    // Zero score or Challenge mode never triggers personal best celebration
    expect(
      formatAtlasCelebration({
        newlyCompleted: [],
        isMeaningfulNewBest: true,
        score: 0,
        previousBest: 0,
        mode: 'endless',
      })
    ).toBeNull();
    expect(
      formatAtlasCelebration({
        newlyCompleted: [],
        isMeaningfulNewBest: true,
        score: 48,
        previousBest: 40,
        mode: 'challenge',
      })
    ).toBeNull();

    // SVG output contains valid <svg, edges, and glowing star circles
    const atlas = getStarAtlasProgress(10);
    const svgCompleted = buildConstellationSvg(atlas.items[0], false);
    const svgActive = buildConstellationSvg(atlas.items[2], false);
    const svgCompact = buildConstellationSvg(atlas.items[1], true);
    expect(svgCompleted).toContain('<svg');
    expect(svgCompleted).toContain('stroke="#38f2ff"');
    expect(svgActive).toContain('<line');
    expect(svgCompact).toContain('atlas-svg compact');
  });

  it('allows long results XP and next-unlock header labels to wrap within the card', () => {
    const styles = fs.readFileSync(path.resolve(process.cwd(), 'src/styles.css'), 'utf8');
    const stripBlock = styles.match(/\.run-progress-strip\s*\{[^}]+\}/)?.[0] ?? '';
    const topBlock = styles.match(/\.run-progress-top\s*\{[^}]+\}/)?.[0] ?? '';
    const xpBlock = styles.match(/\.run-xp-badge\s*\{[^}]+\}/)?.[0] ?? '';
    const nextBlock = styles.match(/\.run-next-unlock\s*\{[^}]+\}/)?.[0] ?? '';

    expect(stripBlock).toContain('max-width: 100%');
    expect(stripBlock).toContain('min-width: 0');
    expect(topBlock).toContain('flex-wrap: wrap');
    expect(topBlock).toContain('width: 100%');
    expect(topBlock).toContain('min-width: 0');
    expect(xpBlock).not.toContain('white-space: nowrap');
    expect(xpBlock).toContain('overflow-wrap: anywhere');
    expect(nextBlock).not.toContain('white-space: nowrap');
    expect(nextBlock).toContain('overflow-wrap: anywhere');
  });
});
