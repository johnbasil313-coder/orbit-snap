import { describe, expect, it } from 'vitest';
import {
  BASE_NEUTRAL_PERKS,
  BULLET_TIME_DURATION,
  BULLET_TIME_SCALE,
  BULLET_TIME_ZOOM,
  FEVER_STREAK_THRESHOLD,
  GAMEOVER_LOCKOUT_SECONDS,
  LAUNCH_SPEED,
  ORB_RADIUS,
  getMedalForScore,
  getPaletteForScore,
} from '../src/game/constants';
import { OrbitSnapEngine, formatPaceLabel } from '../src/game/engine';
import { computePerfectLaunchAngle, getLaserGateState, getOrbitPosition } from '../src/game/math';
import { formatShareCard, formatShotGrid } from '../src/game/share';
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

  it('immediately upgrades upcoming rings to moving orbits and emits tierUp when crossing 10 points (Daily score-based mode)', () => {
    const engine = new OrbitSnapEngine({ rng: createSeededRng(77), persist: false });
    engine.setMode('daily');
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

  it('spawns Round 4 injected Laser Gate in the open phase so players are never trapped (Daily score-based mode)', () => {
    const engine = new OrbitSnapEngine({ rng: createSeededRng(101), persist: false });
    engine.setMode('daily');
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

  it('triggers Bullet-Time Graze slow-motion (0.35x for 0.22s), zooms camera, preserves exact hitboxes, and decays cleanly back to 1.0x', () => {
    const engine = new OrbitSnapEngine({ rng: createSeededRng(202), persist: false });
    const events: GameEvent[] = [];
    engine.onEvent((e) => events.push(e));
    engine.handleTap(); // title -> playing

    const curr = engine.getCurrentRing();
    const next = engine.getNextRing()!;
    next.driftAmp = 0;

    // Aim directly straight up from ring 0 along a clean flight path
    const angle = computePerfectLaunchAngle(
      curr.x,
      curr.y,
      curr.radius,
      curr.direction,
      next.x,
      next.y
    )!;
    const origin = getOrbitPosition(curr.x, curr.y, curr.radius, angle);
    const dx = next.x - origin.x;
    const dy = next.y - origin.y;
    const dist = Math.hypot(dx, dy);
    const dirX = dx / dist;
    const dirY = dy / dist;
    const perpX = -dirY;
    const perpY = dirX;

    // Place a stationary crimson blocker strictly inside the graze ring but outside the lethal hitbox
    const blockerRadius = 10;
    const exactHitDist = ORB_RADIUS + blockerRadius - 1.5; // 18.0
    const safeGrazeOffset = exactHitDist + 8; // 26.0 (strictly > hitDist, <= hitDist + 19)
    const midX = origin.x + dirX * (dist * 0.42) + perpX * safeGrazeOffset;
    const midY = origin.y + dirY * (dist * 0.42) + perpY * safeGrazeOffset;
    const relX = midX - next.x;
    const relY = midY - next.y;
    next.blockers = [
      {
        id: 9501,
        angle: Math.atan2(relY, relX),
        angularSpeed: 0,
        orbitOffset: Math.hypot(relX, relY) - next.radius,
        radius: blockerRadius,
        alive: true,
      },
    ];

    engine.orb.angle = angle;
    engine.orb.x = origin.x;
    engine.orb.y = origin.y;
    engine.handleTap();

    // Advance frame-by-frame until the graze triggers
    let grazed = false;
    for (let i = 0; i < 30; i++) {
      engine.update(1 / 60);
      if (events.some((e) => e.type === 'graze')) {
        grazed = true;
        break;
      }
    }

    expect(grazed).toBe(true);
    expect(engine.phase).toBe('playing'); // Exact hitbox kept orb alive at offset > hitDist
    expect(engine.timeScale).toBeCloseTo(BULLET_TIME_SCALE, 5);
    expect(engine.bulletTimeTimer).toBeCloseTo(BULLET_TIME_DURATION, 5);
    expect(engine.grazeEdgeFlash).toBeGreaterThan(0.5);

    // Next frame must advance orb at dilated 0.35x speed and pulse cameraZoom toward 1.06x
    const xBefore = engine.orb.x;
    const yBefore = engine.orb.y;
    const frameDt = 1 / 60;
    engine.update(frameDt);
    const moved = Math.hypot(engine.orb.x - xBefore, engine.orb.y - yBefore);
    expect(moved).toBeCloseTo(LAUNCH_SPEED * frameDt * BULLET_TIME_SCALE, 1);
    expect(engine.cameraZoom).toBeGreaterThan(1.0);
    expect(engine.cameraZoom).toBeLessThanOrEqual(BULLET_TIME_ZOOM);

    // Step across the full 0.22s duration and verify monotonic recovery cleanly to exact 1.0x
    let prevScale = engine.timeScale;
    let peakZoom = engine.cameraZoom;
    for (let i = 0; i < 20; i++) {
      engine.update(frameDt);
      expect(engine.timeScale).toBeGreaterThanOrEqual(prevScale - 1e-6);
      prevScale = engine.timeScale;
      peakZoom = Math.max(peakZoom, engine.cameraZoom);
    }

    expect(peakZoom).toBeGreaterThan(1.03);
    expect(peakZoom).toBeLessThanOrEqual(BULLET_TIME_ZOOM);
    expect(engine.bulletTimeTimer).toBe(0);
    expect(engine.timeScale).toBe(1);
    expect(engine.grazeEdgeFlash).toBe(0);

    // Settle camera zoom completely back to 1.0x
    for (let i = 0; i < 25; i++) {
      engine.update(frameDt);
    }
    expect(engine.cameraZoom).toBe(1);

    // Also verify grazing an active Laser Gate and a Gravity Well core each trigger Bullet-Time
    const gateEngine = new OrbitSnapEngine({ rng: createSeededRng(203), persist: false });
    gateEngine.handleTap();
    const gc = gateEngine.getCurrentRing();
    const gn = gateEngine.getNextRing()!;
    gn.driftAmp = 0;
    const gAngle = computePerfectLaunchAngle(gc.x, gc.y, gc.radius, gc.direction, gn.x, gn.y)!;
    const gOrigin = getOrbitPosition(gc.x, gc.y, gc.radius, gAngle);
    const gMidX = (gOrigin.x + gn.x) / 2;
    const gMidY = (gOrigin.y + gn.y) / 2;
    // Place active laser gate edge strictly inside graze zone (offset 20px horizontally from flight path)
    gateEngine.laserGates.push({
      id: 9601,
      x: gMidX + 70,
      y: gMidY,
      halfWidth: 50, // left endpoint at gMidX + 20 (> hitDist 13, <= hitDist + 19 = 32)
      cyclePeriod: 2.0,
      phase: 1.7,
      activeFraction: 0.4,
      warnFraction: 0.15,
      alive: true,
    });
    gateEngine.orb.angle = gAngle;
    gateEngine.orb.x = gOrigin.x;
    gateEngine.orb.y = gOrigin.y;
    gateEngine.handleTap();
    let gateGrazed = false;
    for (let i = 0; i < 30; i++) {
      gateEngine.update(frameDt);
      if (gateEngine.timeScale < 1) {
        gateGrazed = true;
        break;
      }
    }
    expect(gateGrazed).toBe(true);
    expect(gateEngine.timeScale).toBeCloseTo(BULLET_TIME_SCALE, 5);

    const wellEngine = new OrbitSnapEngine({ rng: createSeededRng(204), persist: false });
    wellEngine.handleTap();
    const wc = wellEngine.getCurrentRing();
    const wn = wellEngine.getNextRing()!;
    wn.driftAmp = 0;
    const wAngle = computePerfectLaunchAngle(wc.x, wc.y, wc.radius, wc.direction, wn.x, wn.y)!;
    const wOrigin = getOrbitPosition(wc.x, wc.y, wc.radius, wAngle);
    const wdx = wn.x - wOrigin.x;
    const wdy = wn.y - wOrigin.y;
    const wdist = Math.hypot(wdx, wdy);
    const wPerpX = -wdy / wdist;
    const wPerpY = wdx / wdist;
    // Gravity well coreRadius=14 => hitDist=21.5; offset 31px is safe graze with minimal deflection
    wellEngine.gravityWells.push({
      id: 9701,
      x: wOrigin.x + (wdx / wdist) * (wdist * 0.45) + wPerpX * 31,
      y: wOrigin.y + (wdy / wdist) * (wdist * 0.45) + wPerpY * 31,
      coreRadius: 14,
      influenceRadius: 40,
      strength: 50,
      spinPhase: 0,
    });
    wellEngine.orb.angle = wAngle;
    wellEngine.orb.x = wOrigin.x;
    wellEngine.orb.y = wOrigin.y;
    wellEngine.handleTap();
    let wellGrazed = false;
    for (let i = 0; i < 30; i++) {
      wellEngine.update(frameDt);
      if (wellEngine.timeScale < 1) {
        wellGrazed = true;
        break;
      }
    }
    expect(wellGrazed).toBe(true);
    expect(wellEngine.timeScale).toBeCloseTo(BULLET_TIME_SCALE, 5);
  });

  it('records per-shot history, formats Wordle-style Daily share cards, and normalizes all skin physics in Daily mode', () => {
    const engine = new OrbitSnapEngine({ rng: createSeededRng(303), persist: false });
    engine.stats.bestScore = 60;
    engine.stats.bestStreak = 6;
    engine.stats.ownedTrails.push('lightning');
    engine.stats.selectedTrail = 'lightning';
    engine.setMode('daily');

    // Every skin must keep visual identity + trail while normalizing physics to BASE_NEUTRAL_PERKS in Daily mode
    for (const skinId of ['pulse', 'solar', 'ghost', 'prism'] as const) {
      expect(engine.selectSkin(skinId)).toBe(true);
      engine.resetWorld('playing');
      expect(engine.stats.selectedSkin).toBe(skinId);
      expect(engine.stats.selectedTrail).toBe('lightning');
      expect(engine.getActivePerks()).toEqual(BASE_NEUTRAL_PERKS);
      expect(engine.feverShield).toBe(false);
    }

    // Shot 1: Perfect Snap -> 🟣
    aimAndLaunchPerfect(engine);
    stepUntilLandedOrDead(engine);
    engine.update(0.04);

    // Shot 2: Turbo ring Perfect Snap -> ⚡
    engine.getNextRing()!.kind = 'turbo';
    aimAndLaunchPerfect(engine);
    stepUntilLandedOrDead(engine);
    engine.update(0.04);

    // Shot 3: Deliberate off-center regular Snap -> 🔵
    const curr = engine.getCurrentRing();
    const next = engine.getNextRing()!;
    next.driftAmp = 0;
    next.blockers = [];
    next.kind = 'normal';
    const perfectAngle = computePerfectLaunchAngle(
      curr.x,
      curr.y,
      curr.radius,
      curr.direction,
      next.x,
      next.y
    )!;
    // Offset slightly so the ray misses the perfect core but still lands cleanly inside the capture ring
    engine.orb.angle = perfectAngle + 0.14;
    const pos = getOrbitPosition(curr.x, curr.y, curr.radius, engine.orb.angle);
    engine.orb.x = pos.x;
    engine.orb.y = pos.y;
    engine.handleTap();
    stepUntilLandedOrDead(engine);

    // Shot 4: Crash out of bounds (point tangent strictly downward +y) -> 💥
    const crashRing = engine.getCurrentRing();
    engine.orb.angle = crashRing.direction === 1 ? 0 : Math.PI;
    engine.handleTap();
    stepUntilLandedOrDead(engine, 180);

    const snap = engine.getSnapshot();
    expect(snap.phase).toBe('gameover');
    expect(snap.shotHistory).toEqual(['perfect', 'turbo', 'snap', 'crash']);

    const card = formatShareCard(snap);
    expect(card).toContain(`Orbit Snap Daily ${snap.dailyDate}`);
    expect(card).toContain(`Score: ${snap.score}`);
    expect(card).toContain(`Round ${snap.tier + 1}`);
    expect(card).toContain('🟣⚡🔵💥');

    // Marathon run grid wraps and summarizes cleanly while preserving opening and final crash
    const longHistory = [
      ...Array.from({ length: 34 }, () => 'perfect' as const),
      'graze' as const,
      'crash' as const,
    ];
    const compactGrid = formatShotGrid(longHistory, 8, 24);
    expect(compactGrid).toContain('… (+12 more)');
    expect(compactGrid.endsWith('✨💥')).toBe(true);
  });

  it('records Best-Run Ghost ascent timelines for Endless & Daily, interpolates ghost position in real time, and reports AHEAD/BEHIND pace on snapshots', () => {
    expect(formatPaceLabel(1.24)).toBe('+1.2s AHEAD');
    expect(formatPaceLabel(-0.82)).toBe('-0.8s BEHIND');
    expect(formatPaceLabel(-0.02)).toBe('+0.0s AHEAD');

    const engine = new OrbitSnapEngine({ rng: createSeededRng(404), persist: false });
    engine.handleTap(); // title -> playing
    expect(engine.getGhostState()).toBeNull(); // no prior best ghost yet

    // Run 1 (slower baseline): wait ~1.5s before snapping Ring 1, then ~1.5s before Ring 2
    for (let i = 0; i < 30; i++) engine.update(0.05); // 1.5s
    aimAndLaunchPerfect(engine);
    stepUntilLandedOrDead(engine);
    expect(engine.isNewBest).toBe(true);
    expect(engine.stats.bestGhost.length).toBe(2);
    expect(engine.stats.bestGhost[1].ringIndex).toBe(1);
    expect(engine.stats.bestGhost[1].y).toBeLessThan(0);
    expect(engine.stats.bestGhost[1].t).toBeGreaterThan(1.4);

    for (let i = 0; i < 30; i++) engine.update(0.05); // another ~1.5s
    aimAndLaunchPerfect(engine);
    stepUntilLandedOrDead(engine);
    expect(engine.stats.bestGhost.length).toBe(3);
    const savedT1 = engine.stats.bestGhost[1].t;
    const savedY1 = engine.stats.bestGhost[1].y;
    const savedT2 = engine.stats.bestGhost[2].t;

    // Run 2 (faster run -> AHEAD): reset world so activeGhostTimeline loads Run 1's bestGhost
    engine.resetWorld('playing');
    expect(engine.activeGhostTimeline.length).toBe(3);
    expect(engine.getGhostState()).not.toBeNull();

    // Advance to halfway to savedT1 and verify smooth upward interpolation
    const halfSteps = Math.round((savedT1 * 0.5) / 0.05);
    for (let i = 0; i < halfSteps; i++) engine.update(0.05);
    const midGhost = engine.getGhostState()!;
    expect(midGhost.finished).toBe(false);
    expect(midGhost.y).toBeLessThan(0);
    expect(midGhost.y).toBeGreaterThan(savedY1);

    // Launch immediately (much faster than Run 1's ~1.5s wait) -> snapshot must report AHEAD
    engine.resetWorld('playing');
    aimAndLaunchPerfect(engine);
    stepUntilLandedOrDead(engine);
    const aheadSnap = engine.getSnapshot();
    expect(aheadSnap.paceDelta).not.toBeNull();
    expect(aheadSnap.paceDelta!).toBeGreaterThan(1.0);
    expect(aheadSnap.paceLabel).toMatch(/^\+\d+\.\ds AHEAD$/);

    // Run 3 (slower run -> BEHIND): wait longer than savedT1 before snapping Ring 1
    // Restore Run 1's ghost explicitly to compare deterministically
    engine.stats.bestGhost = [
      { ringIndex: 0, x: 0, y: 0, t: 0 },
      { ringIndex: 1, x: 32, y: savedY1, t: savedT1 },
      { ringIndex: 2, x: -32, y: savedY1 * 2, t: savedT2 },
    ];
    engine.resetWorld('playing');
    for (let i = 0; i < Math.ceil((savedT1 + 0.9) / 0.05); i++) {
      engine.update(0.05);
    }
    aimAndLaunchPerfect(engine);
    stepUntilLandedOrDead(engine);
    const behindSnap = engine.getSnapshot();
    expect(behindSnap.paceDelta).not.toBeNull();
    expect(behindSnap.paceDelta!).toBeLessThan(-0.5);
    expect(behindSnap.paceLabel).toMatch(/^-\d+\.\ds BEHIND$/);

    // Past ghost's final keyframe time, getGhostState reports finished = true at peak altitude
    for (let i = 0; i < Math.ceil((savedT2 + 1) / 0.05); i++) {
      engine.update(0.05);
    }
    const endGhost = engine.getGhostState()!;
    expect(endGhost.finished).toBe(true);
    expect(endGhost.y).toBeCloseTo(savedY1 * 2, 1);

    // Daily mode persists its own separate dailyBestGhost timeline
    engine.setMode('daily');
    engine.resetWorld('playing');
    expect(engine.stats.dailyBestGhost.length).toBe(0);
    aimAndLaunchPerfect(engine);
    stepUntilLandedOrDead(engine);
    expect(engine.stats.dailyBestGhost.length).toBe(2);
    expect(engine.stats.dailyBestGhost[1].ringIndex).toBe(1);
  });
});
