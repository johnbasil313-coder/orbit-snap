import {
  BASE_CAPTURE_MULTIPLIER,
  MAX_RING_X,
  PERFECT_RATIO,
  getTierForScore,
} from './constants';
import type {
  ChronoCrystal,
  EnergyShard,
  GravityWell,
  LaserGate,
  LaunchTimingFeedback,
  Ring,
  RingKind,
  SatelliteBlocker,
  Vec2,
} from './types';

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function dist(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(bx - ax, by - ay);
}

/** Wraps an angle in radians cleanly into (-π, π]. */
export function normalizeAngle(angle: number): number {
  let a = (angle + Math.PI) % (Math.PI * 2);
  if (a <= 0) a += Math.PI * 2;
  return a - Math.PI;
}

/**
 * Evaluates signed launch timing relative to the optimal tangent launch angle
 * along the orb's orbital travel direction.
 * - signedErrorRad < 0 => orb has not yet reached the ideal angle (TOO EARLY)
 * - signedErrorRad > 0 => orb has already passed the ideal angle (TOO LATE)
 */
export function evaluateLaunchTiming(
  fromX: number,
  fromY: number,
  fromRadius: number,
  direction: 1 | -1,
  orbAngle: number,
  toX: number,
  toY: number,
  effectiveCaptureRadius: number
): {
  timing: LaunchTimingFeedback;
  perfectAngle: number | null;
  windowHalfAngle: number;
  signedErrorRad: number | null;
  almostMiss: boolean;
} {
  const perfectAngle = computePerfectLaunchAngle(fromX, fromY, fromRadius, direction, toX, toY);
  const centerDist = Math.hypot(toX - fromX, toY - fromY);
  const windowHalfAngle =
    centerDist > 1e-3
      ? Math.asin(clamp(effectiveCaptureRadius / centerDist, 0.05, 0.92))
      : 0.28;

  if (perfectAngle === null) {
    return {
      timing: 'off_axis',
      perfectAngle: null,
      windowHalfAngle,
      signedErrorRad: null,
      almostMiss: false,
    };
  }

  const origin = getOrbitPosition(fromX, fromY, fromRadius, orbAngle);
  const tangent = getTangentVector(orbAngle, direction);
  const ray = rayToPointDistance(origin.x, origin.y, tangent.x, tangent.y, toX, toY);

  const signedErrorRad = normalizeAngle(orbAngle - perfectAngle) * direction;

  if (ray.forwardDist > 0 && ray.dist <= effectiveCaptureRadius) {
    return { timing: 'on_target', perfectAngle, windowHalfAngle, signedErrorRad, almostMiss: false };
  }

  const almostMiss = ray.forwardDist > 0 && ray.dist <= effectiveCaptureRadius * 1.28;

  // Within ±112° of the optimal launch angle, classify clearly as TOO EARLY or TOO LATE
  if (Math.abs(signedErrorRad) <= Math.PI * 0.62) {
    return {
      timing: signedErrorRad < 0 ? 'too_early' : 'too_late',
      perfectAngle,
      windowHalfAngle,
      signedErrorRad,
      almostMiss,
    };
  }

  return { timing: 'off_axis', perfectAngle, windowHalfAngle, signedErrorRad, almostMiss: false };
}

/**
 * Computes the unit tangent vector for an orb on a ring at `angle`
 * moving with `direction` (+1 = clockwise in canvas screen coordinates).
 */
export function getTangentVector(angle: number, direction: 1 | -1): Vec2 {
  return {
    x: -Math.sin(angle) * direction,
    y: Math.cos(angle) * direction,
  };
}

/**
 * Computes the world position of an orb orbiting a ring at `angle`.
 */
export function getOrbitPosition(
  centerX: number,
  centerY: number,
  radius: number,
  angle: number
): Vec2 {
  return {
    x: centerX + Math.cos(angle) * radius,
    y: centerY + Math.sin(angle) * radius,
  };
}

/**
 * Computes the exact orbit angle on `fromRing` from which a tangent launch
 * passes directly through `toPos` (dead center of the target ring).
 * Returns null only if `toPos` lies inside or on `fromRing.radius`.
 */
export function computePerfectLaunchAngle(
  fromX: number,
  fromY: number,
  fromRadius: number,
  direction: 1 | -1,
  toX: number,
  toY: number
): number | null {
  const dx = toX - fromX;
  const dy = toY - fromY;
  const distance = Math.hypot(dx, dy);
  if (distance <= fromRadius + 1e-4) {
    return null;
  }
  const alpha = Math.atan2(dy, dx);
  const offset = Math.acos(clamp(fromRadius / distance, -1, 1));
  return direction === 1 ? alpha - offset : alpha + offset;
}

/**
 * Shortest distance from point P to line segment AB, plus the parameter t in [0, 1]
 * and closest point coordinates. Used for swept collision detection (zero tunneling).
 */
export function closestPointOnSegment(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  px: number,
  py: number
): { x: number; y: number; dist: number; t: number } {
  const abx = bx - ax;
  const aby = by - ay;
  const abLenSq = abx * abx + aby * aby;
  if (abLenSq <= 1e-9) {
    return { x: ax, y: ay, dist: Math.hypot(px - ax, py - ay), t: 0 };
  }
  const t = clamp(((px - ax) * abx + (py - ay) * aby) / abLenSq, 0, 1);
  const cx = ax + abx * t;
  const cy = ay + aby * t;
  return { x: cx, y: cy, dist: Math.hypot(px - cx, py - cy), t };
}

/**
 * Exact shortest distance between flight segment AB and horizontal laser beam [(x1, ly), (x2, ly)].
 */
export function segmentToHorizontalSegmentDistance(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  x1: number,
  x2: number,
  ly: number
): number {
  const minX = Math.min(x1, x2);
  const maxX = Math.max(x1, x2);

  // Check exact intersection when segment crosses y = ly
  if ((ay - ly) * (by - ly) <= 0 && Math.abs(by - ay) > 1e-9) {
    const t = (ly - ay) / (by - ay);
    const ix = ax + (bx - ax) * t;
    if (ix >= minX && ix <= maxX) {
      return 0;
    }
  }

  const d1 = closestPointOnSegment(ax, ay, bx, by, minX, ly).dist;
  const d2 = closestPointOnSegment(ax, ay, bx, by, maxX, ly).dist;
  const d3 = closestPointOnSegment(minX, ly, maxX, ly, ax, ay).dist;
  const d4 = closestPointOnSegment(minX, ly, maxX, ly, bx, by).dist;
  return Math.min(d1, d2, d3, d4);
}

/**
 * Minimum distance from a ray starting at `origin` in unit direction `dir`
 * to a target point `target` (forward only, s >= 0).
 */
export function rayToPointDistance(
  originX: number,
  originY: number,
  dirX: number,
  dirY: number,
  targetX: number,
  targetY: number
): { dist: number; forwardDist: number } {
  const vx = targetX - originX;
  const vy = targetY - originY;
  const forwardDist = vx * dirX + vy * dirY;
  if (forwardDist <= 0) {
    return { dist: Math.hypot(vx, vy), forwardDist };
  }
  const closestX = originX + dirX * forwardDist;
  const closestY = originY + dirY * forwardDist;
  return {
    dist: Math.hypot(targetX - closestX, targetY - closestY),
    forwardDist,
  };
}

export function getSatellitePosition(ring: Ring, blocker: SatelliteBlocker): Vec2 {
  const r = ring.radius + blocker.orbitOffset;
  return {
    x: ring.x + Math.cos(blocker.angle) * r,
    y: ring.y + Math.sin(blocker.angle) * r,
  };
}

export function getLaserGateState(gate: LaserGate): 'open' | 'warn' | 'active' {
  const wrapped = ((gate.phase % gate.cyclePeriod) + gate.cyclePeriod) % gate.cyclePeriod;
  const norm = wrapped / gate.cyclePeriod;
  const openEnd = Math.max(0.1, 1 - gate.warnFraction - gate.activeFraction);
  if (norm < openEnd) return 'open';
  if (norm < openEnd + gate.warnFraction) return 'warn';
  return 'active';
}

/**
 * Difficulty curve parameters scaled every 10 points (Round / Tier progression).
 */
export interface DifficultyParams {
  tier: number;
  radius: number;
  angularSpeed: number;
  verticalGap: number;
  driftAmp: number;
  driftAmpY: number;
  driftSpeed: number;
  pulseAmp: number;
  pulseSpeed: number;
  decayTotal: number;
  blockerCount: number;
  blockerSpeed: number;
  specialRingChance: number;
  laserGateChance: number;
  gravityWellChance: number;
  shardChance: number;
}

export function getDifficultyForIndex(index: number, score = 0): DifficultyParams {
  if (index <= 0) {
    return {
      tier: 0,
      radius: 56,
      angularSpeed: 2.35,
      verticalGap: 205,
      driftAmp: 0,
      driftAmpY: 0,
      driftSpeed: 0,
      pulseAmp: 0,
      pulseSpeed: 0,
      decayTotal: Number.POSITIVE_INFINITY,
      blockerCount: 0,
      blockerSpeed: 0,
      specialRingChance: 0,
      laserGateChance: 0,
      gravityWellChance: 0,
      shardChance: 0,
    };
  }

  const tier = getTierForScore(score);
  const withinTier = clamp((score % 10) / 9, 0, 1);
  const shardChance = index >= 2 ? 0.46 : 0;

  // Round 1 (0-9 pts): Static Orbits & clean onboarding
  if (tier === 0) {
    const earlyT = clamp((index - 1) / 7, 0, 1);
    const p = Math.max(withinTier, earlyT * 0.7);
    return {
      tier,
      radius: lerp(54, 49, p),
      angularSpeed: lerp(2.42, 2.78, p),
      verticalGap: lerp(204, 214, p),
      driftAmp: 0,
      driftAmpY: 0,
      driftSpeed: 0,
      pulseAmp: 0,
      pulseSpeed: 0,
      decayTotal: lerp(6.8, 5.6, p),
      blockerCount: 0,
      blockerSpeed: 0,
      specialRingChance: 0,
      laserGateChance: 0,
      gravityWellChance: 0,
      shardChance,
    };
  }

  // Round 2 (10-19 pts): Moving Orbits + Crimson Blockers + Near-Miss Graze
  if (tier === 1) {
    return {
      tier,
      radius: lerp(48, 44, withinTier),
      angularSpeed: lerp(2.96, 3.3, withinTier),
      verticalGap: lerp(216, 224, withinTier),
      driftAmp: lerp(50, 68, withinTier),
      driftAmpY: 0,
      driftSpeed: lerp(1.5, 1.9, withinTier),
      pulseAmp: 0,
      pulseSpeed: 0,
      decayTotal: lerp(5.1, 4.45, withinTier),
      blockerCount: index % 2 === 1 ? 1 : 0,
      blockerSpeed: lerp(1.45, 1.75, withinTier),
      specialRingChance: 0,
      laserGateChance: 0,
      gravityWellChance: 0,
      shardChance,
    };
  }

  // Round 3 (20-29 pts): Special Rings (Turbo, Glitch Flip, Warp Portal) + Elliptical Drift
  if (tier === 2) {
    return {
      tier,
      radius: lerp(44, 41, withinTier),
      angularSpeed: lerp(3.38, 3.75, withinTier),
      verticalGap: lerp(226, 234, withinTier),
      driftAmp: lerp(62, 82, withinTier),
      driftAmpY: index % 2 === 0 ? lerp(15, 23, withinTier) : 10,
      driftSpeed: lerp(1.88, 2.28, withinTier),
      pulseAmp: 0,
      pulseSpeed: 0,
      decayTotal: lerp(4.25, 3.7, withinTier),
      blockerCount: index % 3 === 0 ? 2 : 1,
      blockerSpeed: lerp(1.8, 2.15, withinTier),
      specialRingChance: 0.68,
      laserGateChance: 0,
      gravityWellChance: 0,
      shardChance,
    };
  }

  // Round 4 (30-39 pts): Pulsing Laser Gates + Breathing Orbits + Special Rings
  if (tier === 3) {
    return {
      tier,
      radius: lerp(41, 38, withinTier),
      angularSpeed: lerp(3.82, 4.18, withinTier),
      verticalGap: lerp(234, 244, withinTier),
      driftAmp: lerp(70, 88, withinTier),
      driftAmpY: lerp(18, 26, withinTier),
      driftSpeed: lerp(2.2, 2.6, withinTier),
      pulseAmp: lerp(5.5, 7.8, withinTier),
      pulseSpeed: lerp(2.5, 3.05, withinTier),
      decayTotal: lerp(3.6, 3.15, withinTier),
      blockerCount: index % 2 === 0 ? 2 : 1,
      blockerSpeed: lerp(2.1, 2.45, withinTier),
      specialRingChance: 0.58,
      laserGateChance: 0.68,
      gravityWellChance: 0,
      shardChance,
    };
  }

  // Round 5 (40-49 pts): Swirling Gravity Wells + Laser Gates + Special Rings
  if (tier === 4) {
    return {
      tier,
      radius: lerp(38, 36, withinTier),
      angularSpeed: lerp(4.2, 4.5, withinTier),
      verticalGap: lerp(242, 250, withinTier),
      driftAmp: lerp(78, 94, withinTier),
      driftAmpY: lerp(22, 28, withinTier),
      driftSpeed: lerp(2.55, 2.9, withinTier),
      pulseAmp: lerp(7.2, 8.6, withinTier),
      pulseSpeed: lerp(2.95, 3.3, withinTier),
      decayTotal: lerp(3.1, 2.75, withinTier),
      blockerCount: 2,
      blockerSpeed: lerp(2.4, 2.7, withinTier),
      specialRingChance: 0.62,
      laserGateChance: 0.45,
      gravityWellChance: 0.62,
      shardChance,
    };
  }

  // Round 6+ (50, 60, 70+ pts): Overdrive — all mechanics combined, scales every 10 points
  const extra = Math.min(tier - 5, 6);
  return {
    tier,
    radius: clamp(36 - extra * 0.6, 32, 36),
    angularSpeed: 4.55 + extra * 0.2 + withinTier * 0.14,
    verticalGap: 248 + Math.min(extra * 4, 16),
    driftAmp: clamp(86 + extra * 3, 86, 102),
    driftAmpY: clamp(24 + extra * 2, 24, 32),
    driftSpeed: 2.9 + extra * 0.16 + withinTier * 0.1,
    pulseAmp: clamp(8.2 + extra * 0.3, 8.2, 9.4),
    pulseSpeed: 3.3 + extra * 0.2,
    decayTotal: Math.max(2.15, 2.7 - extra * 0.12 - withinTier * 0.06),
    blockerCount: extra >= 1 && index % 3 === 0 ? 3 : 2,
    blockerSpeed: 2.7 + extra * 0.16,
    specialRingChance: 0.68,
    laserGateChance: 0.5,
    gravityWellChance: 0.55,
    shardChance,
  };
}

/**
 * Endless balance test curve keyed strictly to encountered ring/jump index (never score bonuses or lookahead):
 * - Jumps 0–3:  Gentle rhythm & static rings
 * - Jumps 4–7:  Stage 1 — Speed ramp only (still static, 0 blockers)
 * - Jumps 8–12: Stage 2 — Introduce horizontal drift (spin speed plateau, 0 blockers)
 * - Jumps 13–18: Stage 3 — Introduce 1 blocker staggered against drift (static blocker intro first)
 * - Jumps 19–26: Stage 4 — Progressive combination (drift + blockers + special rings, late laser intro)
 * - Jumps 27+:  Stage 5 — Smooth asymptotic endurance (all hazards combined)
 */
export function getEndlessJumpDifficulty(
  index: number,
  rng: () => number = Math.random
): DifficultyParams {
  if (index <= 0) {
    return {
      tier: 0,
      radius: 56,
      angularSpeed: 1.78,
      verticalGap: 204,
      driftAmp: 0,
      driftAmpY: 0,
      driftSpeed: 0,
      pulseAmp: 0,
      pulseSpeed: 0,
      decayTotal: Number.POSITIVE_INFINITY,
      blockerCount: 0,
      blockerSpeed: 0,
      specialRingChance: 0,
      laserGateChance: 0,
      gravityWellChance: 0,
      shardChance: 0,
    };
  }

  const shardChance = index >= 2 ? 0.46 : 0;

  // Stage 0 (Jumps 1–3): Gentle rhythm & static rings
  if (index <= 3) {
    const t = clamp((index - 1) / 2, 0, 1);
    return {
      tier: 0,
      radius: lerp(55, 53, t),
      angularSpeed: lerp(1.78, 1.9, t),
      verticalGap: lerp(202, 208, t),
      driftAmp: 0,
      driftAmpY: 0,
      driftSpeed: 0,
      pulseAmp: 0,
      pulseSpeed: 0,
      decayTotal: lerp(7.2, 6.4, t),
      blockerCount: 0,
      blockerSpeed: 0,
      specialRingChance: 0,
      laserGateChance: 0,
      gravityWellChance: 0,
      shardChance,
    };
  }

  // Stage 1 (Jumps 4–7): Speed ramp only (strictly static, zero blockers)
  if (index <= 7) {
    const t = clamp((index - 4) / 3, 0, 1);
    return {
      tier: 0,
      radius: lerp(52.5, 50, t),
      angularSpeed: lerp(1.94, 2.18, t),
      verticalGap: lerp(208, 214, t),
      driftAmp: 0,
      driftAmpY: 0,
      driftSpeed: 0,
      pulseAmp: 0,
      pulseSpeed: 0,
      decayTotal: lerp(6.2, 5.4, t),
      blockerCount: 0,
      blockerSpeed: 0,
      specialRingChance: 0,
      laserGateChance: 0,
      gravityWellChance: 0,
      shardChance,
    };
  }

  // Stage 2 (Jumps 8–12): Introduce gentle horizontal drift (spin speed plateau, zero blockers)
  if (index <= 12) {
    const t = clamp((index - 8) / 4, 0, 1);
    const driftChance = lerp(0.45, 0.72, t);
    const hasDrift = index === 8 || rng() < driftChance;
    return {
      tier: 1,
      radius: lerp(49.5, 48, t),
      angularSpeed: lerp(2.18, 2.26, t),
      verticalGap: lerp(214, 220, t),
      driftAmp: hasDrift ? lerp(15, 28, t) : 0,
      driftAmpY: 0,
      driftSpeed: hasDrift ? lerp(1.25, 1.55, t) : 0,
      pulseAmp: 0,
      pulseSpeed: 0,
      decayTotal: lerp(5.2, 4.7, t),
      blockerCount: 0,
      blockerSpeed: 0,
      specialRingChance: 0,
      laserGateChance: 0,
      gravityWellChance: 0,
      shardChance,
    };
  }

  // Stage 3 (Jumps 13–18): Introduce 1 blocker staggered against drift (static blocker intro first)
  if (index <= 18) {
    const t = clamp((index - 13) / 5, 0, 1);
    const blockerChance = lerp(0.3, 0.48, t);
    const hasBlocker = index === 13 || rng() < blockerChance;
    const driftAmp = hasBlocker
      ? index <= 15
        ? 0
        : lerp(10, 16, clamp((index - 16) / 2, 0, 1))
      : lerp(26, 38, t);
    const driftSpeed =
      driftAmp > 0 ? (hasBlocker ? 1.25 : lerp(1.55, 1.85, t)) : 0;
    return {
      tier: 1,
      radius: lerp(47.5, 45, t),
      angularSpeed: lerp(2.26, 2.38, t),
      verticalGap: lerp(220, 226, t),
      driftAmp,
      driftAmpY: 0,
      driftSpeed,
      pulseAmp: 0,
      pulseSpeed: 0,
      decayTotal: lerp(4.6, 4.15, t),
      blockerCount: hasBlocker ? 1 : 0,
      blockerSpeed: hasBlocker ? lerp(1.35, 1.65, t) : 0,
      specialRingChance: 0,
      laserGateChance: 0,
      gravityWellChance: 0,
      shardChance,
    };
  }

  // Stage 4 (Jumps 19–26): Combine progressively (drift + blockers + special rings + late lasers)
  if (index <= 26) {
    const t = clamp((index - 19) / 7, 0, 1);
    const hasBlocker = index % 2 === 1;
    return {
      tier: index >= 23 ? 3 : 2,
      radius: lerp(44.5, 42, t),
      angularSpeed: lerp(2.4, 2.65, t),
      verticalGap: lerp(226, 234, t),
      driftAmp: lerp(32, 48, t),
      driftAmpY: index % 4 === 0 ? lerp(10, 16, t) : 0,
      driftSpeed: lerp(1.85, 2.2, t),
      pulseAmp: 0,
      pulseSpeed: 0,
      decayTotal: lerp(4.1, 3.55, t),
      blockerCount: hasBlocker ? 1 : 0,
      blockerSpeed: hasBlocker ? lerp(1.65, 1.95, t) : 0,
      specialRingChance: lerp(0.32, 0.52, t),
      laserGateChance: index >= 23 ? 0.3 : 0,
      gravityWellChance: 0,
      shardChance,
    };
  }

  // Stage 5 (Jumps 27+): Mastery endurance with smooth asymptotic speed cap
  const extra = index - 27;
  const u = 1 - Math.exp(-extra / 14);
  const blockerCount = extra >= 6 && index % 3 === 0 ? 2 : 1;
  return {
    tier: index >= 31 ? 4 : 3,
    radius: Math.max(40, lerp(42, 40, u)),
    angularSpeed: lerp(2.65, 3.05, u),
    verticalGap: lerp(234, 246, u),
    driftAmp: lerp(44, 56, u),
    driftAmpY: index % 3 === 0 ? lerp(14, 22, u) : 0,
    driftSpeed: lerp(2.2, 2.6, u),
    pulseAmp: index >= 30 ? lerp(4, 6.5, u) : 0,
    pulseSpeed: index >= 30 ? lerp(2.2, 2.7, u) : 0,
    decayTotal: Math.max(2.65, lerp(3.5, 2.65, u)),
    blockerCount,
    blockerSpeed: lerp(1.95, 2.35, u),
    specialRingChance: 0.55,
    laserGateChance: 0.38,
    gravityWellChance: index >= 31 ? 0.36 : 0,
    shardChance,
  };
}

export function buildBlockers(
  ringId: number,
  count: number,
  speed: number,
  rng: () => number = Math.random
): SatelliteBlocker[] {
  const blockers: SatelliteBlocker[] = [];
  if (count <= 0) return blockers;
  const startAngle = rng() * Math.PI * 2;
  const blockerDir = rng() < 0.5 ? 1 : -1;
  for (let i = 0; i < count; i++) {
    blockers.push({
      id: ringId * 1000 + 10 + i,
      angle: startAngle + (i * Math.PI * 2) / count,
      angularSpeed: speed * blockerDir,
      orbitOffset: 17,
      radius: 8.5,
      alive: true,
    });
  }
  return blockers;
}

export function pickRingKind(chance: number, rng: () => number): RingKind {
  if (chance <= 0 || rng() >= chance) return 'normal';
  const roll = rng();
  if (roll < 0.38) return 'turbo';
  if (roll < 0.76) return 'glitch';
  return 'warp';
}

export function applyRingKindModifiers(ring: Ring, kind: RingKind, tier: number): void {
  ring.kind = kind;
  ring.flipInterval = 0;
  ring.flipTimer = 0;
  ring.flipWarned = false;

  if (kind === 'turbo') {
    ring.angularSpeed *= 1.3;
    if (Number.isFinite(ring.decayTotal)) {
      ring.decayTotal = Math.max(2.0, ring.decayTotal * 0.85);
      ring.decayRemaining = ring.decayTotal;
    }
  } else if (kind === 'glitch') {
    const interval = Math.max(1.4, 2.05 - Math.max(0, tier - 2) * 0.14);
    ring.flipInterval = interval;
    ring.flipTimer = interval;
  }
}

export function createLaserGateBetween(
  prevRing: Ring,
  nextRing: Ring,
  id: number,
  tier: number,
  rng: () => number,
  startOpen = false
): LaserGate {
  const midX = lerp(prevRing.baseX, nextRing.baseX, 0.5);
  const midY = lerp(prevRing.baseY, nextRing.baseY, 0.5);
  const cyclePeriod = Math.max(2.0, 2.7 - Math.max(0, tier - 3) * 0.15);
  return {
    id,
    x: clamp(midX, -92, 92),
    y: midY,
    halfWidth: 68 + Math.min(tier - 3, 3) * 6,
    cyclePeriod,
    phase: startOpen ? 0 : rng() * cyclePeriod,
    activeFraction: 0.34,
    warnFraction: 0.18,
    alive: true,
  };
}

export function createGravityWellBetween(
  prevRing: Ring,
  nextRing: Ring,
  id: number,
  tier: number,
  rng: () => number
): GravityWell {
  const midX = lerp(prevRing.baseX, nextRing.baseX, 0.5);
  const midY = lerp(prevRing.baseY, nextRing.baseY, 0.5);
  const side = midX >= 0 ? -1 : 1;
  const offset = 84 + rng() * 18;
  return {
    id,
    x: clamp(midX + side * offset, -155, 155),
    y: midY + (rng() * 2 - 1) * 14,
    coreRadius: 15,
    influenceRadius: 138,
    strength: 780 + Math.min(Math.max(0, tier - 4), 4) * 95,
    spinPhase: rng() * Math.PI * 2,
  };
}

/**
 * Upgrades an already-spawned uncaptured ring immediately when the player crosses
 * a 10-point Round milestone so the very next orbit reflects the new Round!
 */
export function upgradeRingForScore(
  ring: Ring,
  score: number,
  rng: () => number = Math.random,
  forceSpecial = false
): void {
  if (ring.captured || ring.index <= 0) return;
  const diff = getDifficultyForIndex(ring.index, score);

  ring.baseRadius = clamp(diff.radius, 32, 56);
  ring.radius = ring.baseRadius;
  ring.captureRadius = ring.radius * BASE_CAPTURE_MULTIPLIER;
  ring.perfectRadius = ring.radius * PERFECT_RATIO;
  ring.angularSpeed = diff.angularSpeed;
  ring.decayTotal = diff.decayTotal;
  ring.decayRemaining = diff.decayTotal;

  const maxSafeX = Math.max(18, MAX_RING_X - diff.driftAmp * 0.62);
  ring.baseX = clamp(ring.baseX, -maxSafeX, maxSafeX);
  ring.driftAmp = diff.driftAmp;
  ring.driftAmpY = diff.driftAmpY;
  ring.driftSpeed = diff.driftSpeed;
  ring.pulseAmp = diff.pulseAmp;
  ring.pulseSpeed = diff.pulseSpeed;

  if (diff.blockerCount > ring.blockers.length) {
    ring.blockers = buildBlockers(ring.id, diff.blockerCount, diff.blockerSpeed, rng);
  }

  if (ring.kind === 'normal' && (forceSpecial || diff.specialRingChance > 0)) {
    const kind = forceSpecial
      ? rng() < 0.5
        ? 'turbo'
        : 'glitch'
      : pickRingKind(diff.specialRingChance, rng);
    if (kind !== 'normal') {
      applyRingKindModifiers(ring, kind, diff.tier);
    }
  }
}

export interface GeneratedStep {
  ring: Ring;
  shard: EnergyShard | null;
  laserGate: LaserGate | null;
  gravityWell: GravityWell | null;
}

/**
 * Generates the next guaranteed-solvable ring & round hazards above `prevRing`.
 */
export function generateNextRing(
  prevRing: Ring,
  nextId: number,
  rng: () => number = Math.random,
  score = 0,
  useEndlessJumpCurve = false
): GeneratedStep {
  const index = prevRing.index + 1;
  const diff = useEndlessJumpCurve
    ? getEndlessJumpDifficulty(index, rng)
    : getDifficultyForIndex(index, score);

  const radiusJitter = index <= 3 ? 0 : (rng() * 2 - 1) * 3.5;
  const baseRadius = clamp(diff.radius + radiusJitter, 32, 56);

  const maxSafeX = Math.max(20, MAX_RING_X - diff.driftAmp * 0.62);
  let baseX: number;
  if (index === 1) {
    baseX = (rng() < 0.5 ? -1 : 1) * 32;
  } else {
    const preferSign = prevRing.baseX >= 0 ? -1 : 1;
    const magnitude = lerp(24, maxSafeX, rng() * 0.85 + 0.15);
    baseX = clamp(preferSign * magnitude, -maxSafeX, maxSafeX);
  }

  const maxRadius = baseRadius + diff.pulseAmp;
  const minVertical = prevRing.baseRadius + maxRadius + diff.driftAmpY + 80;
  const verticalGap = Math.max(minVertical, diff.verticalGap + (rng() * 2 - 1) * 14);
  const baseY = prevRing.baseY - verticalGap;

  const direction: 1 | -1 =
    index <= 6 || rng() < 0.7 ? (prevRing.direction === 1 ? -1 : 1) : prevRing.direction;

  const blockers = buildBlockers(nextId, diff.blockerCount, diff.blockerSpeed, rng);

  const ring: Ring = {
    id: nextId,
    index,
    kind: 'normal',
    baseX,
    baseY,
    x: baseX,
    y: baseY,
    baseRadius,
    radius: baseRadius,
    captureRadius: baseRadius * BASE_CAPTURE_MULTIPLIER,
    perfectRadius: baseRadius * PERFECT_RATIO,
    direction,
    angularSpeed: diff.angularSpeed,
    driftAmp: diff.driftAmp,
    driftAmpY: diff.driftAmpY,
    driftSpeed: diff.driftSpeed,
    driftPhase: rng() * Math.PI * 2,
    pulseAmp: diff.pulseAmp,
    pulseSpeed: diff.pulseSpeed,
    pulsePhase: rng() * Math.PI * 2,
    flipInterval: 0,
    flipTimer: 0,
    flipWarned: false,
    decayTotal: diff.decayTotal,
    decayRemaining: diff.decayTotal,
    blockers,
    captured: false,
    pulse: 0,
  };

  const kind = pickRingKind(diff.specialRingChance, rng);
  if (kind !== 'normal') {
    applyRingKindModifiers(ring, kind, diff.tier);
  }

  // Mid-flight hazards: alternate cleanly between Gravity Well (Round 5+) and Laser Gate (Round 4+)
  let laserGate: LaserGate | null = null;
  let gravityWell: GravityWell | null = null;

  if (diff.gravityWellChance > 0 && rng() < diff.gravityWellChance) {
    gravityWell = createGravityWellBetween(prevRing, ring, nextId * 1000 + 50, diff.tier, rng);
  } else if (diff.laserGateChance > 0 && rng() < diff.laserGateChance) {
    laserGate = createLaserGateBetween(prevRing, ring, nextId * 1000 + 30, diff.tier, rng);
  }

  // Optional bonus Energy Shard placed along the optimal tangent flight line
  let shard: EnergyShard | null = null;
  if (!laserGate && rng() < diff.shardChance) {
    const perfectAngle = computePerfectLaunchAngle(
      prevRing.baseX,
      prevRing.baseY,
      prevRing.baseRadius,
      prevRing.direction,
      ring.baseX,
      ring.baseY
    );
    if (perfectAngle !== null) {
      const start = getOrbitPosition(
        prevRing.baseX,
        prevRing.baseY,
        prevRing.baseRadius,
        perfectAngle
      );
      const frac = 0.45 + rng() * 0.16;
      shard = {
        id: nextId * 100 + 1,
        x: lerp(start.x, ring.baseX, frac),
        y: lerp(start.y, ring.baseY, frac),
        radius: 10,
        collected: false,
        pulsePhase: rng() * Math.PI * 2,
      };
    }
  }

  return { ring, shard, laserGate, gravityWell };
}

/**
 * Places an ice-blue Chrono Crystal mid-flight along the optimal tangent flight line
 * between `prevRing` and `nextRing` (Endless Round 2+ only; uses separate pickup RNG).
 */
export function createChronoCrystalBetween(
  prevRing: Ring,
  nextRing: Ring,
  id: number,
  rng: () => number = Math.random,
  exactFraction?: number
): ChronoCrystal | null {
  const originX = prevRing.captured ? prevRing.x : prevRing.baseX;
  const originY = prevRing.captured ? prevRing.y : prevRing.baseY;
  const perfectAngle = computePerfectLaunchAngle(
    originX,
    originY,
    prevRing.baseRadius,
    prevRing.direction,
    nextRing.baseX,
    nextRing.baseY
  );
  if (perfectAngle === null) return null;
  const start = getOrbitPosition(
    originX,
    originY,
    prevRing.baseRadius,
    perfectAngle
  );
  const frac = typeof exactFraction === 'number' ? clamp(exactFraction, 0.3, 0.7) : 0.44 + rng() * 0.16;
  return {
    id,
    x: lerp(start.x, nextRing.baseX, frac),
    y: lerp(start.y, nextRing.baseY, frac),
    radius: 11,
    collected: false,
    pulsePhase: rng() * Math.PI * 2,
    ringIndex: nextRing.index,
  };
}
