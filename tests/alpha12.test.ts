import { describe, expect, it } from 'vitest';
import { GameplayAnalytics } from '../src/game/analytics';
import { decodeChallengeToken, encodeChallengeToken } from '../src/game/challenge';
import { GAMEOVER_LOCKOUT_SECONDS, SHOP_AUDIO_THEMES, SHOP_TRAILS } from '../src/game/constants';
import { OrbitSnapEngine } from '../src/game/engine';
import { computePerfectLaunchAngle, getOrbitPosition } from '../src/game/math';
import {
  ACHIEVEMENTS,
  COSMETIC_AURAS,
  applyRunProgression,
  computeRunBaseXp,
  ensureDailyMissionsForDate,
  generateDailyMissionsForDate,
  getLevelProgress,
  getNextUnlockInfo,
  sanitizeGuestNickname,
} from '../src/game/progression';
import { formatShareCard } from '../src/game/share';
import { makeDefaultStats, sanitizeStats } from '../src/game/storage';

function alignOrbForNextRing(engine: OrbitSnapEngine): void {
  const cur = engine.getCurrentRing();
  const next = engine.getNextRing()!;
  next.driftAmp = 0;
  next.blockers = [];
  engine.laserGates = [];
  engine.gravityWells = [];
  const ideal = computePerfectLaunchAngle(
    cur.x,
    cur.y,
    cur.radius,
    cur.direction,
    next.x,
    next.y
  )!;
  engine.orb.angle = ideal;
  const pos = getOrbitPosition(cur.x, cur.y, cur.radius, ideal);
  engine.orb.x = pos.x;
  engine.orb.y = pos.y;
}

function landJumps(engine: OrbitSnapEngine, count: number): void {
  for (let s = 0; s < 30; s++) engine.update(0.02); // clear 400ms start guard in <=50ms frames
  for (let i = 0; i < count; i++) {
    alignOrbForNextRing(engine);
    engine.handleTap();
    for (let step = 0; step < 160 && engine.orb.mode === 'flying'; step++) {
      engine.update(1 / 60);
    }
  }
}

function crashImmediately(engine: OrbitSnapEngine): void {
  for (let s = 0; s < 30; s++) engine.update(0.02);
  engine.feverShield = false;
  const cur = engine.getCurrentRing();
  const next = engine.getNextRing()!;
  const ideal = computePerfectLaunchAngle(
    cur.x,
    cur.y,
    cur.radius,
    cur.direction,
    next.x,
    next.y
  )!;
  // Launch sideways straight out into open space (guaranteed miss without hitting prior ring)
  engine.orb.angle = ideal + Math.PI / 2;
  const pos = getOrbitPosition(cur.x, cur.y, cur.radius, engine.orb.angle);
  engine.orb.x = pos.x;
  engine.orb.y = pos.y;
  engine.handleTap();
  for (let step = 0; step < 300 && engine.phase === 'playing'; step++) {
    engine.update(1 / 60);
  }
}

describe('Orbit Snap Alpha 1.2 — Migrations, Progression, Missions, Privacy & Regression', () => {
  it('migrates Alpha 1.0/1.1 saves cleanly without losing balances, unlocks, records, or fabricating stats', () => {
    const legacyV11 = {
      bestScore: 27,
      bestStreak: 6,
      totalRuns: 18,
      shards: 145,
      selectedSkin: 'solar' as const,
      ownedTrails: ['ribbon' as const, 'lightning' as const],
      selectedTrail: 'lightning' as const,
      ownedAudioThemes: ['synthwave' as const, 'chiptune' as const],
      selectedAudioTheme: 'chiptune' as const,
      dailyDate: '2026-12-20',
      dailyBestScore: 15,
      topEndless: [
        { score: 27, date: '2026-12-20', orb: 'solar' as const, round: 3, bestStreak: 6 },
        { score: 19, date: null, orb: null, round: null, bestStreak: null },
      ],
      dailyTopByDate: {
        '2026-12-20': [
          { score: 15, date: '2026-12-20', orb: 'pulse' as const, round: 2, bestStreak: 3 },
        ],
      },
      pbCuesAudioHaptics: false,
      muted: false,
      musicMuted: true,
      onboardingCompleted: true,
      firstRunRecoveryUsed: true,
    };

    const loaded = sanitizeStats(legacyV11, true, '2026-12-21');
    // All prior Alpha 1.0/1.1 data preserved 100%
    expect(loaded.bestScore).toBe(27);
    expect(loaded.bestStreak).toBe(6);
    expect(loaded.totalRuns).toBe(18);
    expect(loaded.shards).toBe(145);
    expect(loaded.selectedSkin).toBe('solar');
    expect(loaded.ownedTrails).toEqual(['ribbon', 'lightning']);
    expect(loaded.selectedTrail).toBe('lightning');
    expect(loaded.ownedAudioThemes).toEqual(['synthwave', 'chiptune']);
    expect(loaded.selectedAudioTheme).toBe('chiptune');
    expect(loaded.topEndless).toHaveLength(2);
    expect(loaded.topEndless[1].orb).toBeNull(); // No fabricated stats
    expect(loaded.topEndless[1].round).toBeNull();
    expect(loaded.dailyTopByDate['2026-12-20'][0].score).toBe(15);
    expect(loaded.pbCuesAudioHaptics).toBe(false);
    expect(loaded.musicMuted).toBe(true);
    expect(loaded.firstRunRecoveryUsed).toBe(true);

    // Alpha 1.2 fields initialized safely without fabricating XP or achievements
    expect(loaded.guestNickname).toBe('');
    expect(loaded.xp).toBe(0);
    expect(loaded.selectedAura).toBe('none');
    expect(loaded.unlockedAchievements).toEqual([]);
    expect(loaded.dailyMissions.date).toBe('2026-12-21');
    expect(loaded.dailyMissions.missions).toHaveLength(3);

    // Shop prices remain frozen/unchanged
    expect(SHOP_TRAILS.map((t) => t.cost)).toEqual([0, 8, 12, 18]);
    expect(SHOP_AUDIO_THEMES.map((t) => t.cost)).toEqual([0, 10, 15]);
  });

  it('awards zero XP on 0-jump instant death and meaningful XP on successful runs even below personal best', () => {
    expect(
      computeRunBaseXp({
        mode: 'endless',
        score: 0,
        round: 1,
        successfulJumps: 0,
        runPerfects: 0,
        maxRunStreak: 0,
        runGrazes: 0,
        runMidflightShards: 0,
      })
    ).toBe(0);

    const engine = new OrbitSnapEngine({
      persist: false,
      todayFn: () => '2026-12-21',
    });
    engine.stats.bestScore = 50; // Existing record far above this run
    engine.stats.firstRunRecoveryUsed = true;
    engine.stats.onboardingCompleted = true;
    engine.startRunInMode('endless');
    landJumps(engine, 4);
    expect(engine.score).toBeLessThan(50);
    crashImmediately(engine);

    expect(engine.phase).toBe('gameover');
    expect(engine.stats.bestScore).toBe(50); // Below personal best
    expect(engine.stats.xp).toBeGreaterThan(0); // Still earned meaningful XP
    expect(engine.lastRunProgression).not.toBeNull();
    expect(engine.lastRunProgression!.totalXpGained).toBeGreaterThan(0);
    const next = getNextUnlockInfo(engine.stats);
    expect(next.label.length).toBeGreaterThan(0);
  });

  it('rolls over daily missions cleanly on a new calendar date and prevents duplicate mission or achievement awards', () => {
    const day1 = generateDailyMissionsForDate('2026-12-21');
    const day1Again = generateDailyMissionsForDate('2026-12-21');
    expect(day1.missions).toHaveLength(3);
    expect(day1.missions.map((m) => m.id)).toEqual(day1Again.missions.map((m) => m.id));

    const stats = makeDefaultStats('2026-12-21');
    stats.dailyMissions = ensureDailyMissionsForDate(stats.dailyMissions, '2026-12-21');

    // Run 1: strong run that completes achievements + missions
    const run1 = applyRunProgression(
      stats,
      {
        mode: 'daily',
        score: 12,
        round: 2,
        successfulJumps: 12,
        runPerfects: 5,
        maxRunStreak: 4,
        runGrazes: 1,
        runMidflightShards: 3,
      },
      '2026-12-21'
    );
    expect(run1.unlockedAchievements.length).toBeGreaterThan(0);
    const unlockedCountAfterRun1 = stats.unlockedAchievements.length;
    const claimedIdsAfterRun1 = stats.dailyMissions.missions
      .filter((m) => m.claimed)
      .map((m) => m.id);
    expect(claimedIdsAfterRun1.length).toBeGreaterThan(0);

    // Run 2 on SAME date: already-claimed missions & achievements MUST NOT award again!
    const run2 = applyRunProgression(
      stats,
      {
        mode: 'daily',
        score: 12,
        round: 2,
        successfulJumps: 12,
        runPerfects: 5,
        maxRunStreak: 4,
        runGrazes: 1,
        runMidflightShards: 3,
      },
      '2026-12-21'
    );
    expect(run2.unlockedAchievements).toEqual([]);
    expect(stats.unlockedAchievements.length).toBe(unlockedCountAfterRun1);
    for (const id of claimedIdsAfterRun1) {
      expect(run2.completedMissions.map((m) => m.id)).not.toContain(id);
    }

    // Calendar rollover to next day: fresh 3 missions, progress=0, claimed=false, while XP & achievements persist
    const xpBeforeRollover = stats.xp;
    const rolled = sanitizeStats(stats, true, '2026-12-22');
    expect(rolled.dailyMissions.date).toBe('2026-12-22');
    expect(rolled.dailyMissions.missions).toHaveLength(3);
    expect(rolled.dailyMissions.missions.every((m) => m.progress === 0 && !m.claimed)).toBe(true);
    expect(rolled.xp).toBe(xpBeforeRollover);
    expect(rolled.unlockedAchievements.length).toBe(unlockedCountAfterRun1);
  });

  it('unlocks strictly visual cosmetic auras by level and rejects equipping locked auras', () => {
    const engine = new OrbitSnapEngine({
      persist: false,
      todayFn: () => '2026-12-21',
    });
    expect(getLevelProgress(engine.stats.xp).level).toBe(1);
    expect(engine.selectAura('stardust')).toBe(false);
    expect(engine.stats.selectedAura).toBe('none');

    // Grant enough XP to reach Level 4 (unlocks stardust L2 + comet_halo L4)
    engine.stats.xp = 600;
    const lvl = getLevelProgress(engine.stats.xp).level;
    expect(lvl).toBeGreaterThanOrEqual(4);
    expect(engine.selectAura('stardust')).toBe(true);
    expect(engine.stats.selectedAura).toBe('stardust');
    expect(engine.selectAura('comet_halo')).toBe(true);
    expect(engine.stats.selectedAura).toBe('comet_halo');
    expect(engine.selectAura('eclipse_ring')).toBe(false); // L12 still locked
    expect(COSMETIC_AURAS.length).toBeGreaterThanOrEqual(5);
    expect(ACHIEVEMENTS.length).toBeGreaterThanOrEqual(8);
  });

  it('sanitizes optional guest nickname locally and keeps zero PII in analytics while tracking post-record returns and D1/D7', () => {
    expect(sanitizeGuestNickname('  Basil_99!!<script>  ')).toBe('Basil_99script');
    expect(sanitizeGuestNickname('   ')).toBe('');

    const engine = new OrbitSnapEngine({
      persist: false,
      todayFn: () => '2026-12-21',
    });
    const saved = engine.setGuestNickname('Basil Ace');
    expect(saved).toBe('Basil Ace');
    expect(engine.stats.guestNickname).toBe('Basil Ace');

    // Analytics tracks post-record sessions & D1/D7 returns without ever storing nickname
    let currentDay = '2026-12-21';
    let now = Date.UTC(2026, 11, 21, 10, 0, 0);
    const analytics = new GameplayAnalytics({
      persist: false,
      nowFn: () => now,
      todayFn: () => currentDay,
    });
    analytics.startSession();
    analytics.trackRunStart('endless', false, 'pulse');
    analytics.trackRecordSet('endless', 22);
    analytics.trackProgression({
      mode: 'endless',
      runBaseXp: 40,
      missionXp: 70,
      achievementXp: 50,
      levelBefore: 1,
      levelAfter: 2,
      totalXp: 160,
      completedMissionIds: ['Land 8 Jumps'],
      unlockedAchievementIds: ['FIRST LIFTOFF'],
    });
    // Another run in same session after setting record
    analytics.trackRunStart('endless', true, 'pulse');
    analytics.flushSession();

    expect(analytics.getSummary().runsAfterRecordSameSession).toBe(1);
    expect(analytics.getSummary().returnedAfterRecord).toBe(false);

    // Day 1 return session (subsequent session after record)
    currentDay = '2026-12-22';
    now = Date.UTC(2026, 11, 22, 12, 0, 0);
    analytics.startSession();
    const summaryD1 = analytics.getSummary();
    expect(summaryD1.d1Retained).toBe(true);
    expect(summaryD1.returnedAfterRecord).toBe(true);
    expect(summaryD1.sessionsAfterRecord).toBe(1);

    // Day 7 return session
    currentDay = '2026-12-28';
    now = Date.UTC(2026, 11, 28, 12, 0, 0);
    analytics.startSession();
    expect(analytics.getSummary().d7Retained).toBe(true);

    // Verify zero PII (nickname does not appear anywhere in JSON or CSV exports)
    const jsonOut = analytics.exportJson();
    const csvOut = analytics.exportCsv();
    expect(jsonOut).not.toContain('Basil');
    expect(csvOut).not.toContain('Basil');
    expect(jsonOut).toContain('sessionsAfterRecord');
    expect(csvOut).toContain('returned_after_record,true');
  });

  it('preserves restart guard, pause/resume safety, offline sharing, and Daily/Friend Challenge fairness', () => {
    const engine = new OrbitSnapEngine({ persist: false, todayFn: () => '2026-12-21' });
    engine.stats.firstRunRecoveryUsed = true;
    engine.stats.selectedSkin = 'ghost';
    engine.setGuestNickname('Basil');

    // Pause / resume never launches orb
    engine.startRunInMode('daily');
    expect(engine.orb.mode).toBe('orbit');
    engine.pause();
    expect(engine.paused).toBe(true);
    engine.handleTap(); // ignored while paused
    expect(engine.orb.mode).toBe('orbit');
    engine.resume();
    expect(engine.paused).toBe(false);
    expect(engine.orb.mode).toBe('orbit');

    // Daily fairness: no Free Save, no Chrono Crystal, neutral physics despite Ghost skin
    expect(engine.getSnapshot().freeRecoveryAvailable).toBe(false);
    expect(engine.chronoCrystals.length).toBe(0);

    // Crash & verify restart guard (400 ms) blocks instant double-tap, then allows immediate retry
    landJumps(engine, 2);
    const snapBeforeCrash = engine.getSnapshot();
    expect(snapBeforeCrash.score).toBeGreaterThanOrEqual(2);
    crashImmediately(engine);
    expect(engine.phase).toBe('gameover');
    expect(engine.getSnapshot().canRestart).toBe(false);
    engine.handleTap();
    expect(engine.phase).toBe('gameover');
    expect(GAMEOVER_LOCKOUT_SECONDS).toBe(0.4);
    for (let s = 0; s < 25; s++) engine.update(0.02); // advance past 400ms lockout in <=50ms frames
    expect(engine.getSnapshot().canRestart).toBe(true);

    // Share card formats cleanly offline
    const card = formatShareCard(engine.getSnapshot());
    expect(card).toContain('Orbit Snap Daily 2026-12-21');

    // Friend Challenge token carries optional guest nickname and neutral seeded course
    const token = encodeChallengeToken({
      seed: engine.runSeed,
      challengerName: engine.stats.guestNickname || 'FRIEND',
      score: engine.score,
      timeline: engine.runGhostTimeline,
    });
    const decoded = decodeChallengeToken(token);
    expect(decoded.ok).toBe(true);
    if (decoded.ok) {
      expect(decoded.data.challengerName).toBe('Basil');
      const rivalEngine = new OrbitSnapEngine({ persist: false });
      rivalEngine.startChallenge(decoded.data, 'playing');
      expect(rivalEngine.getSnapshot().freeRecoveryAvailable).toBe(false);
      expect(rivalEngine.rings[1].baseX).toBeCloseTo(engine.rings[1].baseX, 3);
      expect(rivalEngine.rings[1].baseY).toBeCloseTo(engine.rings[1].baseY, 3);
    }
  });

  it('guards title screen centrally so only explicit PLAY starts Endless, Daily, or Challenge runs while preserving in-run tap, pause, and retry', () => {
    const engine = new OrbitSnapEngine({
      persist: false,
      requireExplicitPlayStart: true,
      enableStartInputGuard: true,
      todayFn: () => '2026-12-21',
    });
    engine.stats.firstRunRecoveryUsed = true;

    // 1. On Title (Endless): handleTap() must NEVER start a run
    expect(engine.phase).toBe('title');
    expect(engine.mode).toBe('endless');
    engine.handleTap();
    engine.handleTap();
    expect(engine.phase).toBe('title');
    expect(engine.stats.totalRuns).toBe(0);

    // 2. Selecting Daily switches mode ONLY without starting a run
    engine.setMode('daily');
    expect(engine.phase).toBe('title');
    expect(engine.mode).toBe('daily');
    engine.handleTap();
    expect(engine.phase).toBe('title');
    expect(engine.stats.totalRuns).toBe(0);

    // Switching back to Endless stays on title without starting
    engine.setMode('endless');
    expect(engine.phase).toBe('title');
    expect(engine.mode).toBe('endless');

    // Selecting Daily again and pressing PLAY (startSelectedMode) starts Daily run
    engine.setMode('daily');
    engine.startSelectedMode();
    expect(engine.phase).toBe('playing');
    expect(engine.mode).toBe('daily');
    expect(engine.stats.totalRuns).toBe(1);

    // 3. In-run instant tap launches after start guard; pause/resume stays safe
    for (let s = 0; s < 25; s++) engine.update(0.02);
    engine.pause();
    expect(engine.paused).toBe(true);
    engine.resume();
    expect(engine.paused).toBe(false);
    expect(engine.orb.mode).toBe('orbit');
    for (let s = 0; s < 25; s++) engine.update(0.02);
    engine.handleTap();
    expect(engine.orb.mode).toBe('flying');

    // 4. Returning to Home re-engages title guard against rapid taps
    engine.resetWorld('title');
    expect(engine.phase).toBe('title');
    const runsAtHome = engine.stats.totalRuns;
    engine.handleTap();
    engine.handleTap();
    expect(engine.phase).toBe('title');
    expect(engine.stats.totalRuns).toBe(runsAtHome);

    // 5. Loading a Challenge waits on Title until explicit PLAY (startSelectedMode)
    const token = encodeChallengeToken({
      seed: 'hotfix-seed-121',
      challengerName: 'Basil',
      score: 7,
      timeline: [
        { ringIndex: 0, x: 0, y: 0, t: 0 },
        { ringIndex: 1, x: 20, y: -200, t: 0.9 },
      ],
    });
    const decoded = decodeChallengeToken(token);
    expect(decoded.ok).toBe(true);
    if (decoded.ok) {
      engine.startChallenge(decoded.data, 'title');
      expect(engine.phase).toBe('title');
      expect(engine.mode).toBe('challenge');
      engine.handleTap();
      expect(engine.phase).toBe('title'); // Still waiting for PLAY!

      engine.startSelectedMode();
      expect(engine.phase).toBe('playing');
      expect(engine.mode).toBe('challenge');
      expect(engine.activeChallenge?.challengerName).toBe('Basil');

      // Explicit retry on gameover still works after lockout
      crashImmediately(engine);
      expect(engine.phase).toBe('gameover');
      for (let s = 0; s < 25; s++) engine.update(0.02);
      engine.handleTap();
      expect(engine.phase).toBe('playing');
      expect(engine.mode).toBe('challenge');
    }
  });
});
