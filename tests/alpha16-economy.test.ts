import { beforeEach, describe, expect, it } from 'vitest';
import { SimulatedRewardedAdController } from '../src/game/ads';
import { getTodayDateString } from '../src/game/constants';
import {
  DAILY_AD_BONUS_SHARDS,
  MAX_DAILY_DOUBLE_SHARDS,
  ORB_RENTAL_COST,
  ORB_RENTAL_RUNS,
  REVIVE_SHARD_COSTS,
  getEffectiveOrbId,
  isOrbPermanentlyUnlocked,
} from '../src/game/cosmetics';
import { OrbitSnapEngine } from '../src/game/engine';
import { computePerfectLaunchAngle, getOrbitPosition } from '../src/game/math';
import { loadStats, STATS_STORAGE_KEY } from '../src/game/storage';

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

describe('Alpha 1.6 Local Economy Test: 25/50 Revives, 8 Daily Bonus, 3/Day ×2 Shards Cap & Once-Per-Orb Rental', () => {
  it('enforces exact Alpha 1.6 economy constants: 25/50 revives, 8 daily bonus, 3/day ×2 shards, 10-shard 3-run rental', () => {
    expect(REVIVE_SHARD_COSTS).toEqual([25, 50]);
    expect(DAILY_AD_BONUS_SHARDS).toBe(8);
    expect(MAX_DAILY_DOUBLE_SHARDS).toBe(3);
    expect(ORB_RENTAL_COST).toBe(10);
    expect(ORB_RENTAL_RUNS).toBe(3);
  });

  it('charges 25 then 50 shards for Endless revivals (or 1 optional simulated ad), persists balances, and keeps zero first-jump protection', () => {
    const engine = new OrbitSnapEngine({ requireExplicitPlayStart: true });
    engine.stats.onboardingCompleted = true;
    engine.stats.firstRunRecoveryUsed = true;
    engine.stats.shards = 80;

    engine.startSelectedMode();
    engine.score = 40;
    forceMissedCrash(engine);
    expect(engine.phase).toBe('gameover');
    expect(engine.getNextReviveShardCost()).toBe(25);

    // Revive 1: 25 shards
    const r1 = engine.reviveRun('shards');
    expect(r1.ok).toBe(true);
    expect(engine.stats.shards).toBe(55);
    expect(engine.reviveJumpShield).toBe(false);
    for (let s = 0; s < 65; s++) engine.update(0.05);
    forceMissedCrash(engine);
    expect(engine.phase).toBe('gameover');
    expect(engine.getNextReviveShardCost()).toBe(50);

    // Insufficient shards guard (set to 49 -> must fail without charging or using chance)
    engine.stats.shards = 49;
    expect(engine.reviveRun('shards').ok).toBe(false);
    expect(engine.stats.shards).toBe(49);
    expect(engine.revivesUsedThisRun).toBe(1);

    // Revive 2: 50 shards
    engine.stats.shards = 55;
    const r2 = engine.reviveRun('shards');
    expect(r2.ok).toBe(true);
    expect(engine.stats.shards).toBe(5);
    expect(engine.reviveJumpShield).toBe(false);
    for (let s = 0; s < 65; s++) engine.update(0.05);
    forceMissedCrash(engine);
    expect(engine.canReviveCurrentRun()).toBe(false);
  });

  it('grants 8 shards once per local calendar day for daily simulated ad bonus, rolls over on next day, and grants 0 on cancel/fail', () => {
    let fakeDate = '2026-12-21';
    const engine = new OrbitSnapEngine({
      requireExplicitPlayStart: true,
      todayFn: () => fakeDate,
    });
    const simAds = new SimulatedRewardedAdController();

    // Cancel & fail grant 0 shards and keep daily bonus available
    const sCancel = simAds.start({
      placement: 'daily_shard_bonus',
      rewardLabel: '+8 shards',
      onReward: () => {
        engine.claimDailyAdBonus();
      },
    });
    expect(simAds.cancel(sCancel!.sessionId)).toBe(true);
    expect(engine.stats.shards).toBe(0);
    expect(engine.canClaimDailyAdBonus()).toBe(true);

    const sFail = simAds.start({
      placement: 'daily_shard_bonus',
      rewardLabel: '+8 shards',
      onReward: () => {
        engine.claimDailyAdBonus();
      },
    });
    expect(simAds.fail(sFail!.sessionId)).toBe(true);
    expect(engine.stats.shards).toBe(0);
    expect(engine.canClaimDailyAdBonus()).toBe(true);

    // Complete credits exactly 8 shards once
    const sOk = simAds.start({
      placement: 'daily_shard_bonus',
      rewardLabel: '+8 shards',
      onReward: () => {
        engine.claimDailyAdBonus();
      },
    });
    expect(simAds.complete(sOk!.sessionId)).toBe(true);
    expect(simAds.complete(sOk!.sessionId)).toBe(false); // duplicate blocked
    expect(engine.stats.shards).toBe(8);
    expect(engine.canClaimDailyAdBonus()).toBe(false);
    expect(engine.claimDailyAdBonus().ok).toBe(false);

    // Reload same day -> still claimed
    const reloadedSameDay = new OrbitSnapEngine({
      requireExplicitPlayStart: true,
      todayFn: () => fakeDate,
    });
    expect(reloadedSameDay.stats.shards).toBe(8);
    expect(reloadedSameDay.canClaimDailyAdBonus()).toBe(false);

    // Rollover to next local calendar day -> available again!
    fakeDate = '2026-12-22';
    const nextDay = new OrbitSnapEngine({
      requireExplicitPlayStart: true,
      todayFn: () => fakeDate,
    });
    expect(nextDay.canClaimDailyAdBonus()).toBe(true);
    const nextClaim = nextDay.claimDailyAdBonus();
    expect(nextClaim.ok).toBe(true);
    expect(nextClaim.amount).toBe(8);
    expect(nextDay.stats.shards).toBe(16);
  });

  it('caps post-run ×2 earned shards to once per run AND max 3 successful claims per local day, with rollover and zero quota loss on cancel/fail', () => {
    const todayStr = getTodayDateString();
    const tomorrowDate = new Date();
    tomorrowDate.setDate(tomorrowDate.getDate() + 1);
    const tomorrowStr = `${tomorrowDate.getFullYear()}-${String(tomorrowDate.getMonth() + 1).padStart(2, '0')}-${String(tomorrowDate.getDate()).padStart(2, '0')}`;
    let fakeDate = todayStr;
    const engine = new OrbitSnapEngine({
      requireExplicitPlayStart: true,
      todayFn: () => fakeDate,
    });
    engine.stats.onboardingCompleted = true;
    engine.stats.firstRunRecoveryUsed = true;
    const simAds = new SimulatedRewardedAdController();

    const finishRunWithShards = (runShards: number) => {
      engine.resetWorld('playing');
      engine.score = 12;
      engine.runShards = runShards;
      engine.stats.shards += runShards;
      forceMissedCrash(engine);
      expect(engine.phase).toBe('gameover');
    };

    // Run 1: cancel & fail first -> MUST NOT consume quota or award shards
    finishRunWithShards(4);
    expect(engine.getSnapshot().dailyDoubleShardsRemaining).toBe(3);
    const c1 = simAds.start({
      placement: 'double_run_shards',
      rewardLabel: 'x2',
      onReward: () => {
        engine.doubleCurrentRunShards();
      },
    });
    simAds.cancel(c1!.sessionId);
    const f1 = simAds.start({
      placement: 'double_run_shards',
      rewardLabel: 'x2',
      onReward: () => {
        engine.doubleCurrentRunShards();
      },
    });
    simAds.fail(f1!.sessionId);
    expect(engine.getSnapshot().dailyDoubleShardsRemaining).toBe(3);
    expect(engine.getSnapshot().canDoubleRunShards).toBe(true);

    // Run 1 successful claim (1/3 used -> 2/3 left); duplicate same run rejected
    const ok1 = simAds.start({
      placement: 'double_run_shards',
      rewardLabel: 'x2',
      onReward: () => {
        engine.doubleCurrentRunShards();
      },
    });
    expect(simAds.complete(ok1!.sessionId)).toBe(true);
    expect(engine.doubleCurrentRunShards().ok).toBe(false);
    expect(engine.getSnapshot().dailyDoubleShardsUsed).toBe(1);
    expect(engine.getSnapshot().dailyDoubleShardsRemaining).toBe(2);

    // Run 2 successful claim (2/3 used -> 1/3 left)
    finishRunWithShards(5);
    expect(engine.doubleCurrentRunShards().ok).toBe(true);
    expect(engine.getSnapshot().dailyDoubleShardsRemaining).toBe(1);

    // Run 3 successful claim (3/3 used -> 0/3 left)
    finishRunWithShards(3);
    expect(engine.doubleCurrentRunShards().ok).toBe(true);
    expect(engine.getSnapshot().dailyDoubleShardsUsed).toBe(3);
    expect(engine.getSnapshot().dailyDoubleShardsRemaining).toBe(0);

    // Reload same day & Run 4 -> MUST be blocked (0/3 left)
    const reloaded = new OrbitSnapEngine({
      requireExplicitPlayStart: true,
      todayFn: () => fakeDate,
    });
    reloaded.stats.onboardingCompleted = true;
    reloaded.stats.firstRunRecoveryUsed = true;
    reloaded.resetWorld('playing');
    reloaded.score = 15;
    reloaded.runShards = 6;
    forceMissedCrash(reloaded);
    expect(reloaded.getSnapshot().dailyDoubleShardsRemaining).toBe(0);
    expect(reloaded.getSnapshot().canDoubleRunShards).toBe(false);
    expect(reloaded.doubleCurrentRunShards().ok).toBe(false);

    // Next local calendar day -> quota resets cleanly back to 3/3!
    fakeDate = tomorrowStr;
    const nextDay = new OrbitSnapEngine({
      requireExplicitPlayStart: true,
      todayFn: () => fakeDate,
    });
    nextDay.stats.onboardingCompleted = true;
    nextDay.stats.firstRunRecoveryUsed = true;
    nextDay.resetWorld('playing');
    nextDay.score = 15;
    nextDay.runShards = 6;
    forceMissedCrash(nextDay);
    expect(nextDay.getSnapshot().dailyDoubleShardsRemaining).toBe(3);
    expect(nextDay.getSnapshot().canDoubleRunShards).toBe(true);
    const nextRes = nextDay.doubleCurrentRunShards();
    expect(nextRes.ok).toBe(true);
    expect(nextRes.bonusAdded).toBe(6);
    expect(nextDay.getSnapshot().dailyDoubleShardsRemaining).toBe(2);
  });

  it('enforces 10-shard 3-run orb rental strictly ONCE per orb per profile, persists across reload, and preserves 1.5.1 saves/trials', () => {
    // Seed an existing Alpha 1.5.1 save with an active ad trial on thunder_god and 5 shards
    const alpha151Save = {
      bestScore: 74,
      shards: 5,
      selectedSkin: 'pulse',
      ownedOrbs: ['pulse'],
      adUnlockProgress: { thunder_god: 1 },
      activeOrbTrial: { itemId: 'thunder_god', runsRemaining: 2, source: 'ad_trial' },
      topEndless: [{ score: 74, date: '2026-12-21', orb: 'pulse', round: 8, bestStreak: 4, nickname: 'Basil' }],
      topRevivedEndless: [{ score: 110, date: '2026-12-21', orb: 'pulse', round: 12, bestStreak: 4, nickname: 'Basil', revivesUsed: 1, classicScore: 74 }],
      onboardingCompleted: true,
      firstRunRecoveryUsed: true,
    };
    localStorage.setItem(STATS_STORAGE_KEY, JSON.stringify(alpha151Save));

    const migrated = loadStats();
    expect(migrated.bestScore).toBe(74);
    expect(migrated.activeOrbTrial).toEqual({ itemId: 'thunder_god', runsRemaining: 2, source: 'ad_trial' });
    expect(migrated.rentedOrbIds).toEqual([]);
    expect(migrated.dailyDoubleShardsCount).toBe(0);

    const engine = new OrbitSnapEngine({ requireExplicitPlayStart: true });
    expect(getEffectiveOrbId(engine.stats)).toBe('thunder_god');

    // Insufficient shards (5 < 10) rejects WITHOUT consuming inferno's 1/1 rental right or wiping active trial
    const failRent = engine.rentOrbForShards('inferno');
    expect(failRent.ok).toBe(false);
    expect(engine.hasRentedOrb('inferno')).toBe(false);
    expect(engine.stats.activeOrbTrial?.itemId).toBe('thunder_god');

    // Give 50 shards -> rent inferno once (1/1 -> 0/1)
    engine.stats.shards = 50;
    const rInferno1 = engine.rentOrbForShards('inferno');
    expect(rInferno1.ok).toBe(true);
    expect(engine.stats.shards).toBe(40);
    expect(engine.hasRentedOrb('inferno')).toBe(true);
    expect(getEffectiveOrbId(engine.stats)).toBe('inferno');
    expect(isOrbPermanentlyUnlocked('inferno', engine.stats)).toBe(false);

    // Reload -> rentedOrbIds persists, repeat rental of inferno is rejected even with 40 shards!
    const reloaded = new OrbitSnapEngine({ requireExplicitPlayStart: true });
    expect(reloaded.hasRentedOrb('inferno')).toBe(true);
    const rInferno2 = reloaded.rentOrbForShards('inferno');
    expect(rInferno2.ok).toBe(false);
    expect(reloaded.stats.shards).toBe(40);

    // Different locked orb (frost) CAN still use its own 1/1 rental!
    const rFrost = reloaded.rentOrbForShards('frost');
    expect(rFrost.ok).toBe(true);
    expect(reloaded.stats.shards).toBe(30);
    expect(reloaded.hasRentedOrb('frost')).toBe(true);
    expect(getEffectiveOrbId(reloaded.stats)).toBe('frost');
    expect(reloaded.rentOrbForShards('frost').ok).toBe(false);
  });
});
