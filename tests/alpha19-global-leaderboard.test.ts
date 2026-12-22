import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { resolveCloudConfig } from '../src/game/cloudConfig';
import { OrbitSnapEngine } from '../src/game/engine';
import { FirestoreGlobalLeaderboardProvider } from '../src/game/leaderboardFoundation';
import {
  TrustedLeaderboardRanker,
  getGlobalBoardId,
  getUtcDateString,
  isRealUtcCalendarDate,
  rankVerifiedRunsForBoard,
  sanitizePublicDisplayName,
  validateVerifiedRun,
  type VerifiedRunRecord,
} from '../src/game/leaderboardRanking';
import { makeDefaultStats, sanitizeStats } from '../src/game/storage';

function makeVerifiedRun(overrides: Partial<VerifiedRunRecord> = {}): VerifiedRunRecord {
  return {
    runId: 'run-001',
    userId: 'user-001',
    source: 'server_verified_run',
    verifiedByServer: true,
    mode: 'endless',
    utcDate: '2026-12-21',
    verifiedScore: 50,
    achievedAtIso: '2026-12-21T10:00:00.000Z',
    optInPublic: true,
    displayName: 'Nova',
    countryCode: 'IN',
    assistReasons: [],
    revivesUsed: 0,
    ...overrides,
  };
}

const TEST_CONFIG = resolveCloudConfig({
  VITE_FIREBASE_API_KEY: 'mock-firebase-api-key-alpha19-test',
  VITE_FIREBASE_AUTH_DOMAIN: 'orbit-snap-alpha19-test.firebaseapp.com',
  VITE_FIREBASE_PROJECT_ID: 'orbit-snap-alpha19-test',
  VITE_FIREBASE_APP_ID: '1:555444333:web:abcdef123456',
  VITE_GOOGLE_WEB_CLIENT_ID: 'mock-web-client-id-alpha19-test',
});

describe('Alpha 1.9 — Privacy-By-Default Opt-In & Save Preservation', () => {
  it('defaults leaderboardOptIn to false (private) for new and migrated saves and persists explicit toggle', () => {
    const fresh = makeDefaultStats('2026-12-21');
    expect(fresh.leaderboardOptIn).toBe(false);

    // Migrated Alpha 1.8.1 save without leaderboardOptIn stays private (false) while preserving local Top 3
    const migrated = sanitizeStats(
      {
        bestScore: 91,
        shards: 140,
        guestNickname: 'Basil',
        countryCode: 'FR',
        topEndless: [
          { score: 91, date: '2026-12-20', orb: 'pulse', round: 6, bestStreak: 8, nickname: 'Basil' },
        ],
      },
      true
    );
    expect(migrated.leaderboardOptIn).toBe(false);
    expect(migrated.bestScore).toBe(91);
    expect(migrated.topEndless).toHaveLength(1);
    expect(migrated.countryCode).toBe('FR');

    // Engine opt-in toggle updates snapshot cleanly and enforces strict boolean (rejects string "false")
    const engine = new OrbitSnapEngine({ persist: false });
    expect(engine.getSnapshot().leaderboardOptIn).toBe(false);
    expect(engine.setLeaderboardOptIn('false' as unknown as boolean)).toBe(false);
    expect(engine.setLeaderboardOptIn('true' as unknown as boolean)).toBe(false);
    expect(engine.setLeaderboardOptIn(true)).toBe(true);
    expect(engine.getSnapshot().leaderboardOptIn).toBe(true);
    expect(engine.setLeaderboardOptIn(false)).toBe(false);
    expect(engine.getSnapshot().leaderboardOptIn).toBe(false);

    // Saved preference sanitization enforces strict boolean (rejects "true", "false", 1)
    expect(sanitizeStats({ leaderboardOptIn: 'true' as unknown as boolean }, true).leaderboardOptIn).toBe(false);
    expect(sanitizeStats({ leaderboardOptIn: 'false' as unknown as boolean }, true).leaderboardOptIn).toBe(false);
    expect(sanitizeStats({ leaderboardOptIn: 1 as unknown as boolean }, true).leaderboardOptIn).toBe(false);
    expect(sanitizeStats({ leaderboardOptIn: true }, true).leaderboardOptIn).toBe(true);
  });

  it('redacts emails, internal osp_ profile IDs, and uid prefixes from public display names', () => {
    expect(sanitizePublicDisplayName('Basil')).toBe('Basil');
    expect(sanitizePublicDisplayName('basil@example.com')).toBe('PILOT');
    expect(sanitizePublicDisplayName('osp_36b564218bcb47e1')).toBe('PILOT');
    expect(sanitizePublicDisplayName('uid_abc12345')).toBe('PILOT');
    expect(sanitizePublicDisplayName('   ')).toBe('PILOT');
  });
});

describe('Alpha 1.9 — Trusted-Side Global Top 10 Ranking Module (Isolated Test Data Only)', () => {
  it('rejects untrusted client claims/saves, non-opted-in runs, assisted/revived runs, and challenge runs', () => {
    const ranker = new TrustedLeaderboardRanker();

    // Untrusted sources (client save snapshot or unverified client claim)
    expect(
      ranker.ingestVerifiedRun(
        makeVerifiedRun({ source: 'client_save', verifiedByServer: false, verifiedScore: 999 })
      ).accepted
    ).toBe(false);
    expect(
      ranker.ingestVerifiedRun(
        makeVerifiedRun({ source: 'client_claim', verifiedByServer: true, verifiedScore: 888 })
      ).accepted
    ).toBe(false);
    expect(
      ranker.ingestVerifiedRun(
        makeVerifiedRun({ source: 'server_verified_run', verifiedByServer: false, verifiedScore: 777 })
      ).accepted
    ).toBe(false);

    // Private by default (optInPublic === false)
    expect(
      ranker.ingestVerifiedRun(makeVerifiedRun({ optInPublic: false, verifiedScore: 200 })).accepted
    ).toBe(false);

    // Assisted, revived, and Friend Challenge runs
    expect(
      ranker.ingestVerifiedRun(makeVerifiedRun({ revivesUsed: 1, assistReasons: ['revive'] })).accepted
    ).toBe(false);
    expect(
      ranker.ingestVerifiedRun(makeVerifiedRun({ assistReasons: ['chrono'] })).accepted
    ).toBe(false);
    expect(
      ranker.ingestVerifiedRun(makeVerifiedRun({ assistReasons: ['recovery'] })).accepted
    ).toBe(false);
    expect(
      ranker.ingestVerifiedRun(makeVerifiedRun({ mode: 'challenge' })).accepted
    ).toBe(false);

    expect(ranker.getTopEntries('classic_endless')).toEqual([]);
  });

  it('hardened regression: rejects string "false" booleans, negative revives, null assistReasons, impossible dates, and malformed rows without throwing', () => {
    const ranker = new TrustedLeaderboardRanker();

    // Stringified booleans MUST be rejected
    expect(
      validateVerifiedRun(makeVerifiedRun({ optInPublic: 'false' as unknown as boolean })).accepted
    ).toBe(false);
    expect(
      validateVerifiedRun(makeVerifiedRun({ optInPublic: 'true' as unknown as boolean })).accepted
    ).toBe(false);
    expect(
      validateVerifiedRun(makeVerifiedRun({ verifiedByServer: 'false' as unknown as boolean })).accepted
    ).toBe(false);
    expect(
      validateVerifiedRun(makeVerifiedRun({ verifiedByServer: 'true' as unknown as boolean })).accepted
    ).toBe(false);

    // Negative / NaN / string revivesUsed MUST be rejected
    expect(validateVerifiedRun(makeVerifiedRun({ revivesUsed: -1 })).accepted).toBe(false);
    expect(validateVerifiedRun(makeVerifiedRun({ revivesUsed: Number.NaN })).accepted).toBe(false);
    expect(validateVerifiedRun(makeVerifiedRun({ revivesUsed: '0' as unknown as number })).accepted).toBe(false);

    // Null / undefined / non-array assistReasons MUST reject safely without throwing
    expect(() =>
      validateVerifiedRun(makeVerifiedRun({ assistReasons: null as unknown as [] }))
    ).not.toThrow();
    expect(
      validateVerifiedRun(makeVerifiedRun({ assistReasons: null as unknown as [] })).accepted
    ).toBe(false);
    expect(
      validateVerifiedRun(makeVerifiedRun({ assistReasons: undefined as unknown as [] })).accepted
    ).toBe(false);
    expect(
      validateVerifiedRun(makeVerifiedRun({ assistReasons: 'none' as unknown as [] })).accepted
    ).toBe(false);

    // Malformed / impossible calendar dates MUST be rejected
    expect(isRealUtcCalendarDate('2026-02-30')).toBe(false);
    expect(isRealUtcCalendarDate('2026-13-01')).toBe(false);
    expect(isRealUtcCalendarDate('2026-00-10')).toBe(false);
    expect(isRealUtcCalendarDate('2026-12-21')).toBe(true);
    expect(validateVerifiedRun(makeVerifiedRun({ utcDate: '2026-02-30' })).accepted).toBe(false);
    expect(validateVerifiedRun(makeVerifiedRun({ utcDate: '2026-13-45' })).accepted).toBe(false);
    expect(validateVerifiedRun(makeVerifiedRun({ achievedAtIso: 'not-a-date' })).accepted).toBe(false);
    expect(validateVerifiedRun(makeVerifiedRun({ achievedAtIso: null as unknown as string })).accepted).toBe(false);

    // Malformed rows (null, primitives, arrays) rejected safely without throwing
    for (const bad of [null, undefined, 42, 'bad', [], {}]) {
      expect(() => ranker.ingestVerifiedRun(bad)).not.toThrow();
      expect(ranker.ingestVerifiedRun(bad).accepted).toBe(false);
    }
    expect(ranker.getTopEntries('classic_endless')).toEqual([]);
  });

  it('keeps best per user, enforces deterministic tie-breaks, caps at Top 10, partitions by mode & UTC date, and strips PII/IDs', () => {
    const ranker = new TrustedLeaderboardRanker();

    // User 1 submits 3 Classic Endless runs: 60, then 120 (best), then 85 (ignored)
    expect(
      ranker.ingestVerifiedRun(
        makeVerifiedRun({
          runId: 'run-u1-a',
          userId: 'user-1',
          displayName: 'Alpha',
          countryCode: 'IN',
          verifiedScore: 60,
          achievedAtIso: '2026-12-21T08:00:00.000Z',
        })
      ).updatedBest
    ).toBe(true);
    expect(
      ranker.ingestVerifiedRun(
        makeVerifiedRun({
          runId: 'run-u1-b',
          userId: 'user-1',
          displayName: 'Alpha',
          countryCode: 'IN',
          verifiedScore: 120,
          achievedAtIso: '2026-12-21T09:00:00.000Z',
        })
      ).updatedBest
    ).toBe(true);
    expect(
      ranker.ingestVerifiedRun(
        makeVerifiedRun({
          runId: 'run-u1-c',
          userId: 'user-1',
          displayName: 'Alpha',
          countryCode: 'IN',
          verifiedScore: 85,
          achievedAtIso: '2026-12-21T10:00:00.000Z',
        })
      ).updatedBest
    ).toBe(false);

    // Deterministic tie at score 100: Earlier timestamp beats later timestamp
    ranker.ingestVerifiedRun(
      makeVerifiedRun({
        runId: 'run-tie-late',
        userId: 'user-tie-late',
        displayName: 'LateTie',
        countryCode: 'FR',
        verifiedScore: 100,
        achievedAtIso: '2026-12-21T12:00:05.000Z',
      })
    );
    ranker.ingestVerifiedRun(
      makeVerifiedRun({
        runId: 'run-tie-early',
        userId: 'user-tie-early',
        displayName: 'EarlyTie',
        countryCode: 'DE',
        verifiedScore: 100,
        achievedAtIso: '2026-12-21T12:00:01.000Z',
      })
    );

    // Exact same score AND exact same timestamp -> deterministic tieKey ordering across input permutations
    const sameTsA = makeVerifiedRun({
      runId: 'run-exact-A',
      userId: 'user-exact-A',
      displayName: 'ExactA',
      countryCode: '',
      verifiedScore: 90,
      achievedAtIso: '2026-12-21T13:00:00.000Z',
    });
    const sameTsB = makeVerifiedRun({
      runId: 'run-exact-B',
      userId: 'user-exact-B',
      displayName: 'ExactB',
      countryCode: 'US',
      verifiedScore: 90,
      achievedAtIso: '2026-12-21T13:00:00.000Z',
    });
    const order1 = rankVerifiedRunsForBoard([sameTsA, sameTsB], 'classic_endless').map(
      (r) => r.displayName
    );
    const order2 = rankVerifiedRunsForBoard([sameTsB, sameTsA], 'classic_endless').map(
      (r) => r.displayName
    );
    expect(order1).toEqual(order2);

    // Add 10 more distinct users (total 13 unique users) to prove Top 10 cap
    for (let i = 1; i <= 10; i++) {
      ranker.ingestVerifiedRun(
        makeVerifiedRun({
          runId: `run-fill-${i}`,
          userId: `user-fill-${i}`,
          displayName: i === 1 ? 'email-leak@test.com' : `Pilot${i}`,
          countryCode: i % 2 === 0 ? 'GB' : '',
          verifiedScore: 40 + i * 3,
          achievedAtIso: `2026-12-21T14:${String(i).padStart(2, '0')}:00.000Z`,
        })
      );
    }

    // Separate UTC Daily partitions for two distinct UTC dates (must NEVER bleed into Classic or each other)
    ranker.ingestVerifiedRun(
      makeVerifiedRun({
        runId: 'run-d21-1',
        userId: 'user-1',
        mode: 'daily',
        utcDate: '2026-12-21',
        displayName: 'DailyHero',
        countryCode: 'FR',
        verifiedScore: 77,
        achievedAtIso: '2026-12-21T15:00:00.000Z',
      })
    );
    ranker.ingestVerifiedRun(
      makeVerifiedRun({
        runId: 'run-d22-1',
        userId: 'user-1',
        mode: 'daily',
        utcDate: '2026-12-22',
        displayName: 'NextDay',
        countryCode: 'IN',
        verifiedScore: 41,
        achievedAtIso: '2026-12-22T00:05:00.000Z',
      })
    );

    const classicTop10 = ranker.getTopEntries('classic_endless');
    expect(classicTop10).toHaveLength(10);
    expect(classicTop10[0]).toMatchObject({ rank: 1, displayName: 'Alpha', score: 120, countryCode: 'IN' });
    expect(classicTop10[1]).toMatchObject({ rank: 2, displayName: 'EarlyTie', score: 100, countryCode: 'DE' });
    expect(classicTop10[2]).toMatchObject({ rank: 3, displayName: 'LateTie', score: 100, countryCode: 'FR' });

    // Best per user: Alpha appears strictly ONCE
    expect(classicTop10.filter((r) => r.displayName === 'Alpha')).toHaveLength(1);

    // Public projection contains ZERO internal IDs or email leaks
    const serialized = JSON.stringify(classicTop10);
    expect(serialized).not.toContain('user-1');
    expect(serialized).not.toContain('run-u1-b');
    expect(serialized).not.toContain('@');
    expect(serialized).not.toContain('osp_');

    // UTC Daily partitions are strictly isolated by date and mode
    const daily21 = ranker.getTopEntries(getGlobalBoardId('daily', '2026-12-21'));
    const daily22 = ranker.getTopEntries(getGlobalBoardId('daily', '2026-12-22'));
    expect(daily21).toHaveLength(1);
    expect(daily21[0]).toMatchObject({ rank: 1, displayName: 'DailyHero', score: 77, countryCode: 'FR' });
    expect(daily22).toHaveLength(1);
    expect(daily22[0]).toMatchObject({ rank: 1, displayName: 'NextDay', score: 41, countryCode: 'IN' });
    expect(getUtcDateString(new Date('2026-12-21T23:30:00-05:00'))).toBe('2026-12-22');
  });
});

describe('Alpha 1.9 — Config-Gated Firestore Global Top 10 Reader & Security Rules', () => {
  it('returns honest not_configured with zero network calls and zero fake scores when Firebase config is missing', async () => {
    const fetchSpy = vi.fn();
    const provider = new FirestoreGlobalLeaderboardProvider(resolveCloudConfig({}), {
      fetchImpl: fetchSpy as unknown as typeof fetch,
    });
    expect(provider.isConfigured()).toBe(false);

    const res = await provider.fetchGlobalTop10('classic_endless');
    expect(res.status).toBe('not_configured');
    expect(res.entries).toEqual([]);
    expect(fetchSpy).not.toHaveBeenCalled();

    // Direct client writes are always denied
    const writeAttempt = await provider.submitCandidate();
    expect(writeAttempt.accepted).toBe(false);
  });

  it('handles offline, unavailable, empty, and verified populated Firestore responses cleanly without exposing emails/IDs', async () => {
    // 1. Offline
    const offlineProvider = new FirestoreGlobalLeaderboardProvider(TEST_CONFIG, {
      isOnline: () => false,
      fetchImpl: vi.fn() as unknown as typeof fetch,
    });
    const offlineRes = await offlineProvider.fetchGlobalTop10('classic_endless');
    expect(offlineRes.status).toBe('offline');
    expect(offlineRes.entries).toEqual([]);

    // 2. HTTP 503 unavailable
    const errProvider = new FirestoreGlobalLeaderboardProvider(TEST_CONFIG, {
      isOnline: () => true,
      fetchImpl: vi.fn(async () => new Response('down', { status: 503 })) as unknown as typeof fetch,
    });
    const errRes = await errProvider.fetchGlobalTop10('daily_2026-12-21');
    expect(errRes.status).toBe('unavailable');
    expect(errRes.entries).toEqual([]);

    // 3. Empty board
    const emptyProvider = new FirestoreGlobalLeaderboardProvider(TEST_CONFIG, {
      isOnline: () => true,
      fetchImpl: vi.fn(
        async () => new Response(JSON.stringify([{ readTime: '2026-12-21T10:00:00Z' }]), { status: 200 })
      ) as unknown as typeof fetch,
    });
    const emptyRes = await emptyProvider.fetchGlobalTop10('daily_2026-12-21');
    expect(emptyRes.status).toBe('empty');
    expect(emptyRes.entries).toEqual([]);

    // 4. Verified populated board (also verifies malformed/null rows, unverified doc, and email-like names are handled safely)
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      expect(url).toContain('/leaderboards/classic_endless:runQuery');
      return new Response(
        JSON.stringify([
          null,
          'bad-row',
          { document: null },
          { document: { fields: { displayName: { stringValue: 'NegativeScore' }, score: { integerValue: '-5' }, verified: { booleanValue: true } } } },
          {
            document: {
              fields: {
                displayName: { stringValue: 'Basil' },
                score: { integerValue: '142' },
                countryCode: { stringValue: 'IN' },
                verified: { booleanValue: true },
                email: { stringValue: 'secret@private.com' },
                ownerUid: { stringValue: 'uid-secret-123' },
              },
            },
          },
          {
            document: {
              fields: {
                displayName: { stringValue: 'Forged' },
                score: { integerValue: '9999' },
                countryCode: { stringValue: 'US' },
                verified: { booleanValue: false },
              },
            },
          },
          {
            document: {
              fields: {
                displayName: { stringValue: 'player@email.com' },
                score: { integerValue: '98' },
                countryCode: { stringValue: 'FR' },
                verified: { booleanValue: true },
              },
            },
          },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    const readyProvider = new FirestoreGlobalLeaderboardProvider(TEST_CONFIG, {
      isOnline: () => true,
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    const readyRes = await readyProvider.fetchGlobalTop10('classic_endless', 10);
    expect(readyRes.status).toBe('ready');
    expect(readyRes.entries).toEqual([
      { rank: 1, displayName: 'Basil', score: 142, countryCode: 'IN', boardId: 'classic_endless', verified: true },
      { rank: 2, displayName: 'PILOT', score: 98, countryCode: 'FR', boardId: 'classic_endless', verified: true },
    ]);
    const serialized = JSON.stringify(readyRes.entries);
    expect(serialized).not.toContain('secret@private.com');
    expect(serialized).not.toContain('uid-secret-123');
    expect(serialized).not.toContain('Forged');

    // Confirm Firestore rules keep client leaderboard writes denied & require explicit non-null limit <= 10 on list
    const rules = fs.readFileSync(path.resolve(__dirname, '../firebase/firestore.rules'), 'utf8');
    expect(rules).toContain('allow write: if false;');
    expect(rules).toContain('request.query.limit != null');
    expect(rules).toContain('request.query.limit <= 10');
    expect(rules).not.toContain('request.query.limit == null');
    expect(rules).toContain("boardId == 'classic_endless'");
  });
});
