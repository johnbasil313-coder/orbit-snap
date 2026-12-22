import { describe, expect, it, vi } from 'vitest';
import { GameplayAnalytics, LocalOnlyTransport } from '../src/game/analytics';
import { CANONICAL_PUBLIC_URL, CHALLENGE_WEB_ORIGIN, encodeChallengeToken } from '../src/game/challenge';
import { OrbitSnapEngine } from '../src/game/engine';
import {
  buildHighlightCardData,
  deliverHighlightCardShare,
  selectBestMoment,
} from '../src/game/highlightCard';
import { computePerfectLaunchAngle } from '../src/game/math';
import { APP_VERSION_LABEL } from '../src/game/welcomeFlow';

function aimAndLaunchPerfect(engine: OrbitSnapEngine): void {
  const curr = engine.getCurrentRing();
  const next = engine.getNextRing();
  if (!next) throw new Error('Expected next ring');
  const ideal = computePerfectLaunchAngle(
    curr.x,
    curr.y,
    curr.radius,
    curr.direction,
    next.x,
    next.y
  );
  if (ideal === null) throw new Error('No perfect launch angle found');
  engine.orb.angle = ideal;
  engine.orb.x = curr.x + Math.cos(ideal) * curr.radius;
  engine.orb.y = curr.y + Math.sin(ideal) * curr.radius;
  engine.handleTap();
}

function stepUntilLandedOrDead(engine: OrbitSnapEngine, maxSteps = 260): void {
  for (let i = 0; i < maxSteps; i++) {
    engine.update(1 / 60);
    if (engine.phase === 'gameover') return;
    if (engine.orb.mode === 'orbit' && engine.orb.alive) return;
  }
}

describe('Alpha 1.9.4 — Shareable Highlight Card PNG Metadata, Privacy & Share/Download Fallbacks', () => {
  it('builds sanitized highlight card metadata with nickname only (never email/IDs), best moment, and intact canonical challenge link', () => {
    expect(APP_VERSION_LABEL).toMatch(/^Alpha 1\.9\./);

    const engine = new OrbitSnapEngine({
      persist: false,
      enableStartInputGuard: false,
      enableFirstRunRecovery: false,
      todayFn: () => '2026-12-22',
    });
    engine.stats.onboardingCompleted = true;
    engine.startRunInMode('endless');
    for (let i = 0; i < 4; i++) {
      engine.update(0.2);
      aimAndLaunchPerfect(engine);
      stepUntilLandedOrDead(engine);
    }

    const snap = engine.getSnapshot();
    const token = encodeChallengeToken({
      seed: snap.runSeed,
      challengerName: 'Basil',
      score: snap.score,
      timeline: engine.runGhostTimeline,
    });

    const card = buildHighlightCardData({
      snap,
      rawNickname: 'Basil',
      challengeToken: token,
    });
    expect(card.nickname).toBe('Basil');
    expect(card.score).toBe(snap.score);
    expect(card.round).toBe(snap.tier + 1);
    expect(card.bestMoment).toBe('★ NEW PERSONAL BEST');
    expect(card.hasChallengeLink).toBe(true);
    expect(card.shareUrl).toBe(`${CHALLENGE_WEB_ORIGIN}/challenge/${encodeURIComponent(token)}`);
    expect(card.shareText).toContain(card.shareUrl);
    expect(card.shareText).not.toContain('localhost');
    expect(card.shareText).not.toContain('127.0.0.1');
    expect(card.shareText).not.toContain('play.google.com');

    // Never leaks emails or internal profile/UID identifiers onto the card
    for (const leaky of ['basil@example.com', 'osp_9182736455', 'uid_abcdef1234', '']) {
      const safe = buildHighlightCardData({
        snap,
        rawNickname: leaky,
        challengeToken: token,
      });
      expect(safe.nickname).toBe('PILOT');
      expect(safe.shareText).not.toContain('@');
      expect(safe.shareText).not.toContain('osp_');
      expect(safe.shareText).not.toContain('uid_');
    }

    // Assisted / revived runs never attach a fair ghost challenge link on the highlight card
    const assistedSnap = { ...snap, runAssisted: true };
    const assistedCard = buildHighlightCardData({
      snap: assistedSnap,
      rawNickname: 'Basil',
      challengeToken: token,
    });
    expect(assistedCard.hasChallengeLink).toBe(false);
    expect(assistedCard.shareUrl).toBe(CANONICAL_PUBLIC_URL);
    expect(assistedCard.shareText).toContain(CANONICAL_PUBLIC_URL);
    expect(assistedCard.shareText).not.toContain('/challenge/');
  });

  it('selects authentic best moments across Challenge outcomes, personal bests, streaks, and grazes', () => {
    const engine = new OrbitSnapEngine({ persist: false, todayFn: () => '2026-12-22' });
    const base = engine.getSnapshot();

    expect(
      selectBestMoment({
        ...base,
        mode: 'challenge',
        score: 42,
        challengeOutcome: 'win',
        challenge: {
          id: 'c1',
          seed: 'ab12cd34ef56',
          challengerName: 'Basil',
          targetScore: 34,
          targetMaxRing: 12,
          targetDuration: 15,
          timeline: [],
        },
      })
    ).toBe('🏆 WON BY +8 PTS');

    expect(selectBestMoment({ ...base, score: 25, isNewBest: true, revivesUsed: 0 })).toBe(
      '★ NEW PERSONAL BEST'
    );
    expect(selectBestMoment({ ...base, score: 12, maxRunStreak: 5 })).toBe('🔥 5× PERFECT STREAK');
    expect(selectBestMoment({ ...base, score: 6, shotHistory: ['snap', 'graze', 'crash'] })).toBe(
      '✨ BULLET-TIME GRAZE'
    );
  });

  it('handles native Android shareImage, honest cancellation, and web PNG download + link copy fallback cleanly', async () => {
    const engine = new OrbitSnapEngine({ persist: false, todayFn: () => '2026-12-22' });
    const card = buildHighlightCardData({
      snap: { ...engine.getSnapshot(), score: 24, tier: 2 },
      rawNickname: 'Basil',
      challengeToken: 'tok123456',
    });
    const fakePng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

    // 1. Native Android shareImage success
    const nativeSpy = vi.fn(async (req: { base64Png: string; text: string }) => {
      expect(req.base64Png).toBe(fakePng);
      expect(req.text).toBe(card.shareText);
      return { status: 'shared' as const };
    });
    const r1 = await deliverHighlightCardShare(
      { dataUrl: fakePng, card },
      { nativeShareImage: nativeSpy }
    );
    expect(r1).toEqual({ status: 'shared', message: 'Highlight card shared!' });

    // 2. Native Android shareImage cancelled -> honest 'cancelled' without triggering download/copy
    const dlSpy = vi.fn(() => true);
    const clipSpy = vi.fn(async () => {});
    const r2 = await deliverHighlightCardShare(
      { dataUrl: fakePng, card },
      {
        nativeShareImage: async () => ({ status: 'cancelled' }),
        downloadPng: dlSpy,
        writeClipboard: clipSpy,
      }
    );
    expect(r2).toEqual({ status: 'cancelled', message: 'Share cancelled' });
    expect(dlSpy).not.toHaveBeenCalled();
    expect(clipSpy).not.toHaveBeenCalled();

    // 3. Desktop web fallback (no file share) -> downloads PNG AND copies canonical challenge link
    let copied = '';
    const r3 = await deliverHighlightCardShare(
      { dataUrl: fakePng, card },
      {
        downloadPng: dlSpy,
        writeClipboard: async (txt) => {
          copied = txt;
        },
      }
    );
    expect(r3.status).toBe('downloaded');
    expect(dlSpy).toHaveBeenCalledTimes(1);
    expect(copied).toBe(card.shareText);
  });
});

describe('Alpha 1.9.4 — Local Privacy-First Retention & Challenge Funnel Measurement', () => {
  it('measures 1st/2nd run, D1/D7 retention, challenge open/start/finish, and share outcomes locally with zero identifiers or network', () => {
    let currentDate = '2026-12-22';
    let nowMs = Date.parse('2026-12-22T10:00:00Z');
    const transport = new LocalOnlyTransport();
    const analytics = new GameplayAnalytics({
      persist: false,
      transport,
      todayFn: () => currentDate,
      nowFn: () => nowMs,
    });

    // D0: Initially no runs, no fabricated retention
    let s = analytics.getSummary();
    expect(s.firstRunCompleted).toBe(false);
    expect(s.secondRunCompleted).toBe(false);
    expect(s.d1Retained).toBe(false);
    expect(s.d7Retained).toBe(false);

    // Run 1 & Run 2 on D0
    analytics.trackRunStart('endless', false, 'pulse');
    analytics.trackRunEnd({ mode: 'endless', score: 12, round: 2, failReason: 'missed', durationSeconds: 18 });
    s = analytics.getSummary();
    expect(s.firstRunCompleted).toBe(true);
    expect(s.secondRunCompleted).toBe(false);

    analytics.trackRunStart('endless', true, 'pulse');
    analytics.trackRunEnd({ mode: 'endless', score: 19, round: 2, failReason: 'too_late', durationSeconds: 26 });
    s = analytics.getSummary();
    expect(s.secondRunCompleted).toBe(true);
    expect(s.secondRunSameDay).toBe(true);

    // Challenge funnel: open (valid + invalid) -> start -> finish (win + loss) + share outcomes
    analytics.trackChallengeOpened({ valid: true, source: 'deep_link', challengeId: 'secret_id_99', targetScore: 28 });
    analytics.trackChallengeOpened({ valid: false, source: 'url' });
    analytics.trackChallengeStarted('invite');
    analytics.trackRunStart('challenge', false, 'pulse');
    analytics.trackRunEnd({
      mode: 'challenge',
      score: 35,
      round: 4,
      failReason: 'blocker',
      challengeId: 'secret_id_99',
      challengeTargetScore: 28,
      challengeOutcome: 'win',
    });
    analytics.trackChallengeStarted('rematch');
    analytics.trackRunStart('challenge', true, 'pulse');
    analytics.trackRunEnd({
      mode: 'challenge',
      score: 20,
      round: 3,
      failReason: 'too_early',
      challengeTargetScore: 28,
      challengeOutcome: 'loss',
    });

    analytics.trackShare('challenge_link', 'endless', 'shared');
    analytics.trackShare('score_card', 'challenge', 'cancelled');
    analytics.trackShare('highlight_card', 'challenge', 'downloaded');
    analytics.trackShare('highlight_card', 'endless', 'shared');

    // Advance to D1 and D7 active return sessions
    currentDate = '2026-12-23';
    nowMs = Date.parse('2026-12-23T11:00:00Z');
    analytics.trackRunStart('daily', false, 'pulse');
    expect(analytics.getSummary().d1Retained).toBe(true);
    expect(analytics.getSummary().d7Retained).toBe(false);

    currentDate = '2026-12-29';
    nowMs = Date.parse('2026-12-29T12:00:00Z');
    analytics.trackRunStart('endless', false, 'pulse');

    const final = analytics.getSummary();
    expect(final.d1Retained).toBe(true);
    expect(final.d7Retained).toBe(true);
    expect(final.challengesOpened).toBe(1);
    expect(final.challengesOpenedInvalid).toBe(1);
    expect(final.challengesStarted).toBe(2);
    expect(final.challengesFinished).toBe(2);
    expect(final.challengeWins).toBe(1);
    expect(final.challengeLosses).toBe(1);
    expect(final.shareOutcomes).toEqual({
      shared: 2,
      copied: 0,
      cancelled: 1,
      downloaded: 1,
      error: 0,
    });
    expect(final.highlightCardsShared).toBe(1);
    expect(final.highlightCardsDownloaded).toBe(1);

    // Strictly zero identifiers in exported JSON or CSV
    const jsonExport = analytics.exportJson();
    const csvExport = analytics.exportCsv();
    expect(jsonExport).not.toContain('secret_id_99');
    expect(jsonExport).not.toContain('challengeId');
    expect(csvExport).toContain('first_run_completed,true');
    expect(csvExport).toContain('second_run_completed,true');
    expect(csvExport).toContain('exact_d1_returned,true');
    expect(csvExport).toContain('exact_d7_returned,true');
    expect(csvExport).toContain('rolling_d1_plus_retained,true');
    expect(csvExport).toContain('rolling_d7_plus_retained,true');
    expect(csvExport).toContain('challenges_started,2');
    expect(csvExport).toContain('challenges_finished,2');
    expect(csvExport).toContain('highlight_cards_downloaded,1');
  });

  it('enforces exact D1/D7 return-to-play strictly: D7 only never sets D1, D8 only sets neither, launch without playing never counts, and flags persist across reloads', () => {
    // Case A: First launch without playing (even reopening on D1 & D7 without playing) never counts
    let dateA = '2026-12-22';
    const noPlay = new GameplayAnalytics({
      persist: false,
      todayFn: () => dateA,
      nowFn: () => Date.parse(`${dateA}T10:00:00Z`),
    });
    dateA = '2026-12-23';
    noPlay.resumeSession();
    dateA = '2026-12-29';
    noPlay.resumeSession();
    // Even starting a run without completing it does not establish firstCompletedRunDate
    noPlay.trackRunStart('endless', false, 'pulse');
    const sumA = noPlay.getSummary();
    expect(sumA.firstCompletedRunDate).toBeNull();
    expect(sumA.firstRunCompleted).toBe(false);
    expect(sumA.exactD1Returned).toBe(false);
    expect(sumA.exactD7Returned).toBe(false);

    // Case B: Completed run on D0, then ONLY returns to play on D7 -> sets exactD7Returned ONLY (never exactD1Returned!)
    let dateB = '2026-12-22';
    const d7Only = new GameplayAnalytics({
      persist: false,
      todayFn: () => dateB,
      nowFn: () => Date.parse(`${dateB}T10:00:00Z`),
    });
    d7Only.trackRunStart('endless', false, 'pulse');
    d7Only.trackRunEnd({ mode: 'endless', score: 10, round: 2, failReason: 'missed' });
    // Merely opening app on D1 without playing must NOT set exactD1Returned
    dateB = '2026-12-23';
    d7Only.resumeSession();
    expect(d7Only.getSummary().exactD1Returned).toBe(false);

    // Return to play on exact D7 (2026-12-29)
    dateB = '2026-12-29';
    d7Only.trackRunStart('endless', false, 'pulse');
    d7Only.trackRunEnd({ mode: 'endless', score: 14, round: 2, failReason: 'too_late' });
    const sumB = d7Only.getSummary();
    expect(sumB.firstCompletedRunDate).toBe('2026-12-22');
    expect(sumB.exactD1Returned).toBe(false);
    expect(sumB.exactD7Returned).toBe(true);
    // Rolling metrics remain separately tracked without distorting exact flags
    expect(sumB.d7Retained).toBe(true);

    // Case C: Completed run on D0, then ONLY returns to play on D8 -> sets NEITHER exactD1Returned nor exactD7Returned!
    let dateC = '2026-12-22';
    const d8Only = new GameplayAnalytics({
      persist: false,
      todayFn: () => dateC,
      nowFn: () => Date.parse(`${dateC}T10:00:00Z`),
    });
    d8Only.trackRunStart('endless', false, 'pulse');
    d8Only.trackRunEnd({ mode: 'endless', score: 8, round: 1, failReason: 'missed' });
    dateC = '2026-12-30'; // diff === 8
    d8Only.trackRunStart('daily', false, 'pulse');
    d8Only.trackRunEnd({ mode: 'daily', score: 11, round: 2, failReason: 'blocker' });
    const sumC = d8Only.getSummary();
    expect(sumC.exactD1Returned).toBe(false);
    expect(sumC.exactD7Returned).toBe(false);
    expect(sumC.daysSinceFirstCompletedRun).toBe(8);

    // Case D: Persistence across reloads using isolated mock localStorage
    const storeMap = new Map<string, string>();
    const prevWindow = globalThis.window;
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: {
        localStorage: {
          getItem: (k: string) => storeMap.get(k) ?? null,
          setItem: (k: string, v: string) => storeMap.set(k, v),
          removeItem: (k: string) => storeMap.delete(k),
        },
      },
    });
    try {
      let persistDate = '2026-12-22';
      const s1 = new GameplayAnalytics({
        persist: true,
        todayFn: () => persistDate,
        nowFn: () => Date.parse(`${persistDate}T10:00:00Z`),
      });
      s1.trackRunStart('endless', false, 'pulse');
      s1.trackRunEnd({ mode: 'endless', score: 9, round: 1, failReason: 'missed' });

      persistDate = '2026-12-23'; // exact D1 return-to-play
      const s2 = new GameplayAnalytics({
        persist: true,
        todayFn: () => persistDate,
        nowFn: () => Date.parse(`${persistDate}T10:00:00Z`),
      });
      s2.trackRunStart('endless', false, 'pulse');
      s2.trackRunEnd({ mode: 'endless', score: 15, round: 2, failReason: 'too_early' });

      // Reload later on D12 without playing -> exactD1Returned persists true, exactD7Returned stays false
      persistDate = '2027-01-03';
      const s3 = new GameplayAnalytics({
        persist: true,
        todayFn: () => persistDate,
        nowFn: () => Date.parse(`${persistDate}T10:00:00Z`),
      });
      const sumPersisted = s3.getSummary();
      expect(sumPersisted.firstCompletedRunDate).toBe('2026-12-22');
      expect(sumPersisted.exactD1Returned).toBe(true);
      expect(sumPersisted.exactD7Returned).toBe(false);
    } finally {
      Object.defineProperty(globalThis, 'window', {
        configurable: true,
        value: prevWindow,
      });
    }
  });
});
