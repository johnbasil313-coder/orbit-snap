import { describe, expect, it } from 'vitest';
import { GameplayAnalytics } from '../src/game/analytics';
import {
  buildChallengeUrls,
  decodeChallengeToken,
  encodeChallengeToken,
  extractChallengeTokenFromUrl,
} from '../src/game/challenge';
import {
  BASE_NEUTRAL_PERKS,
  BULLET_TIME_DURATION,
  CHRONO_COOLDOWN_JUMPS,
  CHRONO_DURATION_JUMPS,
  CHRONO_ORBIT_SPEED_MULT,
  GAMEOVER_LOCKOUT_SECONDS,
  LAUNCH_SPEED,
  ORB_SKINS,
  RESUME_INPUT_GUARD_SECONDS,
  SHOP_AUDIO_THEMES,
  SHOP_TRAILS,
  START_INPUT_GUARD_SECONDS,
} from '../src/game/constants';
import { OrbitSnapEngine } from '../src/game/engine';
import {
  computePerfectLaunchAngle,
  evaluateLaunchTiming,
  getOrbitPosition,
} from '../src/game/math';
import { deliverShareOrCopy } from '../src/game/share';
import { sanitizeStats } from '../src/game/storage';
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
  const next = engine.getNextRing()!;
  next.driftAmp = 0;
  next.blockers = [];
  const angle = computePerfectLaunchAngle(
    current.x,
    current.y,
    current.radius,
    current.direction,
    next.x,
    next.y
  )!;
  engine.orb.angle = angle;
  const pos = getOrbitPosition(current.x, current.y, current.radius, angle);
  engine.orb.x = pos.x;
  engine.orb.y = pos.y;
  engine.handleTap();
}

function stepUntilLandedOrDead(engine: OrbitSnapEngine, maxSteps = 160): void {
  for (let i = 0; i < maxSteps; i++) {
    engine.update(1 / 60);
    if (engine.phase === 'gameover' || engine.orb.mode === 'orbit') return;
  }
}

describe('Alpha 1.1: Input Guards, Pause Safety, Almost Feedback & Endless Recovery Fix', () => {
  it('verifies 400ms start/retry guard blocks double-tap deaths while expiring before Ring 0 green window', () => {
    expect(START_INPUT_GUARD_SECONDS).toBe(0.4);
    expect(GAMEOVER_LOCKOUT_SECONDS).toBe(0.4);

    const engine = new OrbitSnapEngine({
      rng: createSeededRng(1101),
      persist: false,
      enableStartInputGuard: true,
    });

    // Tap 1: title -> playing (arms 400ms start guard)
    engine.handleTap();
    expect(engine.phase).toBe('playing');
    expect(engine.getSnapshot().startGuardActive).toBe(true);

    // Accidental double-taps at 100ms, 220ms, 360ms must NOT launch the orb (step in <=50ms frames)
    for (let i = 0; i < 5; i++) engine.update(0.02); // 100ms
    engine.handleTap();
    expect(engine.orb.mode).toBe('orbit');

    for (let i = 0; i < 6; i++) engine.update(0.02); // 220ms
    engine.handleTap();
    expect(engine.orb.mode).toBe('orbit');

    for (let i = 0; i < 7; i++) engine.update(0.02); // 360ms
    engine.handleTap();
    expect(engine.orb.mode).toBe('orbit');

    // Advance past 400ms -> guard clears BEFORE the orb reaches Ring 0's green capture arc (~430ms)
    for (let i = 0; i < 3; i++) engine.update(0.02); // 420ms total
    expect(engine.getSnapshot().startGuardActive).toBe(false);
    expect(engine.getAimAssistInfo().aligned).toBe(false); // still approaching green arc!

    // Advance until aligned in green arc -> first valid shot launches cleanly and lands!
    for (let i = 0; i < 30; i++) {
      engine.update(0.01);
      if (engine.getAimAssistInfo().aligned) break;
    }
    expect(engine.getAimAssistInfo().aligned).toBe(true);
    engine.handleTap();
    expect(engine.orb.mode).toBe('flying');
    stepUntilLandedOrDead(engine);
    expect(engine.phase).toBe('playing');
    expect(engine.successfulJumps).toBe(1);
  });

  it('prevents accidental launch on resume and prevents retry-spam deaths', () => {
    const engine = new OrbitSnapEngine({
      rng: createSeededRng(1102),
      persist: false,
      enableStartInputGuard: true,
    });
    engine.handleTap(); // title -> playing
    for (let i = 0; i < 10; i++) engine.update(0.05); // clear 400ms guard

    // Pause -> resume -> immediate tap within 240ms resume guard must NOT launch
    engine.pause();
    expect(engine.paused).toBe(true);
    engine.resume();
    expect(engine.paused).toBe(false);
    expect(engine.resumeGuardTimer).toBeCloseTo(RESUME_INPUT_GUARD_SECONDS, 4);

    engine.handleTap();
    expect(engine.orb.mode).toBe('orbit');

    // After resume guard expires, launch works normally
    for (let i = 0; i < 6; i++) engine.update(0.05);
    expect(engine.resumeGuardTimer).toBe(0);
    engine.orb.angle = 0; // force miss to test retry spam
    engine.handleTap();
    expect(engine.orb.mode).toBe('flying');
    stepUntilLandedOrDead(engine, 200);
    expect(engine.phase).toBe('gameover');

    // Retry spam during 400ms Game Over lockout stays on Game Over
    engine.update(0.2);
    engine.handleTap();
    expect(engine.phase).toBe('gameover');

    // After lockout -> tap restarts -> immediate second tap during post-retry 400ms guard does NOT launch
    for (let i = 0; i < 12; i++) engine.update(0.05);
    engine.handleTap();
    expect(engine.phase).toBe('playing');
    expect(engine.startGuardTimer).toBeCloseTo(START_INPUT_GUARD_SECONDS, 4);
    engine.handleTap();
    expect(engine.orb.mode).toBe('orbit');
  });

  it('detects narrow ALMOST misses and preserves Endless free recovery if player plays Daily first', () => {
    const nearEval = evaluateLaunchTiming(0, 0, 56, 1, -2.86 - 0.36, 0, -210, 68);
    expect(nearEval.timing).toBe('too_early');
    expect(nearEval.almostMiss).toBe(true);

    // Brand-new player plays Daily first and crashes -> Endless one-time recovery MUST still be available!
    const engine = new OrbitSnapEngine({
      rng: createSeededRng(1103),
      persist: false,
      enableFirstRunRecovery: true,
    });
    engine.setMode('daily');
    engine.handleTap();
    expect(engine.freeRecoveryAvailable).toBe(false);
    engine.orb.angle = 0;
    engine.handleTap();
    stepUntilLandedOrDead(engine, 200);
    expect(engine.phase).toBe('gameover');
    expect(engine.stats.firstRunRecoveryUsed).toBe(false);

    // Switch to Endless -> one-time free recovery is intact!
    engine.setMode('endless');
    engine.handleTap();
    expect(engine.freeRecoveryAvailable).toBe(true);
  });

  it('reports accurate native share, copy fallback, cancellation, and error feedback', async () => {
    const shared = await deliverShareOrCopy(
      {
        title: 'Orbit Snap',
        text: 'Score 25',
        url: 'https://orbit-snap-nine.vercel.app/',
        clipboardText: 'Score 25',
        copiedMessage: 'Copied!',
        sharedMessage: 'Shared!',
      },
      { share: async () => {} }
    );
    expect(shared).toEqual({ status: 'shared', message: 'Shared!' });

    const cancelled = await deliverShareOrCopy(
      {
        title: 'Orbit Snap',
        text: 'Score 25',
        clipboardText: 'Score 25',
        copiedMessage: 'Copied!',
      },
      {
        share: async () => {
          const err = new Error('User canceled');
          err.name = 'AbortError';
          throw err;
        },
      }
    );
    expect(cancelled).toEqual({ status: 'cancelled', message: 'Share cancelled' });

    let clipboardWritten = '';
    const fallbackCopy = await deliverShareOrCopy(
      {
        title: 'Orbit Snap',
        text: 'Score 25',
        clipboardText: 'Score 25 card',
        copiedMessage: 'Share card copied!',
      },
      {
        share: async () => {
          throw new Error('NotAllowedError');
        },
        writeClipboard: async (txt) => {
          clipboardWritten = txt;
        },
      }
    );
    expect(fallbackCopy).toEqual({ status: 'copied', message: 'Share card copied!' });
    expect(clipboardWritten).toBe('Score 25 card');

    const failed = await deliverShareOrCopy(
      {
        title: 'Orbit Snap',
        text: 'Score 25',
        clipboardText: 'Score 25',
        copiedMessage: 'Copied!',
      },
      {
        share: undefined,
        writeClipboard: async () => {
          throw new Error('Denied');
        },
        fallbackCopy: () => false,
      }
    );
    expect(failed.status).toBe('error');
  });
});

describe('Alpha 1.1: Persistent Top 3 Leaderboards, Legacy Migration & PB Chase Cues', () => {
  it('migrates legacy saves without inventing missing fields and preserves balances, purchases & unlocks', () => {
    const migrated = sanitizeStats(
      {
        bestScore: 42,
        dailyBestScore: 19,
        dailyDate: '2026-12-20',
        bestStreak: 5,
        shards: 27,
        selectedSkin: 'prism',
        ownedTrails: ['ribbon', 'starburst'],
        selectedTrail: 'starburst',
        ownedAudioThemes: ['synthwave', 'deepspace'],
        selectedAudioTheme: 'deepspace',
      },
      true
    );

    expect(migrated.shards).toBe(27);
    expect(migrated.selectedSkin).toBe('prism');
    expect(migrated.ownedTrails).toEqual(['ribbon', 'starburst']);
    expect(migrated.ownedAudioThemes).toEqual(['synthwave', 'deepspace']);
    expect(migrated.topEndless.length).toBe(1);
    expect(migrated.topEndless[0]).toMatchObject({
      score: 42,
      date: null,
      orb: null,
      round: null,
      bestStreak: null,
      legacy: true,
    });
    expect(migrated.dailyTopByDate['2026-12-20']?.[0]).toMatchObject({
      score: 19,
      date: '2026-12-20',
      orb: null,
      round: null,
      bestStreak: null,
      legacy: true,
    });
  });

  it('maintains separate Top 3 lists for Endless and each Daily date, reports rank, and excludes Challenge', () => {
    const engine = new OrbitSnapEngine({ rng: createSeededRng(1201), persist: false });

    // Record 4 Endless runs with scores 8, 20, 12, 15 -> Top 3 should be [20, 15, 12]
    const playAndCrashWithScore = (targetScore: number, mode: 'endless' | 'daily') => {
      engine.setMode(mode);
      engine.resetWorld('playing');
      engine.score = targetScore;
      engine.tier = Math.floor(targetScore / 10);
      engine.maxRunStreak = 3;
      engine.orb.angle = 0;
      engine.handleTap();
      stepUntilLandedOrDead(engine, 200);
      return engine.getSnapshot().runRank;
    };

    expect(playAndCrashWithScore(8, 'endless')).toBe(1);
    expect(playAndCrashWithScore(20, 'endless')).toBe(1);
    expect(playAndCrashWithScore(12, 'endless')).toBe(2);
    expect(playAndCrashWithScore(15, 'endless')).toBe(2);
    expect(playAndCrashWithScore(5, 'endless')).toBeNull(); // outside Top 3

    expect(engine.stats.topEndless.map((e) => e.score)).toEqual([20, 15, 12]);
    expect(engine.stats.topEndless[0].orb).toBe('pulse');
    expect(engine.stats.topEndless[0].round).toBe(3);
    expect(engine.stats.topEndless[0].bestStreak).toBe(3);

    // Daily Top 3 stored separately per date
    expect(playAndCrashWithScore(11, 'daily')).toBe(1);
    expect(playAndCrashWithScore(18, 'daily')).toBe(1);
    const today = engine.stats.dailyDate;
    expect(engine.stats.dailyTopByDate[today].map((e) => e.score)).toEqual([18, 11]);
    expect(engine.stats.topEndless.map((e) => e.score)).toEqual([20, 15, 12]); // Endless untouched!
  });

  it('shows PB progress only in final 5 points and fires threshold cues without duplicates when skipped', () => {
    const engine = new OrbitSnapEngine({ rng: createSeededRng(1202), persist: false });
    const events: GameEvent[] = [];
    engine.onEvent((e) => events.push(e));

    // Set existing PB = 20
    engine.stats.bestScore = 20;
    engine.resetWorld('playing');
    expect(engine.getSnapshot().pbRemaining).toBeNull();

    // Score 14 -> 6 away -> still hidden, no cue
    engine.score = 14;
    expect(engine.getSnapshot().pbRemaining).toBeNull();
    expect(events.some((e) => e.type === 'pbClose5' || e.type === 'pbClose1')).toBe(false);

    // Land a regular snap (+1 -> 15, 5 away) -> pbClose5 fires once
    const snapOnce = (perfect: boolean) => {
      engine.update(0.04);
      engine.shards = [];
      engine.chronoCrystals = [];
      const curr = engine.getCurrentRing();
      const next = engine.getNextRing()!;
      next.driftAmp = 0;
      next.blockers = [];
      next.kind = 'normal';
      const pAngle = computePerfectLaunchAngle(
        curr.x,
        curr.y,
        curr.radius,
        curr.direction,
        next.x,
        next.y
      )!;
      engine.orb.angle = perfect ? pAngle : pAngle + 0.17;
      const pos = getOrbitPosition(curr.x, curr.y, curr.radius, engine.orb.angle);
      engine.orb.x = pos.x;
      engine.orb.y = pos.y;
      engine.handleTap();
      stepUntilLandedOrDead(engine);
    };

    snapOnce(false); // 15 -> 5 away
    expect(engine.score).toBe(15);
    expect(engine.getSnapshot().pbRemaining).toBe(5);
    expect(events.filter((e) => e.type === 'pbClose5').length).toBe(1);

    snapOnce(false); // 16 -> 4 away (must NOT duplicate pbClose5!)
    expect(engine.getSnapshot().pbRemaining).toBe(4);
    expect(events.filter((e) => e.type === 'pbClose5').length).toBe(1);

    // Jump straight from 16 -> 19 -> 1 away
    engine.score = 18;
    snapOnce(false); // 19 -> 1 away
    expect(engine.getSnapshot().pbRemaining).toBe(1);
    expect(events.filter((e) => e.type === 'pbClose1').length).toBe(1);

    // Beat PB -> newBest fires once, pbRemaining clears to null
    snapOnce(true);
    expect(engine.score).toBeGreaterThan(20);
    expect(engine.getSnapshot().pbRemaining).toBeNull();
    expect(events.filter((e) => e.type === 'newBest').length).toBe(1);

    // Skipped-threshold test: jump directly from 14 -> 22 vs PB 20 -> ONLY newBest fires (0 pbClose5, 0 pbClose1!)
    const skipEngine = new OrbitSnapEngine({ rng: createSeededRng(1203), persist: false });
    const skipEvents: GameEvent[] = [];
    skipEngine.onEvent((e) => skipEvents.push(e));
    skipEngine.stats.bestScore = 20;
    skipEngine.resetWorld('playing');
    skipEngine.score = 14;
    skipEngine.tier = 1;
    // Warp perfect grants large points jumping straight past 20
    skipEngine.getNextRing()!.kind = 'warp';
    aimAndLaunchPerfect(skipEngine);
    stepUntilLandedOrDead(skipEngine);
    expect(skipEngine.score).toBeGreaterThan(20);
    expect(skipEvents.filter((e) => e.type === 'newBest').length).toBe(1);
    expect(skipEvents.filter((e) => e.type === 'pbClose5').length).toBe(0);
    expect(skipEvents.filter((e) => e.type === 'pbClose1').length).toBe(0);
  });
});

describe('Alpha 1.1: Chrono Crystal Experiment, Seed Isolation & Ghost Fairness', () => {
  it('spawns Chrono Crystal only in Endless Round 2+ with 5-jump cooldown, slows orbit 30% for 3 jumps, preserves launch velocity, and never stacks with graze', () => {
    // Always-trigger pickupRng (< 0.10) to test spawn eligibility & cooldown deterministically
    const alwaysRoll = () => 0.01;
    const engine = new OrbitSnapEngine({
      rng: createSeededRng(1301),
      pickupRng: alwaysRoll,
      persist: false,
    });
    const events: GameEvent[] = [];
    engine.onEvent((e) => events.push(e));
    engine.handleTap(); // title -> playing

    // Jumps 1..7: zero Chrono Crystals before guaranteed 8–12 window
    expect(engine.chronoCrystals.length).toBe(0);
    expect(engine.guaranteedChronoRingIndex).toBeGreaterThanOrEqual(8);
    expect(engine.guaranteedChronoRingIndex).toBeLessThanOrEqual(12);

    // Advance until lookahead reaches guaranteedChronoRingIndex (8..12) -> guaranteed first Chrono Crystal spawns
    for (let step = 0; step < 6 && engine.chronoCrystals.length === 0; step++) {
      engine.update(0.04);
      aimAndLaunchPerfect(engine);
      stepUntilLandedOrDead(engine);
    }
    expect(engine.chronoCrystals.length).toBe(1);
    const spawnIndex1 = engine.chronoCrystals[0].ringIndex;
    expect(spawnIndex1).toBe(engine.guaranteedChronoRingIndex);
    expect(events.some((e) => e.type === 'chronoSpawn')).toBe(true);

    // Place a Chrono Crystal directly on the flight line to next ring and collect mid-flight
    engine.chronoCrystals = [];
    const curr = engine.getCurrentRing();
    const next = engine.getNextRing()!;
    next.driftAmp = 0;
    next.blockers = [];
    const pAngle = computePerfectLaunchAngle(
      curr.x,
      curr.y,
      curr.radius,
      curr.direction,
      next.x,
      next.y
    )!;
    const origin = getOrbitPosition(curr.x, curr.y, curr.radius, pAngle);
    engine.chronoCrystals.push({
      id: 9901,
      x: (origin.x + next.x) / 2,
      y: (origin.y + next.y) / 2,
      radius: 14,
      collected: false,
      pulsePhase: 0,
      ringIndex: next.index,
    });

    engine.update(0.04);
    engine.orb.angle = pAngle;
    engine.orb.x = origin.x;
    engine.orb.y = origin.y;
    engine.handleTap();
    // Preserve exact launch velocity (unchanged by Chrono)
    expect(Math.hypot(engine.orb.vx, engine.orb.vy)).toBeCloseTo(LAUNCH_SPEED, 1);

    stepUntilLandedOrDead(engine);
    expect(engine.chronoCollectedCount).toBe(1);
    expect(engine.chronoJumpsRemaining).toBe(CHRONO_DURATION_JUMPS); // full 3 jumps remaining after landing!
    expect(engine.getSnapshot().runAssisted).toBe(true);
    expect(engine.getSnapshot().assistReasons).toContain('chrono');

    // Verify exact 30% orbital slowdown (0.70x) while orbiting
    engine.update(0.04); // clear 25ms perfect hitstop
    const activeRing = engine.getCurrentRing();
    const angleBefore = engine.orb.angle;
    const stepDt = 0.02;
    engine.update(stepDt);
    const expectedSlowDelta = activeRing.angularSpeed * CHRONO_ORBIT_SPEED_MULT * stepDt;
    expect(Math.abs(engine.orb.angle - angleBefore)).toBeCloseTo(expectedSlowDelta, 4);

    // Verify NO stacking with Bullet-Time Graze slow motion: when bulletTimeTimer > 0, chronoFactor = 1
    engine.bulletTimeTimer = BULLET_TIME_DURATION;
    engine.timeScale = 0.35;
    const angleBeforeBullet = engine.orb.angle;
    engine.update(stepDt);
    // Should advance by ring.angularSpeed * 0.35 * stepDt (NOT 0.35 * 0.70!)
    const expectedGrazeOnly = activeRing.angularSpeed * 0.35 * stepDt;
    expect(Math.abs(engine.orb.angle - angleBeforeBullet)).toBeCloseTo(expectedGrazeOnly, 3);
    engine.bulletTimeTimer = 0;
    engine.timeScale = 1;

    // Complete 3 successful jumps -> countdown 3 -> 2 -> 1 -> 0, and emits chronoSurvivedThree
    for (let j = CHRONO_DURATION_JUMPS - 1; j >= 0; j--) {
      engine.update(0.04);
      aimAndLaunchPerfect(engine);
      expect(Math.hypot(engine.orb.vx, engine.orb.vy)).toBeCloseTo(LAUNCH_SPEED, 1);
      stepUntilLandedOrDead(engine);
      expect(engine.chronoJumpsRemaining).toBe(j);
    }
    expect(events.some((e) => e.type === 'chronoSurvivedThree')).toBe(true);

    // Verify 5-jump cooldown respected on any subsequent Chrono Crystal spawn
    for (const c of engine.chronoCrystals) {
      if (c.id !== 9901) {
        expect(c.ringIndex - spawnIndex1).toBeGreaterThanOrEqual(CHRONO_COOLDOWN_JUMPS);
      }
    }

    // Verify Daily & Friend Challenge NEVER spawn Chrono Crystals even with always-roll pickupRng and score >= 20
    const daily = new OrbitSnapEngine({ pickupRng: alwaysRoll, persist: false });
    daily.setMode('daily');
    daily.resetWorld('playing');
    daily.score = 25;
    daily.tier = 2;
    aimAndLaunchPerfect(daily);
    stepUntilLandedOrDead(daily);
    expect(daily.chronoCrystals.length).toBe(0);
    expect(daily.getActivePerks()).toEqual(BASE_NEUTRAL_PERKS);
  });

  it('protects Friend Challenge ghost fairness, rejects assisted tokens, and keeps old/new links & rematch identical', () => {
    const timeline = [
      { ringIndex: 0, x: 0, y: 0, t: 0 },
      { ringIndex: 1, x: 32, y: -206, t: 1.4 },
      { ringIndex: 2, x: -45, y: -415, t: 2.9 },
    ];
    // Assisted token is explicitly rejected
    const assistedToken = encodeChallengeToken({
      seed: 'assist1',
      challengerName: 'FRIEND',
      score: 12,
      timeline,
      assisted: true,
    });
    expect(decodeChallengeToken(assistedToken).ok).toBe(false);

    // Fair token works on old /?challenge=, new /challenge/, and orbitsnap://challenge/ links
    const fairToken = encodeChallengeToken({
      seed: 'fairseed88',
      challengerName: 'BASIL',
      score: 14,
      timeline,
    });
    const urls = buildChallengeUrls(fairToken, 'https://orbit-snap-nine.vercel.app');
    expect(extractChallengeTokenFromUrl(urls.webUrl)).toBe(fairToken);
    expect(extractChallengeTokenFromUrl(urls.deepLinkUrl)).toBe(fairToken);
    expect(
      extractChallengeTokenFromUrl(`https://orbit-snap-nine.vercel.app/?challenge=${fairToken}`)
    ).toBe(fairToken);

    const decoded = decodeChallengeToken(fairToken);
    expect(decoded.ok).toBe(true);
    if (!decoded.ok) return;

    // Rematch generates identical seeded course & resets without pickups or perks
    const ch = new OrbitSnapEngine({ pickupRng: () => 0.01, persist: false });
    ch.startChallenge(decoded.data, 'playing');
    const firstCourseY = ch.rings.map((r) => r.baseY);
    ch.score = 18;
    ch.tier = 1;
    aimAndLaunchPerfect(ch);
    stepUntilLandedOrDead(ch);
    expect(ch.chronoCrystals.length).toBe(0);

    // Rematch via resetWorld('playing') -> identical course & target preserved!
    ch.resetWorld('playing');
    expect(ch.rings.map((r) => r.baseY)).toEqual(firstCourseY);
    expect(ch.activeChallenge?.targetScore).toBe(14);
  });

  it('keeps all frozen orb perk values and shop prices unchanged', () => {
    expect(ORB_SKINS.map((s) => s.id)).toEqual(['pulse', 'solar', 'ghost', 'prism']);
    expect(ORB_SKINS[0].perks.perfectRadiusMult).toBe(1.12);
    expect(ORB_SKINS[1].perks.feverThreshold).toBe(2);
    expect(ORB_SKINS[1].perks.launchSpeedMult).toBe(1.06);
    expect(ORB_SKINS[2].perks.decayMult).toBe(1.15);
    expect(ORB_SKINS[2].perks.grazeMarginBonus).toBe(8);
    expect(ORB_SKINS[2].perks.hazardForgiveness).toBe(1.5);
    expect(ORB_SKINS[3].perks.startWithShield).toBe(true);
    expect(ORB_SKINS[3].perks.captureRadiusMult).toBe(1.1);
    expect(ORB_SKINS[3].perks.shardWarpBonus).toBe(2);

    expect(SHOP_TRAILS.map((t) => t.cost)).toEqual([0, 8, 12, 18]);
    expect(SHOP_AUDIO_THEMES.map((a) => a.cost)).toEqual([0, 10, 15]);
  });
});

describe('Alpha 1.1: Extended Local Analytics & Economy / Pickup Cohort Metrics', () => {
  it('tracks all new Alpha 1.1 events, shards/active hour, time to first purchase, and R2+ pickup comparison', () => {
    let nowMs = 1_700_000_000_000;
    const analytics = new GameplayAnalytics({
      persist: false,
      nowFn: () => nowMs,
      todayFn: () => '2026-12-21',
    });

    analytics.startSession();
    // Run 1: Endless R2+ WITHOUT pickup
    analytics.trackRunStart('endless', false, 'pulse');
    analytics.trackFirstJumpLaunch('endless', 'pulse', 'on_target');
    analytics.trackFirstJumpLanded();
    analytics.trackShardsEarned(3, 'midflight', 'endless', 3);
    analytics.trackShardsEarned(1, 'round_up', 'endless', 4);
    analytics.trackRunEnd({
      mode: 'endless',
      score: 14,
      round: 2,
      failReason: 'blocker',
      durationSeconds: 32,
      orb: 'pulse',
      chronoCollectedCount: 0,
    });

    // Advance 12 minutes of active play
    nowMs += 720_000;

    // Run 2 (triggers second_game_started): Endless R2+ WITH Chrono Crystal pickup -> survives 3 jumps
    analytics.trackRunStart('endless', true, 'solar');
    analytics.trackPowerupSpawned(2, 6);
    analytics.trackPowerupCollected(2, 6, 12);
    analytics.trackPowerupSurvivedThree(3, 24);
    analytics.trackShardsEarned(6, 'midflight', 'endless', 10);
    analytics.trackRunEnd({
      mode: 'endless',
      score: 26,
      round: 3,
      failReason: 'laser',
      durationSeconds: 58,
      orb: 'solar',
      chronoCollectedCount: 1,
    });

    // Purchase at 12 min active play -> records firstPurchaseActiveSeconds = 720s
    analytics.trackShardsSpent(8, 'trail', 'lightning', 2);

    // Run 3: pickup then death within 3 jumps
    analytics.trackRunStart('endless', true, 'solar');
    analytics.trackPowerupSpawned(2, 7);
    analytics.trackPowerupCollected(2, 7, 13);
    analytics.trackDeathAfterPowerup({
      jumpsAfterPickup: 1,
      reason: 'too_late',
      round: 2,
      score: 16,
    });
    analytics.trackRunEnd({
      mode: 'endless',
      score: 16,
      round: 2,
      failReason: 'too_late',
      durationSeconds: 28,
      orb: 'solar',
      chronoCollectedCount: 1,
    });

    // Challenge opened, beaten, and share clicked
    analytics.trackChallengeOpened({
      valid: true,
      source: 'deep_link',
      challengeId: 'ch123',
      targetScore: 15,
    });
    analytics.trackRunStart('challenge', false, 'pulse');
    analytics.trackRunEnd({
      mode: 'challenge',
      score: 20,
      round: 3,
      failReason: 'missed',
      durationSeconds: 40,
      orb: 'pulse',
      challengeId: 'ch123',
      challengeTargetScore: 15,
      challengeOutcome: 'win',
    });
    analytics.trackShare('challenge_link', 'endless', 'shared');
    analytics.trackShare('score_card', 'daily', 'cancelled');

    const s = analytics.getSummary();
    expect(s.secondGameSessions).toBe(1);
    expect(s.shardsEarnedTotal).toBe(10);
    expect(s.shardsSpentTotal).toBe(8);
    expect(s.shardsPerActiveHour).toBeCloseTo(50, 0); // 10 shards in 0.2 hr = 50/hr
    expect(s.firstPurchaseActiveSeconds).toBeCloseTo(720, 0);
    expect(s.powerupSpawned).toBe(2);
    expect(s.powerupCollected).toBe(2);
    expect(s.powerupSurvivedThree).toBe(1);
    expect(s.powerupDeathsWithinThree).toBe(1);
    expect(s.powerupThreeJumpSurvivalRate).toBeCloseTo(0.5, 4);
    expect(s.r2PlusWithoutPickup.runs).toBe(1);
    expect(s.r2PlusWithoutPickup.avgScore).toBeCloseTo(14, 1);
    expect(s.r2PlusWithPickup.runs).toBe(2);
    expect(s.r2PlusWithPickup.avgScore).toBeCloseTo(21, 1);
    expect(s.challengesOpened).toBe(1);
    expect(s.challengeWins).toBe(1);
    expect(s.sharesCount).toBe(1); // cancelled share does not inflate sharesCount

    const json = analytics.exportJson();
    expect(json).toContain('first_launch_result');
    expect(json).toContain('second_game_started');
    expect(json).toContain('share_clicked');
    expect(json).toContain('challenge_opened');
    expect(json).toContain('challenge_beaten');
    expect(json).toContain('shards_earned');
    expect(json).toContain('shards_spent');
    expect(json).toContain('powerup_spawned');
    expect(json).toContain('powerup_collected');
    expect(json).toContain('death_after_powerup');

    const csv = analytics.exportCsv();
    expect(csv).toContain('shards_per_active_hour,');
    expect(csv).toContain('first_purchase_active_seconds,720.0');
    expect(csv).toContain('chrono_3_jump_survival_pct,50.0');
  });
});
