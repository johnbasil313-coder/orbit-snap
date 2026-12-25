import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CLOUD_SAVE_SCHEMA_VERSION,
  buildCloudEnvelope,
  computeStatsChecksum,
  validateCloudEnvelope,
} from '../src/game/cloudSnapshot';
import {
  CloudBackupManager,
  InMemoryCloudBackend,
  type CloudAuthUser,
} from '../src/game/cloudSync';
import { getTodayDateString } from '../src/game/constants';
import { OrbitSnapEngine } from '../src/game/engine';
import { makeDefaultStats, sanitizeStats } from '../src/game/storage';
import {
  formatFriendlyWelcomeError,
  runWelcomeGoogleSignIn,
  shouldShowFirstLaunchWelcome,
} from '../src/game/welcomeFlow';

function makeUser(uid: string, displayName: string): CloudAuthUser {
  return { uid, provider: 'google', displayName, idToken: `token-${uid}` };
}

/** Exact Alpha 1.9.1 (fe77ad0) canonical checksum algorithm (pre-1.9.2 schema without welcome/haptics fields) */
function legacyFe77ad0Checksum(payloadObj: Record<string, unknown>): string {
  const stableStringify = (val: unknown): string => {
    if (val === null || typeof val !== 'object') return JSON.stringify(val);
    if (Array.isArray(val)) return `[${val.map((v) => stableStringify(v)).join(',')}]`;
    const obj = val as Record<string, unknown>;
    const keys = Object.keys(obj).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`).join(',')}}`;
  };
  const copy = { ...payloadObj };
  delete copy.lastSavedAt;
  delete copy.saveRevision;
  delete copy.lastSyncedUid;
  const canonical = stableStringify(copy);
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < canonical.length; i++) {
    const c = canonical.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= (c + i) & 0xff;
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

describe('Alpha 1.9.2 — Backward-Compatible 1.9.1 Backup Validation, Prior-Day Rollover & Device Setting Preservation', () => {
  it('accepts an unchanged synthetic Alpha 1.9.1 (fe77ad0) cloud backup and rejects altered shards or wrong owner', () => {
    const today = getTodayDateString();
    const base = sanitizeStats(
      {
        ...makeDefaultStats(today),
        bestScore: 94,
        shards: 135,
        xp: 520,
        guestNickname: 'Basil',
        countryCode: 'IN',
        ownedOrbs: ['pulse', 'inferno', 'frost'],
      },
      true,
      today
    );

    // Strip the 3 Alpha 1.9.2 fields to construct an exact fe77ad0 payload
    const legacyPayload: Record<string, unknown> = { ...base };
    delete legacyPayload.welcomeChoiceCompleted;
    delete legacyPayload.welcomeChoice;
    delete legacyPayload.hapticsEnabled;
    // Legacy devices predate Expedition.
    delete legacyPayload.expeditionJumps;
    delete legacyPayload.expeditionBest;

    const legacyChecksum = legacyFe77ad0Checksum(legacyPayload);
    const legacyEnvelope = {
      schemaVersion: CLOUD_SAVE_SCHEMA_VERSION,
      ownerUid: 'uid-legacy-191',
      profileId: base.profileId,
      revision: 4,
      updatedAt: '2026-12-22T09:00:00.000Z',
      checksum: legacyChecksum,
      payload: legacyPayload,
    };

    // 1. Unchanged Alpha 1.9.1 backup validates cleanly
    const valid = validateCloudEnvelope(legacyEnvelope, 'uid-legacy-191');
    expect(valid.ok).toBe(true);
    if (valid.ok) {
      expect(valid.envelope.payload.bestScore).toBe(94);
      expect(valid.envelope.payload.shards).toBe(135);
      expect(valid.envelope.checksum).toBe(legacyChecksum);
    }

    // 2. Altered shards MUST still be strictly rejected
    const tamperedEnvelope = {
      ...legacyEnvelope,
      payload: { ...legacyPayload, shards: 136 },
    };
    expect(validateCloudEnvelope(tamperedEnvelope, 'uid-legacy-191').ok).toBe(false);

    // 3. Wrong owner UID MUST still be strictly rejected
    expect(validateCloudEnvelope(legacyEnvelope, 'uid-attacker').ok).toBe(false);
  });

  it('validates a prior-day cloud backup without mutating daily fields before checksum check, rolls over on restore, and retains local device choices', async () => {
    const today = getTodayDateString();
    const priorDate = '2026-12-20';
    const user = makeUser('uid-rollover', 'Basil');
    const cloud = new InMemoryCloudBackend();

    // Build a cloud backup recorded on a prior day with active daily score & daily x2 counter
    const priorDayStats = sanitizeStats(
      {
        ...makeDefaultStats(priorDate),
        dailyDate: priorDate,
        bestScore: 108,
        dailyBestScore: 47,
        shards: 160,
        xp: 700,
        dailyDoubleShardsDate: priorDate,
        dailyDoubleShardsCount: 2,
        guestNickname: 'Basil',
        countryCode: 'FR',
        hapticsEnabled: true,
        welcomeChoiceCompleted: false,
        welcomeChoice: null,
        saveRevision: 6,
      },
      true,
      priorDate
    );
    const priorEnv = buildCloudEnvelope(user.uid, priorDayStats, '2026-12-20T18:30:00.000Z');

    // Verify prior-day envelope validates cleanly TODAY without mutating prior-day fields first
    const checked = validateCloudEnvelope(priorEnv, user.uid);
    expect(checked.ok).toBe(true);
    if (checked.ok) {
      expect(checked.envelope.payload.dailyDate).toBe(priorDate);
      expect(checked.envelope.payload.dailyBestScore).toBe(47);
      expect(checked.envelope.payload.dailyDoubleShardsCount).toBe(2);
    }

    // Tampering with prior-day shards still fails strictly
    const tamperedPrior = {
      ...priorEnv,
      payload: { ...priorEnv.payload, shards: 999 },
    };
    expect(validateCloudEnvelope(tamperedPrior, user.uid).ok).toBe(false);

    // Put prior-day backup into cloud and restore onto a device that already completed Welcome & disabled Haptics
    expect(cloud.writeAs(user, priorEnv, { createOnly: true }).ok).toBe(true);
    let deviceStats = sanitizeStats(
      {
        ...makeDefaultStats(today),
        bestScore: 12,
        shards: 20,
        welcomeChoiceCompleted: true,
        welcomeChoice: 'google',
        hapticsEnabled: false,
      },
      true,
      today
    );

    const adapter = cloud.createClientAdapter(user, true);
    const manager = new CloudBackupManager({
      auth: adapter,
      store: adapter,
      callbacks: {
        getLocalStats: () => deviceStats,
        replaceLocalStats: (next) => {
          deviceStats = next;
        },
      },
    });

    await manager.signIn();
    const restoreCheck = await manager.restoreFromCloud();
    expect(restoreCheck.status).toBe('conflict');

    const resolved = await manager.resolveConflict('use_cloud');
    expect(resolved.ok).toBe(true);

    // Lifetime progress restored with ZERO shard stacking
    expect(deviceStats.bestScore).toBe(108);
    expect(deviceStats.shards).toBe(160);
    expect(deviceStats.xp).toBe(700);
    expect(deviceStats.countryCode).toBe('FR');
    // Prior-day daily counters cleanly rolled forward to today while keeping prior-day Top 3 archive
    expect(deviceStats.dailyDate).toBe(today);
    expect(deviceStats.dailyBestScore).toBe(0);
    expect(deviceStats.dailyDoubleShardsCount).toBe(0);
    expect(deviceStats.dailyTopByDate[priorDate]?.[0]?.score).toBe(47);
    // Local device choices are RETAINED on restore
    expect(deviceStats.welcomeChoiceCompleted).toBe(true);
    expect(deviceStats.welcomeChoice).toBe('google');
    expect(deviceStats.hapticsEnabled).toBe(false);

    // Re-checking sync immediately reports in_sync (no false conflict loop)
    const recheck = await manager.syncOrCheckConflict();
    expect(recheck.status).toBe('in_sync');
  });
});

describe('Alpha 1.9.2 — First-Launch Welcome Eligibility, Offline/Cancel Safety & Manual Backup Policy', () => {
  it('shows Welcome ONLY on Firebase-configured native Android for fresh/upgraded installs and never on unconfigured web or returning users', () => {
    // Fresh Firebase Android install -> SHOW
    expect(
      shouldShowFirstLaunchWelcome({
        cloudConfigured: true,
        isNativePlatform: true,
        welcomeChoiceCompleted: false,
      })
    ).toBe(true);

    // Returning user -> SKIP straight to Home
    expect(
      shouldShowFirstLaunchWelcome({
        cloudConfigured: true,
        isNativePlatform: true,
        welcomeChoiceCompleted: true,
      })
    ).toBe(false);

    // Unconfigured web -> INSTANT GUEST (never show)
    expect(
      shouldShowFirstLaunchWelcome({
        cloudConfigured: false,
        isNativePlatform: false,
        welcomeChoiceCompleted: false,
      })
    ).toBe(false);

    // Unconfigured native -> INSTANT GUEST (never show)
    expect(
      shouldShowFirstLaunchWelcome({
        cloudConfigured: false,
        isNativePlatform: true,
        welcomeChoiceCompleted: false,
      })
    ).toBe(false);

    // Existing pre-1.9.2 install upgrade preserves ALL progress & offers Welcome once
    const upgraded = sanitizeStats(
      {
        bestScore: 88,
        shards: 145,
        xp: 410,
        guestNickname: 'Veteran',
      },
      true
    );
    expect(upgraded.bestScore).toBe(88);
    expect(upgraded.shards).toBe(145);
    expect(upgraded.welcomeChoiceCompleted).toBe(false);
    expect(
      shouldShowFirstLaunchWelcome({
        cloudConfigured: true,
        isNativePlatform: true,
        welcomeChoiceCompleted: upgraded.welcomeChoiceCompleted,
      })
    ).toBe(true);
  });

  it('stays on Welcome on sign-in cancel/failure, never auto-uploads on first sign-in, and offers explicit restore if cloud backup exists', async () => {
    const cloud = new InMemoryCloudBackend();
    const user = makeUser('uid-welcome', 'Basil');
    let localStats = makeDefaultStats(getTodayDateString());
    localStats.bestScore = 30;
    localStats.shards = 40;

    // 1. Cancelled Google sign-in -> stays on Welcome, welcomeChoiceCompleted stays false
    const failingManager = new CloudBackupManager({
      auth: {
        isConfigured: () => true,
        getCurrentUser: () => null,
        signInWithGoogle: async () => ({ ok: false, reason: 'Google sign-in cancelled' }),
        signOut: async () => {},
      },
      store: cloud.createClientAdapter(user, true),
      callbacks: {
        getLocalStats: () => localStats,
        replaceLocalStats: (n) => {
          localStats = n;
        },
      },
    });
    let completedChoice: string | null = null;
    const cancelOutcome = await runWelcomeGoogleSignIn({
      cloudManager: failingManager,
      markWelcomeCompleted: (c) => {
        completedChoice = c;
      },
    });
    expect(cancelOutcome.outcome).toBe('stay_on_welcome');
    expect(cancelOutcome.message.toLowerCase()).toContain('cancelled');
    expect(completedChoice).toBeNull();
    expect(formatFriendlyWelcomeError('Failed to fetch')).toContain('offline');

    // 2. Google sign-in succeeds when NO cloud backup exists -> closes to Home & NEVER auto-uploads!
    const adapter = cloud.createClientAdapter(user, true);
    const manager = new CloudBackupManager({
      auth: adapter,
      store: adapter,
      callbacks: {
        getLocalStats: () => localStats,
        replaceLocalStats: (n) => {
          localStats = n;
        },
      },
    });
    const noBackupOutcome = await runWelcomeGoogleSignIn({
      cloudManager: manager,
      markWelcomeCompleted: (c) => {
        completedChoice = c;
        localStats.welcomeChoiceCompleted = true;
        localStats.welcomeChoice = c;
      },
    });
    expect(noBackupOutcome.outcome).toBe('close_to_home');
    expect(completedChoice).toBe('google');
    // Verify cloud is STILL empty (no automatic upload without user action!)
    const cloudCheck = cloud.readAs(user);
    expect(cloudCheck.ok && cloudCheck.raw).toBeNull();

    // 3. On restart (fresh CloudBackupManager), NEVER pretends signed in
    const restarted = new CloudBackupManager({
      auth: cloud.createClientAdapter(user, true),
      store: cloud.createClientAdapter(user, true),
      callbacks: {
        getLocalStats: () => localStats,
        replaceLocalStats: (n) => {
          localStats = n;
        },
      },
    });
    expect(restarted.getState().mode).toBe('signed_out');
    expect(restarted.getState().user).toBeNull();

    // 4. Google sign-in succeeds when an existing cloud backup IS present -> offers explicit restore, never auto-overwrites!
    const existingCloudStats = sanitizeStats(
      { ...makeDefaultStats(getTodayDateString()), bestScore: 125, shards: 210, guestNickname: 'Basil' },
      true
    );
    expect(cloud.writeAs(user, buildCloudEnvelope(user.uid, existingCloudStats), { createOnly: true }).ok).toBe(true);
    const restoreOutcome = await runWelcomeGoogleSignIn({
      cloudManager: restarted,
      markWelcomeCompleted: () => {},
    });
    expect(restoreOutcome.outcome).toBe('offer_restore');
    expect(restarted.getState().pendingConflict).not.toBeNull();
    // Local save was NOT overwritten before explicit user choice!
    expect(localStats.bestScore).toBe(30);
    expect(localStats.shards).toBe(40);
  });

  it('persists Settings haptics/welcome choices cleanly and contains zero internal /playerSaves/uid path strings in UI', () => {
    const engine = new OrbitSnapEngine({ persist: false });
    expect(engine.getSnapshot().hapticsEnabled).toBe(true);
    expect(engine.getSnapshot().welcomeChoiceCompleted).toBe(false);

    expect(engine.setHapticsEnabled(false)).toBe(false);
    expect(engine.getSnapshot().hapticsEnabled).toBe(false);
    engine.setWelcomeChoice('guest');
    expect(engine.getSnapshot().welcomeChoiceCompleted).toBe(true);

    // Checksum ignores local haptics & welcome flags
    const hashA = computeStatsChecksum(engine.stats);
    engine.setHapticsEnabled(true);
    const hashB = computeStatsChecksum(engine.stats);
    expect(hashA).toBe(hashB);

    // Verify player UI has zero internal `/playerSaves/uid` paths
    const mainTs = fs.readFileSync(path.resolve(__dirname, '../src/main.ts'), 'utf8');
    expect(mainTs).not.toContain('/playerSaves/uid');
  });
});
