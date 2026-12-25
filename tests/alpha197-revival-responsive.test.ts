import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { SimulatedRewardedAdController } from '../src/game/ads';
import { OrbitSnapEngine } from '../src/game/engine';
import { computePerfectLaunchAngle, getOrbitPosition } from '../src/game/math';
import {
  NEAR_REVIVED_RECORD_WINDOW,
  buildRevivalDialogModel,
  getEligibleRevivedEndlessBest,
} from '../src/game/revivalDialog';
import { APP_VERSION_LABEL } from '../src/game/welcomeFlow';
import type { LeaderboardEntry } from '../src/game/types';

function makeRevivedEntry(score: number, classicScore = 10, revivesUsed = 1): LeaderboardEntry {
  return {
    score,
    date: '2026-12-22',
    orb: 'pulse',
    round: Math.max(1, Math.floor(score / 10) + 1),
    bestStreak: 2,
    revivesUsed,
    classicScore,
  };
}

function aimAndSnap(engine: OrbitSnapEngine): void {
  for (let s = 0; s < 30; s++) engine.update(0.02);
  const curr = engine.getCurrentRing();
  const next = engine.rings[engine.currentRingIndex + 1];
  if (!next) throw new Error('Expected next ring');
  const ideal = computePerfectLaunchAngle(
    curr.x,
    curr.y,
    curr.radius,
    curr.direction,
    next.x,
    next.y
  );
  if (ideal === null) throw new Error('Expected valid launch angle');
  engine.orb.mode = 'orbit';
  engine.orb.angle = ideal;
  const pos = getOrbitPosition(curr.x, curr.y, curr.radius, ideal);
  engine.orb.x = pos.x;
  engine.orb.y = pos.y;
  engine.handleTap();
  for (let i = 0; i < 120 && (engine.orb.mode as string) === 'flying'; i++) {
    engine.update(1 / 60);
  }
}

function forceMissCrash(engine: OrbitSnapEngine): void {
  for (let s = 0; s < 30; s++) engine.update(0.02);
  const curr = engine.getCurrentRing();
  const next = engine.rings[engine.currentRingIndex + 1];
  if (!next) throw new Error('Expected next ring');
  const ideal = computePerfectLaunchAngle(
    curr.x,
    curr.y,
    curr.radius,
    curr.direction,
    next.x,
    next.y
  );
  // Aim directly opposite the next ring so the orb misses cleanly
  const angleAway = (ideal ?? 0) + Math.PI;
  engine.orb.mode = 'orbit';
  engine.orb.angle = angleAway;
  const pos = getOrbitPosition(curr.x, curr.y, curr.radius, angleAway);
  engine.orb.x = pos.x;
  engine.orb.y = pos.y;
  engine.handleTap();
  for (let i = 0; i < 240 && engine.phase === 'playing' && (engine.orb.mode as string) === 'flying'; i++) {
    engine.update(0.025);
  }
}

describe('Orbit Snap Alpha 1.9.7 — Voluntary Revival Dialog & Responsive Layouts', () => {
  it('personalizes near-record copy ONLY against eligible Revived Endless Best with exact tie +1 math', () => {
    const revivedEntries = [makeRevivedEntry(40, 22, 1), makeRevivedEntry(28, 15, 1)];
    expect(getEligibleRevivedEndlessBest(revivedEntries)).toBe(40);
    expect(getEligibleRevivedEndlessBest([])).toBe(0);

    // Exact tie: 40 vs 40 => +1 pt to strictly beat Revived Endless Best
    const tied = buildRevivalDialogModel({
      score: 40,
      tier: 4,
      shards: 30,
      revivesUsed: 0,
      maxRevives: 2,
      nextReviveShardCost: 25,
      topRevivedEndless: revivedEntries,
      classicRunScore: 40,
    });
    expect(tied.revivedEndlessBest).toBe(40);
    expect(tied.pointsToBeatRevivedBest).toBe(1);
    expect(tied.isNearRevivedBest).toBe(true);
    expect(tied.calloutTone).toBe('near');
    expect(tied.calloutText).toContain('TIED REVIVED ENDLESS BEST (40)');
    expect(tied.calloutText).toContain('1 PT TO BEAT');

    // 1 below revived best: 39 vs 40 => 2 pts to beat (40 - 39 + 1 = 2)
    const oneBelow = buildRevivalDialogModel({
      score: 39,
      tier: 3,
      shards: 30,
      revivesUsed: 0,
      maxRevives: 2,
      nextReviveShardCost: 25,
      topRevivedEndless: revivedEntries,
      classicRunScore: 39,
    });
    expect(oneBelow.pointsToBeatRevivedBest).toBe(2);
    expect(oneBelow.isNearRevivedBest).toBe(true);
    expect(oneBelow.calloutTone).toBe('near');
    expect(oneBelow.calloutText).toContain('2 PTS TO BEAT REVIVED ENDLESS BEST (40)');

    // Boundary of near-record window (10 pts to beat => score = 40 - 10 + 1 = 31)
    const atBoundary = buildRevivalDialogModel({
      score: 40 - NEAR_REVIVED_RECORD_WINDOW + 1,
      tier: 3,
      shards: 30,
      revivesUsed: 0,
      maxRevives: 2,
      nextReviveShardCost: 25,
      topRevivedEndless: revivedEntries,
      classicRunScore: 31,
    });
    expect(atBoundary.pointsToBeatRevivedBest).toBe(NEAR_REVIVED_RECORD_WINDOW);
    expect(atBoundary.calloutTone).toBe('near');

    // Outside near-record window (11 pts to beat => calm neutral copy)
    const farBehind = buildRevivalDialogModel({
      score: 40 - NEAR_REVIVED_RECORD_WINDOW,
      tier: 3,
      shards: 30,
      revivesUsed: 0,
      maxRevives: 2,
      nextReviveShardCost: 25,
      topRevivedEndless: revivedEntries,
      classicRunScore: 30,
    });
    expect(farBehind.pointsToBeatRevivedBest).toBe(NEAR_REVIVED_RECORD_WINDOW + 1);
    expect(farBehind.isNearRevivedBest).toBe(false);
    expect(farBehind.calloutTone).toBe('neutral');
    expect(farBehind.calloutText).toContain('Revived Endless Best: 40');

    // Already past previous Revived Endless Best
    const beating = buildRevivalDialogModel({
      score: 45,
      tier: 4,
      shards: 60,
      revivesUsed: 1,
      maxRevives: 2,
      nextReviveShardCost: 50,
      topRevivedEndless: revivedEntries,
      classicRunScore: 32,
    });
    expect(beating.pointsToBeatRevivedBest).toBe(0);
    expect(beating.calloutTone).toBe('beating');
    expect(beating.calloutText).toContain('NEW REVIVED ENDLESS BEST IN PROGRESS');
    expect(beating.revivalBadgeText).toBe('FINAL REVIVAL • 2 OF 2');
    expect(beating.separationNote).toContain('Classic score (32) stays locked');
  });

  it('never references Classic Best or Classic-only milestones and clearly shows cost, simulated ad, affordability, and separation', () => {
    // Score 99 with no Revived Endless Best must NOT claim "1 pt to Black Hole (100)" or mention Classic Best
    const model = buildRevivalDialogModel({
      score: 99,
      tier: 9,
      shards: 10,
      revivesUsed: 0,
      maxRevives: 2,
      nextReviveShardCost: 25,
      topRevivedEndless: [],
      classicRunScore: 99,
    });

    expect(model.revivedEndlessBest).toBe(0);
    expect(model.pointsToBeatRevivedBest).toBeNull();
    expect(model.calloutTone).toBe('neutral');
    expect(model.calloutText.toLowerCase()).not.toContain('classic');
    expect(model.calloutText.toLowerCase()).not.toContain('black hole');
    expect(model.calloutText.toLowerCase()).not.toContain('celestial');

    // Separation copy explicitly clarifies Classic is already saved and revives never update Classic
    expect(model.separationNote).toContain('Classic score (99) is already saved');
    expect(model.separationNote).toContain('never updates Classic');

    // Unaffordable status & simulated ad count clearly shown
    expect(model.canAffordShards).toBe(false);
    expect(model.shardShortfall).toBe(15);
    expect(model.affordStatusText).toBe('NEED 15 MORE ◆');
    expect(model.adButtonLabel).toContain('1 AD');
    expect(model.adButtonLabel).toContain('SIMULATED');
    expect(model.shardsButtonLabel).toContain('25 SHARDS');
    expect(model.shardsButtonLabel).toContain('NEED 15 MORE ◆');
    expect(model.retryButtonLabel).toBe('TRY AGAIN (FREE)');
    expect(model.finishButtonLabel).toBe('FINISH & VIEW RESULTS');

    // Affordable case at Revival 2 (50 shards)
    const affordableFinal = buildRevivalDialogModel({
      score: 25,
      tier: 2,
      shards: 50,
      revivesUsed: 1,
      maxRevives: 2,
      nextReviveShardCost: 50,
      topRevivedEndless: [],
      classicRunScore: 14,
    });
    expect(affordableFinal.canAffordShards).toBe(true);
    expect(affordableFinal.affordStatusText).toBe('AFFORDABLE • 50 ◆');
    expect(affordableFinal.shardsButtonLabel).toBe('USE 50 SHARDS & CONTINUE');
    expect(affordableFinal.revivalNumber).toBe(2);
    expect(affordableFinal.isFinalRevival).toBe(true);
  });

  it('enforces no first-jump protection, max 2 revivals, no double spend, no Daily/Challenge revives, and safe ad cancel/fail', () => {
    const engine = new OrbitSnapEngine({
      todayFn: () => '2026-12-22',
    });
    engine.stats.onboardingCompleted = true;
    engine.stats.firstRunRecoveryUsed = true;
    engine.stats.shards = 25;

    // Start Endless run, score 1+, crash
    engine.startRunInMode('endless');
    aimAndSnap(engine);
    expect(engine.score).toBeGreaterThan(0);
    forceMissCrash(engine);
    expect(engine.phase).toBe('gameover');
    expect(engine.canReviveCurrentRun()).toBe(true);
    expect(engine.getNextReviveShardCost()).toBe(25);

    // 1) Cancelled or failed simulated ad NEVER spends shards, NEVER consumes a revive, stays eligible
    const simAds = new SimulatedRewardedAdController();
    let rewarded = 0;
    let aborted = 0;
    const cancelSession = simAds.start({
      placement: 'endless_revive',
      rewardLabel: 'Revive 1',
      onReward: () => {
        rewarded += 1;
      },
      onSettled: (outcome) => {
        if (outcome !== 'completed') aborted += 1;
      },
    });
    expect(cancelSession).not.toBeNull();
    simAds.cancel(cancelSession!.sessionId);
    const failSession = simAds.start({
      placement: 'endless_revive',
      rewardLabel: 'Revive 1',
      onReward: () => {
        rewarded += 1;
      },
      onSettled: (outcome) => {
        if (outcome !== 'completed') aborted += 1;
      },
    });
    expect(failSession).not.toBeNull();
    simAds.fail(failSession!.sessionId);
    expect(rewarded).toBe(0);
    expect(aborted).toBe(2);
    expect(engine.stats.shards).toBe(25);
    expect(engine.getSnapshot().revivesUsed).toBe(0);
    expect(engine.canReviveCurrentRun()).toBe(true);

    // 2) First revive via shards (25) — no double spend, no first-jump protection
    const rev1 = engine.reviveRun('shards');
    expect(rev1.ok).toBe(true);
    expect(engine.stats.shards).toBe(0);
    expect(engine.getSnapshot().reviveShieldActive).toBe(false);
    // Attempt immediate duplicate spend while playing => rejected with 0 extra spend
    const dupSpend = engine.reviveRun('shards');
    expect(dupSpend.ok).toBe(false);
    expect(engine.stats.shards).toBe(0);

    // Finish 3s frozen countdown then miss immediately => must crash immediately (no first-jump shield)
    for (let i = 0; i < 200 && engine.getSnapshot().reviveCountdown > 0; i++) {
      engine.update(1 / 60);
    }
    forceMissCrash(engine);
    expect(engine.phase).toBe('gameover');
    expect(engine.getSnapshot().revivesUsed).toBe(1);
    expect(engine.getNextReviveShardCost()).toBe(50);

    // Insufficient shards (0 < 50) rejected safely without going negative
    const poorTry = engine.reviveRun('shards');
    expect(poorTry.ok).toBe(false);
    expect(engine.stats.shards).toBe(0);

    // 3) Final revive (2 of 2) via simulated ad — still no first-jump protection
    const rev2 = engine.reviveRun('ad');
    expect(rev2.ok).toBe(true);
    expect(engine.getSnapshot().revivesUsed).toBe(2);
    expect(engine.getSnapshot().reviveShieldActive).toBe(false);
    for (let i = 0; i < 200 && engine.getSnapshot().reviveCountdown > 0; i++) {
      engine.update(1 / 60);
    }
    forceMissCrash(engine);
    expect(engine.phase).toBe('gameover');
    // No extra lives beyond max 2
    expect(engine.canReviveCurrentRun()).toBe(false);
    expect(engine.reviveRun('ad').ok).toBe(false);

    // 4) Daily Challenge never permits revival
    engine.stats.shards = 200;
    engine.startRunInMode('daily');
    aimAndSnap(engine);
    forceMissCrash(engine);
    expect(engine.phase).toBe('gameover');
    expect(engine.canReviveCurrentRun()).toBe(false);
    expect(engine.reviveRun('ad').ok).toBe(false);
    expect(engine.reviveRun('shards').ok).toBe(false);

    // 5) Ghost Challenge never permits revival
    engine.startChallenge({
      id: 'ch-revive-test',
      seed: 'endless-123',
      challengerName: 'Rival',
      targetScore: 10,
      targetMaxRing: 5,
      targetDuration: 8,
      timeline: [{ ringIndex: 1, x: 0, y: -150, t: 0.9 }],
    });
    aimAndSnap(engine);
    forceMissCrash(engine);
    expect(engine.phase).toBe('gameover');
    expect(engine.canReviveCurrentRun()).toBe(false);
    expect(engine.reviveRun('ad').ok).toBe(false);
  });

  it('identifies the integrated app, removes Classic Best revival copy, and defines tablet/phone responsive dialog rules', () => {
    expect(APP_VERSION_LABEL).toBe('Alpha 1.9.7');
    const html = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8');
    const mainSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/main.ts'), 'utf8');
    const css = fs.readFileSync(path.resolve(process.cwd(), 'src/styles.css'), 'utf8');

    expect(html).toContain('2.3.4 · Build 39');
    expect(html).toContain('id="sc-separation-note"');
    expect(html).toContain('id="sc-afford-status"');
    expect(html).toContain('sc-free-row');

    // Old Classic Best contamination helper removed; double-tap & post-abort guard present
    expect(mainSrc).not.toContain('computeNextMilestoneGapText');
    expect(mainSrc).toContain('buildRevivalDialogModel');
    expect(mainSrc).toContain('secondChanceGuardUntil = performance.now() + 300');

    // Tablet portrait/landscape, compact phone Game Over, short landscape phone, and narrow 320px responsive breakpoints present
    expect(css).toContain('@media (min-width: 680px) and (min-height: 540px)');
    expect(css).toContain('@media (max-height: 620px)');
    expect(css).toContain('@media (orientation: landscape) and (min-width: 760px) and (max-height: 860px)');
    expect(css).toContain('max-height: min(calc(100dvh - 48px), 712px)');
    expect(css).toContain('@media (orientation: landscape) and (max-height: 520px)');
    expect(css).toContain('@media (max-width: 350px)');
    expect(css).toContain('max-height: calc(100dvh - 24px)');
  });
});

