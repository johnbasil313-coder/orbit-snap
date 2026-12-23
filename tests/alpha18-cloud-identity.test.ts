import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { GameplayAnalytics } from '../src/game/analytics';
import { OPTIONAL_COUNTRIES, resolveCloudConfig, sanitizeCountryCode } from '../src/game/cloudConfig';
import {
  buildCloudEnvelope,
  computeStatsChecksum,
  detectSaveConflict,
  validateCloudEnvelope,
} from '../src/game/cloudSnapshot';
import {
  CloudBackupManager,
  FirebaseConfigGatedAdapter,
  InMemoryCloudBackend,
  type CloudAuthUser,
  type OrbitSnapGoogleAuthNativePlugin,
} from '../src/game/cloudSync';
import { getTodayDateString } from '../src/game/constants';
import { OrbitSnapEngine } from '../src/game/engine';
import {
  LocalOnlyLeaderboardProvider,
  validateLeaderboardCandidate,
} from '../src/game/leaderboardFoundation';
import { makeDefaultStats, sanitizeStats } from '../src/game/storage';
import type { PersistentStats } from '../src/game/types';

function makeUser(uid: string, displayName: string): CloudAuthUser {
  return {
    uid,
    provider: 'google',
    displayName,
    idToken: `token-${uid}`,
  };
}

describe('Alpha 1.8 — Offline Guest Identity, Save Migration & Profile Metadata', () => {
  it('migrates legacy Alpha 1.0–1.7 saves without losing shards, records, orbs, economy caps, or generating invalid profileId', () => {
    const today = getTodayDateString();
    const legacyPre18: Partial<PersistentStats> = {
      bestScore: 84,
      dailyBestScore: 42,
      dailyDate: today,
      totalRuns: 29,
      shards: 135,
      xp: 480,
      ownedOrbs: ['pulse', 'inferno', 'frost'],
      ownedTrails: ['ribbon', 'firestorm'],
      rentedOrbIds: ['terra'],
      dailyDoubleShardsDate: today,
      dailyDoubleShardsCount: 2,
      guestNickname: 'Basil',
      topEndless: [
        { score: 84, date: '2026-12-20', orb: 'pulse', round: 5, bestStreak: 7, nickname: 'Basil' },
      ],
    };

    const migrated = sanitizeStats(legacyPre18, true);
    expect(migrated.profileId).toMatch(/^osp_[a-f0-9]{16}$/);
    expect(migrated.bestScore).toBe(84);
    expect(migrated.shards).toBe(135);
    expect(migrated.xp).toBe(480);
    expect(migrated.ownedOrbs).toEqual(['pulse', 'inferno', 'frost']);
    expect(migrated.rentedOrbIds).toEqual(['terra']);
    expect(migrated.dailyDoubleShardsCount).toBe(2);
    expect(migrated.guestNickname).toBe('Basil');
    expect(migrated.countryCode).toBe('');
    expect(migrated.lastSyncedUid).toBeNull();
    expect(migrated.saveRevision).toBe(1);

    // Re-sanitizing preserves the exact stable profileId
    const secondPass = sanitizeStats(migrated, true);
    expect(secondPass.profileId).toBe(migrated.profileId);
  });

  it('supports instant offline guest play with editable nickname and optional country in engine', () => {
    const engine = new OrbitSnapEngine({ persist: false });
    const initialSnap = engine.getSnapshot();
    expect(initialSnap.phase).toBe('title');
    expect(initialSnap.profileId).toMatch(/^osp_[a-f0-9]{16}$/);
    expect(initialSnap.countryCode).toBe('');

    expect(engine.setGuestNickname('  Nova Ace  ')).toBe('Nova Ace');
    expect(engine.setCountryCode('in')).toBe('IN');
    expect(engine.getSnapshot().guestNickname).toBe('Nova Ace');
    expect(engine.getSnapshot().countryCode).toBe('IN');

    // Clearing optional country reverts to private ('')
    expect(engine.setCountryCode('')).toBe('');
    expect(sanitizeCountryCode('INVALID')).toBe('');
    expect(engine.getSnapshot().countryCode).toBe('');
  });

  it('Alpha 1.8.1 regression: every country option displays exactly one code, Private stays unchanged, and Pilot note has visible bullets without U+0007', () => {
    expect(OPTIONAL_COUNTRIES[0]).toEqual({ code: '', label: 'Not set (Private)' });

    const nonEmpty = OPTIONAL_COUNTRIES.filter((c) => c.code !== '');
    expect(nonEmpty.length).toBeGreaterThanOrEqual(20);

    for (const entry of nonEmpty) {
      expect(entry.code).toMatch(/^[A-Z]{2}$/);
      // Label ends with ` (XX)` and contains exactly ONE parenthesized code
      expect(entry.label.endsWith(` (${entry.code})`)).toBe(true);
      const codeMatches = entry.label.match(/\([A-Z]{2}\)/g) ?? [];
      expect(codeMatches).toEqual([`(${entry.code})`]);
      expect(entry.label).not.toContain(`(${entry.code}) (${entry.code})`);
    }

    expect(OPTIONAL_COUNTRIES.find((c) => c.code === 'IN')?.label).toBe('India (IN)');
    expect(OPTIONAL_COUNTRIES.find((c) => c.code === 'FR')?.label).toBe('France (FR)');

    // Verify src/main.ts renders entry.label directly (never appending a duplicate code)
    const mainTs = fs.readFileSync(path.resolve(__dirname, '../src/main.ts'), 'utf8');
    expect(mainTs).toContain('opt.textContent = entry.label;');
    expect(mainTs).not.toContain('${entry.label} (${entry.code})');

    // Verify index.html Pilot nickname note uses visible bullets and zero U+0007 control characters
    const indexHtml = fs.readFileSync(path.resolve(__dirname, '../index.html'), 'utf8');
    expect(indexHtml).not.toContain('\u0007');
    const noteMatch = indexHtml.match(/<p class="nickname-note">([^<]+)<\/p>/);
    expect(noteMatch).not.toBeNull();
    expect(noteMatch?.[1]).toBe('Instant offline guest &bull; Saved locally &bull; Never sent to analytics');

    // Verify saved country codes (IN, FR) round-trip cleanly through sanitizeStats
    const base = makeDefaultStats('2026-12-21');
    expect(sanitizeStats({ ...base, countryCode: 'IN' }, true).countryCode).toBe('IN');
    expect(sanitizeStats({ ...base, countryCode: 'FR' }, true).countryCode).toBe('FR');
    expect(sanitizeStats({ ...base, countryCode: '' }, true).countryCode).toBe('');
  });
});

describe('Alpha 1.8 — Config-Gated Local-Only State & Native Android Credential Manager Bridge', () => {
  it('stays strictly inactive and local-only when Firebase/Google env config is missing or placeholder', async () => {
    const unconfigured = resolveCloudConfig({});
    expect(unconfigured.configured).toBe(false);
    expect(unconfigured.missingKeys.length).toBe(5);

    const placeholder = resolveCloudConfig({
      VITE_FIREBASE_API_KEY: 'YOUR_API_KEY',
      VITE_FIREBASE_AUTH_DOMAIN: 'example.firebaseapp.com',
      VITE_FIREBASE_PROJECT_ID: 'your-project',
      VITE_FIREBASE_APP_ID: '1:123:web:abc',
      VITE_GOOGLE_WEB_CLIENT_ID: '123.apps.googleusercontent.com',
    });
    expect(placeholder.configured).toBe(false);

    const nativeSignInSpy = vi.fn();
    const nativePlugin: OrbitSnapGoogleAuthNativePlugin = {
      isAvailable: async () => ({ available: true, provider: 'androidx.credentials.googleid' }),
      signIn: nativeSignInSpy,
      signOut: async () => ({ ok: true }),
    };

    const adapter = new FirebaseConfigGatedAdapter(unconfigured, {
      isNativePlatform: () => true,
      nativePlugin,
    });
    expect(adapter.isConfigured()).toBe(false);

    let localStats = makeDefaultStats('2026-12-21');
    const manager = new CloudBackupManager({
      auth: adapter,
      store: adapter,
      missingKeys: unconfigured.missingKeys,
      callbacks: {
        getLocalStats: () => localStats,
        replaceLocalStats: (next) => {
          localStats = next;
        },
      },
    });

    expect(manager.getState().mode).toBe('local_only');
    const signInRes = await manager.signIn();
    expect(signInRes.ok).toBe(false);
    expect(nativeSignInSpy).not.toHaveBeenCalled();

    const syncRes = await manager.syncOrCheckConflict();
    expect(syncRes.ok).toBe(false);
    expect(manager.getState().mode).toBe('local_only');
  });

  it('invokes compiled OrbitSnapGoogleAuth native Credential Manager plugin & Firestore REST preconditions when configured', async () => {
    const cfgStatus = resolveCloudConfig({
      VITE_FIREBASE_API_KEY: 'mock-firebase-api-key-unit-test',
      VITE_FIREBASE_AUTH_DOMAIN: 'orbit-snap-test.firebaseapp.com',
      VITE_FIREBASE_PROJECT_ID: 'orbit-snap-test',
      VITE_FIREBASE_APP_ID: '1:999888777:android:abcdef123456',
      VITE_GOOGLE_WEB_CLIENT_ID: 'mock-web-client-id-unit-test',
    });
    expect(cfgStatus.configured).toBe(true);

    const nativeSignInSpy = vi.fn(async () => ({
      idToken: 'google-oidc-id-token-xyz',
      displayName: 'Basil',
      googleId: 'basil@example.com',
    }));
    const nativeSignOutSpy = vi.fn(async () => ({ ok: true }));

    const fetchCalls: Array<{ url: string; method: string }> = [];
    const mockFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      fetchCalls.push({ url, method });

      if (url.includes('accounts:signInWithIdp')) {
        return new Response(
          JSON.stringify({
            localId: 'firebase-uid-basil',
            idToken: 'firebase-jwt-token',
            displayName: 'Basil',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (url.includes('currentDocument.exists=false')) {
        return new Response(
          JSON.stringify({ updateTime: '2026-12-21T12:00:00.000Z' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (url.includes('currentDocument.updateTime=2026-12-21T12%3A00%3A00.000Z')) {
        return new Response(JSON.stringify({ error: { status: 'FAILED_PRECONDITION' } }), {
          status: 412,
        });
      }

      return new Response(null, { status: 404 });
    }) as unknown as typeof fetch;

    const adapter = new FirebaseConfigGatedAdapter(cfgStatus, {
      isNativePlatform: () => true,
      nativePlugin: {
        isAvailable: async () => ({ available: true, provider: 'androidx.credentials.googleid' }),
        signIn: nativeSignInSpy,
        signOut: nativeSignOutSpy,
      },
      fetchImpl: mockFetch,
    });

    const signIn = await adapter.signInWithGoogle();
    expect(signIn.ok).toBe(true);
    expect(nativeSignInSpy).toHaveBeenCalledWith({
      webClientId: 'mock-web-client-id-unit-test',
      filterByAuthorizedAccounts: false,
    });
    if (!signIn.ok) return;
    expect(signIn.user.uid).toBe('firebase-uid-basil');

    // Initial write uses `currentDocument.exists=false`
    const stats = makeDefaultStats('2026-12-21');
    stats.bestScore = 55;
    const env = buildCloudEnvelope(signIn.user.uid, stats);
    const createRes = await adapter.writePrivateSave(signIn.user, env, { createOnly: true });
    expect(createRes.ok).toBe(true);
    expect(fetchCalls.some((c) => c.url.includes('currentDocument.exists=false'))).toBe(true);

    // Update with stale updateTime maps HTTP 412 -> STALE_WRITE
    const staleRes = await adapter.writePrivateSave(signIn.user, env, {
      expectedUpdateTime: '2026-12-21T12:00:00.000Z',
    });
    expect(staleRes.ok).toBe(false);
    if (!staleRes.ok) {
      expect(staleRes.code).toBe('STALE_WRITE');
    }

    await adapter.signOut();
    expect(nativeSignOutSpy).toHaveBeenCalledTimes(1);
  });

  it('Alpha 1.9.1: handles mock 404 on first read -> conditional create (?currentDocument.exists=false) and recovers cleanly from network failures', async () => {
    const cfgStatus = resolveCloudConfig({
      VITE_FIREBASE_API_KEY: 'mock-firebase-api-key-404-test',
      VITE_FIREBASE_AUTH_DOMAIN: 'orbit-snap-mock-404.firebaseapp.com',
      VITE_FIREBASE_PROJECT_ID: 'orbit-snap-mock-404',
      VITE_FIREBASE_APP_ID: '1:000000000000:web:mock000000000000000000',
      VITE_GOOGLE_WEB_CLIENT_ID: 'mock-web-client-id-404-test',
    });

    const recordedRequests: Array<{ method: string; url: string; bodyKeys?: string[] }> = [];
    let failMode: 'none' | 'read_throw' | 'write_throw' = 'none';

    const mockFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';

      if (url.includes('accounts:signInWithIdp')) {
        return new Response(
          JSON.stringify({ localId: 'uid-first-time', idToken: 'jwt-first-time', displayName: 'Basil' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (method === 'GET' && url.includes('/playerSaves/uid-first-time')) {
        recordedRequests.push({ method, url });
        if (failMode === 'read_throw') throw new TypeError('Failed to fetch (offline)');
        return new Response(JSON.stringify({ error: { code: 404, status: 'NOT_FOUND' } }), {
          status: 404,
        });
      }

      if (method === 'PATCH' && url.includes('/playerSaves/uid-first-time')) {
        const parsedBody = init?.body ? (JSON.parse(String(init.body)) as { fields?: Record<string, unknown> }) : {};
        recordedRequests.push({ method, url, bodyKeys: Object.keys(parsedBody.fields ?? {}).sort() });
        if (failMode === 'write_throw') throw new TypeError('Network reset during write');
        return new Response(JSON.stringify({ updateTime: '2026-12-21T22:30:00.000Z' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      return new Response(null, { status: 500 });
    }) as unknown as typeof fetch;

    const adapter = new FirebaseConfigGatedAdapter(cfgStatus, {
      isNativePlatform: () => true,
      nativePlugin: {
        isAvailable: async () => ({ available: true, provider: 'androidx.credentials.googleid' }),
        signIn: async () => ({ idToken: 'google-token', displayName: 'Basil' }),
        signOut: async () => ({ ok: true }),
      },
      fetchImpl: mockFetch,
    });

    let localStats = sanitizeStats({ ...makeDefaultStats('2026-12-21'), bestScore: 67, shards: 55 }, true);
    const manager = new CloudBackupManager({
      auth: adapter,
      store: adapter,
      callbacks: {
        getLocalStats: () => localStats,
        replaceLocalStats: (next) => {
          localStats = next;
        },
      },
    });

    expect((await manager.signIn()).ok).toBe(true);

    // 1. Network throw on read leaves mode signed_in & local save untouched
    failMode = 'read_throw';
    const readFail = await manager.syncOrCheckConflict();
    expect(readFail.ok).toBe(false);
    expect(manager.getState().mode).toBe('signed_in');
    expect(localStats.shards).toBe(55);
    expect(localStats.lastSyncedUid).toBeNull();

    // 2. Network throw on conditional create leaves mode signed_in & local save untouched
    failMode = 'write_throw';
    const writeFail = await manager.syncOrCheckConflict();
    expect(writeFail.ok).toBe(false);
    expect(manager.getState().mode).toBe('signed_in');
    expect(localStats.shards).toBe(55);
    expect(localStats.lastSyncedUid).toBeNull();

    // 3. Clean 404 on first read -> conditional create (?currentDocument.exists=false) with exact 7 allowed fields
    failMode = 'none';
    recordedRequests.length = 0;
    const createOk = await manager.syncOrCheckConflict();
    expect(createOk.ok).toBe(true);
    expect(createOk.status).toBe('uploaded_initial');
    expect(recordedRequests).toHaveLength(2);
    expect(recordedRequests[0].method).toBe('GET');
    expect(recordedRequests[1].method).toBe('PATCH');
    expect(recordedRequests[1].url).toContain('currentDocument.exists=false');
    expect(recordedRequests[1].bodyKeys).toEqual([
      'checksum',
      'envelopeJson',
      'ownerUid',
      'profileId',
      'revision',
      'schemaVersion',
      'updatedAt',
    ]);
    expect(localStats.lastSyncedUid).toBe('uid-first-time');

    // Confirm local firestore.rules `allow get` checks signed-in UID == path UID only (returns 404 on missing save)
    const rules = fs.readFileSync(path.resolve(__dirname, '../firebase/firestore.rules'), 'utf8');
    expect(rules).toContain('allow get: if request.auth != null && request.auth.uid == uid;');
  });
});

describe('Alpha 1.8 — Two Isolated Clients: Backup, Restore, Conflict Choice, Atomic Rollback, Stale-Write & Cross-Account Isolation', () => {
  it('restores a private backup cleanly between two isolated devices with ZERO currency stacking', async () => {
    const cloud = new InMemoryCloudBackend();
    const userA = makeUser('uid-alice', 'Alice');

    // Device A plays and earns progress
    let deviceAStats = makeDefaultStats('2026-12-21');
    deviceAStats.guestNickname = 'Alice';
    deviceAStats.countryCode = 'GB';
    deviceAStats.bestScore = 112;
    deviceAStats.shards = 90;
    deviceAStats.xp = 640;
    deviceAStats.totalRuns = 18;
    deviceAStats.ownedOrbs = ['pulse', 'inferno', 'frost'];
    deviceAStats.saveRevision = 5;

    const adapterA = cloud.createClientAdapter(userA, true);
    const managerA = new CloudBackupManager({
      auth: adapterA,
      store: adapterA,
      callbacks: {
        getLocalStats: () => deviceAStats,
        replaceLocalStats: (next) => {
          deviceAStats = next;
        },
      },
    });

    await managerA.signIn();
    const initialBackup = await managerA.syncOrCheckConflict();
    expect(initialBackup.ok).toBe(true);
    expect(initialBackup.status).toBe('uploaded_initial');
    expect(deviceAStats.lastSyncedUid).toBe('uid-alice');

    // Isolated Device B starts with separate local progress (25 shards)
    let deviceBStats = makeDefaultStats('2026-12-21');
    deviceBStats.shards = 25;
    deviceBStats.xp = 80;
    deviceBStats.bestScore = 14;
    deviceBStats.totalRuns = 2;

    const adapterB = cloud.createClientAdapter(userA, true);
    const managerB = new CloudBackupManager({
      auth: adapterB,
      store: adapterB,
      callbacks: {
        getLocalStats: () => deviceBStats,
        replaceLocalStats: (next) => {
          deviceBStats = next;
        },
      },
    });

    await managerB.signIn();
    const restoreCheck = await managerB.restoreFromCloud();
    expect(restoreCheck.ok).toBe(true);
    expect(restoreCheck.status).toBe('conflict');
    expect(managerB.getState().pendingConflict).not.toBeNull();

    // Choosing `cancel` leaves Device B untouched
    const cancelRes = await managerB.resolveConflict('cancel');
    expect(cancelRes.ok).toBe(true);
    expect(deviceBStats.shards).toBe(25);
    expect(deviceBStats.bestScore).toBe(14);

    // Re-check and explicitly choose `use_cloud` -> strict replacement (90 shards, NOT 90 + 25 = 115!)
    await managerB.restoreFromCloud();
    const applyRes = await managerB.resolveConflict('use_cloud');
    expect(applyRes.ok).toBe(true);
    expect(deviceBStats.shards).toBe(90);
    expect(deviceBStats.xp).toBe(640);
    expect(deviceBStats.bestScore).toBe(112);
    expect(deviceBStats.guestNickname).toBe('Alice');
    expect(deviceBStats.countryCode).toBe('GB');
    expect(deviceBStats.ownedOrbs).toEqual(['pulse', 'inferno', 'frost']);
    expect(deviceBStats.lastSyncedUid).toBe('uid-alice');

    // Subsequent sync reports `in_sync`
    const resync = await managerB.syncOrCheckConflict();
    expect(resync.status).toBe('in_sync');
  });

  it('rolls back atomically to exact prior local save if restore write throws mid-flight', async () => {
    const cloud = new InMemoryCloudBackend();
    const userA = makeUser('uid-rollback', 'Pilot');

    const cloudStats = makeDefaultStats('2026-12-21');
    cloudStats.bestScore = 150;
    cloudStats.shards = 200;
    cloudStats.saveRevision = 4;
    const env = buildCloudEnvelope(userA.uid, cloudStats);
    expect(cloud.writeAs(userA, env, { createOnly: true }).ok).toBe(true);

    let localStats = sanitizeStats(
      {
        ...makeDefaultStats('2026-12-21'),
        bestScore: 33,
        shards: 45,
        guestNickname: 'LocalSafe',
      },
      true
    );
    const originalChecksum = computeStatsChecksum(localStats);

    let shouldFailFirst = true;
    const adapter = cloud.createClientAdapter(userA, true);
    const manager = new CloudBackupManager({
      auth: adapter,
      store: adapter,
      callbacks: {
        getLocalStats: () => localStats,
        replaceLocalStats: (next) => {
          if (shouldFailFirst) {
            shouldFailFirst = false;
            throw new Error('Disk quota exceeded during restore');
          }
          localStats = next;
        },
      },
    });

    await manager.signIn();
    await manager.restoreFromCloud();
    const res = await manager.resolveConflict('use_cloud');
    expect(res.ok).toBe(false);
    expect(res.rolledBack).toBe(true);
    expect(localStats.bestScore).toBe(33);
    expect(localStats.shards).toBe(45);
    expect(localStats.guestNickname).toBe('LocalSafe');
    expect(computeStatsChecksum(localStats)).toBe(originalChecksum);
  });

  it('enforces Firestore stale-write protection (monotonic revision + concurrent update precondition)', async () => {
    const cloud = new InMemoryCloudBackend();
    const userA = makeUser('uid-stale', 'Pilot');

    // Initial cloud save at revision 3
    let statsA = makeDefaultStats('2026-12-21');
    statsA.bestScore = 40;
    statsA.shards = 30;
    statsA.saveRevision = 3;
    const adapterA = cloud.createClientAdapter(userA, true);
    const managerA = new CloudBackupManager({
      auth: adapterA,
      store: adapterA,
      callbacks: {
        getLocalStats: () => statsA,
        replaceLocalStats: (n) => {
          statsA = n;
        },
      },
    });
    await managerA.signIn();
    expect((await managerA.syncOrCheckConflict()).status).toBe('uploaded_initial');

    // Direct stale write with revision <= 3 is rejected (mirrors `request.resource.data.revision > resource.data.revision`)
    const staleEnv = buildCloudEnvelope(userA.uid, { ...statsA, bestScore: 10, saveRevision: 3 });
    const directStale = cloud.writeAs(userA, staleEnv);
    expect(directStale.ok).toBe(false);
    if (!directStale.ok) expect(directStale.code).toBe('STALE_WRITE');

    // Device B diverges and prepares conflict against rev 3
    let statsB = sanitizeStats({ ...statsA, bestScore: 44, shards: 32, saveRevision: 4 }, true);
    const adapterB = cloud.createClientAdapter(userA, true);
    const managerB = new CloudBackupManager({
      auth: adapterB,
      store: adapterB,
      callbacks: {
        getLocalStats: () => statsB,
        replaceLocalStats: (n) => {
          statsB = n;
        },
      },
    });
    await managerB.signIn();
    expect((await managerB.syncOrCheckConflict()).status).toBe('conflict');

    // Meanwhile Device A progresses to rev 5 and writes to cloud FIRST!
    statsA = sanitizeStats({ ...statsA, bestScore: 95, shards: 80, saveRevision: 5 }, true);
    expect((await managerA.syncOrCheckConflict()).status).toBe('conflict');
    expect((await managerA.resolveConflict('keep_local')).ok).toBe(true);

    // Now Device B tries to resolve its stale conflict with `keep_local` -> MUST be rejected as STALE_WRITE!
    const raceRes = await managerB.resolveConflict('keep_local');
    expect(raceRes.ok).toBe(false);
    expect(raceRes.staleWrite).toBe(true);

    // Verify cloud still holds Device A's newer 95-score save untouched
    const latestCloud = cloud.readAs(userA);
    expect(latestCloud.ok).toBe(true);
    if (latestCloud.ok) {
      const checked = validateCloudEnvelope(latestCloud.raw, userA.uid);
      expect(checked.ok).toBe(true);
      if (checked.ok) {
        expect(checked.envelope.payload.bestScore).toBe(95);
        expect(checked.envelope.payload.shards).toBe(80);
      }
    }

    // Confirm firebase/firestore.rules contains server-side monotonic revision & owner-only checks
    const rulesText = fs.readFileSync(
      path.resolve(__dirname, '../firebase/firestore.rules'),
      'utf8'
    );
    expect(rulesText).toContain('request.resource.data.revision > resource.data.revision');
    expect(rulesText).toContain('resource.data.ownerUid == request.auth.uid');
    expect(rulesText).toContain('allow write: if false;');
  });

  it('strictly blocks cross-account reads, writes, tampered envelopes, and cross-account restore', async () => {
    const cloud = new InMemoryCloudBackend();
    const userA = makeUser('uid-account-A', 'Alice');
    const userB = makeUser('uid-account-B', 'Bob');

    // Account A backs up on Device 1
    let device1Stats = makeDefaultStats('2026-12-21');
    device1Stats.bestScore = 130;
    device1Stats.shards = 150;
    device1Stats.guestNickname = 'Alice';

    const adapterA = cloud.createClientAdapter(userA, true);
    const managerA = new CloudBackupManager({
      auth: adapterA,
      store: adapterA,
      callbacks: {
        getLocalStats: () => device1Stats,
        replaceLocalStats: (n) => {
          device1Stats = n;
        },
      },
    });
    await managerA.signIn();
    expect((await managerA.syncOrCheckConflict()).status).toBe('uploaded_initial');

    // Account B has their own separate cloud backup
    const bobCloudStats = makeDefaultStats('2026-12-21');
    bobCloudStats.bestScore = 22;
    bobCloudStats.shards = 10;
    bobCloudStats.guestNickname = 'Bob';
    expect(cloud.writeAs(userB, buildCloudEnvelope(userB.uid, bobCloudStats), { createOnly: true }).ok).toBe(true);

    // 1. Account B CANNOT read or overwrite Account A's cloud document
    const crossRead = cloud.readAs(userB, userA.uid);
    expect(crossRead.ok).toBe(false);
    const crossWrite = cloud.writeAs(userB, buildCloudEnvelope(userB.uid, bobCloudStats), {
      targetUid: userA.uid,
    });
    expect(crossWrite.ok).toBe(false);

    // 2. Envelope with mismatched ownerUid or tampered checksum is rejected
    const envA = buildCloudEnvelope(userA.uid, device1Stats);
    expect(validateCloudEnvelope(envA, userB.uid).ok).toBe(false);
    const tampered = { ...envA, payload: { ...envA.payload, shards: 999999 } };
    expect(validateCloudEnvelope(tampered, userA.uid).ok).toBe(false);

    // 3. Account B signs in on Device 1 (which still holds Account A's synced local save) ->
    //    cross-account backup AND cross-account restore MUST BOTH be blocked!
    const adapterBOnDevice1 = cloud.createClientAdapter(userB, true);
    const managerBOnDevice1 = new CloudBackupManager({
      auth: adapterBOnDevice1,
      store: adapterBOnDevice1,
      callbacks: {
        getLocalStats: () => device1Stats,
        replaceLocalStats: (n) => {
          device1Stats = n;
        },
      },
    });
    await managerBOnDevice1.signIn();

    const blockedSync = await managerBOnDevice1.syncOrCheckConflict();
    expect(blockedSync.ok).toBe(false);
    expect(blockedSync.message.toLowerCase()).toContain('cross-account');

    const blockedRestore = await managerBOnDevice1.restoreFromCloud();
    expect(blockedRestore.ok).toBe(false);
    expect(blockedRestore.message.toLowerCase()).toContain('cross-account');

    // Account A's local save on Device 1 and Account B's cloud save remain completely untouched
    expect(device1Stats.guestNickname).toBe('Alice');
    expect(device1Stats.shards).toBe(150);
    const bobCheck = cloud.readAs(userB);
    expect(bobCheck.ok).toBe(true);
    if (bobCheck.ok) {
      const checked = validateCloudEnvelope(bobCheck.raw, userB.uid);
      expect(checked.ok && checked.envelope.payload.shards).toBe(10);
    }

    // Conflict detector reports explicit choice whenever profiles differ
    const report = detectSaveConflict(makeDefaultStats('2026-12-21'), envA);
    expect(report.requiresExplicitChoice).toBe(true);
  });
});

describe('Alpha 1.8 — Separate Competitive Leaderboard Foundation & Zero-PII Retention Counters', () => {
  it('excludes revived and assisted runs from competitive leaderboards and keeps local-only provider honest', async () => {
    const cleanRun = {
      boardId: 'classic_endless' as const,
      mode: 'endless' as const,
      score: 74,
      round: 5,
      maxStreak: 6,
      orb: 'pulse' as const,
      runSeed: 'seed-clean-1234',
      durationSeconds: 48.5,
      assistReasons: [] as const,
      revivesUsed: 0,
      nickname: 'Basil',
      countryCode: 'IN',
    };
    expect(validateLeaderboardCandidate(cleanRun).eligible).toBe(true);

    // Revived run is rejected
    expect(
      validateLeaderboardCandidate({
        ...cleanRun,
        score: 110,
        revivesUsed: 1,
        assistReasons: ['revive'],
      }).eligible
    ).toBe(false);

    // Chrono-assisted run is rejected
    expect(
      validateLeaderboardCandidate({
        ...cleanRun,
        assistReasons: ['chrono'],
      }).eligible
    ).toBe(false);

    // Local-only provider never fabricates remote global rankings
    const provider = new LocalOnlyLeaderboardProvider();
    expect(provider.mode).toBe('local_only');
    expect(await provider.fetchTopEntries()).toEqual([]);
    const submitRes = await provider.submitCandidate(cleanRun);
    expect(submitRes.accepted).toBe(false);
  });

  it('tracks local retention counters (streak, returning sessions, D1/D3/D7/D14/D30) with ZERO personal info', () => {
    let fakeDate = '2026-12-01';
    const analytics = new GameplayAnalytics({ persist: false, todayFn: () => fakeDate });
    analytics.startSession();

    fakeDate = '2026-12-02';
    analytics.startSession();

    fakeDate = '2026-12-04';
    analytics.startSession();

    fakeDate = '2026-12-08';
    analytics.startSession();

    fakeDate = '2026-12-15';
    analytics.startSession();

    fakeDate = '2026-12-31';
    analytics.startSession();

    const summary = analytics.getSummary();
    expect(summary.sessionsCount).toBe(6);
    expect(summary.returningSessionsCount).toBe(5);
    expect(summary.activeDaysCount).toBe(6);
    expect(summary.longestActiveDayStreak).toBe(2); // Dec 1 & Dec 2
    expect(summary.consecutiveActiveDays).toBe(1); // Dec 31 standalone
    expect(summary.d1Retained).toBe(true);
    expect(summary.d3Retained).toBe(true);
    expect(summary.d7Retained).toBe(true);
    expect(summary.d14Retained).toBe(true);
    expect(summary.d30Retained).toBe(true);

    const json = analytics.exportJson();
    const csv = analytics.exportCsv();
    for (const forbidden of ['guestNickname', 'countryCode', 'profileId', 'lastSyncedUid', 'email', 'uid']) {
      expect(json).not.toContain(forbidden);
      expect(csv).not.toContain(forbidden);
    }
  });
});
describe('Android remembered Google session',()=>{
 function setup(){
  const cfg=resolveCloudConfig({
    VITE_FIREBASE_API_KEY:'mock-firebase-api-key-unit-test',
    VITE_FIREBASE_AUTH_DOMAIN:'orbit-snap-test.firebaseapp.com',
    VITE_FIREBASE_PROJECT_ID:'orbit-snap-test',
    VITE_FIREBASE_APP_ID:'1:999888777:android:abcdef123456',
    VITE_GOOGLE_WEB_CLIENT_ID:'mock-web-client-id-unit-test',
  });
  let data:string|undefined;
  const nativePlugin:OrbitSnapGoogleAuthNativePlugin={
    isAvailable:async()=>({available:true,provider:'google'}),
    signIn:vi.fn(async()=>({idToken:'google'})),signOut:async()=>({ok:true}),
    storeSession:async v=>{data=v.data},loadSession:async()=>({data}),clearSession:async()=>{data=undefined}
  };
  const fetchImpl=vi.fn(async(url:RequestInfo|URL)=>new Response(JSON.stringify(String(url).includes('securetoken')?
    {user_id:'pilot',id_token:'renewed',refresh_token:'rotated',expires_in:'3600'}:
    {localId:'pilot',idToken:'first',refreshToken:'renew',expiresIn:'3600'})));
  return {nativePlugin,fetchImpl,create:()=>new FirebaseConfigGatedAdapter(cfg,{nativePlugin,isNativePlatform:()=>true,fetchImpl}),
    expire(){data=JSON.stringify({...JSON.parse(data!),expires:1})},saved:()=>data};
 }
 it('reopens without prompting, refreshes expired sessions once and respects sign-out',async()=>{
  const s=setup();
  expect((await s.create().signInWithGoogle()).ok).toBe(true);
  const reopened=s.create();await reopened.restoreSession();
  expect(reopened.getCurrentUser()?.idToken).toBe('first');
  s.expire();
  const next=s.create();await Promise.all([next.restoreSession(),next.restoreSession()]);
  expect(next.getCurrentUser()?.idToken).toBe('renewed');
  expect(s.saved()).toContain('rotated');
  expect(s.nativePlugin.signIn).toHaveBeenCalledTimes(1);
  expect(s.fetchImpl).toHaveBeenCalledTimes(2);
  await next.signOut();
  const last=s.create();await last.restoreSession();expect(last.getCurrentUser()).toBeNull();
 });
 it('keeps offline credentials for recovery and clears a revoked session',async()=>{
  const s=setup();await s.create().signInWithGoogle();s.expire();
  s.fetchImpl.mockRejectedValueOnce(Error('offline'));
  const next=s.create();await next.restoreSession();
  expect(next.getCurrentUser()).toBeNull();expect(s.saved()).toBeTruthy();
  await next.restoreSession();expect(next.getCurrentUser()?.uid).toBe('pilot');
  s.expire();s.fetchImpl.mockResolvedValueOnce(new Response(JSON.stringify({error:{message:'TOKEN_EXPIRED'}}),{status:400}));
  const last=s.create();await last.restoreSession();expect(last.getCurrentUser()).toBeNull();expect(s.saved()).toBeUndefined();
 });
 it('cannot resurrect an account after sign-out during a background renewal',async()=>{
  const s=setup();await s.create().signInWithGoogle();s.expire();
  let resolve!:(r:Response)=>void;
  s.fetchImpl.mockReturnValueOnce(new Promise<Response>(r=>{resolve=r}));
  const next=s.create();const pending=next.restoreSession();
  await vi.waitFor(()=>expect(s.fetchImpl).toHaveBeenCalledTimes(2));
  await next.signOut();resolve(new Response(JSON.stringify({user_id:'pilot',id_token:'late',expires_in:'3600'})));
  await pending;expect(next.getCurrentUser()).toBeNull();expect(s.saved()).toBeUndefined();
 });
});
