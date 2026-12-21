import { describe, expect, it } from 'vitest';
import {
  BASE_NEUTRAL_PERKS,
  CHRONO_COOLDOWN_JUMPS,
  CHRONO_DURATION_JUMPS,
  CHRONO_ORBIT_SPEED_MULT,
  LAUNCH_SPEED,
  SHOP_AUDIO_THEMES,
  SHOP_TRAILS,
} from '../src/game/constants';
import { decodeChallengeToken, encodeChallengeToken } from '../src/game/challenge';
import { OrbitSnapEngine } from '../src/game/engine';
import {
  computePerfectLaunchAngle,
  getDifficultyForIndex,
  getOrbitPosition,
} from '../src/game/math';
import type { Ring } from '../src/game/types';

function createSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

function stepUntilLandedOrDead(engine: OrbitSnapEngine, maxSteps = 220): void {
  for (let i = 0; i < maxSteps; i++) {
    engine.update(1 / 60);
    if (engine.phase === 'gameover' || engine.orb.mode === 'orbit') return;
  }
}

/**
 * Launches from current ring toward next ring without mutating next ring's difficulty properties
 * (waits briefly if needed for moving ring to pass near its center so we inspect real unaltered rings!).
 */
function launchCleanlyAtEncounteredRing(
  engine: OrbitSnapEngine,
  angleOffsetRad = 0,
  clearBlockersForPath = false
): void {
  engine.update(0.04); // clear 25ms perfect hitstop
  for (let s = 0; s < 25 && engine.startGuardTimer > 0; s++) {
    engine.update(0.02);
  }
  const curr = engine.getCurrentRing();
  const next = engine.getNextRing()!;
  if (clearBlockersForPath) {
    next.blockers = [];
    engine.laserGates = [];
    engine.gravityWells = [];
  }
  // Aim directly at next ring's current live position (or baseX if aiming through aligned Chrono Crystal)
  const aimX = next.driftAmp > 0 && angleOffsetRad === 0 ? next.baseX : next.x;
  const aimY = next.driftAmp > 0 && angleOffsetRad === 0 ? next.baseY : next.y;
  if (next.driftAmp > 0 && angleOffsetRad === 0) {
    // Wait until oscillating ring crosses near its center baseX (natural skilled timing!)
    for (let w = 0; w < 240; w++) {
      if (Math.abs(next.x - next.baseX) <= 6) break;
      engine.update(1 / 60);
    }
  }
  const ideal = computePerfectLaunchAngle(
    curr.x,
    curr.y,
    curr.radius,
    curr.direction,
    aimX,
    aimY
  )!;
  engine.orb.angle = ideal + angleOffsetRad;
  const pos = getOrbitPosition(curr.x, curr.y, curr.radius, engine.orb.angle);
  engine.orb.x = pos.x;
  engine.orb.y = pos.y;
  engine.handleTap();
}

describe('Endless Balance Test Build — Jump-Based Staggered Curve & Guaranteed J8–12 Chrono Opportunity', () => {
  it('enforces actual encountered rings across 70 seeded Endless runs (0–3 gentle, 4–7 speed, 8–12 drift, 13–18 blockers, 19+ combined) despite lookahead and Perfect/Fever bonuses', () => {
    const RUNS = 70;
    const TARGET_JUMPS = 26;

    let maxScoreAtJump7 = 0;
    let driftSeenIn8to12Runs = 0;
    let blockerSeenIn13to18Runs = 0;
    let specialSeenIn19Plus = 0;
    let laserSeenIn19Plus = 0;

    let speedSum0to3 = 0;
    let speedCount0to3 = 0;
    let speedSum4to7 = 0;
    let speedCount4to7 = 0;
    let speedSum8to12 = 0;
    let speedCount8to12 = 0;
    let speedSum13to18 = 0;
    let speedCount13to18 = 0;
    let speedSum19to26 = 0;
    let speedCount19to26 = 0;

    for (let s = 0; s < RUNS; s++) {
      const engine = new OrbitSnapEngine({
        rng: createSeededRng(70_000 + s),
        pickupRng: createSeededRng(80_000 + s),
        persist: false,
        requireExplicitPlayStart: true,
      });
      engine.stats.onboardingCompleted = true;
      engine.stats.firstRunRecoveryUsed = true;
      engine.startSelectedMode();

      let runSawDrift8to12 = false;
      let runSawBlocker13to18 = false;

      // Inspect Ring 0
      const ring0 = engine.getCurrentRing();
      expect(ring0.driftAmp).toBe(0);
      expect(ring0.blockers.length).toBe(0);
      expect(ring0.angularSpeed).toBeLessThanOrEqual(1.85);

      for (let j = 1; j <= TARGET_JUMPS && engine.phase === 'playing'; j++) {
        const next: Ring | null = engine.getNextRing();
        if (!next) break;
        const idx = next.index;

        // Audit the ACTUAL UNALTERED encountered ring BEFORE launching at it!
        if (idx <= 3) {
          expect(next.driftAmp).toBe(0);
          expect(next.driftAmpY).toBe(0);
          expect(next.blockers.length).toBe(0);
          expect(next.kind).toBe('normal');
          expect(next.angularSpeed).toBeGreaterThanOrEqual(1.75);
          expect(next.angularSpeed).toBeLessThanOrEqual(1.92);
          speedSum0to3 += next.angularSpeed;
          speedCount0to3 += 1;
        } else if (idx <= 7) {
          // Even with Perfect/Fever score bonuses pushing score >= 15..30, jumps 4–7 stay static & blocker-free!
          expect(next.driftAmp).toBe(0);
          expect(next.driftAmpY).toBe(0);
          expect(next.blockers.length).toBe(0);
          expect(next.kind).toBe('normal');
          expect(next.angularSpeed).toBeGreaterThanOrEqual(1.93);
          expect(next.angularSpeed).toBeLessThanOrEqual(2.2);
          expect(engine.laserGates.length).toBe(0);
          expect(engine.gravityWells.length).toBe(0);
          speedSum4to7 += next.angularSpeed;
          speedCount4to7 += 1;
        } else if (idx <= 12) {
          // Stage 2 (8–12): horizontal drift introduced, zero blockers, zero special/lasers
          expect(next.driftAmpY).toBe(0);
          expect(next.driftAmp).toBeLessThanOrEqual(28.5);
          expect(next.blockers.length).toBe(0);
          expect(next.kind).toBe('normal');
          expect(next.angularSpeed).toBeGreaterThanOrEqual(2.17);
          expect(next.angularSpeed).toBeLessThanOrEqual(2.28);
          expect(engine.laserGates.length).toBe(0);
          expect(engine.gravityWells.length).toBe(0);
          if (next.driftAmp > 0) runSawDrift8to12 = true;
          speedSum8to12 += next.angularSpeed;
          speedCount8to12 += 1;
        } else if (idx <= 18) {
          // Stage 3 (13–18): max 1 blocker, staggered against drift (static on 13–15, mild <= 16 on 16–18)
          expect(next.driftAmpY).toBe(0);
          expect(next.blockers.length).toBeLessThanOrEqual(1);
          expect(next.kind).toBe('normal');
          if (next.blockers.length > 0) {
            runSawBlocker13to18 = true;
            if (idx <= 15) expect(next.driftAmp).toBe(0);
            else expect(next.driftAmp).toBeLessThanOrEqual(16.5);
          }
          expect(engine.laserGates.length).toBe(0);
          expect(engine.gravityWells.length).toBe(0);
          speedSum13to18 += next.angularSpeed;
          speedCount13to18 += 1;
        } else {
          // Stage 4+ (19+): progressive combination
          if (next.kind !== 'normal') specialSeenIn19Plus += 1;
          if (engine.laserGates.length > 0) laserSeenIn19Plus += 1;
          if (next.kind === 'normal') {
            expect(next.angularSpeed).toBeLessThanOrEqual(3.1);
            speedSum19to26 += next.angularSpeed;
            speedCount19to26 += 1;
          }
        }

        // Launch cleanly (clearing blockers only AFTER inspecting the actual ring so simulation reaches jump 26)
        launchCleanlyAtEncounteredRing(engine, 0, idx >= 13);
        stepUntilLandedOrDead(engine);

        if (idx === 7 && engine.score > maxScoreAtJump7) {
          maxScoreAtJump7 = engine.score;
        }
      }

      if (runSawDrift8to12) driftSeenIn8to12Runs += 1;
      if (runSawBlocker13to18) blockerSeenIn13to18Runs += 1;
    }

    // Verify score bonuses DID push score well past 10/20 during jumps 4–7 without breaking the jump curve!
    expect(maxScoreAtJump7).toBeGreaterThanOrEqual(20);
    // Every single run experienced drift in 8–12 and blockers in 13–18
    expect(driftSeenIn8to12Runs).toBe(RUNS);
    expect(blockerSeenIn13to18Runs).toBe(RUNS);
    // Stage 4+ (19+) progressively introduced special rings & laser gates
    expect(specialSeenIn19Plus).toBeGreaterThan(0);
    expect(laserSeenIn19Plus).toBeGreaterThan(0);

    // Strictly monotonic average spin speed progression across stages
    const avg0to3 = speedSum0to3 / speedCount0to3;
    const avg4to7 = speedSum4to7 / speedCount4to7;
    const avg8to12 = speedSum8to12 / speedCount8to12;
    const avg13to18 = speedSum13to18 / speedCount13to18;
    const avg19to26 = speedSum19to26 / speedCount19to26;
    expect(avg0to3).toBeLessThan(avg4to7);
    expect(avg4to7).toBeLessThan(avg8to12);
    expect(avg8to12).toBeLessThan(avg13to18);
    expect(avg13to18).toBeLessThan(avg19to26);

    console.info(
      `[ENDLESS CURVE AUDIT — ${RUNS} seeded runs] avgSpeed: J0-3=${avg0to3.toFixed(2)}, J4-7=${avg4to7.toFixed(2)}, J8-12=${avg8to12.toFixed(2)}, J13-18=${avg13to18.toFixed(2)}, J19+=${avg19to26.toFixed(2)} | maxScoreAtJ7=${maxScoreAtJump7} | driftIn8-12=${driftSeenIn8to12Runs}/${RUNS} | blockerIn13-18=${blockerSeenIn13to18Runs}/${RUNS}`
    );
  });

  it('guarantees first visible reachable Chrono Crystal opportunity on jumps 8–12 across 70 seeded runs, never auto-awards on miss, applies 30% slowdown on pickup, and rolls random with cooldown thereafter', () => {
    const RUNS = 70;
    const VIEW_TOP_OFFSET = 508;
    const VIEW_BOTTOM_OFFSET = 239;

    let firstOpportunityIn8to12 = 0;
    let firstVisibleBeforeLaunch = 0;
    let firstCollectedOnCleanAim = 0;
    let subsequentRandomSpawns = 0;
    const guaranteedSlotHistogram: Record<number, number> = { 8: 0, 9: 0, 10: 0, 11: 0, 12: 0 };

    for (let s = 0; s < RUNS; s++) {
      const engine = new OrbitSnapEngine({
        rng: createSeededRng(90_000 + s),
        pickupRng: createSeededRng(95_000 + s),
        persist: false,
        requireExplicitPlayStart: true,
      });
      engine.stats.onboardingCompleted = true;
      engine.stats.firstRunRecoveryUsed = true;
      engine.startSelectedMode();

      const slot = engine.guaranteedChronoRingIndex;
      expect(slot).toBeGreaterThanOrEqual(8);
      expect(slot).toBeLessThanOrEqual(12);
      guaranteedSlotHistogram[slot] = (guaranteedSlotHistogram[slot] ?? 0) + 1;

      const spawnRings: number[] = [];
      engine.onEvent((ev) => {
        if (ev.type === 'chronoSpawn' && typeof ev.ringIndex === 'number') {
          spawnRings.push(ev.ringIndex);
        }
      });

      // Play through jump 24
      for (let j = 1; j <= 24 && engine.phase === 'playing'; j++) {
        const next = engine.getNextRing();
        if (!next) break;

        if (next.index < slot) {
          // No Chrono Crystal before the guaranteed 8–12 slot!
          const earlyCrystal = engine.chronoCrystals.find((c) => c.ringIndex === next.index);
          expect(earlyCrystal).toBeUndefined();
        }

        if (next.index === slot) {
          firstOpportunityIn8to12 += 1;
          const crystal = engine.chronoCrystals.find(
            (c) => !c.collected && c.ringIndex === slot
          );
          expect(crystal).toBeDefined();
          if (crystal) {
            // Confirm visibly inside standard 375x667 phone viewport BEFORE launch
            const isVisible =
              crystal.y >= engine.cameraY - VIEW_TOP_OFFSET &&
              crystal.y <= engine.cameraY + VIEW_BOTTOM_OFFSET;
            if (isVisible) firstVisibleBeforeLaunch += 1;
          }
        }

        const beforeCollected = engine.chronoCollectedCount;
        launchCleanlyAtEncounteredRing(engine, 0, next.index >= 13);
        stepUntilLandedOrDead(engine);

        if (next.index === slot && engine.chronoCollectedCount > beforeCollected) {
          firstCollectedOnCleanAim += 1;
          expect(engine.chronoJumpsRemaining).toBe(CHRONO_DURATION_JUMPS);
        }
      }

      // First spawn MUST be the guaranteed 8–12 slot; all later spawns MUST respect 5-jump cooldown
      expect(spawnRings[0]).toBe(slot);
      for (let k = 1; k < spawnRings.length; k++) {
        expect(spawnRings[k] - spawnRings[k - 1]).toBeGreaterThanOrEqual(CHRONO_COOLDOWN_JUMPS);
        subsequentRandomSpawns += 1;
      }
    }

    // 100% guaranteed first visible reachable opportunity on jumps 8–12!
    expect(firstOpportunityIn8to12).toBe(RUNS);
    expect(firstVisibleBeforeLaunch).toBe(RUNS);
    expect(firstCollectedOnCleanAim).toBe(RUNS);
    // Random subsequent spawns occur naturally after cooldown
    expect(subsequentRandomSpawns).toBeGreaterThan(0);

    // Verify NO automatic award: aiming past the crystal (off-axis snap) lands without collecting it!
    const noAutoEngine = new OrbitSnapEngine({
      rng: createSeededRng(99_001),
      pickupRng: createSeededRng(99_002),
      persist: false,
      requireExplicitPlayStart: true,
    });
    noAutoEngine.stats.onboardingCompleted = true;
    noAutoEngine.stats.firstRunRecoveryUsed = true;
    noAutoEngine.startSelectedMode();
    const targetSlot = noAutoEngine.guaranteedChronoRingIndex;
    for (let j = 1; j < targetSlot; j++) {
      launchCleanlyAtEncounteredRing(noAutoEngine, 0, false);
      stepUntilLandedOrDead(noAutoEngine);
    }
    const crystal = noAutoEngine.chronoCrystals.find(
      (c) => !c.collected && c.ringIndex === targetSlot
    )!;
    expect(crystal).toBeDefined();
    // Deliberately shift launch angle so orb clips the outer capture edge of next ring, bypassing the crystal
    launchCleanlyAtEncounteredRing(noAutoEngine, 0.24, false);
    stepUntilLandedOrDead(noAutoEngine);
    expect(noAutoEngine.chronoCollectedCount).toBe(0);
    expect(noAutoEngine.chronoJumpsRemaining).toBe(0);

    // Verify exact 30% orbital slowdown & preserved LAUNCH_SPEED on collecting guaranteed J8–12 crystal
    const slowEngine = new OrbitSnapEngine({
      rng: createSeededRng(99_001),
      pickupRng: createSeededRng(99_002),
      persist: false,
      requireExplicitPlayStart: true,
    });
    slowEngine.stats.onboardingCompleted = true;
    slowEngine.stats.firstRunRecoveryUsed = true;
    slowEngine.startSelectedMode();
    for (let j = 1; j <= slowEngine.guaranteedChronoRingIndex; j++) {
      launchCleanlyAtEncounteredRing(slowEngine, 0, false);
      expect(Math.hypot(slowEngine.orb.vx, slowEngine.orb.vy)).toBeCloseTo(LAUNCH_SPEED, 1);
      stepUntilLandedOrDead(slowEngine);
    }
    expect(slowEngine.chronoCollectedCount).toBe(1);
    expect(slowEngine.chronoJumpsRemaining).toBe(CHRONO_DURATION_JUMPS);
    slowEngine.update(0.04); // clear perfect hitstop
    const r = slowEngine.getCurrentRing();
    const angBefore = slowEngine.orb.angle;
    slowEngine.update(0.02);
    expect(Math.abs(slowEngine.orb.angle - angBefore)).toBeCloseTo(
      r.angularSpeed * CHRONO_ORBIT_SPEED_MULT * 0.02,
      4
    );

    console.info(
      `[CHRONO J8-12 GUARANTEE — ${RUNS} seeded runs] opportunity=${firstOpportunityIn8to12}/${RUNS}, visible=${firstVisibleBeforeLaunch}/${RUNS}, reachableCollected=${firstCollectedOnCleanAim}/${RUNS}, postCooldownRandomSpawns=${subsequentRandomSpawns}, slots=${JSON.stringify(guaranteedSlotHistogram)}`
    );
  });

  it('preserves Daily, Friend Challenge, ghost compatibility, economy, and PLAY-only guard untouched', () => {
    // 1. Daily uses legacy score-based difficulty & spawns 0 Chrono Crystals
    const dailyA = new OrbitSnapEngine({ persist: false, todayFn: () => '2026-12-21' });
    const dailyB = new OrbitSnapEngine({ persist: false, todayFn: () => '2026-12-21' });
    dailyA.setMode('daily');
    dailyB.setMode('daily');
    dailyA.startSelectedMode();
    dailyB.startSelectedMode();

    expect(dailyA.guaranteedChronoRingIndex).toBe(-1);
    expect(dailyA.getCurrentRing().angularSpeed).toBeCloseTo(getDifficultyForIndex(0, 0).angularSpeed, 5);
    expect(dailyA.rings.map((r) => r.baseY)).toEqual(dailyB.rings.map((r) => r.baseY));
    expect(dailyA.getActivePerks()).toEqual(BASE_NEUTRAL_PERKS);

    for (let j = 1; j <= 12; j++) {
      launchCleanlyAtEncounteredRing(dailyA, 0, true);
      stepUntilLandedOrDead(dailyA);
    }
    expect(dailyA.chronoCrystals.length).toBe(0);
    expect(dailyA.chronoCollectedCount).toBe(0);

    // 2. Friend Challenge preserves exact seeded course, ghost compatibility, zero Chrono, and PLAY-only wait
    const token = encodeChallengeToken({
      seed: 'compat-seed-121',
      challengerName: 'Basil',
      score: 12,
      timeline: [
        { ringIndex: 0, x: 0, y: 0, t: 0 },
        { ringIndex: 1, x: 32, y: -204, t: 0.9 },
      ],
    });
    const decoded = decodeChallengeToken(token);
    expect(decoded.ok).toBe(true);
    if (decoded.ok) {
      const ch = new OrbitSnapEngine({ persist: false, requireExplicitPlayStart: true });
      ch.startChallenge(decoded.data, 'title');
      expect(ch.phase).toBe('title');
      ch.handleTap(); // PLAY-only guard blocks stray tap!
      expect(ch.phase).toBe('title');
      ch.startSelectedMode();
      expect(ch.phase).toBe('playing');
      expect(ch.guaranteedChronoRingIndex).toBe(-1);
      expect(ch.getCurrentRing().angularSpeed).toBeCloseTo(getDifficultyForIndex(0, 0).angularSpeed, 5);
    }

    // 3. Shop economy prices remain frozen
    expect(SHOP_TRAILS.map((t) => t.cost)).toEqual([0, 8, 12, 18]);
    expect(SHOP_AUDIO_THEMES.map((t) => t.cost)).toEqual([0, 10, 15]);
  });
});
