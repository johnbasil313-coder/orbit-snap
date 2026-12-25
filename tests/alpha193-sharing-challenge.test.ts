import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  CANONICAL_PUBLIC_URL,
  CHALLENGE_WEB_ORIGIN,
  buildChallengeUrls,
  decodeChallengeToken,
  encodeChallengeToken,
  extractChallengeTokenFromUrl,
  formatChallengeInvitation,
  formatChallengeResultGap,
  getChallengeTargetRound,
  sanitizeChallengerName,
} from '../src/game/challenge';
import { BASE_NEUTRAL_PERKS } from '../src/game/constants';
import { OrbitSnapEngine } from '../src/game/engine';
import { computePerfectLaunchAngle } from '../src/game/math';
import { deliverShareOrCopy, formatShareCard } from '../src/game/share';
import type { GhostPoint, Ring } from '../src/game/types';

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

interface RingGeometrySnapshot {
  index: number;
  baseX: number;
  baseY: number;
  baseRadius: number;
  direction: number;
  angularSpeed: number;
  driftAmp: number;
  driftAmpY: number;
  driftSpeed: number;
  pulseAmp: number;
  kind: Ring['kind'];
  blockerCount: number;
}

function snapshotRing(ring: Ring): RingGeometrySnapshot {
  return {
    index: ring.index,
    baseX: Number(ring.baseX.toFixed(4)),
    baseY: Number(ring.baseY.toFixed(4)),
    baseRadius: Number(ring.baseRadius.toFixed(4)),
    direction: ring.direction,
    angularSpeed: Number(ring.angularSpeed.toFixed(5)),
    driftAmp: Number(ring.driftAmp.toFixed(4)),
    driftAmpY: Number(ring.driftAmpY.toFixed(4)),
    driftSpeed: Number(ring.driftSpeed.toFixed(4)),
    pulseAmp: Number(ring.pulseAmp.toFixed(4)),
    kind: ring.kind,
    blockerCount: ring.blockers.length,
  };
}

/**
 * Exact wire-compatible decoder mirroring live Alpha 1.9.1 (commit fe77ad0)
 * to guarantee forward/backward token interoperability with the currently live site.
 */
function decodeWithAlpha191Logic(token: string): {
  ok: boolean;
  seed?: string;
  score?: number;
  maxRing?: number;
  timelineLength?: number;
} {
  if (!token || token.length > 6000) return { ok: false };
  const clean = token.trim().replace(/-/g, '+').replace(/_/g, '/');
  if (!clean || !/^[A-Za-z0-9+/]+$/.test(clean)) return { ok: false };
  const padded = clean + '='.repeat((4 - (clean.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  const jsonText = new TextDecoder().decode(bytes);
  const parsed = JSON.parse(jsonText) as {
    v: number;
    id: string;
    s: string;
    n: string;
    sc: number;
    mr: number;
    d: number;
    g: [number, number, number, number][];
    a?: 1;
    k: string;
  };
  if (parsed.v !== 1) return { ok: false };
  const parts: unknown[] = [
    parsed.v,
    parsed.id,
    parsed.s,
    parsed.n,
    parsed.sc,
    parsed.mr,
    parsed.d,
    parsed.g,
  ];
  if (parsed.a === 1) parts.push(1);
  const input = `os-ch-v1-9c4f7a2d|${JSON.stringify(parts)}`;
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  const expected = h.toString(36).padStart(7, '0');
  if (parsed.k !== expected) return { ok: false };
  return {
    ok: true,
    seed: parsed.s,
    score: parsed.sc,
    maxRing: parsed.mr,
    timelineLength: parsed.g.length,
  };
}

describe('Alpha 1.9.3 — Canonical Sharing, Native Share Sheet & Sanitized Invitations', () => {
  it('enforces canonical https://orbit-snap-nine.vercel.app/ URLs and never leaks localhost, preview, or query params', () => {
    const token = encodeChallengeToken({
      seed: 'ab12cd34ef56',
      challengerName: 'Basil',
      score: 42,
      timeline: [
        { ringIndex: 0, x: 0, y: 0, t: 0 },
        { ringIndex: 1, x: 24, y: -190, t: 0.9 },
      ],
    });

    // Even if a caller passes localhost / 127.0.0.1 / preview host, canonical public origin is enforced
    for (const badOrigin of [
      'http://localhost:5173',
      'https://localhost',
      'http://127.0.0.1:4183',
      'https://preview-123.vercel.app',
      undefined,
    ]) {
      const { webUrl, deepLinkUrl } = buildChallengeUrls(token, badOrigin);
      expect(webUrl).toBe(`${CHALLENGE_WEB_ORIGIN}/challenge/${encodeURIComponent(token)}`);
      expect(webUrl).not.toContain('localhost');
      expect(webUrl).not.toContain('127.0.0.1');
      expect(webUrl).not.toContain('preview-123');
      expect(deepLinkUrl).toBe(`orbitsnap://challenge/${encodeURIComponent(token)}`);
    }

    // Score share card always includes the clean canonical public URL
    const engine = new OrbitSnapEngine({
      persist: false,
      enableStartInputGuard: false,
      todayFn: () => '2026-12-22',
    });
    engine.startRunInMode('daily');
    aimAndLaunchPerfect(engine);
    stepUntilLandedOrDead(engine);
    const card = formatShareCard(engine.getSnapshot());
    expect(card).toContain(CANONICAL_PUBLIC_URL);
    expect(card).not.toContain('localhost');
    expect(card).not.toContain('?challenge=');
    expect(card).not.toContain('play.google.com');
  });

  it('sanitizes challenger names to strip emails and internal IDs, and formats concise single-link invitations without fake store URLs', () => {
    expect(sanitizeChallengerName('basil@example.com')).toBe('RIVAL');
    expect(sanitizeChallengerName('osp_91ab23cd45ef')).toBe('RIVAL');
    expect(sanitizeChallengerName('uid_abc123456')).toBe('RIVAL');
    expect(sanitizeChallengerName('https://evil.example')).toBe('RIVAL');
    expect(sanitizeChallengerName('0123456789abcdef0123')).toBe('RIVAL');
    expect(sanitizeChallengerName('  Basil_99  ')).toBe('Basil_99');

    const token = encodeChallengeToken({
      seed: 'seed987654',
      challengerName: 'Basil',
      score: 64,
      timeline: [
        { ringIndex: 0, x: 0, y: 0, t: 0 },
        { ringIndex: 1, x: 18, y: -190, t: 0.85 },
      ],
    });
    const invite = formatChallengeInvitation({
      token,
      challengerName: 'Basil',
      score: 64,
      round: 7,
    });

    expect(invite.clipboardText).toContain('Basil');
    expect(invite.clipboardText).toContain('64');
    expect(invite.clipboardText).toContain('Round 7');
    expect(invite.clipboardText.toLowerCase()).toContain('beat my ghost');
    expect(invite.clipboardText).not.toContain('play.google.com');
    expect(invite.clipboardText).not.toContain('@');

    // Exactly ONE canonical /challenge/<token> link in clipboardText
    const urlMatches = invite.clipboardText.match(/https:\/\/orbit-snap-nine\.vercel\.app\/challenge\/[^\s]+/g);
    expect(urlMatches).toHaveLength(1);
    expect(urlMatches?.[0]).toBe(invite.url);

    // Email fallback never leaks into invitation text
    const anonInvite = formatChallengeInvitation({
      token,
      challengerName: 'player@gmail.com',
      score: 64,
      round: 7,
    });
    expect(anonInvite.clipboardText).not.toContain('gmail');
    expect(anonInvite.clipboardText).not.toContain('@');
  });

  it('routes native Android share sheet cleanly with honest cancellation and intact clipboard fallback', async () => {
    const longUrl = `${CHALLENGE_WEB_ORIGIN}/challenge/${'A'.repeat(3800)}`;
    const fullText = `⚔️ Basil scored 350 (Round 36) in Orbit Snap!\nBeat my ghost:\n${longUrl}`;

    // 1. Native Android chooser chosen -> shared with ZERO trimming
    const nativeShareOk = vi.fn(async (req: { text: string }) => {
      expect(req.text).toBe(fullText);
      expect(req.text.length).toBe(fullText.length);
      return { status: 'shared' as const };
    });
    const r1 = await deliverShareOrCopy(
      {
        title: 'Orbit Snap Ghost Challenge',
        text: 'Beat my ghost',
        url: longUrl,
        clipboardText: fullText,
        copiedMessage: 'Copied!',
        sharedMessage: 'Ghost challenge shared!',
      },
      { nativeShare: nativeShareOk }
    );
    expect(r1).toEqual({ status: 'shared', message: 'Ghost challenge shared!' });
    expect(nativeShareOk).toHaveBeenCalledTimes(1);

    // 2. Native Android chooser cancelled via Back -> reports 'cancelled' (NEVER fakes 'shared' or falls back to copy!)
    const writeClipSpy = vi.fn(async () => {});
    const r2 = await deliverShareOrCopy(
      {
        title: 'Orbit Snap Ghost Challenge',
        text: 'Beat my ghost',
        url: longUrl,
        clipboardText: fullText,
        copiedMessage: 'Copied!',
      },
      {
        nativeShare: async () => ({ status: 'cancelled' }),
        writeClipboard: writeClipSpy,
      }
    );
    expect(r2).toEqual({ status: 'cancelled', message: 'Share cancelled' });
    expect(writeClipSpy).not.toHaveBeenCalled();

    // 3. Native share launch error -> falls back cleanly to clipboard with FULL intact text (no trimming!)
    let copied = '';
    const r3 = await deliverShareOrCopy(
      {
        title: 'Orbit Snap Ghost Challenge',
        text: 'Beat my ghost',
        url: longUrl,
        clipboardText: fullText,
        copiedMessage: 'Ghost challenge link copied!',
      },
      {
        nativeShare: async () => {
          throw new Error('SHARE_LAUNCH_FAILED');
        },
        writeClipboard: async (txt) => {
          copied = txt;
        },
      }
    );
    expect(r3).toEqual({ status: 'copied', message: 'Ghost challenge link copied!' });
    expect(copied).toBe(fullText);
    expect(copied.length).toBe(fullText.length);
  });
});

describe('Alpha 1.9.3 — Malformed / Null / Oversize Token Safety & ~3800-char 350-Ring Interop', () => {
  it('gracefully rejects decodeChallengeToken("bnVsbA"), JSON primitives, malformed URI encoding, and oversize URLs without throwing', () => {
    // Regression: base64url("null") = "bnVsbA" previously threw TypeError on parsed.v
    expect(() => decodeChallengeToken('bnVsbA')).not.toThrow();
    expect(decodeChallengeToken('bnVsbA').ok).toBe(false);

    // Other JSON primitives & arrays: [], 123, true, "str", {}
    for (const primitiveToken of ['W10', 'MTIz', 'dHJ1ZQ', 'InN0ciI', 'e30']) {
      expect(() => decodeChallengeToken(primitiveToken)).not.toThrow();
      expect(decodeChallengeToken(primitiveToken).ok).toBe(false);
    }

    // Malformed base64 / invalid percent encoding / oversize URL (>8192 chars)
    expect(extractChallengeTokenFromUrl('https://orbit-snap-nine.vercel.app/challenge/%E0%A4%A')).toBeNull();
    expect(
      extractChallengeTokenFromUrl(`https://orbit-snap-nine.vercel.app/challenge/${'a'.repeat(9000)}`)
    ).toBeNull();
    expect(decodeChallengeToken('a'.repeat(6001)).ok).toBe(false);
  });

  it('preserves ~3800-char 350-ring challenge links intact across share text, URL extraction, 1.9.3 decoder, and Alpha 1.9.1 wire decoder', () => {
    const timeline350: GhostPoint[] = [];
    for (let ring = 0; ring <= 350; ring++) {
      timeline350.push({
        ringIndex: ring,
        x: Math.round(Math.sin(ring * 0.7) * 95 * 10) / 10,
        y: -ring * 195,
        t: Math.round(ring * 0.92 * 100) / 100,
      });
    }

    const token = encodeChallengeToken({
      seed: 'marathon350s',
      challengerName: 'Basil',
      score: 680,
      timeline: timeline350,
    });

    // Downsampled to 120 keyframes -> realistic multi-thousand-character token
    expect(token.length).toBeGreaterThan(2500);
    expect(token.length).toBeLessThanOrEqual(6000);

    const invite = formatChallengeInvitation({
      token,
      challengerName: 'Basil',
      score: 680,
      round: 69,
    });

    // Zero trimming across web URL, query fallback, native scheme, and clipboard text
    expect(invite.clipboardText).toContain(invite.url);
    expect(extractChallengeTokenFromUrl(invite.url)).toBe(token);
    expect(extractChallengeTokenFromUrl(`${CHALLENGE_WEB_ORIGIN}/?challenge=${token}`)).toBe(token);
    expect(extractChallengeTokenFromUrl(`orbitsnap://challenge/${token}`)).toBe(token);

    // Decodes cleanly in 1.9.3
    const decoded193 = decodeChallengeToken(token);
    expect(decoded193.ok).toBe(true);
    if (decoded193.ok) {
      expect(decoded193.data.targetScore).toBe(680);
      expect(decoded193.data.targetMaxRing).toBe(350);
      expect(decoded193.data.timeline.length).toBe(120);
      expect(decoded193.data.timeline[decoded193.data.timeline.length - 1].ringIndex).toBe(350);
    }

    // Decodes cleanly with exact Alpha 1.9.1 (fe77ad0) wire decoder!
    const decoded191 = decodeWithAlpha191Logic(token);
    expect(decoded191.ok).toBe(true);
    expect(decoded191.seed).toBe('marathon350s');
    expect(decoded191.score).toBe(680);
    expect(decoded191.maxRing).toBe(350);
    expect(decoded191.timelineLength).toBe(120);
  });
});

describe('Alpha 1.9.3 — True Same-Course Geometry (Endless & Daily & Challenge-Back) + Real Ghost Playback', () => {
  it('reproduces IDENTICAL Endless ring geometry (opening + post-opening + Round 2+) and Challenge-Back course while keeping fair restrictions frozen', () => {
    const source = new OrbitSnapEngine({
      persist: false,
      enableStartInputGuard: false,
      enableFirstRunRecovery: false,
      todayFn: () => '2026-12-22',
    });
    source.stats.onboardingCompleted = true;
    source.startRunInMode('endless');

    // Capture opening rings 0..4 plus subsequent rings up to ring 14 (crossing score >= 10 / Round 2+)
    const sourceRings = new Map<number, RingGeometrySnapshot>();
    const recordVisible = (eng: OrbitSnapEngine, target: Map<number, RingGeometrySnapshot>) => {
      for (const r of eng.rings) {
        if (!target.has(r.index)) target.set(r.index, snapshotRing(r));
      }
    };
    recordVisible(source, sourceRings);

    // Play 10 real jumps on Endless (with non-zero elapsed time so captured ghost timeline is physically real)
    for (let j = 0; j < 10; j++) {
      source.update(0.22);
      aimAndLaunchPerfect(source);
      stepUntilLandedOrDead(source);
      expect(source.phase).toBe('playing');
      recordVisible(source, sourceRings);
    }

    expect(source.score).toBeGreaterThanOrEqual(10); // Crossed into Round 2+!
    expect(source.runGhostTimeline.length).toBe(11); // Start + 10 real captured rings
    expect(sourceRings.size).toBeGreaterThanOrEqual(15); // Rings 0..14

    // Encode real captured Endless timeline & verify Alpha 1.9.1 decoder interop
    const token = encodeChallengeToken({
      seed: source.runSeed,
      challengerName: 'Basil',
      score: source.score,
      timeline: source.runGhostTimeline,
    });
    expect(decodeWithAlpha191Logic(token).ok).toBe(true);
    const decoded = decodeChallengeToken(token);
    expect(decoded.ok).toBe(true);
    if (!decoded.ok) return;

    // Rival plays the challenge on a fresh engine (even with Prism skin equipped -> must stay neutral!)
    const rival = new OrbitSnapEngine({
      persist: false,
      enableStartInputGuard: false,
      pickupRng: () => 0.001, // Even with low pickupRng, Challenge must NEVER spawn Chrono Crystals
      todayFn: () => '2026-12-22',
    });
    rival.stats.onboardingCompleted = true;
    rival.stats.bestScore = 50;
    rival.stats.selectedSkin = 'prism';
    rival.startChallenge(decoded.data, 'playing');

    // Fair challenge restrictions remain 100% frozen
    expect(rival.getActivePerks()).toEqual(BASE_NEUTRAL_PERKS);
    expect(rival.getSnapshot().freeRecoveryAvailable).toBe(false);
    expect(rival.canReviveCurrentRun()).toBe(false);
    expect(rival.chronoCrystals.length).toBe(0);

    const rivalRings = new Map<number, RingGeometrySnapshot>();
    recordVisible(rival, rivalRings);

    // Opening rings 0..4 match source Endless ring-for-ring immediately!
    for (let idx = 0; idx <= 4; idx++) {
      expect(rivalRings.get(idx)).toEqual(sourceRings.get(idx));
    }

    // Play 10 jumps on Rival and verify EVERY newly generated ring (5..14, across Round 2+) matches source Endless 100%
    const ghostYPositions: number[] = [];
    for (let j = 0; j < 10; j++) {
      rival.update(0.18);
      const g = rival.getGhostState();
      expect(g).not.toBeNull();
      if (g) ghostYPositions.push(g.y);
      aimAndLaunchPerfect(rival);
      stepUntilLandedOrDead(rival);
      expect(rival.phase).toBe('playing');
      expect(rival.chronoCrystals.length).toBe(0); // Still zero Chrono Crystals after 10 jumps!
      recordVisible(rival, rivalRings);
    }

    for (let idx = 0; idx <= 14; idx++) {
      expect(rivalRings.get(idx)).toEqual(sourceRings.get(idx));
    }

    // Verify true meaningful ghost playback (moves upward along real recorded timeline) & live pace split
    expect(ghostYPositions[ghostYPositions.length - 1]).toBeLessThan(ghostYPositions[0] - 200);
    expect(rival.paceDelta).not.toBeNull();

    // Challenge-Back (Counter-Challenge) on same seed ALSO reproduces the exact Endless course!
    const counterToken = encodeChallengeToken({
      seed: rival.runSeed,
      challengerName: 'Alex',
      score: rival.score,
      timeline: rival.runGhostTimeline,
    });
    const counterDecoded = decodeChallengeToken(counterToken);
    expect(counterDecoded.ok).toBe(true);
    if (!counterDecoded.ok) return;

    const counter = new OrbitSnapEngine({
      persist: false,
      enableStartInputGuard: false,
      todayFn: () => '2026-12-22',
    });
    counter.stats.onboardingCompleted = true;
    counter.startChallenge(counterDecoded.data, 'playing');

    const counterRings = new Map<number, RingGeometrySnapshot>();
    recordVisible(counter, counterRings);
    for (let j = 0; j < 10; j++) {
      counter.update(0.2);
      aimAndLaunchPerfect(counter);
      stepUntilLandedOrDead(counter);
      recordVisible(counter, counterRings);
    }
    for (let idx = 0; idx <= 14; idx++) {
      expect(counterRings.get(idx)).toEqual(sourceRings.get(idx));
    }
  });

  it('reproduces IDENTICAL Daily ring geometry (opening + post-opening + Round 2+ upgrades) and Challenge-Back course', () => {
    const source = new OrbitSnapEngine({
      persist: false,
      enableStartInputGuard: false,
      todayFn: () => '2026-12-22',
    });
    source.stats.onboardingCompleted = true;
    source.startRunInMode('daily');
    expect(source.runSeed).toBe('daily-2026-12-22');

    const sourceRings = new Map<number, RingGeometrySnapshot>();
    const recordVisible = (eng: OrbitSnapEngine, target: Map<number, RingGeometrySnapshot>) => {
      for (const r of eng.rings) {
        if (!target.has(r.index)) target.set(r.index, snapshotRing(r));
      }
    };
    recordVisible(source, sourceRings);

    // Jump 6 times on Daily (crossing Round 2 score >= 10 -> triggers Daily upgradeRingForScore!)
    for (let j = 0; j < 6; j++) {
      source.update(0.24);
      aimAndLaunchPerfect(source);
      stepUntilLandedOrDead(source);
      expect(source.phase).toBe('playing');
      recordVisible(source, sourceRings);
    }
    expect(source.score).toBeGreaterThanOrEqual(10);

    const token = encodeChallengeToken({
      seed: source.runSeed,
      challengerName: 'Basil',
      score: source.score,
      timeline: source.runGhostTimeline,
    });
    const decoded = decodeChallengeToken(token);
    expect(decoded.ok).toBe(true);
    if (!decoded.ok) return;

    const rival = new OrbitSnapEngine({
      persist: false,
      enableStartInputGuard: false,
      todayFn: () => '2026-12-22',
    });
    rival.stats.onboardingCompleted = true;
    rival.startChallenge(decoded.data, 'playing');

    const rivalRings = new Map<number, RingGeometrySnapshot>();
    recordVisible(rival, rivalRings);

    for (let j = 0; j < 6; j++) {
      rival.update(0.24);
      aimAndLaunchPerfect(rival);
      stepUntilLandedOrDead(rival);
      expect(rival.phase).toBe('playing');
      recordVisible(rival, rivalRings);
    }

    for (let idx = 0; idx <= 10; idx++) {
      expect(rivalRings.get(idx)).toEqual(sourceRings.get(idx));
    }

    // Counter-challenge from Daily-origin challenge retains `daily-...` seed and exact Daily curve
    const counterToken = encodeChallengeToken({
      seed: rival.runSeed,
      challengerName: 'Sam',
      score: rival.score,
      timeline: rival.runGhostTimeline,
    });
    const counterDecoded = decodeChallengeToken(counterToken);
    expect(counterDecoded.ok).toBe(true);
    if (!counterDecoded.ok) return;

    const counter = new OrbitSnapEngine({
      persist: false,
      enableStartInputGuard: false,
      todayFn: () => '2026-12-22',
    });
    counter.stats.onboardingCompleted = true;
    counter.startChallenge(counterDecoded.data, 'playing');
    for (let idx = 0; idx <= 4; idx++) {
      expect(snapshotRing(counter.rings[idx])).toEqual(sourceRings.get(idx));
    }
  });

  it('formats accurate Challenge result gaps and target rounds, and verifies test-only assetlinks.json', () => {
    const challenge = { challengerName: 'Basil', targetScore: 34 };
    expect(getChallengeTargetRound(challenge)).toBe(4);
    expect(formatChallengeResultGap(42, challenge)).toMatchObject({
      outcome: 'win',
      gapText: 'WON BY +8 PTS',
    });
    expect(formatChallengeResultGap(34, challenge)).toMatchObject({
      outcome: 'tie',
      gapText: 'TIED AT 34',
    });
    expect(formatChallengeResultGap(31, challenge)).toMatchObject({
      outcome: 'loss',
      gapText: '3 PTS SHORT OF Basil',
    });

    // Verify public/.well-known/assetlinks.json contains exactly the alpha and Fenvano test associations
    const assetLinksPath = path.resolve(
      process.cwd(),
      'public',
      '.well-known',
      'assetlinks.json'
    );
    const raw = fs.readFileSync(assetLinksPath, 'utf8');
    const parsed = JSON.parse(raw) as Array<{
      relation: string[];
      target: {
        namespace: string;
        package_name: string;
        sha256_cert_fingerprints: string[];
      };
    }>;
    expect(parsed).toHaveLength(2);
    expect(parsed[1]).toEqual({
      relation:['delegate_permission/common.handle_all_urls'],
      target:{namespace:'android_app',package_name:'com.fenvano.orbitsnap',
        sha256_cert_fingerprints:['2A:81:AC:CE:D0:EE:F1:31:24:8D:D7:55:41:1D:C9:10:BA:C0:EB:97:B1:AC:CE:92:23:60:7A:FE:82:FE:01:2A']}
    });
    expect(parsed[0].relation).toContain('delegate_permission/common.handle_all_urls');
    expect(parsed[0].target.namespace).toBe('android_app');
    expect(parsed[0].target.package_name).toBe('com.orbitsnap.game.alpha15test');
    expect(parsed[0].target.sha256_cert_fingerprints).toEqual([
      '73:EE:47:CE:5D:27:4F:6E:59:99:5D:55:B6:72:B7:EF:39:04:B9:12:AD:64:8D:F2:8B:66:CC:1C:89:61:38:51',
    ]);
  });
});
