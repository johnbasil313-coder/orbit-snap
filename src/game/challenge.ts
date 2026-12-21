import type { ChallengeData, GhostPoint } from './types';

export const CHALLENGE_APP_SCHEME = 'orbitsnap';
export const CHALLENGE_WEB_ORIGIN = 'https://orbit-snap-nine.vercel.app';

const CHALLENGE_VERSION = 1;
const INTEGRITY_SALT = 'os-ch-v1-9c4f7a2d';
const MAX_TIMELINE_POINTS = 120;
const MAX_PLAUSIBLE_SCORE = 5000;
const MIN_SECONDS_PER_RING = 0.12; // Physical floor for fastest possible Warp/Turbo flight

interface WireChallengePayload {
  v: number;
  id: string;
  s: string; // seed
  n: string; // challenger label
  sc: number; // score
  mr: number; // max ring
  d: number; // duration in deciseconds
  g: [number, number, number, number][]; // [ringIndex, x*10, y*10, t*100]
  a?: 1; // optional assisted-run marker (backward compatible with v1 tokens)
  k: string; // integrity signature
}

function fnv1aHex(input: string): string {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h.toString(36).padStart(7, '0');
}

function computeSignature(body: Omit<WireChallengePayload, 'k'>): string {
  const parts: unknown[] = [body.v, body.id, body.s, body.n, body.sc, body.mr, body.d, body.g];
  if (body.a === 1) parts.push(1);
  const canonical = JSON.stringify(parts);
  return fnv1aHex(`${INTEGRITY_SALT}|${canonical}`);
}

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(token: string): string | null {
  try {
    const clean = token.trim().replace(/-/g, '+').replace(/_/g, '/');
    if (!clean || !/^[A-Za-z0-9+/]+$/.test(clean)) return null;
    const padded = clean + '='.repeat((4 - (clean.length % 4)) % 4);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder().decode(bytes);
  } catch {
    return null;
  }
}

export function sanitizeChallengerName(name?: string): string {
  const cleaned = (name ?? 'RIVAL')
    .replace(/[^A-Za-z0-9 _-]/g, '')
    .trim()
    .slice(0, 14);
  return cleaned || 'RIVAL';
}

export function generateRunSeed(rng: () => number = Math.random): string {
  const a = Math.floor(rng() * 0xffffffff) >>> 0;
  const b = Math.floor(rng() * 0xffffffff) >>> 0;
  return `${a.toString(36)}${b.toString(36)}`.slice(0, 12);
}

/** Downsamples long ghost timelines evenly while always keeping start & peak points */
function compactTimeline(timeline: readonly GhostPoint[]): GhostPoint[] {
  if (timeline.length <= MAX_TIMELINE_POINTS) return timeline.map((p) => ({ ...p }));
  const out: GhostPoint[] = [timeline[0]];
  const step = (timeline.length - 1) / (MAX_TIMELINE_POINTS - 1);
  for (let i = 1; i < MAX_TIMELINE_POINTS - 1; i++) {
    out.push({ ...timeline[Math.round(i * step)] });
  }
  out.push({ ...timeline[timeline.length - 1] });
  return out;
}

/** Encodes a completed run into a signed, URL-safe Challenge a Friend token */
export function encodeChallengeToken(input: {
  seed: string;
  challengerName?: string;
  score: number;
  timeline: readonly GhostPoint[];
  assisted?: boolean;
}): string {
  const seed = input.seed.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 24) || 'seed1';
  const score = Math.max(0, Math.min(MAX_PLAUSIBLE_SCORE, Math.floor(input.score)));
  const timeline = compactTimeline(input.timeline);
  const last = timeline[timeline.length - 1] ?? { ringIndex: 0, x: 0, y: 0, t: 0 };
  const maxRing = Math.max(0, Math.floor(last.ringIndex));
  const duration = Math.max(0, Math.round(last.t * 10));
  const id = fnv1aHex(`${seed}:${score}:${maxRing}:${duration}`).slice(0, 8);
  const name = sanitizeChallengerName(input.challengerName);

  const g: [number, number, number, number][] = timeline.map((pt) => [
    Math.max(0, Math.floor(pt.ringIndex)),
    Math.round(pt.x * 10),
    Math.round(pt.y * 10),
    Math.max(0, Math.round(pt.t * 100)),
  ]);

  const body: Omit<WireChallengePayload, 'k'> = {
    v: CHALLENGE_VERSION,
    id,
    s: seed,
    n: name,
    sc: score,
    mr: maxRing,
    d: duration,
    g,
    ...(input.assisted ? { a: 1 as const } : {}),
  };
  const payload: WireChallengePayload = {
    ...body,
    k: computeSignature(body),
  };

  return toBase64Url(JSON.stringify(payload));
}

export type ChallengeParseResult =
  | { ok: true; data: ChallengeData }
  | { ok: false; reason: string };

/**
 * Decodes, signature-checks, and physics-validates a challenge token.
 * Rejects tampered payloads so manipulated data can never launch or affect rankings.
 */
export function decodeChallengeToken(token: string): ChallengeParseResult {
  if (!token || token.length > 6000) {
    return { ok: false, reason: 'Invalid challenge link length' };
  }
  const jsonText = fromBase64Url(token);
  if (!jsonText) {
    return { ok: false, reason: 'Malformed challenge link encoding' };
  }

  let parsed: Partial<WireChallengePayload>;
  try {
    parsed = JSON.parse(jsonText) as Partial<WireChallengePayload>;
  } catch {
    return { ok: false, reason: 'Corrupted challenge payload' };
  }

  if (parsed.v !== CHALLENGE_VERSION) {
    return { ok: false, reason: 'Unsupported challenge version' };
  }
  if (
    typeof parsed.id !== 'string' ||
    typeof parsed.s !== 'string' ||
    !/^[A-Za-z0-9_-]{3,24}$/.test(parsed.s) ||
    typeof parsed.n !== 'string' ||
    typeof parsed.sc !== 'number' ||
    typeof parsed.mr !== 'number' ||
    typeof parsed.d !== 'number' ||
    typeof parsed.k !== 'string' ||
    !Array.isArray(parsed.g)
  ) {
    return { ok: false, reason: 'Missing required challenge fields' };
  }

  // 1. Integrity signature check
  const expectedSig = computeSignature({
    v: parsed.v,
    id: parsed.id,
    s: parsed.s,
    n: parsed.n,
    sc: parsed.sc,
    mr: parsed.mr,
    d: parsed.d,
    g: parsed.g,
    ...(parsed.a === 1 ? { a: 1 as const } : {}),
  });
  if (parsed.k !== expectedSig) {
    return { ok: false, reason: 'Challenge signature mismatch (tampered link)' };
  }

  // Reject assisted runs from entering fair Ghost Challenges
  if (parsed.a === 1) {
    return { ok: false, reason: 'Assisted runs cannot be used as fair ghost challenges' };
  }

  // 2. Plausibility & physics bounds validation
  if (!Number.isInteger(parsed.sc) || parsed.sc < 0 || parsed.sc > MAX_PLAUSIBLE_SCORE) {
    return { ok: false, reason: 'Challenge score out of valid bounds' };
  }
  if (!Number.isInteger(parsed.mr) || parsed.mr < 0 || parsed.mr > 500) {
    return { ok: false, reason: 'Challenge ring count out of valid bounds' };
  }
  if (parsed.g.length < 1 || parsed.g.length > MAX_TIMELINE_POINTS) {
    return { ok: false, reason: 'Challenge ghost timeline invalid' };
  }

  // Maximum theoretical score per ring (Turbo/Warp Perfect + Graze + Shard ceiling ~24 pts/ring + buffer)
  const maxPlausibleScoreForRings = Math.max(12, parsed.mr * 24 + 12);
  if (parsed.sc > maxPlausibleScoreForRings) {
    return { ok: false, reason: 'Challenge score exceeds plausible physics ceiling' };
  }

  const timeline: GhostPoint[] = [];
  let prevRing = -1;
  let prevT = -1;
  let prevY = 1;
  for (const row of parsed.g) {
    if (!Array.isArray(row) || row.length !== 4 || !row.every((v) => typeof v === 'number' && Number.isFinite(v))) {
      return { ok: false, reason: 'Malformed ghost keyframe' };
    }
    const [ringIndex, x10, y10, t100] = row;
    const x = x10 / 10;
    const y = y10 / 10;
    const t = t100 / 100;
    if (ringIndex < 0 || ringIndex > 500 || Math.abs(x) > 190 || y > 20 || t < 0 || t > 7200) {
      return { ok: false, reason: 'Ghost keyframe outside playfield bounds' };
    }
    if (prevRing >= 0) {
      if (ringIndex <= prevRing || t <= prevT || y >= prevY) {
        return { ok: false, reason: 'Ghost timeline is non-monotonic' };
      }
      const ringDelta = ringIndex - prevRing;
      const dt = t - prevT;
      if (dt < ringDelta * MIN_SECONDS_PER_RING) {
        return { ok: false, reason: 'Ghost ascent speed exceeds physics ceiling' };
      }
    }
    timeline.push({ ringIndex, x, y, t });
    prevRing = ringIndex;
    prevT = t;
    prevY = y;
  }

  const lastPt = timeline[timeline.length - 1];
  if (lastPt.ringIndex !== parsed.mr) {
    return { ok: false, reason: 'Challenge ring total mismatch' };
  }

  return {
    ok: true,
    data: {
      id: parsed.id,
      seed: parsed.s,
      challengerName: sanitizeChallengerName(parsed.n),
      targetScore: parsed.sc,
      targetMaxRing: parsed.mr,
      targetDuration: Math.max(lastPt.t, parsed.d / 10),
      timeline,
    },
  };
}

/** Builds a web shareable URL (/challenge/<token> matching Android App Links) and a native deep link URL */
export function buildChallengeUrls(
  token: string,
  baseOrigin?: string
): { webUrl: string; deepLinkUrl: string } {
  const origin =
    baseOrigin && /^https?:\/\//i.test(baseOrigin)
      ? baseOrigin.replace(/\/+$/, '')
      : CHALLENGE_WEB_ORIGIN;
  return {
    webUrl: `${origin}/challenge/${encodeURIComponent(token)}`,
    deepLinkUrl: `${CHALLENGE_APP_SCHEME}://challenge/${encodeURIComponent(token)}`,
  };
}

/**
 * Extracts a challenge token from either:
 * - Web query param: https://.../?challenge=<token>
 * - App Link path:   https://.../challenge/<token>
 * - Native scheme:   orbitsnap://challenge/<token>
 */
export function extractChallengeTokenFromUrl(rawUrl: string): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  try {
    const parsed = new URL(rawUrl, CHALLENGE_WEB_ORIGIN);
    const queryToken = parsed.searchParams.get('challenge');
    if (queryToken) return queryToken;

    // orbitsnap://challenge/<token> -> host === 'challenge', pathname === '/<token>'
    if (parsed.protocol === `${CHALLENGE_APP_SCHEME}:` && parsed.hostname === 'challenge') {
      const seg = parsed.pathname.replace(/^\/+/, '').split('/')[0];
      return seg ? decodeURIComponent(seg) : null;
    }

    // https://.../challenge/<token>
    const match = parsed.pathname.match(/\/challenge\/([^/?#]+)/);
    if (match?.[1]) {
      return decodeURIComponent(match[1]);
    }
    return null;
  } catch {
    return null;
  }
}
