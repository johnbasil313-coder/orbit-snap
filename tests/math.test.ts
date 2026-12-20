import { describe, expect, it } from 'vitest';
import {
  closestPointOnSegment,
  computePerfectLaunchAngle,
  generateNextRing,
  getDifficultyForIndex,
  getLaserGateState,
  getOrbitPosition,
  getTangentVector,
  rayToPointDistance,
  segmentToHorizontalSegmentDistance,
} from '../src/game/math';
import type { LaserGate, Ring } from '../src/game/types';

function createSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

describe('Orbit Snap geometry & math', () => {
  it('computes unit tangent perpendicular to radius for both spin directions', () => {
    const angles = [0, Math.PI / 4, Math.PI / 2, Math.PI, -Math.PI / 3];
    for (const dir of [1, -1] as const) {
      for (const a of angles) {
        const t = getTangentVector(a, dir);
        const len = Math.hypot(t.x, t.y);
        expect(len).toBeCloseTo(1, 6);
        // Perpendicularity: radial dot tangent === 0
        const dot = Math.cos(a) * t.x + Math.sin(a) * t.y;
        expect(dot).toBeCloseTo(0, 6);
      }
    }
  });

  it('computes exact dead-center perfect launch angle for both spin directions', () => {
    const targets = [
      { x: 0, y: -210 },
      { x: 85, y: -195 },
      { x: -95, y: -220 },
    ];
    for (const dir of [1, -1] as const) {
      for (const target of targets) {
        const radius = 50;
        const angle = computePerfectLaunchAngle(0, 0, radius, dir, target.x, target.y);
        expect(angle).not.toBeNull();
        const origin = getOrbitPosition(0, 0, radius, angle!);
        const tangent = getTangentVector(angle!, dir);
        const ray = rayToPointDistance(
          origin.x,
          origin.y,
          tangent.x,
          tangent.y,
          target.x,
          target.y
        );
        expect(ray.forwardDist).toBeGreaterThan(0);
        expect(ray.dist).toBeCloseTo(0, 5);
      }
    }
  });

  it('returns null when target is inside the orbit radius', () => {
    expect(computePerfectLaunchAngle(0, 0, 50, 1, 10, 10)).toBeNull();
  });

  it('finds exact closest point on segment for swept collision checks', () => {
    const res = closestPointOnSegment(0, 0, 100, 0, 40, 12);
    expect(res.x).toBeCloseTo(40, 5);
    expect(res.y).toBeCloseTo(0, 5);
    expect(res.dist).toBeCloseTo(12, 5);
    expect(res.t).toBeCloseTo(0.4, 5);

    const clamped = closestPointOnSegment(0, 0, 100, 0, 150, 0);
    expect(clamped.x).toBeCloseTo(100, 5);
    expect(clamped.t).toBeCloseTo(1, 5);
  });

  it('generates 100 consecutive rings across escalating score tiers that are all guaranteed solvable', () => {
    const rng = createSeededRng(42);
    const startDiff = getDifficultyForIndex(0, 0);
    let prev: Ring = {
      id: 1,
      index: 0,
      kind: 'normal',
      baseX: 0,
      baseY: 0,
      x: 0,
      y: 0,
      baseRadius: startDiff.radius,
      radius: startDiff.radius,
      captureRadius: startDiff.radius * 1.24,
      perfectRadius: startDiff.radius * 0.42,
      direction: 1,
      angularSpeed: startDiff.angularSpeed,
      driftAmp: 0,
      driftAmpY: 0,
      driftSpeed: 0,
      driftPhase: 0,
      pulseAmp: 0,
      pulseSpeed: 0,
      pulsePhase: 0,
      flipInterval: 0,
      flipTimer: 0,
      flipWarned: false,
      decayTotal: Number.POSITIVE_INFINITY,
      decayRemaining: Number.POSITIVE_INFINITY,
      blockers: [],
      captured: true,
      pulse: 0,
    };

    for (let i = 2; i <= 101; i++) {
      const simulatedScore = Math.floor((i - 2) * 0.8);
      const { ring } = generateNextRing(prev, i, rng, simulatedScore);
      expect(ring.baseY).toBeLessThan(prev.baseY);

      // Even at extreme horizontal & vertical drift + max pulse, center distance stays solvable
      const corners = [
        { x: ring.baseX - ring.driftAmp, y: ring.baseY + ring.driftAmpY },
        { x: ring.baseX + ring.driftAmp, y: ring.baseY + ring.driftAmpY },
        { x: ring.baseX - ring.driftAmp, y: ring.baseY - ring.driftAmpY },
        { x: ring.baseX + ring.driftAmp, y: ring.baseY - ring.driftAmpY },
      ];
      for (const c of corners) {
        expect(
          computePerfectLaunchAngle(prev.baseX, prev.baseY, prev.baseRadius, prev.direction, c.x, c.y)
        ).not.toBeNull();
      }

      prev = ring;
    }
  });

  it('escalates difficulty noticeably every 10 points (moving orbits at 10, elliptical at 20, pulsing at 30, overdrive 40+)', () => {
    const t0 = getDifficultyForIndex(5, 5);
    const t1 = getDifficultyForIndex(5, 10);
    const t2 = getDifficultyForIndex(6, 20);
    const t3 = getDifficultyForIndex(6, 30);
    const t4 = getDifficultyForIndex(6, 40);
    const t5 = getDifficultyForIndex(6, 50);

    // Tier 0 (0-9): static
    expect(t0.driftAmp).toBe(0);
    expect(t0.pulseAmp).toBe(0);

    // Tier 1 (10-19): moving orbits begin!
    expect(t1.driftAmp).toBeGreaterThan(40);
    expect(t1.driftSpeed).toBeGreaterThan(1.3);
    expect(t1.angularSpeed).toBeGreaterThan(t0.angularSpeed);
    expect(t1.decayTotal).toBeLessThan(t0.decayTotal);

    // Tier 2 (20-29): elliptical drift + faster spin + blockers
    expect(t2.driftAmp).toBeGreaterThan(t1.driftAmp);
    expect(t2.driftAmpY).toBeGreaterThan(0);
    expect(t2.angularSpeed).toBeGreaterThan(t1.angularSpeed);
    expect(t2.blockerCount).toBeGreaterThanOrEqual(1);

    // Round 4 (30-39): Laser Gates + pulsing orbits
    expect(t3.pulseAmp).toBeGreaterThan(0);
    expect(t3.laserGateChance).toBeGreaterThan(0);
    expect(t3.angularSpeed).toBeGreaterThan(t2.angularSpeed);

    // Round 5 (40-49): Gravity Wells + continuous scaling
    expect(t4.gravityWellChance).toBeGreaterThan(0);
    expect(t4.angularSpeed).toBeGreaterThan(t3.angularSpeed);
    expect(t5.angularSpeed).toBeGreaterThan(t4.angularSpeed);
    expect(t5.decayTotal).toBeLessThan(t4.decayTotal);
  });

  it('computes exact laser gate state transitions and segment-to-beam distance', () => {
    const gate: LaserGate = {
      id: 1,
      x: 0,
      y: -100,
      halfWidth: 50,
      cyclePeriod: 2.0,
      phase: 0.2,
      activeFraction: 0.35,
      warnFraction: 0.15,
      alive: true,
    };
    expect(getLaserGateState(gate)).toBe('open');
    gate.phase = 1.1;
    expect(getLaserGateState(gate)).toBe('warn');
    gate.phase = 1.6;
    expect(getLaserGateState(gate)).toBe('active');

    // Vertical flight crossing straight through horizontal beam at y = -100
    expect(segmentToHorizontalSegmentDistance(10, -50, 10, -150, -50, 50, -100)).toBeCloseTo(0, 5);
    // Flight passing 20px to the right of beam endpoint (x = 50)
    expect(segmentToHorizontalSegmentDistance(70, -50, 70, -150, -50, 50, -100)).toBeCloseTo(20, 5);
  });
});
