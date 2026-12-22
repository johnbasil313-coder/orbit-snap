import { beforeEach, describe, expect, it } from 'vitest';
import { SimulatedRewardedAdController } from '../src/game/ads';
import { ORB_SKINS, SHOP_AUDIO_THEMES, SHOP_TRAILS } from '../src/game/constants';
import {
  ALL_ORBS,
  ALL_TRAILS,
  DAILY_AD_BONUS_SHARDS,
  LEGENDARY_SET,
  MAX_REVIVES_PER_RUN,
  ORB_RENTAL_COST,
  PROFILE_FRAMES,
  REVIVE_COUNTDOWN_SECONDS,
  REVIVE_SHARD_COSTS,
  TRAIL_COLORS,
  getEffectiveOrbId,
  getEffectiveTrailId,
  isOrbPermanentlyUnlocked,
  isTrailPermanentlyUnlocked,
} from '../src/game/cosmetics';
import { OrbitSnapEngine } from '../src/game/engine';
import { computePerfectLaunchAngle, getOrbitPosition } from '../src/game/math';
import { loadStats, saveStats } from '../src/game/storage';
import type { ChallengeData } from '../src/game/types';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
  };
}

/** Forces an immediate valid miss crash in Endless/Daily/Challenge by launching away from target */
function forceMissedCrash(engine: OrbitSnapEngine): void {
  if (engine.phase !== 'playing') return;
  for (let s = 0; s < 30; s++) engine.update(0.02);
  const ring = engine.getCurrentRing();
  const next = engine.rings[engine.currentRingIndex + 1];
  const ideal = computePerfectLaunchAngle(ring.x, ring.y, ring.radius, ring.direction, next.x, next.y);
  const angleAway = (ideal ?? 0) + Math.PI;
  engine.orb.mode = 'orbit';
  engine.orb.angle = angleAway;
  const pos = getOrbitPosition(ring.x, ring.y, ring.radius, angleAway);
  engine.orb.x = pos.x;
  engine.orb.y = pos.y;
  engine.handleTap();
  for (let i = 0; i < 240 && engine.phase === 'playing' && (engine.orb.mode as string) === 'flying'; i++) {
    engine.update(0.025);
  }
}

/** Performs one clean guaranteed snap to the next ring */
function performCleanSnap(engine: OrbitSnapEngine): void {
  if (engine.reviveCountdown > 0) {
    for (let s = 0; s < 170 && engine.reviveCountdown > 0; s++) engine.update(0.02);
  }
  for (let s = 0; s < 30; s++) engine.update(0.02);
  const ring = engine.getCurrentRing();
  const next = engine.rings[engine.currentRingIndex + 1];
  next.driftAmp = 0;
  next.blockers = [];
  engine.laserGates = [];
  engine.gravityWells = [];
  const ideal = computePerfectLaunchAngle(ring.x, ring.y, ring.radius, ring.direction, next.x, next.y);
  if (ideal === null) return;
  engine.orb.mode = 'orbit';
  engine.orb.angle = ideal;
  const pos = getOrbitPosition(ring.x, ring.y, ring.radius, ideal);
  engine.orb.x = pos.x;
  engine.orb.y = pos.y;
  engine.handleTap();
  for (let i = 0; i < 180 && engine.phase === 'playing' && (engine.orb.mode as string) === 'flying'; i++) {
    engine.update(0.016);
  }
}

beforeEach(() => {
  const storage = createMemoryStorage();
  Object.defineProperty(globalThis, 'localStorage', {
    value: storage,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, 'window', {
    value: { localStorage: storage },
    configurable: true,
    writable: true,
  });
});

describe('Alpha 1.4–1.5 Phase 1: Expanded Mobile Shop, Cosmetics, Simulated Ads, Trials & Bundles', () => {
  it('retains all legacy inventory and provides >=12 orbs (13) and >=15 trails (15) with exact prices & milestones', () => {
    expect(ORB_SKINS.map((s) => s.id)).toEqual(['pulse', 'solar', 'ghost', 'prism']);
    expect(SHOP_TRAILS.map((t) => t.cost)).toEqual([0, 8, 12, 18]);
    expect(SHOP_AUDIO_THEMES.map((a) => a.cost)).toEqual([0, 10, 15]);

    expect(ALL_ORBS.length).toBeGreaterThanOrEqual(12);
    expect(ALL_TRAILS.length).toBeGreaterThanOrEqual(15);

    const orbById = new Map(ALL_ORBS.map((o) => [o.id, o]));
    expect(orbById.get('inferno')?.shardCost).toBe(25);
    expect(orbById.get('frost')?.shardCost).toBe(40);
    expect(orbById.get('terra')?.shardCost).toBe(60);
    expect(orbById.get('saturn')?.shardCost).toBe(80);
    expect(orbById.get('eclipse')?.shardCost).toBe(100);
    expect(orbById.get('thunder_god')?.adCost).toBe(3);
    expect(orbById.get('galaxy')?.adCost).toBe(5);
    expect(orbById.get('black_hole')?.unlockKind).toBe('milestone');
    expect(orbById.get('celestial_king')?.unlockKind).toBe('milestone');

    const trailById = new Map(ALL_TRAILS.map((t) => [t.id, t]));
    expect(trailById.get('firestorm')?.cost).toBe(15);
    expect(trailById.get('aurora')?.cost).toBe(25);
    expect(trailById.get('ice_shatter')?.cost).toBe(35);
    expect(trailById.get('rainbow_rush')?.cost).toBe(50);
    expect(trailById.get('solar_flare')?.cost).toBe(75);
    expect(trailById.get('cosmic_dust')?.cost).toBe(100);
    expect(trailById.get('winter_solstice')?.cost).toBe(100);
    expect(trailById.get('winter_solstice')?.seasonalTag).toBeTruthy();
    expect(trailById.get('phantom')?.adCost).toBe(2);
    expect(trailById.get('dragon_breath')?.adCost).toBe(3);
    expect(trailById.get('supernova')?.adCost).toBe(5);
    expect(trailById.get('dark_matter')?.roundMilestone).toBe(10);

    expect(ORB_RENTAL_COST).toBe(10);
    expect(TRAIL_COLORS.filter((c) => c.cost > 0).every((c) => c.cost === 20)).toBe(true);
    expect(PROFILE_FRAMES.filter((f) => f.cost > 0).every((f) => f.cost === 50)).toBe(true);
    expect(LEGENDARY_SET.cost).toBe(250);
  });

  it('credits simulated rewarded ads strictly once on complete, and never on cancel, failure, or duplicate complete', () => {
    const controller = new SimulatedRewardedAdController();
    let credits = 0;

    // 1. Cancel grants 0
    const s1 = controller.start({
      placement: 'daily_shard_bonus',
      rewardLabel: '+15 shards',
      onReward: () => {
        credits += 15;
      },
    });
    expect(s1).not.toBeNull();
    expect(controller.cancel(s1!.sessionId)).toBe(true);
    expect(credits).toBe(0);
    expect(controller.complete(s1!.sessionId)).toBe(false);
    expect(credits).toBe(0);

    // 2. Failure grants 0
    const s2 = controller.start({
      placement: 'endless_revive',
      rewardLabel: 'Revive',
      onReward: () => {
        credits += 1;
      },
    });
    expect(controller.fail(s2!.sessionId)).toBe(true);
    expect(credits).toBe(0);
    expect(controller.complete(s2!.sessionId)).toBe(false);

    // 3. Complete credits EXACTLY ONCE even if called repeatedly
    const s3 = controller.start({
      placement: 'orb_trial_unlock',
      rewardLabel: 'Thunder God Trial',
      onReward: () => {
        credits += 100;
      },
    });
    expect(controller.complete(s3!.sessionId)).toBe(true);
    expect(controller.complete(s3!.sessionId)).toBe(false);
    expect(credits).toBe(100);
  });

  it('supports 3-run ad trial counting toward permanent ad unlock and persists across reload', () => {
    const engine = new OrbitSnapEngine({ requireExplicitPlayStart: true });
    engine.stats.onboardingCompleted = true;

    // Watch 1 simulated ad for Thunder God (3 ads total)
    const r1 = engine.creditSimulatedAdForOrb('thunder_god');
    expect(r1.ok).toBe(true);
    expect(r1.progress).toBe(1);
    expect(r1.required).toBe(3);
    expect(r1.permanentlyUnlocked).toBe(false);
    expect(engine.stats.activeOrbTrial).toMatchObject({
      itemId: 'thunder_god',
      runsRemaining: 3,
      source: 'ad_trial',
    });
    expect(getEffectiveOrbId(engine.stats)).toBe('thunder_god');

    // Reload engine from localStorage — progress & trial persist
    const reloaded = new OrbitSnapEngine({ requireExplicitPlayStart: true });
    expect(reloaded.stats.adUnlockProgress['thunder_god']).toBe(1);
    expect(reloaded.stats.activeOrbTrial?.runsRemaining).toBe(3);
    expect(getEffectiveOrbId(reloaded.stats)).toBe('thunder_god');

    // Complete 2 more simulated ads -> permanent unlock
    const r2 = reloaded.creditSimulatedAdForOrb('thunder_god');
    expect(r2.progress).toBe(2);
    expect(r2.permanentlyUnlocked).toBe(false);
    const r3 = reloaded.creditSimulatedAdForOrb('thunder_god');
    expect(r3.progress).toBe(3);
    expect(r3.permanentlyUnlocked).toBe(true);
    expect(isOrbPermanentlyUnlocked('thunder_god', reloaded.stats)).toBe(true);
    expect(reloaded.stats.selectedSkin).toBe('thunder_god');
    expect(reloaded.stats.activeOrbTrial).toBeNull();

    // Trail ad unlock: Phantom (2 ads)
    const t1 = reloaded.creditSimulatedAdForTrail('phantom');
    expect(t1.progress).toBe(1);
    expect(getEffectiveTrailId(reloaded.stats)).toBe('phantom');
    expect(reloaded.stats.activeTrailTrial?.runsRemaining).toBe(3);
    const t2 = reloaded.creditSimulatedAdForTrail('phantom');
    expect(t2.permanentlyUnlocked).toBe(true);
    expect(isTrailPermanentlyUnlocked('phantom', reloaded.stats)).toBe(true);
  });

  it('requires optional simulated ad progress for Thunder God, Galaxy, Phantom, Dragon Breath & Supernova regardless of shard balance', () => {
    const engine = new OrbitSnapEngine({ requireExplicitPlayStart: true });
    engine.stats.shards = 9999;

    // Even with 9,999 shards, permanent shard purchase MUST be rejected for all 5 ad-unlock items
    const adOrbs: readonly ['thunder_god' | 'galaxy', number][] = [
      ['thunder_god', 3],
      ['galaxy', 5],
    ];
    for (const [orbId, required] of adOrbs) {
      const attempt = engine.buyOrEquipOrb(orbId);
      expect(attempt.ok).toBe(false);
      expect(isOrbPermanentlyUnlocked(orbId, engine.stats)).toBe(false);
      expect(engine.stats.shards).toBe(9999);

      // Even temporary 10-shard rental does NOT permanently unlock the orb
      const rent = engine.rentOrbForShards(orbId);
      expect(rent.ok).toBe(true);
      expect(isOrbPermanentlyUnlocked(orbId, engine.stats)).toBe(false);
      engine.stats.shards = 9999;

      // Only reaching required simulated ad count permanently unlocks it
      for (let i = 1; i < required; i++) {
        const step = engine.creditSimulatedAdForOrb(orbId);
        expect(step.permanentlyUnlocked).toBe(false);
        expect(isOrbPermanentlyUnlocked(orbId, engine.stats)).toBe(false);
      }
      const finalStep = engine.creditSimulatedAdForOrb(orbId);
      expect(finalStep.permanentlyUnlocked).toBe(true);
      expect(isOrbPermanentlyUnlocked(orbId, engine.stats)).toBe(true);
    }

    const adTrails: readonly ['phantom' | 'dragon_breath' | 'supernova', number][] = [
      ['phantom', 2],
      ['dragon_breath', 3],
      ['supernova', 5],
    ];
    for (const [trailId, required] of adTrails) {
      const attempt = engine.buyOrEquipTrail(trailId);
      expect(attempt.ok).toBe(false);
      expect(isTrailPermanentlyUnlocked(trailId, engine.stats)).toBe(false);
      expect(engine.stats.shards).toBe(9999);

      for (let i = 1; i < required; i++) {
        const step = engine.creditSimulatedAdForTrail(trailId);
        expect(step.permanentlyUnlocked).toBe(false);
        expect(isTrailPermanentlyUnlocked(trailId, engine.stats)).toBe(false);
      }
      const finalStep = engine.creditSimulatedAdForTrail(trailId);
      expect(finalStep.permanentlyUnlocked).toBe(true);
      expect(isTrailPermanentlyUnlocked(trailId, engine.stats)).toBe(true);
    }
  });

  it('supports 10-shard orb rental, 20-shard trail color, 50-shard animated frame, 250-shard legendary set & once-daily bonus', () => {
    const engine = new OrbitSnapEngine({ requireExplicitPlayStart: true });
    engine.stats.onboardingCompleted = true;
    engine.stats.shards = 400;
    saveStats(engine.stats);

    // 10-shard orb rental for locked orb (Saturn)
    const rent = engine.rentOrbForShards('saturn');
    expect(rent.ok).toBe(true);
    expect(engine.stats.shards).toBe(390);
    expect(getEffectiveOrbId(engine.stats)).toBe('saturn');
    expect(engine.stats.activeOrbTrial?.runsRemaining).toBe(3);

    // 20-shard trail color tint
    const colorRes = engine.buyOrEquipTrailColor('crimson_blaze');
    expect(colorRes.ok).toBe(true);
    expect(colorRes.bought).toBe(true);
    expect(engine.stats.shards).toBe(370);
    expect(engine.stats.selectedTrailColor).toBe('crimson_blaze');

    // 50-shard animated profile frame
    const frameRes = engine.buyOrEquipProfileFrame('plasma_pulse');
    expect(frameRes.ok).toBe(true);
    expect(frameRes.bought).toBe(true);
    expect(engine.stats.shards).toBe(320);
    expect(engine.stats.selectedProfileFrame).toBe('plasma_pulse');

    // 250-shard Legendary Set unlocks & equips Eclipse + Cosmic Dust + Royal Gold + Solar Halo
    const legRes = engine.buyLegendarySet();
    expect(legRes.ok).toBe(true);
    expect(legRes.bought).toBe(true);
    expect(engine.stats.shards).toBe(70);
    expect(engine.stats.legendarySetOwned).toBe(true);
    expect(engine.stats.ownedOrbs).toContain('eclipse');
    expect(engine.stats.ownedTrails).toContain('cosmic_dust');
    expect(engine.stats.ownedTrailColors).toContain('royal_gold');
    expect(engine.stats.ownedProfileFrames).toContain('solar_halo');
    expect(engine.stats.selectedSkin).toBe('eclipse');
    expect(engine.stats.selectedTrail).toBe('cosmic_dust');
    expect(engine.stats.selectedTrailColor).toBe('royal_gold');
    expect(engine.stats.selectedProfileFrame).toBe('solar_halo');

    // Optional daily bonus shards (once per day)
    expect(engine.canClaimDailyAdBonus()).toBe(true);
    const b1 = engine.claimDailyAdBonus();
    expect(b1.ok).toBe(true);
    expect(b1.amount).toBe(DAILY_AD_BONUS_SHARDS);
    expect(engine.stats.shards).toBe(70 + DAILY_AD_BONUS_SHARDS);
    expect(engine.canClaimDailyAdBonus()).toBe(false);
    const b2 = engine.claimDailyAdBonus();
    expect(b2.ok).toBe(false);
  });

  it('unlocks Round 10 Dark Matter trail and 100/200 Classic score orbs strictly by Classic milestones', () => {
    const engine = new OrbitSnapEngine({ requireExplicitPlayStart: true });
    expect(isOrbPermanentlyUnlocked('black_hole', engine.stats)).toBe(false);
    expect(isOrbPermanentlyUnlocked('celestial_king', engine.stats)).toBe(false);
    expect(isTrailPermanentlyUnlocked('dark_matter', engine.stats)).toBe(false);

    // Revived 150 score with Classic 74 MUST NOT unlock Black Hole (100 Classic pts)
    engine.stats.bestScore = 74;
    engine.stats.topRevivedEndless = [
      {
        score: 150,
        date: '2026-12-21',
        orb: 'pulse',
        round: 16,
        bestStreak: 4,
        nickname: 'Basil',
        revivesUsed: 1,
        classicScore: 74,
      },
    ];
    expect(isOrbPermanentlyUnlocked('black_hole', engine.stats)).toBe(false);

    // Classic 100 unlocks Black Hole & Round 10 unlocks Dark Matter
    engine.stats.bestScore = 100;
    engine.stats.highestRoundReached = 10;
    expect(isOrbPermanentlyUnlocked('black_hole', engine.stats)).toBe(true);
    expect(isOrbPermanentlyUnlocked('celestial_king', engine.stats)).toBe(false);
    expect(isTrailPermanentlyUnlocked('dark_matter', engine.stats)).toBe(true);

    // Classic 200 unlocks Celestial King
    engine.stats.bestScore = 200;
    expect(isOrbPermanentlyUnlocked('celestial_king', engine.stats)).toBe(true);
  });
});

describe('Alpha 1.4–1.5 Phase 2: Endless Revive (74 Classic -> 110 Revived), Countdown, Shield & No-Duplicate Guards', () => {
  it('saves 74 once as Classic, revives to 110 into separate Revived Top 3, blocks ghost/Classic overwrite, and avoids duplicate XP/runs/trials', () => {
    const engine = new OrbitSnapEngine({ requireExplicitPlayStart: true });
    engine.stats.onboardingCompleted = true;
    engine.stats.firstRunRecoveryUsed = true;
    engine.stats.guestNickname = 'Basil';
    engine.stats.shards = 100;
    // Also rent an orb (3 runs) to prove revives do NOT double-decrement trial runs
    engine.rentOrbForShards('inferno');
    expect(engine.stats.activeOrbTrial?.runsRemaining).toBe(3);
    const shardsBeforeRun = engine.stats.shards; // 90
    const xpBeforeRun = engine.stats.xp;

    engine.startSelectedMode();
    expect(engine.phase).toBe('playing');

    // Simulate reaching Classic score 74 with 10 jumps and 3 shards collected
    engine.score = 74;
    engine.successfulJumps = 10;
    engine.maxRunStreak = 4;
    engine.runShards = 3;
    engine.tier = 7;
    engine.runGhostTimeline = [
      { ringIndex: 0, x: 200, y: 0, t: 0 },
      { ringIndex: 5, x: 200, y: -900, t: 6.2 },
      { ringIndex: 10, x: 200, y: -1800, t: 12.4 },
    ];

    // First failure at 74
    forceMissedCrash(engine);
    expect(engine.phase).toBe('gameover');

    const snap74 = engine.getSnapshot();
    expect(snap74.score).toBe(74);
    expect(snap74.classicRunScore).toBe(74);
    expect(snap74.canRevive).toBe(true);
    expect(snap74.nextReviveShardCost).toBe(REVIVE_SHARD_COSTS[0]); // 15
    expect(engine.stats.bestScore).toBe(74);
    expect(engine.stats.topEndless[0]?.score).toBe(74);
    expect(engine.stats.topRevivedEndless).toHaveLength(0);
    expect(engine.stats.bestGhost).toHaveLength(3);
    expect(engine.stats.bestGhost?.[2]?.ringIndex).toBe(10);
    expect(engine.stats.totalRuns).toBe(1);
    expect(engine.stats.activeOrbTrial?.runsRemaining).toBe(2); // decremented ONCE

    const xpAfterFirstFail = engine.stats.xp;
    expect(xpAfterFirstFail).toBeGreaterThan(xpBeforeRun);
    const runsMissionProgressAfterFirstFail =
      engine.stats.dailyMissions.missions.find((m) => m.kind === 'runs')?.progress ?? 0;

    // Optional post-run shard doubling test? Hold off until final crash — first test Revive #1 (25 shards in Alpha 1.6)
    const rev1 = engine.reviveRun('shards');
    expect(rev1.ok).toBe(true);
    expect(rev1.revivesUsed).toBe(1);
    expect(engine.stats.shards).toBe(shardsBeforeRun - REVIVE_SHARD_COSTS[0]);
    expect(engine.phase).toBe('playing');
    expect(engine.score).toBe(74);
    expect(engine.reviveCountdown).toBeCloseTo(REVIVE_COUNTDOWN_SECONDS, 2);
    // Alpha 1.5.1+: NO automatic first-jump protection shield after revival
    expect(engine.reviveJumpShield).toBe(false);
    expect(engine.getSnapshot().reviveShieldActive).toBe(false);
    expect(engine.feverShield).toBe(false);

    // Double-spend guard: calling reviveRun again while playing must fail without deducting shards
    expect(engine.reviveRun('shards').ok).toBe(false);
    expect(engine.stats.shards).toBe(shardsBeforeRun - REVIVE_SHARD_COSTS[0]);

    // During 3s countdown, world stays frozen and taps are ignored
    const angleBeforeCountdown = engine.orb.angle;
    engine.handleTap();
    expect(engine.orb.mode).toBe('orbit');
    for (let s = 0; s < 30; s++) engine.update(0.05); // 1.5s elapsed
    expect(engine.reviveCountdown).toBeCloseTo(1.5, 1);
    expect(engine.orb.angle).toBeCloseTo(angleBeforeCountdown, 5);
    engine.handleTap();
    expect(engine.orb.mode).toBe('orbit');

    // Finish 3s countdown -> play resumes cleanly on last safe orbit with zero jump shield
    for (let s = 0; s < 35; s++) engine.update(0.05); // 1.75s more
    expect(engine.reviveCountdown).toBe(0);
    expect(engine.reviveJumpShield).toBe(false);

    // Advance revived run to score 110 (e.g. +36 points, +4 jumps)
    engine.score = 110;
    engine.successfulJumps = 14;
    engine.tier = 11;

    // Second failure at 110 counts IMMEDIATELY (no first-jump shield intercept!)
    forceMissedCrash(engine);
    expect(engine.phase).toBe('gameover');

    const snap110 = engine.getSnapshot();
    expect(snap110.score).toBe(110);
    expect(snap110.classicRunScore).toBe(74);
    expect(snap110.revivesUsed).toBe(1);
    expect(snap110.canRevive).toBe(true);
    expect(snap110.nextReviveShardCost).toBe(REVIVE_SHARD_COSTS[1]); // 30
    expect(snap110.runAssisted).toBe(true);
    expect(snap110.assistReasons).toContain('revive');
    expect(snap110.revivedRunRank).toBe(1);

    // CRITICAL: Classic leaderboard, bestScore & bestGhost MUST remain strictly at 74!
    expect(engine.stats.bestScore).toBe(74);
    expect(engine.stats.topEndless).toHaveLength(1);
    expect(engine.stats.topEndless[0].score).toBe(74);
    expect(engine.stats.bestGhost).toHaveLength(3);
    expect(engine.stats.bestGhost?.[2]?.ringIndex).toBe(10);
    expect(isOrbPermanentlyUnlocked('black_hole', engine.stats)).toBe(false);

    // Separate Revived Top 3 gets 110 with classicScore 74
    expect(engine.stats.topRevivedEndless).toHaveLength(1);
    expect(engine.stats.topRevivedEndless[0].score).toBe(110);
    expect(engine.stats.topRevivedEndless[0].classicScore).toBe(74);
    expect(engine.stats.topRevivedEndless[0].revivesUsed).toBe(1);
    expect(engine.stats.topRevivedEndless[0].nickname).toBe('Basil');

    // NO duplicate totalRuns, NO duplicate trial decrement, NO duplicate "Complete N runs" mission credit
    expect(engine.stats.totalRuns).toBe(1);
    expect(engine.stats.activeOrbTrial?.runsRemaining).toBe(2);
    const runsMissionProgressAfterReviveFail =
      engine.stats.dailyMissions.missions.find((m) => m.kind === 'runs')?.progress ?? 0;
    expect(runsMissionProgressAfterReviveFail).toBe(runsMissionProgressAfterFirstFail);

    // Revive #2 (final revive via simulated ad) -> allowed, no jump shield, then 3rd revive MUST be blocked
    const rev2 = engine.reviveRun('ad');
    expect(rev2.ok).toBe(true);
    expect(rev2.revivesUsed).toBe(MAX_REVIVES_PER_RUN);
    expect(engine.reviveJumpShield).toBe(false);
    expect(engine.getSnapshot().reviveShieldActive).toBe(false);
    for (let s = 0; s < 65; s++) engine.update(0.05); // clear 3s countdown
    performCleanSnap(engine);

    // Crash after final revive -> immediately ineligible for any further revives
    forceMissedCrash(engine);
    expect(engine.phase).toBe('gameover');
    expect(engine.canReviveCurrentRun()).toBe(false);
    expect(engine.reviveRun('shards').ok).toBe(false);
    expect(engine.reviveRun('ad').ok).toBe(false);
    // Same run updated its Revived Top 3 slot in-place (not duplicated!)
    expect(engine.stats.topRevivedEndless).toHaveLength(1);
    expect(engine.stats.topRevivedEndless[0].revivesUsed).toBe(2);
    expect(engine.stats.totalRuns).toBe(1);
    expect(engine.stats.activeOrbTrial?.runsRemaining).toBe(2);

    // Post-run shard doubling works EXACTLY ONCE per run
    expect(engine.getSnapshot().canDoubleRunShards).toBe(true);
    const shardsBeforeDouble = engine.stats.shards;
    const runShardsBeforeDouble = engine.runShards;
    const dbl1 = engine.doubleCurrentRunShards();
    expect(dbl1.ok).toBe(true);
    expect(dbl1.bonusAdded).toBe(runShardsBeforeDouble);
    expect(engine.runShards).toBe(runShardsBeforeDouble * 2);
    expect(engine.stats.shards).toBe(shardsBeforeDouble + runShardsBeforeDouble);
    expect(engine.getSnapshot().canDoubleRunShards).toBe(false);
    expect(engine.doubleCurrentRunShards().ok).toBe(false);

    // Persist & reload cleanly
    const reloaded = new OrbitSnapEngine({ requireExplicitPlayStart: true });
    expect(reloaded.stats.bestScore).toBe(74);
    expect(reloaded.stats.topEndless[0].score).toBe(74);
    expect(reloaded.stats.topRevivedEndless[0].score).toBe(engine.stats.topRevivedEndless[0].score);
    expect(reloaded.stats.topRevivedEndless[0].classicScore).toBe(74);
  });

  it('Alpha 1.5.1: counts immediate miss right after BOTH shard and ad revivals (revive 1 & 2), never replenishes Prism shield, and preserves introductory free recovery', () => {
    // Test BOTH payment methods ('shards' and 'ad') across revive #1 and revive #2
    for (const payment of ['shards', 'ad'] as const) {
      localStorage.clear();
      const engine = new OrbitSnapEngine({ requireExplicitPlayStart: true });
      engine.stats.onboardingCompleted = true;
      engine.stats.firstRunRecoveryUsed = true;
      engine.stats.bestScore = 60; // unlocks Prism orb
      engine.stats.bestStreak = 5;
      engine.stats.shards = 100;
      engine.selectSkin('prism');

      engine.startSelectedMode();
      // Prism starts run with starting shield intact (ordinary ability preserved)
      expect(engine.feverShield).toBe(true);
      expect(engine.getActivePerks().captureRadiusMult).toBeGreaterThan(1);

      engine.score = 35;
      engine.successfulJumps = 5;
      forceMissedCrash(engine);
      expect(engine.phase).toBe('gameover');
      expect(engine.feverShield).toBe(false);
      expect(engine.canReviveCurrentRun()).toBe(true);

      // Cancelled / failed simulated ad leaves Second Chance state intact without charging or using a revival
      if (payment === 'ad') {
        const simAds = new SimulatedRewardedAdController();
        const sCancel = simAds.start({
          placement: 'endless_revive',
          rewardLabel: 'Second Chance 1/2',
          onReward: () => {
            engine.reviveRun('ad');
          },
        });
        expect(simAds.cancel(sCancel!.sessionId)).toBe(true);
        expect(engine.phase).toBe('gameover');
        expect(engine.revivesUsedThisRun).toBe(0);
        expect(engine.stats.shards).toBe(100);

        const sFail = simAds.start({
          placement: 'endless_revive',
          rewardLabel: 'Second Chance 1/2',
          onReward: () => {
            engine.reviveRun('ad');
          },
        });
        expect(simAds.fail(sFail!.sessionId)).toBe(true);
        expect(engine.phase).toBe('gameover');
        expect(engine.revivesUsedThisRun).toBe(0);
        expect(engine.stats.shards).toBe(100);
      }

      // Revive #1: keeps score 35 & last safe orbit, runs 3s countdown, NO jump shield, NO Prism shield replenish
      const ringBeforeRevive1 = engine.getCurrentRing().id;
      const r1 = engine.reviveRun(payment);
      expect(r1.ok).toBe(true);
      expect(r1.revivesUsed).toBe(1);
      expect(engine.score).toBe(35);
      expect(engine.getCurrentRing().id).toBe(ringBeforeRevive1);
      expect(engine.reviveCountdown).toBeCloseTo(REVIVE_COUNTDOWN_SECONDS, 2);
      expect(engine.reviveJumpShield).toBe(false);
      expect(engine.feverShield).toBe(false); // Prism shield MUST NOT be replenished!
      expect(engine.stats.shards).toBe(payment === 'shards' ? 100 - REVIVE_SHARD_COSTS[0] : 100);

      // Finish 3s countdown, then miss IMMEDIATELY on the very next jump -> counts immediately!
      for (let s = 0; s < 65; s++) engine.update(0.05);
      expect(engine.reviveCountdown).toBe(0);
      forceMissedCrash(engine);
      expect(engine.phase).toBe('gameover');
      expect(engine.canReviveCurrentRun()).toBe(true);
      expect(engine.getNextReviveShardCost()).toBe(REVIVE_SHARD_COSTS[1]);

      // Revive #2 (final): keeps score 35 & last safe orbit, NO jump shield, NO Prism shield replenish
      const r2 = engine.reviveRun(payment);
      expect(r2.ok).toBe(true);
      expect(r2.revivesUsed).toBe(2);
      expect(engine.score).toBe(35);
      expect(engine.reviveCountdown).toBeCloseTo(REVIVE_COUNTDOWN_SECONDS, 2);
      expect(engine.reviveJumpShield).toBe(false);
      expect(engine.feverShield).toBe(false);
      expect(engine.stats.shards).toBe(
        payment === 'shards' ? 100 - REVIVE_SHARD_COSTS[0] - REVIVE_SHARD_COSTS[1] : 100
      );

      // Finish 3s countdown, then miss IMMEDIATELY on the very next jump -> counts immediately & now ineligible!
      for (let s = 0; s < 65; s++) engine.update(0.05);
      forceMissedCrash(engine);
      expect(engine.phase).toBe('gameover');
      expect(engine.canReviveCurrentRun()).toBe(false);
      expect(engine.getNextReviveShardCost()).toBeNull();
    }

    // Introductory first-run free recovery MUST remain intact for brand-new players
    localStorage.clear();
    const rookie = new OrbitSnapEngine({ requireExplicitPlayStart: true });
    expect(rookie.stats.onboardingCompleted).toBe(false);
    rookie.startSelectedMode();
    expect(rookie.freeRecoveryAvailable).toBe(true);
    forceMissedCrash(rookie);
    expect(rookie.phase).toBe('playing'); // introductory free recovery still saved rookie once!
    expect(rookie.freeRecoveryUsedThisRun).toBe(true);
  });

  it('forbids revives before tutorial, in Daily Challenge, and in Friend Challenge', () => {
    // 1. Before tutorial completion (Endless)
    const fresh = new OrbitSnapEngine({ requireExplicitPlayStart: true });
    expect(fresh.stats.onboardingCompleted).toBe(false);
    fresh.startSelectedMode();
    fresh.score = 12;
    fresh.successfulJumps = 4;
    // Exhaust free recovery first then crash
    fresh.freeRecoveryAvailable = false;
    forceMissedCrash(fresh);
    expect(fresh.phase).toBe('gameover');
    expect(fresh.canReviveCurrentRun()).toBe(false);
    expect(fresh.reviveRun('ad').ok).toBe(false);

    // 2. Daily Challenge
    const daily = new OrbitSnapEngine({ requireExplicitPlayStart: true });
    daily.stats.onboardingCompleted = true;
    daily.stats.shards = 100;
    daily.setMode('daily');
    daily.startSelectedMode();
    daily.score = 30;
    forceMissedCrash(daily);
    expect(daily.phase).toBe('gameover');
    expect(daily.canReviveCurrentRun()).toBe(false);
    expect(daily.reviveRun('shards').ok).toBe(false);

    // 3. Friend Challenge
    const chal = new OrbitSnapEngine({ requireExplicitPlayStart: true });
    chal.stats.onboardingCompleted = true;
    chal.stats.shards = 100;
    const challenge: ChallengeData = {
      id: 'test-chal-4242',
      seed: '4242',
      challengerName: 'RIVAL',
      targetScore: 25,
      targetMaxRing: 5,
      targetDuration: 5.0,
      timeline: [
        { ringIndex: 0, x: 200, y: 0, t: 0 },
        { ringIndex: 5, x: 200, y: -800, t: 5.0 },
      ],
    };
    chal.startChallenge(challenge, 'playing');
    chal.score = 20;
    forceMissedCrash(chal);
    expect(chal.phase).toBe('gameover');
    expect(chal.canReviveCurrentRun()).toBe(false);
    expect(chal.reviveRun('ad').ok).toBe(false);
  });

  it('migrates legacy Alpha 1.0–1.2.1 localStorage saves cleanly with zero resets or data loss', () => {
    const legacySave = {
      bestScore: 52,
      bestStreak: 6,
      totalRuns: 19,
      totalSnaps: 240,
      shards: 37,
      selectedSkin: 'solar',
      selectedTrail: 'lightning',
      ownedTrails: ['ribbon', 'lightning'],
      selectedAudioTheme: 'chiptune',
      ownedAudioThemes: ['synthwave', 'chiptune'],
      muted: false,
      musicMuted: true,
      dailyDate: '2026-12-20',
      dailyBestScore: 28,
      onboardingCompleted: true,
      guestNickname: 'Basil',
      xp: 310,
      selectedAura: 'stardust',
      unlockedAchievements: ['first_perfect', 'score_25'],
      topEndless: [
        { score: 52, date: '2026-12-20', orb: 'solar', round: 6, bestStreak: 6, nickname: 'Basil' },
      ],
    };
    localStorage.setItem('orbit_snap_stats_v2', JSON.stringify(legacySave));

    const migrated = loadStats();
    expect(migrated.bestScore).toBe(52);
    expect(migrated.shards).toBe(37);
    expect(migrated.selectedSkin).toBe('solar');
    expect(migrated.selectedTrail).toBe('lightning');
    expect(migrated.ownedTrails).toEqual(['ribbon', 'lightning']);
    expect(migrated.selectedAudioTheme).toBe('chiptune');
    expect(migrated.musicMuted).toBe(true);
    expect(migrated.guestNickname).toBe('Basil');
    expect(migrated.xp).toBe(310);
    expect(migrated.topEndless[0]).toMatchObject({ score: 52, nickname: 'Basil', orb: 'solar' });

    // Also verify ancient v1 key migrates without resetting score/shards
    localStorage.clear();
    localStorage.setItem('orbit_snap_stats_v1', JSON.stringify({ bestScore: 31, shards: 14 }));
    const v1Migrated = loadStats();
    expect(v1Migrated.bestScore).toBe(31);
    expect(v1Migrated.shards).toBe(14);

    // New Alpha 1.4-1.5 defaults initialized safely without wiping anything
    expect(migrated.topRevivedEndless).toEqual([]);
    expect(migrated.ownedOrbs).toEqual(['pulse']);
    expect(migrated.ownedTrailColors).toEqual(['default']);
    expect(migrated.selectedTrailColor).toBe('default');
    expect(migrated.ownedProfileFrames).toEqual(['none']);
    expect(migrated.selectedProfileFrame).toBe('none');
    expect(migrated.legendarySetOwned).toBe(false);
    expect(migrated.adUnlockProgress).toEqual({});
    expect(migrated.activeOrbTrial).toBeNull();
    expect(migrated.activeTrailTrial).toBeNull();
  });
});
