import { describe, expect, it } from 'vitest';
import { GameplayAnalytics } from '../src/game/analytics';
import {
  buildChallengeUrls,
  decodeChallengeToken,
  encodeChallengeToken,
  extractChallengeTokenFromUrl,
} from '../src/game/challenge';
import { AIM_ASSIST_JUMP_COUNT, BASE_NEUTRAL_PERKS } from '../src/game/constants';
import { OrbitSnapEngine } from '../src/game/engine';
import {
  computePerfectLaunchAngle,
  evaluateLaunchTiming,
  getOrbitPosition,
} from '../src/game/math';
import { PerformanceMonitor } from '../src/game/performance';
import {
  UNIVERSE_ZONES,
  getNextLockedZone,
  getUnlockedZones,
} from '../src/game/universe';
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

describe('First 15 Seconds Onboarding & Aim Feedback', () => {
  it('shows green aim assist for exactly the first 3 successful jumps and clears tutorial after jump 1', () => {
    const engine = new OrbitSnapEngine({ rng: createSeededRng(501), persist: false });
    engine.handleTap(); // title -> playing

    expect(engine.getSnapshot().tutorialActive).toBe(true);
    expect(engine.getSnapshot().aimAssistActive).toBe(true);
    expect(engine.successfulJumps).toBe(0);

    for (let jump = 1; jump <= AIM_ASSIST_JUMP_COUNT; jump++) {
      engine.update(0.04);
      aimAndLaunchPerfect(engine);
      stepUntilLandedOrDead(engine);
      expect(engine.successfulJumps).toBe(jump);
      expect(engine.getSnapshot().tutorialActive).toBe(false);
      expect(engine.stats.onboardingCompleted).toBe(true);
      expect(engine.getSnapshot().aimAssistActive).toBe(jump < AIM_ASSIST_JUMP_COUNT);
    }
  });

  it('classifies TOO EARLY and TOO LATE misses accurately based on orbital spin direction', () => {
    // 1. Direct math evaluation
    const earlyEval = evaluateLaunchTiming(0, 0, 56, 1, -2.86 - 0.55, 0, -210, 68);
    expect(earlyEval.timing).toBe('too_early');
    expect(earlyEval.signedErrorRad!).toBeLessThan(0);

    const lateEval = evaluateLaunchTiming(0, 0, 56, 1, -2.86 + 0.55, 0, -210, 68);
    expect(lateEval.timing).toBe('too_late');
    expect(lateEval.signedErrorRad!).toBeGreaterThan(0);

    // 2. Full engine flight miss: TOO EARLY (0.95 rad before ideal -> clearly misses target ring)
    const earlyEngine = new OrbitSnapEngine({ rng: createSeededRng(502), persist: false });
    earlyEngine.handleTap();
    const c1 = earlyEngine.getCurrentRing();
    const n1 = earlyEngine.getNextRing()!;
    const p1 = computePerfectLaunchAngle(c1.x, c1.y, c1.radius, c1.direction, n1.x, n1.y)!;
    earlyEngine.orb.angle = p1 - c1.direction * 0.95;
    earlyEngine.handleTap();
    stepUntilLandedOrDead(earlyEngine, 200);
    expect(earlyEngine.phase).toBe('gameover');
    expect(earlyEngine.failReason).toBe('too_early');

    // 3. Full engine flight miss: TOO LATE (0.95 rad past ideal -> clearly misses target ring)
    const lateEngine = new OrbitSnapEngine({ rng: createSeededRng(503), persist: false });
    lateEngine.handleTap();
    const c2 = lateEngine.getCurrentRing();
    const n2 = lateEngine.getNextRing()!;
    const p2 = computePerfectLaunchAngle(c2.x, c2.y, c2.radius, c2.direction, n2.x, n2.y)!;
    lateEngine.orb.angle = p2 + c2.direction * 0.95;
    lateEngine.handleTap();
    stepUntilLandedOrDead(lateEngine, 200);
    expect(lateEngine.phase).toBe('gameover');
    expect(lateEngine.failReason).toBe('too_late');
  });

  it('grants one free recovery during the player first game and ends normally on the second mistake', () => {
    const engine = new OrbitSnapEngine({
      rng: createSeededRng(504),
      persist: false,
      enableFirstRunRecovery: true,
    });
    const events: GameEvent[] = [];
    engine.onEvent((e) => events.push(e));

    engine.handleTap(); // title -> playing
    expect(engine.getSnapshot().freeRecoveryAvailable).toBe(true);

    // First mistake: launch too early -> must trigger free recovery instead of gameover
    const c = engine.getCurrentRing();
    const n = engine.getNextRing()!;
    const p = computePerfectLaunchAngle(c.x, c.y, c.radius, c.direction, n.x, n.y)!;
    engine.orb.angle = p - c.direction * 0.65;
    engine.handleTap();
    stepUntilLandedOrDead(engine, 200);

    expect(engine.phase).toBe('playing');
    expect(engine.orb.mode).toBe('orbit');
    expect(engine.orb.alive).toBe(true);
    expect(engine.freeRecoveryAvailable).toBe(false);
    expect(engine.freeRecoveryUsedThisRun).toBe(true);
    expect(engine.stats.firstRunRecoveryUsed).toBe(true);
    expect(events.some((e) => e.type === 'freeRecovery' && e.failReason === 'too_early')).toBe(true);

    // Second mistake: now ends cleanly in gameover
    engine.orb.angle = p + c.direction * 0.65;
    engine.handleTap();
    stepUntilLandedOrDead(engine, 200);
    expect(engine.phase).toBe('gameover');
    expect(engine.failReason).toBe('too_late');

    // Daily Challenge must NOT grant first-run free recovery so Daily competition stays strictly fair
    const dailyEngine = new OrbitSnapEngine({
      rng: createSeededRng(506),
      persist: false,
      enableFirstRunRecovery: true,
    });
    dailyEngine.setMode('daily');
    dailyEngine.handleTap();
    expect(dailyEngine.getSnapshot().freeRecoveryAvailable).toBe(false);
    const dc = dailyEngine.getCurrentRing();
    dailyEngine.orb.angle = dc.direction === 1 ? 0 : Math.PI;
    dailyEngine.handleTap();
    stepUntilLandedOrDead(dailyEngine, 200);
    expect(dailyEngine.phase).toBe('gameover');
  });

  it('freezes physics, ring decay, and run clock cleanly while paused and resumes smoothly', () => {
    const engine = new OrbitSnapEngine({ rng: createSeededRng(505), persist: false });
    engine.handleTap();
    aimAndLaunchPerfect(engine);
    stepUntilLandedOrDead(engine);

    const ring = engine.getCurrentRing();
    const angleBefore = engine.orb.angle;
    const decayBefore = ring.decayRemaining;
    const elapsedBefore = engine.runElapsed;

    engine.pause();
    expect(engine.paused).toBe(true);
    for (let i = 0; i < 60; i++) engine.update(0.05);

    expect(engine.orb.angle).toBe(angleBefore);
    expect(ring.decayRemaining).toBe(decayBefore);
    expect(engine.runElapsed).toBe(elapsedBefore);

    engine.resume();
    expect(engine.paused).toBe(false);
    // Advance past the 25ms perfect-snap hitstop and verify normal motion resumes
    engine.update(0.05);
    engine.update(0.05);
    expect(engine.orb.angle).not.toBe(angleBefore);
    expect(engine.runElapsed).toBeGreaterThan(elapsedBefore);
  });
});

describe('Privacy-First Gameplay Analytics', () => {
  it('tracks first-jump rate, failure reasons, retry rate, session duration, daily, shares, and D1/D7 retention', () => {
    let nowMs = 1_700_000_000_000;
    let currentDay = '2026-12-01';
    const analytics = new GameplayAnalytics({
      persist: false,
      nowFn: () => nowMs,
      todayFn: () => currentDay,
    });

    // Day 0 session
    analytics.startSession();
    analytics.trackRunStart('endless', false);
    analytics.trackFirstJumpLaunch();
    analytics.trackFirstJumpLanded();
    analytics.trackRunEnd({ mode: 'endless', score: 14, round: 2, failReason: 'blocker' });

    // Instant retry in Daily mode -> fails first jump too_early
    analytics.trackRunStart('daily', true);
    analytics.trackFirstJumpLaunch();
    analytics.trackRunEnd({ mode: 'daily', score: 0, round: 1, failReason: 'too_early' });
    analytics.trackShare('score_card', 'daily');
    analytics.trackShare('challenge_link', 'endless');

    nowMs += 45_000; // 45s session
    analytics.pauseSession();

    // Day 1 return (D1 retained)
    currentDay = '2026-12-02';
    analytics.startSession();
    nowMs += 30_000;
    analytics.pauseSession();

    // Day 8 return (D7 retained)
    currentDay = '2026-12-09';
    analytics.startSession();
    analytics.trackRunStart('challenge', false);
    analytics.trackRunEnd({
      mode: 'challenge',
      score: 22,
      round: 3,
      failReason: 'too_late',
      challengeOutcome: 'win',
    });
    nowMs += 15_000;
    analytics.flushSession();

    const summary = analytics.getSummary();
    expect(summary.totalRuns).toBe(3);
    expect(summary.retryRuns).toBe(1);
    expect(summary.retryRate).toBeCloseTo(1 / 3, 4);
    expect(summary.firstJumpAttempts).toBe(2);
    expect(summary.firstJumpSuccesses).toBe(1);
    expect(summary.firstJumpSuccessRate).toBeCloseTo(0.5, 4);
    expect(summary.highestRound).toBe(3);
    expect(summary.dailyRuns).toBe(1);
    expect(summary.dailyParticipationDays).toBe(1);
    expect(summary.sharesCount).toBe(2);
    expect(summary.challengesCreated).toBe(1);
    expect(summary.challengeWins).toBe(1);
    expect(summary.failReasons.blocker).toBe(1);
    expect(summary.failReasons.too_early).toBe(1);
    expect(summary.failReasons.too_late).toBe(1);
    expect(summary.avgSessionSeconds).toBeCloseTo(30, 0);
    expect(summary.d1Retained).toBe(true);
    expect(summary.d7Retained).toBe(true);
    expect(summary.activeDaysCount).toBe(3);

    // Export formats
    expect(analytics.exportJson()).toContain('local-first-zero-pii');
    expect(analytics.exportCsv()).toContain('first_jump_success_pct,50.0');

    // Privacy opt-out stops recording new events
    analytics.setEnabled(false);
    analytics.trackRunStart('endless', true);
    expect(analytics.getSummary().totalRuns).toBe(3);
  });
});

describe('Challenge a Friend with Ghost & Anti-Tamper', () => {
  it('encodes/decodes ghost challenges, parses web & native deep links, runs identical seeded courses, and isolates rankings', () => {
    const timeline = [
      { ringIndex: 0, x: 0, y: 0, t: 0 },
      { ringIndex: 1, x: 32, y: -206, t: 1.4 },
      { ringIndex: 2, x: -45, y: -415, t: 2.9 },
    ];
    const token = encodeChallengeToken({
      seed: 'orbit777',
      challengerName: 'ALEX',
      score: 6,
      timeline,
    });

    const { webUrl, deepLinkUrl } = buildChallengeUrls(token, 'https://orbit-snap-nine.vercel.app');
    expect(webUrl).toBe(`https://orbit-snap-nine.vercel.app/challenge/${encodeURIComponent(token)}`);
    expect(deepLinkUrl).toBe(`orbitsnap://challenge/${encodeURIComponent(token)}`);
    expect(extractChallengeTokenFromUrl(webUrl)).toBe(token);
    expect(extractChallengeTokenFromUrl(deepLinkUrl)).toBe(token);
    // Legacy /?challenge= query links remain supported for backward compatibility
    expect(
      extractChallengeTokenFromUrl(`https://orbit-snap-nine.vercel.app/?challenge=${encodeURIComponent(token)}`)
    ).toBe(token);

    const decoded = decodeChallengeToken(token);
    expect(decoded.ok).toBe(true);
    if (!decoded.ok) return;
    expect(decoded.data.challengerName).toBe('ALEX');
    expect(decoded.data.targetScore).toBe(6);

    // Two engines starting the same challenge receive 100% identical ring courses & neutral perks
    const a = new OrbitSnapEngine({ persist: false });
    const b = new OrbitSnapEngine({ persist: false });
    a.stats.bestScore = 5;
    a.stats.bestStreak = 2;
    a.startChallenge(decoded.data, 'playing');
    b.startChallenge(decoded.data, 'playing');

    expect(a.getActivePerks()).toEqual(BASE_NEUTRAL_PERKS);
    expect(a.rings.length).toBe(b.rings.length);
    for (let i = 0; i < a.rings.length; i++) {
      expect(a.rings[i].baseX).toBeCloseTo(b.rings[i].baseX, 5);
      expect(a.rings[i].baseY).toBeCloseTo(b.rings[i].baseY, 5);
    }

    // Score higher than both personal best (5) and rival (6) -> competitive rankings MUST stay untouched!
    for (let i = 0; i < 4; i++) {
      a.update(0.04);
      aimAndLaunchPerfect(a);
      stepUntilLandedOrDead(a);
    }
    expect(a.score).toBeGreaterThan(6);
    expect(a.stats.bestScore).toBe(5);
    expect(a.stats.bestStreak).toBe(2);
    expect(a.stats.bestGhost.length).toBe(0);

    // Crash to verify Victory outcome
    const curr = a.getCurrentRing();
    a.orb.angle = curr.direction === 1 ? 0 : Math.PI;
    a.handleTap();
    stepUntilLandedOrDead(a, 180);
    expect(a.getSnapshot().challengeOutcome).toBe('win');
  });

  it('rejects tampered signatures and physically impossible challenge scores or timelines', () => {
    const valid = encodeChallengeToken({
      seed: 'fair99',
      challengerName: 'SAM',
      score: 10,
      timeline: [
        { ringIndex: 0, x: 0, y: 0, t: 0 },
        { ringIndex: 1, x: 30, y: -200, t: 1.1 },
      ],
    });

    // Mutate one character -> signature fails
    const mutated = `${valid.slice(0, -2)}AA`;
    const badSig = decodeChallengeToken(mutated);
    expect(badSig.ok).toBe(false);

    // Impossible teleport timeline (dt = 0.01s for 1 ring) even with freshly computed signature
    const teleportToken = encodeChallengeToken({
      seed: 'hack1',
      challengerName: 'CHEATER',
      score: 5,
      timeline: [
        { ringIndex: 0, x: 0, y: 0, t: 0 },
        { ringIndex: 1, x: 20, y: -205, t: 0.02 },
      ],
    });
    expect(decodeChallengeToken(teleportToken).ok).toBe(false);

    // Impossible score ceiling (score 900 on 1 ring)
    const inflatedScoreToken = encodeChallengeToken({
      seed: 'hack2',
      challengerName: 'CHEATER',
      score: 900,
      timeline: [
        { ringIndex: 0, x: 0, y: 0, t: 0 },
        { ringIndex: 1, x: 20, y: -205, t: 1.5 },
      ],
    });
    expect(decodeChallengeToken(inflatedScoreToken).ok).toBe(false);
  });
});

describe('Adaptive 60 FPS Performance Monitor & Universe Journey Architecture', () => {
  it('scales quality tier down under sustained frame drops and recovers smoothly when fast', () => {
    const perf = new PerformanceMonitor('high');
    expect(perf.getTier()).toBe('high');

    // Feed slow 28ms frames -> steps down high -> medium -> low
    for (let i = 0; i < 80; i++) perf.recordFrame(28);
    expect(perf.getTier()).toBe('medium');
    for (let i = 0; i < 60; i++) perf.recordFrame(30);
    expect(perf.getTier()).toBe('low');
    expect(perf.getProfile().shadowBlurScale).toBe(0);
    expect(perf.getProfile().maxDpr).toBe(1.0);

    // Feed smooth 12ms frames -> recovers back upward
    for (let i = 0; i < 160; i++) perf.recordFrame(12);
    expect(perf.getTier()).toBe('medium');
  });

  it('defines all 8 Universe Journey environments with monotonic unlocks and complete visual/music/mechanic profiles', () => {
    expect(UNIVERSE_ZONES.map((z) => z.id)).toEqual([
      'earth',
      'moon',
      'mars',
      'jupiter',
      'saturn',
      'neptune',
      'black_hole',
      'galaxy',
    ]);

    for (let i = 1; i < UNIVERSE_ZONES.length; i++) {
      expect(UNIVERSE_ZONES[i].unlock.minBestScore).toBeGreaterThan(
        UNIVERSE_ZONES[i - 1].unlock.minBestScore
      );
      expect(UNIVERSE_ZONES[i].unlock.previousZoneId).toBe(UNIVERSE_ZONES[i - 1].id);
    }

    expect(getUnlockedZones({ bestScore: 0, dailyBestScore: 0 }).map((z) => z.id)).toEqual(['earth']);
    expect(getUnlockedZones({ bestScore: 42, dailyBestScore: 0 }).map((z) => z.id)).toEqual([
      'earth',
      'moon',
      'mars',
      'jupiter',
      'saturn',
    ]);
    const nextGoal = getNextLockedZone({ bestScore: 42, dailyBestScore: 0 });
    expect(nextGoal?.zone.id).toBe('neptune');
    expect(nextGoal?.remainingScore).toBe(13);
  });
});
