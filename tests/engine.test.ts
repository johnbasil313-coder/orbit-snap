import { describe, expect, it } from 'vitest';
import {
  FEVER_STREAK_THRESHOLD,
  GAMEOVER_LOCKOUT_SECONDS,
  LAUNCH_SPEED,
  getMedalForScore,
  getPaletteForScore,
} from '../src/game/constants';
import { OrbitSnapEngine } from '../src/game/engine';
import { computePerfectLaunchAngle, getLaserGateState, getOrbitPosition } from '../src/game/math';
import type { GameEvent } from '../src/game/types';

function createSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

function aimAndLaunchPerfect(engine: OrbitSnapEngine): void {
  const current = engine.getCurrentRing();
  const next = engine.getNextRing();
  if (!next) throw new Error('Expected a next ring');

  // Freeze target drift & clear blockers for deterministic aiming test
  next.driftAmp = 0;
  next.blockers = [];

  const perfectAngle = computePerfectLaunchAngle(
    current.x,
    current.y,
    current.radius,
    current.direction,
    next.x,
    next.y
  );
  if (perfectAngle === null) throw new Error('Expected solvable perfect launch angle');

  engine.orb.angle = perfectAngle;
  const pos = getOrbitPosition(current.x, current.y, current.radius, perfectAngle);
  engine.orb.x = pos.x;
  engine.orb.y = pos.y;
  engine.handleTap();
}

function stepUntilLandedOrDead(engine: OrbitSnapEngine, maxSteps = 120): void {
  for (let i = 0; i < maxSteps; i++) {
    engine.update(1 / 60);
    if (engine.phase === 'gameover' || engine.orb.mode === 'orbit') {
      return;
    }
  }
}

describe('OrbitSnapEngine simulation', () => {
  it('starts in title phase and enters playing phase on first tap without accidental launch', () => {
    const engine = new OrbitSnapEngine({ rng: createSeededRng(1), persist: false });
    expect(engine.phase).toBe('title');
    expect(engine.orb.mode).toBe('orbit');

    engine.handleTap();
    expect(engine.phase).toBe('playing');
    expect(engine.orb.mode).toBe('orbit');
    expect(engine.score).toBe(0);
  });

  it('lands Perfect Snaps consecutively, activates Fever Mode, and builds score & shield', () => {
    const engine = new OrbitSnapEngine({ rng: createSeededRng(7), persist: false });
    const events: GameEvent[] = [];
    engine.onEvent((e) => events.push(e));

    engine.handleTap(); // title -> playing

    for (let i = 0; i < FEVER_STREAK_THRESHOLD; i++) {
      // Wait out any brief perfect hitstop
      engine.update(0.04);
      aimAndLaunchPerfect(engine);
      expect(engine.orb.mode).toBe('flying');
      stepUntilLandedOrDead(engine);
      expect(engine.phase).toBe('playing');
      expect(engine.orb.mode).toBe('orbit');
    }

    expect(engine.streak).toBe(FEVER_STREAK_THRESHOLD);
    expect(engine.feverActive).toBe(true);
    expect(engine.feverShield).toBe(true);
    expect(engine.score).toBeGreaterThanOrEqual(6);
    expect(events.some((e) => e.type === 'feverStart')).toBe(true);
  });

  it('triggers out-of-bounds crash when launching directly away from target and enforces retry lockout', () => {
    const engine = new OrbitSnapEngine({ rng: createSeededRng(11), persist: false });
    engine.handleTap(); // title -> playing

    // Point tangent downward (+y) when direction === +1 -> angle = 0 gives tangent (0, +1)
    engine.orb.angle = 0;
    engine.handleTap();
    expect(engine.orb.mode).toBe('flying');

    stepUntilLandedOrDead(engine, 180);
    expect(engine.phase).toBe('gameover');
    expect(engine.failReason).toBe('missed');
    expect(engine.orb.alive).toBe(false);

    // Immediate tap during lockout must NOT restart yet
    engine.handleTap();
    expect(engine.phase).toBe('gameover');

    // Advance past hitstop + lockout
    for (let i = 0; i < 40; i++) {
      engine.update(0.02);
    }
    expect(engine.getSnapshot().canRestart).toBe(true);
    expect(engine.gameOverTimer).toBeGreaterThanOrEqual(GAMEOVER_LOCKOUT_SECONDS);

    engine.handleTap();
    expect(engine.phase).toBe('playing');
    expect(engine.orb.alive).toBe(true);
    expect(engine.score).toBe(0);
  });

  it('triggers orbit collapse crash when player stalls on ring 1 past decay duration', () => {
    const engine = new OrbitSnapEngine({ rng: createSeededRng(21), persist: false });
    engine.handleTap(); // title -> playing

    // Ring 0 never decays
    for (let i = 0; i < 200; i++) engine.update(0.05);
    expect(engine.phase).toBe('playing');

    // Land on ring 1
    aimAndLaunchPerfect(engine);
    stepUntilLandedOrDead(engine);
    expect(engine.currentRingIndex).toBe(1);

    // Stall until decay runs out
    const ring1 = engine.getCurrentRing();
    expect(Number.isFinite(ring1.decayTotal)).toBe(true);
    for (let i = 0; i < 200; i++) {
      engine.update(0.05);
      if (engine.phase === 'gameover') break;
    }
    expect(engine.phase).toBe('gameover');
    expect(engine.failReason).toBe('decay');
  });

  it('uses Fever Shield to absorb a crimson satellite blocker impact', () => {
    const engine = new OrbitSnapEngine({ rng: createSeededRng(99), persist: false });
    const events: GameEvent[] = [];
    engine.onEvent((e) => events.push(e));
    engine.handleTap();

    // Activate shield manually & place blocker right on flight path
    engine.feverActive = true;
    engine.feverShield = true;

    const current = engine.getCurrentRing();
    const next = engine.getNextRing()!;
    next.driftAmp = 0;
    const angle = computePerfectLaunchAngle(
      current.x,
      current.y,
      current.radius,
      current.direction,
      next.x,
      next.y
    )!;
    const origin = getOrbitPosition(current.x, current.y, current.radius, angle);

    // Place a stationary blocker along the incoming side of next ring
    const incomingAngle = Math.atan2(origin.y - next.y, origin.x - next.x);
    next.blockers = [
      {
        id: 9001,
        angle: incomingAngle,
        angularSpeed: 0,
        orbitOffset: 17,
        radius: 10,
        alive: true,
      },
    ];

    engine.orb.angle = angle;
    engine.handleTap();
    stepUntilLandedOrDead(engine);

    expect(engine.phase).toBe('playing');
    expect(events.some((e) => e.type === 'shieldSave')).toBe(true);
  });

  it('awards correct medals and cycles neon palettes every 10 points', () => {
    expect(getMedalForScore(0)).toBe('none');
    expect(getMedalForScore(9)).toBe('none');
    expect(getMedalForScore(10)).toBe('bronze');
    expect(getMedalForScore(25)).toBe('silver');
    expect(getMedalForScore(50)).toBe('gold');
    expect(getMedalForScore(100)).toBe('prism');

    const p0 = getPaletteForScore(0);
    const p10 = getPaletteForScore(10);
    const p20 = getPaletteForScore(20);
    expect(p0.name).not.toBe(p10.name);
    expect(p10.name).not.toBe(p20.name);
  });

  it('immediately upgrades upcoming rings to moving orbits and emits tierUp when crossing 10 points', () => {
    const engine = new OrbitSnapEngine({ rng: createSeededRng(77), persist: false });
    const events: GameEvent[] = [];
    engine.onEvent((e) => events.push(e));

    engine.handleTap(); // title -> playing
    expect(engine.tier).toBe(0);
    expect(engine.getNextRing()!.driftAmp).toBe(0);

    // Chain perfect snaps until score >= 10
    let guard = 0;
    while (engine.score < 10 && guard < 10) {
      engine.update(0.04);
      aimAndLaunchPerfect(engine);
      stepUntilLandedOrDead(engine);
      guard++;
    }

    expect(engine.score).toBeGreaterThanOrEqual(10);
    expect(engine.tier).toBeGreaterThanOrEqual(1);
    const tierUpEvent = events.find((e) => e.type === 'tierUp');
    expect(tierUpEvent).toBeDefined();
    expect(tierUpEvent?.tierLabel).toBe('MOVING ORBITS');

    // The very next upcoming ring must now actively move!
    const nextRing = engine.getNextRing()!;
    expect(nextRing.driftAmp).toBeGreaterThan(40);
    // Advance past brief perfect hit-stop so the moving orbit visibly glides
    const xBefore = nextRing.x;
    for (let i = 0; i < 6; i++) {
      engine.update(0.05);
    }
    expect(nextRing.x).not.toBeCloseTo(xBefore, 1);
  });

  it('executes Glitch spin-flips, Warp hyperspace skips, Laser Gate impacts, and Gravity Well curving', () => {
    const engine = new OrbitSnapEngine({ rng: createSeededRng(33), persist: false });
    const events: GameEvent[] = [];
    engine.onEvent((e) => events.push(e));
    engine.handleTap(); // title -> playing

    // 1. Glitch ring pre-flip warning chirp + spin flip
    const ring0 = engine.getCurrentRing();
    ring0.kind = 'glitch';
    ring0.flipInterval = 1.8;
    ring0.flipTimer = 0.46;
    ring0.flipWarned = false;
    const origDir = ring0.direction;
    engine.update(0.03); // drops to 0.43 -> emits glitchWarn
    expect(ring0.flipWarned).toBe(true);
    expect(events.some((e) => e.type === 'glitchWarn')).toBe(true);
    expect(ring0.direction).toBe(origDir);
    for (let i = 0; i < 12; i++) engine.update(0.04); // finishes countdown -> flips
    expect(ring0.direction).toBe(-origDir);
    expect(events.some((e) => e.type === 'glitchFlip')).toBe(true);

    // 2. Warp ring Perfect Snap skips an extra ring, clears trail, and creates a warp beam
    const next = engine.getNextRing()!;
    next.kind = 'warp';
    aimAndLaunchPerfect(engine);
    stepUntilLandedOrDead(engine);
    expect(engine.currentRingIndex).toBe(2);
    expect(engine.orb.trail.length).toBeLessThanOrEqual(1);
    expect(engine.warpBeams.length).toBeGreaterThanOrEqual(1);
    expect(events.some((e) => e.type === 'warp')).toBe(true);

    // 3. Gravity Well curves flight velocity while preserving LAUNCH_SPEED
    const curr = engine.getCurrentRing();
    engine.gravityWells.push({
      id: 777,
      x: curr.x + 65,
      y: curr.y - 90,
      coreRadius: 14,
      influenceRadius: 160,
      strength: 900,
      spinPhase: 0,
    });
    engine.update(0.04);
    aimAndLaunchPerfect(engine);
    const vxStart = engine.orb.vx;
    for (let i = 0; i < 4; i++) engine.update(1 / 60);
    expect(engine.orb.vx).not.toBeCloseTo(vxStart, 2);
    expect(Math.hypot(engine.orb.vx, engine.orb.vy)).toBeCloseTo(LAUNCH_SPEED, 1);

    // 4. Active Laser Gate triggers 'laser' crash
    const laserEngine = new OrbitSnapEngine({ rng: createSeededRng(55), persist: false });
    laserEngine.handleTap();
    const c = laserEngine.getCurrentRing();
    const n = laserEngine.getNextRing()!;
    laserEngine.laserGates.push({
      id: 888,
      x: (c.x + n.x) / 2,
      y: (c.y + n.y) / 2,
      halfWidth: 160,
      cyclePeriod: 2.0,
      phase: 1.7, // active beam
      activeFraction: 0.4,
      warnFraction: 0.15,
      alive: true,
    });
    aimAndLaunchPerfect(laserEngine);
    stepUntilLandedOrDead(laserEngine);
    expect(laserEngine.phase).toBe('gameover');
    expect(laserEngine.failReason).toBe('laser');
  });

  it('produces identical courses in Daily Challenge mode and enforces skin unlock milestones', () => {
    const a = new OrbitSnapEngine({ persist: false });
    const b = new OrbitSnapEngine({ persist: false });
    a.setMode('daily');
    b.setMode('daily');

    expect(a.rings.length).toBe(b.rings.length);
    for (let i = 0; i < a.rings.length; i++) {
      expect(a.rings[i].baseX).toBeCloseTo(b.rings[i].baseX, 5);
      expect(a.rings[i].baseY).toBeCloseTo(b.rings[i].baseY, 5);
    }

    // Skin locked initially, unlocks once milestone met
    expect(a.selectSkin('solar')).toBe(false);
    a.stats.bestScore = 45;
    a.stats.bestStreak = 5;
    expect(a.selectSkin('solar')).toBe(true);
    expect(a.stats.selectedSkin).toBe('solar');

    // In Daily mode, physics stay strictly skin-neutral for fair competition
    a.resetWorld('playing');
    expect(a.getActivePerks().feverThreshold).toBe(FEVER_STREAK_THRESHOLD);
    expect(a.getActivePerks().launchSpeedMult).toBe(1);
    expect(a.selectSkin('prism')).toBe(true);
    a.resetWorld('playing');
    expect(a.feverShield).toBe(false);

    // Switch back to Endless mode: Solar triggers Fever in 2 Perfects + faster shots
    a.setMode('endless');
    expect(a.selectSkin('solar')).toBe(true);
    a.resetWorld('playing');
    aimAndLaunchPerfect(a);
    expect(Math.hypot(a.orb.vx, a.orb.vy)).toBeCloseTo(LAUNCH_SPEED * 1.06, 1);
    stepUntilLandedOrDead(a);
    a.update(0.04);
    aimAndLaunchPerfect(a);
    stepUntilLandedOrDead(a);
    expect(a.streak).toBe(2);
    expect(a.feverActive).toBe(true);

    // Prism in Endless mode starts each run with an active 1-hit Shield
    expect(a.selectSkin('prism')).toBe(true);
    a.resetWorld('playing');
    expect(a.feverShield).toBe(true);
  });

  it('spawns Round 4 injected Laser Gate in the open phase so players are never trapped', () => {
    const engine = new OrbitSnapEngine({ rng: createSeededRng(101), persist: false });
    engine.handleTap();
    engine.score = 29;
    engine.tier = 2;

    // Cross 30 points -> Round 4 Laser Gate injected immediately in 'open' state
    aimAndLaunchPerfect(engine);
    stepUntilLandedOrDead(engine);
    expect(engine.tier).toBeGreaterThanOrEqual(3);
    expect(engine.laserGates.length).toBeGreaterThanOrEqual(1);
    const injected = engine.laserGates[engine.laserGates.length - 1];
    expect(getLaserGateState(injected)).toBe('open');
  });

  it('banks Energy Shards persistently and allows spending shards on cosmetic trails and synth themes', () => {
    const engine = new OrbitSnapEngine({ rng: createSeededRng(123), persist: false });
    engine.handleTap();
    expect(engine.stats.shards).toBe(0);
    expect(engine.runShards).toBe(0);

    // Place a shard directly along the flight path to Ring 1
    const curr = engine.getCurrentRing();
    const next = engine.getNextRing()!;
    const angle = computePerfectLaunchAngle(
      curr.x,
      curr.y,
      curr.radius,
      curr.direction,
      next.x,
      next.y
    )!;
    const origin = getOrbitPosition(curr.x, curr.y, curr.radius, angle);
    engine.shards.push({
      id: 555,
      x: (origin.x + next.x) / 2,
      y: (origin.y + next.y) / 2,
      radius: 14,
      collected: false,
      pulsePhase: 0,
    });

    aimAndLaunchPerfect(engine);
    stepUntilLandedOrDead(engine);
    expect(engine.runShards).toBeGreaterThanOrEqual(1);
    expect(engine.stats.shards).toBeGreaterThanOrEqual(1);

    // Purchase fails when insufficient shards
    const denied = engine.buyOrEquipTrail('lightning');
    expect(denied.ok).toBe(false);
    expect(engine.stats.selectedTrail).toBe('ribbon');

    // Grant shards, purchase Lightning Arc (cost 8) and Chiptune 8-Bit (cost 10)
    engine.stats.shards = 20;
    const buyTrail = engine.buyOrEquipTrail('lightning');
    expect(buyTrail).toEqual({ ok: true, bought: true });
    expect(engine.stats.shards).toBe(12);
    expect(engine.stats.selectedTrail).toBe('lightning');

    const buyAudio = engine.buyOrEquipAudioTheme('chiptune');
    expect(buyAudio).toEqual({ ok: true, bought: true });
    expect(engine.stats.shards).toBe(2);
    expect(engine.stats.selectedAudioTheme).toBe('chiptune');

    // Re-equipping an already-owned item costs 0 shards
    const reEquip = engine.buyOrEquipTrail('ribbon');
    expect(reEquip).toEqual({ ok: true, bought: false });
    expect(engine.stats.shards).toBe(2);
  });
});
