import {
  GLITCH_RING_COLOR,
  RIVAL_GHOST_COLOR,
  TURBO_RING_COLOR,
  WARP_RING_COLOR,
} from './constants';
import { clamp, getLaserGateState, getSatellitePosition, lerp } from './math';
import type { OrbitSnapEngine } from './engine';
import type { GameEvent, RingKind } from './types';

export const REPLAY_SAMPLE_INTERVAL_SEC = 1 / 30;
export const REPLAY_MAX_BUFFER_FRAMES = 120;
export const REPLAY_PRE_PEAK_SEC = 1.45;
export const REPLAY_POST_PEAK_SEC = 0.85;
export const REPLAY_MIN_FRAMES = 4;
export const REPLAY_SLOWMO_HALF_WINDOW_SEC = 0.28;
export const REPLAY_SLOWMO_SCALE = 0.32;
export const REPLAY_NEARBY_RING_Y_MARGIN = 460;

export type ReplayMomentKind =
  | 'rival_overtake'
  | 'warp'
  | 'graze'
  | 'perfect_streak'
  | 'new_best'
  | 'perfect'
  | 'best_landing';

export interface ReplayPoint {
  readonly x: number;
  readonly y: number;
}

export interface ReplayBlockerSample {
  readonly x: number;
  readonly y: number;
  readonly radius: number;
}

export interface ReplayRingSample {
  readonly id: number;
  readonly index: number;
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly kind: RingKind;
  readonly captured: boolean;
  readonly isCurrent: boolean;
  readonly isTarget: boolean;
  readonly blockers: readonly ReplayBlockerSample[];
}

export interface ReplayLaserSample {
  readonly x: number;
  readonly y: number;
  readonly halfWidth: number;
  readonly active: boolean;
  readonly warning: boolean;
}

export interface ReplayGhostSample {
  readonly x: number;
  readonly y: number;
  readonly isRival: boolean;
  readonly label: string;
  readonly finished: boolean;
}

export interface ReplayFrame {
  readonly t: number;
  readonly segmentId: number;
  readonly cameraY: number;
  readonly score: number;
  readonly streak: number;
  readonly tier: number;
  readonly palettePrimary: string;
  readonly paletteAccent: string;
  readonly paletteBgTop: string;
  readonly paletteBgBottom: string;
  readonly orb: {
    readonly x: number;
    readonly y: number;
    readonly radius: number;
    readonly mode: 'orbit' | 'flying';
    readonly alive: boolean;
    readonly fever: boolean;
    readonly trail: readonly ReplayPoint[];
  };
  readonly rings: readonly ReplayRingSample[];
  readonly laserGates: readonly ReplayLaserSample[];
  readonly ghost: ReplayGhostSample | null;
}

export interface SnapReplayClip {
  readonly kind: ReplayMomentKind;
  readonly priority: number;
  readonly label: string;
  readonly peakTime: number;
  readonly startTime: number;
  readonly endTime: number;
  readonly segmentId: number;
  readonly peakScore: number;
  readonly peakRound: number;
  readonly hasRivalGhost: boolean;
  readonly frames: readonly ReplayFrame[];
}

interface PendingPeakCandidate {
  kind: ReplayMomentKind;
  priority: number;
  label: string;
  peakTime: number;
  segmentId: number;
  peakScore: number;
  peakRound: number;
}

/**
 * Pure read-only bounded in-memory recorder of actual rendered Orbit Snap state.
 * Never mutates engine physics, RNG, scoring, saves, economy, or gameplay state.
 */
export class SnapReplayRecorder {
  private buffer: ReplayFrame[] = [];
  private segmentId = 0;
  private lastSampleTime = Number.NEGATIVE_INFINITY;
  private wasPaused = false;
  private rivalOvertakenThisRun = false;
  private newBestCapturedThisRun = false;
  private pending: PendingPeakCandidate | null = null;
  private bestClip: SnapReplayClip | null = null;

  public clear(): void {
    this.buffer = [];
    this.segmentId = 0;
    this.lastSampleTime = Number.NEGATIVE_INFINITY;
    this.wasPaused = false;
    this.rivalOvertakenThisRun = false;
    this.newBestCapturedThisRun = false;
    this.pending = null;
    this.bestClip = null;
  }

  public getBufferLength(): number {
    return this.buffer.length;
  }

  public getSegmentId(): number {
    return this.segmentId;
  }

  /**
   * Seals any pending pre-discontinuity moment and starts a clean new continuous segment
   * so pause, revive, or free-recovery transitions never stitch disparate frames together.
   */
  public markDiscontinuity(): void {
    this.sealPendingCandidate();
    this.segmentId += 1;
    this.buffer = [];
    this.lastSampleTime = Number.NEGATIVE_INFINITY;
  }

  public sample(engine: OrbitSnapEngine, force = false): void {
    if (engine.phase !== 'playing') {
      this.wasPaused = false;
      return;
    }

    if (engine.paused) {
      if (!this.wasPaused) {
        this.wasPaused = true;
        this.markDiscontinuity();
      }
      return;
    }
    this.wasPaused = false;

    if (engine.reviveCountdown > 0 || !engine.orb.alive) {
      return;
    }

    const t = engine.runElapsed;
    if (!force && t - this.lastSampleTime < REPLAY_SAMPLE_INTERVAL_SEC - 1e-6) {
      return;
    }
    if (this.buffer.length > 0 && t < this.buffer[this.buffer.length - 1].t) {
      // Defensive guard against unexpected time reset
      this.markDiscontinuity();
    }

    const frame = captureReadOnlyFrame(engine, this.segmentId);
    if (this.buffer.length > 0 && Math.abs(this.buffer[this.buffer.length - 1].t - frame.t) < 1e-4) {
      this.buffer[this.buffer.length - 1] = frame;
    } else {
      this.buffer.push(frame);
      if (this.buffer.length > REPLAY_MAX_BUFFER_FRAMES) {
        this.buffer.splice(0, this.buffer.length - REPLAY_MAX_BUFFER_FRAMES);
      }
    }
    this.lastSampleTime = t;

    if (
      this.pending &&
      this.pending.segmentId === this.segmentId &&
      t - this.pending.peakTime >= REPLAY_POST_PEAK_SEC
    ) {
      this.sealPendingCandidate();
    }
  }

  public onEngineEvent(event: GameEvent, engine: OrbitSnapEngine): void {
    if (event.type === 'reviveStart' || event.type === 'freeRecovery') {
      this.markDiscontinuity();
      return;
    }

    if (event.type === 'crash') {
      if (this.buffer.length > 0 && this.buffer[this.buffer.length - 1].segmentId === this.segmentId) {
        const crashFrame = captureReadOnlyFrame(engine, this.segmentId);
        if (crashFrame.t >= this.buffer[this.buffer.length - 1].t) {
          this.buffer.push(crashFrame);
          if (this.buffer.length > REPLAY_MAX_BUFFER_FRAMES) {
            this.buffer.shift();
          }
        }
      }
      this.sealPendingCandidate();
      return;
    }

    if (
      event.type !== 'warp' &&
      event.type !== 'graze' &&
      event.type !== 'feverStart' &&
      event.type !== 'perfect' &&
      event.type !== 'snap'
    ) {
      return;
    }

    // Force-capture exact peak instant frame so slow-mo hits the true rendered moment
    this.sample(engine, true);

    const candidate = this.evaluateMomentCandidate(event, engine);
    if (!candidate) return;

    const currentBestPriority = this.bestClip?.priority ?? -1;
    const pendingPriority = this.pending?.priority ?? -1;

    if (
      candidate.priority > pendingPriority ||
      (candidate.priority === pendingPriority && candidate.peakScore >= (this.pending?.peakScore ?? -1))
    ) {
      if (this.pending && this.pending.priority >= currentBestPriority) {
        this.sealPendingCandidate();
      }
      if (
        candidate.priority > (this.bestClip?.priority ?? -1) ||
        (candidate.priority === (this.bestClip?.priority ?? -1) &&
          candidate.peakScore >= (this.bestClip?.peakScore ?? -1))
      ) {
        this.pending = candidate;
      }
    }
  }

  public getBestClip(): SnapReplayClip | null {
    if (this.pending) {
      this.sealPendingCandidate();
    }
    return this.bestClip;
  }

  public hasReplay(): boolean {
    return this.getBestClip() !== null;
  }

  private evaluateMomentCandidate(
    event: GameEvent,
    engine: OrbitSnapEngine
  ): PendingPeakCandidate | null {
    const score = engine.score;
    const round = Math.max(1, engine.tier + 1);
    const peakTime = engine.runElapsed;

    // 1. Authentic Challenge Rival Overtake (highest narrative peak!)
    if (
      engine.mode === 'challenge' &&
      engine.activeChallenge &&
      !this.rivalOvertakenThisRun &&
      score > engine.activeChallenge.targetScore
    ) {
      this.rivalOvertakenThisRun = true;
      const lead = score - engine.activeChallenge.targetScore;
      return {
        kind: 'rival_overtake',
        priority: 100,
        label: `🏆 RIVAL OVERTAKE • +${lead} ${lead === 1 ? 'PT' : 'PTS'}`,
        peakTime,
        segmentId: this.segmentId,
        peakScore: score,
        peakRound: round,
      };
    }

    // 2. Warp Skip
    if (event.type === 'warp') {
      return {
        kind: 'warp',
        priority: 90,
        label: `⚡ WARP SKIP • SCORE ${score}`,
        peakTime,
        segmentId: this.segmentId,
        peakScore: score,
        peakRound: round,
      };
    }

    // 3. Bullet-Time Graze (near miss)
    if (event.type === 'graze') {
      return {
        kind: 'graze',
        priority: 85,
        label: `✨ BULLET-TIME GRAZE • SCORE ${score}`,
        peakTime,
        segmentId: this.segmentId,
        peakScore: score,
        peakRound: round,
      };
    }

    // 4. Peak Perfect Streak / Fever Trigger
    if (event.type === 'feverStart' || (event.type === 'perfect' && engine.streak >= 2)) {
      const streak = Math.max(2, engine.streak);
      return {
        kind: 'perfect_streak',
        priority: 70 + Math.min(streak, 14),
        label: `🔥 PERFECT STREAK ×${streak} • SCORE ${score}`,
        peakTime,
        segmentId: this.segmentId,
        peakScore: score,
        peakRound: round,
      };
    }

    // 5. Clean New Personal Best Moment
    if (
      engine.mode !== 'challenge' &&
      engine.revivesUsedThisRun === 0 &&
      engine.runStartBestScore > 0 &&
      !this.newBestCapturedThisRun &&
      score > engine.runStartBestScore
    ) {
      this.newBestCapturedThisRun = true;
      return {
        kind: 'new_best',
        priority: 68,
        label: `★ NEW BEST MOMENT • SCORE ${score}`,
        peakTime,
        segmentId: this.segmentId,
        peakScore: score,
        peakRound: round,
      };
    }

    // 6. Clean Perfect Snap
    if (event.type === 'perfect' && score > 0) {
      return {
        kind: 'perfect',
        priority: 50,
        label: `🟣 PERFECT SNAP • SCORE ${score}`,
        peakTime,
        segmentId: this.segmentId,
        peakScore: score,
        peakRound: round,
      };
    }

    // 7. Best Landing (for runs with snaps only)
    if (event.type === 'snap' && score > 0) {
      return {
        kind: 'best_landing',
        priority: 30,
        label: `🔵 BEST LANDING • SCORE ${score}`,
        peakTime,
        segmentId: this.segmentId,
        peakScore: score,
        peakRound: round,
      };
    }

    return null;
  }

  private sealPendingCandidate(): void {
    const cand = this.pending;
    this.pending = null;
    if (!cand) return;

    const minT = cand.peakTime - REPLAY_PRE_PEAK_SEC;
    const maxT = cand.peakTime + REPLAY_POST_PEAK_SEC;
    const frames = this.buffer.filter(
      (f) => f.segmentId === cand.segmentId && f.t >= minT && f.t <= maxT
    );

    if (frames.length < REPLAY_MIN_FRAMES) return;

    // Verify genuine orb motion occurred (prevents degenerate static or single-point clips)
    let totalTravel = 0;
    for (let i = 1; i < frames.length; i++) {
      totalTravel += Math.hypot(
        frames[i].orb.x - frames[i - 1].orb.x,
        frames[i].orb.y - frames[i - 1].orb.y
      );
    }
    if (totalTravel < 8) return;

    const clip: SnapReplayClip = {
      kind: cand.kind,
      priority: cand.priority,
      label: cand.label,
      peakTime: cand.peakTime,
      startTime: frames[0].t,
      endTime: frames[frames.length - 1].t,
      segmentId: cand.segmentId,
      peakScore: cand.peakScore,
      peakRound: cand.peakRound,
      hasRivalGhost: frames.some((f) => f.ghost?.isRival === true),
      frames: frames.slice(),
    };

    if (
      !this.bestClip ||
      clip.priority > this.bestClip.priority ||
      (clip.priority === this.bestClip.priority && clip.peakScore >= this.bestClip.peakScore)
    ) {
      this.bestClip = clip;
    }
  }
}

function captureReadOnlyFrame(engine: OrbitSnapEngine, segmentId: number): ReplayFrame {
  const camY = engine.cameraY;
  const currentRing = engine.getCurrentRing();
  const nextRing = engine.getNextRing();

  const rings: ReplayRingSample[] = [];
  for (const r of engine.rings) {
    if (Math.abs(r.y - camY) > REPLAY_NEARBY_RING_Y_MARGIN) continue;
    const blockers: ReplayBlockerSample[] = [];
    for (const b of r.blockers) {
      if (!b.alive) continue;
      const bp = getSatellitePosition(r, b);
      blockers.push({ x: bp.x, y: bp.y, radius: b.radius });
    }
    rings.push({
      id: r.id,
      index: r.index,
      x: r.x,
      y: r.y,
      radius: r.radius,
      kind: r.kind,
      captured: r.captured,
      isCurrent: currentRing ? r.id === currentRing.id : false,
      isTarget: nextRing ? r.id === nextRing.id : false,
      blockers,
    });
  }

  const laserGates: ReplayLaserSample[] = [];
  for (const gate of engine.laserGates) {
    if (!gate.alive || Math.abs(gate.y - camY) > REPLAY_NEARBY_RING_Y_MARGIN) continue;
    const state = getLaserGateState(gate);
    laserGates.push({
      x: gate.x,
      y: gate.y,
      halfWidth: gate.halfWidth,
      active: state === 'active',
      warning: state === 'warn',
    });
  }

  const ghostRaw = engine.getGhostState();
  const ghost: ReplayGhostSample | null = ghostRaw
    ? {
        x: ghostRaw.x,
        y: ghostRaw.y,
        isRival: engine.mode === 'challenge',
        label:
          engine.mode === 'challenge'
            ? (engine.activeChallenge?.challengerName ?? 'RIVAL')
            : 'BEST',
        finished: ghostRaw.finished,
      }
    : null;

  const trailStart = Math.max(0, engine.orb.trail.length - 10);
  const trail: ReplayPoint[] = [];
  for (let i = trailStart; i < engine.orb.trail.length; i++) {
    trail.push({ x: engine.orb.trail[i].x, y: engine.orb.trail[i].y });
  }

  return {
    t: engine.runElapsed,
    segmentId,
    cameraY: camY,
    score: engine.score,
    streak: engine.streak,
    tier: engine.tier,
    palettePrimary: engine.palette.primary,
    paletteAccent: engine.palette.accent,
    paletteBgTop: engine.palette.bgTop,
    paletteBgBottom: engine.palette.bgBottom,
    orb: {
      x: engine.orb.x,
      y: engine.orb.y,
      radius: engine.orb.radius,
      mode: engine.orb.mode,
      alive: engine.orb.alive,
      fever: engine.feverActive,
      trail,
    },
    rings,
    laserGates,
    ghost,
  };
}

export interface ReplayPlaybackState {
  readonly frame: ReplayFrame;
  readonly progress: number;
  readonly inSlowMo: boolean;
  readonly slowMoStrength: number;
  readonly finished: boolean;
  readonly reducedMotion: boolean;
}

/** Lightweight frame-interpolated Snap Replay playback controller with brief neon slow-mo at peak */
export class SnapReplayPlayer {
  private clip: SnapReplayClip | null = null;
  private playhead = 0;
  private finished = false;
  private reducedMotion = false;

  public load(clip: SnapReplayClip, reducedMotion = false): void {
    this.clip = clip;
    this.playhead = clip.startTime;
    this.finished = false;
    this.reducedMotion = reducedMotion;
  }

  public restart(): void {
    if (!this.clip) return;
    this.playhead = this.clip.startTime;
    this.finished = false;
  }

  public clear(): void {
    this.clip = null;
    this.playhead = 0;
    this.finished = false;
  }

  public getClip(): SnapReplayClip | null {
    return this.clip;
  }

  public step(rawDt: number): ReplayPlaybackState | null {
    if (!this.clip || this.clip.frames.length === 0) return null;
    const dt = clamp(rawDt, 0, 0.05);
    const clip = this.clip;

    const distToPeak = Math.abs(this.playhead - clip.peakTime);
    const slowMoRaw =
      !this.reducedMotion && distToPeak <= REPLAY_SLOWMO_HALF_WINDOW_SEC
        ? 1 - distToPeak / REPLAY_SLOWMO_HALF_WINDOW_SEC
        : 0;
    const slowMoStrength = slowMoRaw * slowMoRaw * (3 - 2 * slowMoRaw);
    const speed = this.reducedMotion
      ? 0.85
      : lerp(1.0, REPLAY_SLOWMO_SCALE, slowMoStrength);

    if (!this.finished) {
      this.playhead = Math.min(clip.endTime, this.playhead + dt * speed);
      if (this.playhead >= clip.endTime - 1e-4) {
        this.playhead = clip.endTime;
        this.finished = true;
      }
    }

    const duration = Math.max(0.05, clip.endTime - clip.startTime);
    const progress = clamp((this.playhead - clip.startTime) / duration, 0, 1);

    return {
      frame: interpolateClipFrame(clip.frames, this.playhead),
      progress,
      inSlowMo: !this.reducedMotion && slowMoStrength > 0.2,
      slowMoStrength,
      finished: this.finished,
      reducedMotion: this.reducedMotion,
    };
  }
}

export function interpolateClipFrame(
  frames: readonly ReplayFrame[],
  t: number
): ReplayFrame {
  if (frames.length === 1 || t <= frames[0].t) return frames[0];
  const last = frames[frames.length - 1];
  if (t >= last.t) return last;

  let lo = 0;
  for (let i = 0; i < frames.length - 1; i++) {
    if (t >= frames[i].t && t <= frames[i + 1].t) {
      lo = i;
      break;
    }
  }
  const a = frames[lo];
  const b = frames[lo + 1];
  const span = Math.max(1e-5, b.t - a.t);
  const u = clamp((t - a.t) / span, 0, 1);

  const bRingsById = new Map<number, ReplayRingSample>();
  for (const r of b.rings) bRingsById.set(r.id, r);

  const rings: ReplayRingSample[] = a.rings.map((ra) => {
    const rb = bRingsById.get(ra.id);
    if (!rb) return ra;
    const blockers = ra.blockers.map((ba, idx) => {
      const bb = rb.blockers[idx];
      if (!bb) return ba;
      return {
        x: lerp(ba.x, bb.x, u),
        y: lerp(ba.y, bb.y, u),
        radius: ba.radius,
      };
    });
    return {
      ...ra,
      x: lerp(ra.x, rb.x, u),
      y: lerp(ra.y, rb.y, u),
      radius: lerp(ra.radius, rb.radius, u),
      captured: u < 0.5 ? ra.captured : rb.captured,
      isCurrent: u < 0.5 ? ra.isCurrent : rb.isCurrent,
      isTarget: u < 0.5 ? ra.isTarget : rb.isTarget,
      blockers,
    };
  });

  const ghost: ReplayGhostSample | null =
    a.ghost && b.ghost
      ? {
          ...a.ghost,
          x: lerp(a.ghost.x, b.ghost.x, u),
          y: lerp(a.ghost.y, b.ghost.y, u),
          finished: u < 0.5 ? a.ghost.finished : b.ghost.finished,
        }
      : u < 0.5
        ? a.ghost
        : b.ghost;

  return {
    ...(u < 0.5 ? a : b),
    t,
    cameraY: lerp(a.cameraY, b.cameraY, u),
    orb: {
      ...(u < 0.5 ? a.orb : b.orb),
      x: lerp(a.orb.x, b.orb.x, u),
      y: lerp(a.orb.y, b.orb.y, u),
      trail: u < 0.5 ? a.orb.trail : b.orb.trail,
    },
    rings,
    ghost,
  };
}

function getReplayRingColor(ring: ReplayRingSample, primary: string, accent: string): string {
  if (ring.kind === 'turbo') return TURBO_RING_COLOR;
  if (ring.kind === 'glitch') return GLITCH_RING_COLOR;
  if (ring.kind === 'warp') return WARP_RING_COLOR;
  if (ring.isCurrent) return primary;
  if (ring.isTarget) return accent;
  return 'rgba(140, 175, 235, 0.35)';
}

/** Renders one interpolated Snap Replay frame to the modal Canvas 2D surface */
export function renderSnapReplayFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  state: ReplayPlaybackState
): void {
  const { frame, slowMoStrength, reducedMotion } = state;
  ctx.save();

  // Deep-space palette backdrop
  const bg = ctx.createLinearGradient(0, 0, 0, height);
  bg.addColorStop(0, frame.paletteBgTop);
  bg.addColorStop(1, frame.paletteBgBottom);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Subtle static starfield (respects reduced motion cleanly)
  ctx.fillStyle = 'rgba(220, 238, 255, 0.45)';
  for (let i = 0; i < 24; i++) {
    const sx = ((i * 89 + 23) % (width - 16)) + 8;
    const sy = ((i * 131 + 37) % (height - 16)) + 8;
    ctx.beginPath();
    ctx.arc(sx, sy, i % 4 === 0 ? 1.5 : 1, 0, Math.PI * 2);
    ctx.fill();
  }

  // World-to-canvas transform centered on orb/camera with subtle peak zoom (disabled in reduced motion)
  const baseScale = width / 430;
  const peakZoom = reducedMotion ? 1 : 1 + slowMoStrength * 0.08;
  const scale = baseScale * peakZoom;
  const originX = width * 0.5;
  const originY = height * 0.64;

  ctx.save();
  ctx.translate(originX, originY);
  ctx.scale(scale, scale);
  ctx.translate(0, -frame.cameraY);

  // Nearby Laser Gates
  for (const gate of frame.laserGates) {
    ctx.strokeStyle = gate.active
      ? '#ff3864'
      : gate.warning
        ? 'rgba(255, 200, 64, 0.85)'
        : 'rgba(255, 56, 100, 0.28)';
    ctx.lineWidth = gate.active ? 5 : 2.2;
    ctx.beginPath();
    ctx.moveTo(gate.x - gate.halfWidth, gate.y);
    ctx.lineTo(gate.x + gate.halfWidth, gate.y);
    ctx.stroke();
  }

  // Nearby Rings + Satellite Blockers
  for (const ring of frame.rings) {
    const color = getReplayRingColor(ring, frame.palettePrimary, frame.paletteAccent);
    ctx.strokeStyle = color;
    ctx.lineWidth = ring.isCurrent || ring.isTarget ? 3.2 : 1.8;
    ctx.beginPath();
    ctx.arc(ring.x, ring.y, ring.radius, 0, Math.PI * 2);
    ctx.stroke();

    if (ring.isTarget) {
      ctx.fillStyle = 'rgba(255, 62, 242, 0.16)';
      ctx.beginPath();
      ctx.arc(ring.x, ring.y, ring.radius * 0.36, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const blocker of ring.blockers) {
      ctx.fillStyle = '#ff3864';
      ctx.beginPath();
      ctx.arc(blocker.x, blocker.y, blocker.radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Visible Rival or Personal-Best Ghost
  if (frame.ghost) {
    const g = frame.ghost;
    const ghostCol = g.isRival ? RIVAL_GHOST_COLOR : '#9bf6ff';
    ctx.save();
    ctx.globalAlpha = g.finished ? 0.42 : 0.72;
    ctx.strokeStyle = ghostCol;
    ctx.lineWidth = 1.8;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.arc(g.x, g.y, frame.orb.radius + 4, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = ghostCol;
    ctx.beginPath();
    ctx.arc(g.x, g.y, frame.orb.radius * 0.72, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = '800 10px "Inter", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText(g.label, g.x, g.y - frame.orb.radius - 7);
    ctx.restore();
  }

  // Player Orb Trail
  if (frame.orb.trail.length > 1) {
    for (let i = 1; i < frame.orb.trail.length; i++) {
      const a = frame.orb.trail[i - 1];
      const b = frame.orb.trail[i];
      const frac = i / frame.orb.trail.length;
      ctx.strokeStyle = frame.orb.fever
        ? `rgba(255, 225, 86, ${(frac * 0.78).toFixed(3)})`
        : `rgba(56, 242, 255, ${(frac * 0.75).toFixed(3)})`;
      ctx.lineWidth = Math.max(1.5, frame.orb.radius * 1.15 * frac);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
  }

  // Peak neon focus ring at decisive slow-mo instant (disabled in reduced motion)
  if (!reducedMotion && slowMoStrength > 0.15) {
    ctx.strokeStyle = `rgba(56, 242, 255, ${(slowMoStrength * 0.75).toFixed(3)})`;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(
      frame.orb.x,
      frame.orb.y,
      frame.orb.radius + 10 + (1 - slowMoStrength) * 20,
      0,
      Math.PI * 2
    );
    ctx.stroke();
  }

  // Player Orb
  const orbGlow = ctx.createRadialGradient(
    frame.orb.x,
    frame.orb.y,
    1,
    frame.orb.x,
    frame.orb.y,
    frame.orb.radius * 2.4
  );
  orbGlow.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
  orbGlow.addColorStop(0.45, frame.orb.fever ? 'rgba(255, 225, 86, 0.5)' : 'rgba(56, 242, 255, 0.45)');
  orbGlow.addColorStop(1, 'rgba(56, 242, 255, 0)');
  ctx.fillStyle = orbGlow;
  ctx.beginPath();
  ctx.arc(frame.orb.x, frame.orb.y, frame.orb.radius * 2.4, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(frame.orb.x, frame.orb.y, frame.orb.radius * 0.9, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();

  // Brief neon slow-motion edge halo (disabled in reduced motion)
  if (!reducedMotion && slowMoStrength > 0.15) {
    const edgeGrad = ctx.createRadialGradient(
      width / 2,
      height / 2,
      width * 0.3,
      width / 2,
      height / 2,
      Math.max(width, height) * 0.65
    );
    edgeGrad.addColorStop(0, 'rgba(56, 242, 255, 0)');
    edgeGrad.addColorStop(1, `rgba(255, 62, 242, ${(slowMoStrength * 0.24).toFixed(3)})`);
    ctx.fillStyle = edgeGrad;
    ctx.fillRect(0, 0, width, height);
  }

  // Compact HUD readout inside replay frame
  ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.font = '900 18px "Inter", system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(`SCORE ${frame.score}`, 12, 10);

  if (frame.streak >= 2) {
    ctx.fillStyle = '#ffe156';
    ctx.font = '800 12px "Inter", system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(`×${frame.streak} STREAK`, width - 12, 13);
  }

  ctx.restore();
}
