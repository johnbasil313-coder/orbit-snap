import { describe, expect, it } from 'vitest';
import { decodeChallengeToken, encodeChallengeToken } from '../src/game/challenge';
import { OrbitSnapEngine } from '../src/game/engine';
import { computePerfectLaunchAngle } from '../src/game/math';
import {
  REPLAY_MAX_BUFFER_FRAMES,
  SnapReplayPlayer,
  SnapReplayRecorder,
} from '../src/game/snapReplay';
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

function forceMissedCrash(engine: OrbitSnapEngine, onStep?: () => void): void {
  const curr = engine.getCurrentRing();
  engine.orb.angle = curr.direction === 1 ? 0 : Math.PI;
  engine.orb.x = curr.x + Math.cos(engine.orb.angle) * curr.radius;
  engine.orb.y = curr.y + Math.sin(engine.orb.angle) * curr.radius;
  engine.handleTap();
  for (let i = 0; i < 240 && engine.phase === 'playing'; i++) {
    engine.update(1 / 60);
    onStep?.();
  }
}

function stepWithSampler(
  engine: OrbitSnapEngine,
  recorder?: SnapReplayRecorder,
  maxSteps = 220
): void {
  for (let i = 0; i < maxSteps; i++) {
    engine.update(1 / 60);
    recorder?.sample(engine);
    if (engine.phase === 'gameover') return;
    if (engine.orb.mode === 'orbit' && engine.orb.alive) return;
  }
}

describe('Alpha 1.9.5 — Snap Replay: State Isolation, Bounded Sampling, Authentic Peaks & Discontinuities', () => {
  it('maintains 100% strict state isolation — recording and playback never alter gameplay, physics, RNG, scoring, or saves', () => {
    expect(APP_VERSION_LABEL).toMatch(/^Alpha 1\.9\./);

    const enginePlain = new OrbitSnapEngine({
      persist: false,
      enableStartInputGuard: false,
      enableFirstRunRecovery: false,
      todayFn: () => '2026-12-22',
    });
    const engineObserved = new OrbitSnapEngine({
      persist: false,
      enableStartInputGuard: false,
      enableFirstRunRecovery: false,
      todayFn: () => '2026-12-22',
    });
    enginePlain.stats.onboardingCompleted = true;
    engineObserved.stats.onboardingCompleted = true;

    const recorder = new SnapReplayRecorder();
    engineObserved.onEvent((e) => recorder.onEngineEvent(e, engineObserved));

    // Identical Daily seed on both engines
    enginePlain.startRunInMode('daily');
    engineObserved.startRunInMode('daily');
    recorder.sample(engineObserved, true);

    for (let j = 0; j < 4; j++) {
      for (let t = 0; t < 12; t++) {
        enginePlain.update(1 / 60);
        engineObserved.update(1 / 60);
        recorder.sample(engineObserved);
      }
      aimAndLaunchPerfect(enginePlain);
      aimAndLaunchPerfect(engineObserved);
      stepWithSampler(enginePlain);
      stepWithSampler(engineObserved, recorder);
    }

    forceMissedCrash(enginePlain);
    forceMissedCrash(engineObserved, () => recorder.sample(engineObserved));

    // Assert 100% bit-for-bit identical gameplay, physics, RNG rings, score, shards & ghost timeline
    expect(engineObserved.score).toBe(enginePlain.score);
    expect(engineObserved.tier).toBe(enginePlain.tier);
    expect(engineObserved.maxRunStreak).toBe(enginePlain.maxRunStreak);
    expect(engineObserved.stats.shards).toBe(enginePlain.stats.shards);
    expect(engineObserved.stats.dailyBestScore).toBe(enginePlain.stats.dailyBestScore);
    expect(engineObserved.runGhostTimeline).toEqual(enginePlain.runGhostTimeline);
    expect(engineObserved.rings.map((r) => [r.index, r.baseX, r.baseY, r.angularSpeed])).toEqual(
      enginePlain.rings.map((r) => [r.index, r.baseX, r.baseY, r.angularSpeed])
    );

    const clip = recorder.getBestClip();
    expect(clip).not.toBeNull();
    expect(clip?.kind).toBe('perfect_streak');
    expect(clip?.label).toContain('PERFECT STREAK');
    expect(clip?.frames.length).toBeGreaterThanOrEqual(4);
  });

  it('caps in-memory sampling buffer strictly at REPLAY_MAX_BUFFER_FRAMES and captures real rival overtake + visible rival ghost', () => {
    const token = encodeChallengeToken({
      seed: 'ab12cd34ef56',
      challengerName: 'Basil',
      score: 2,
      timeline: [
        { ringIndex: 0, x: 0, y: 0, t: 0 },
        { ringIndex: 1, x: 24, y: -202, t: 0.9 },
        { ringIndex: 2, x: -20, y: -406, t: 1.8 },
      ],
    });
    const decoded = decodeChallengeToken(token);
    expect(decoded.ok).toBe(true);
    if (!decoded.ok) return;

    const engine = new OrbitSnapEngine({
      persist: false,
      enableStartInputGuard: false,
      enableFirstRunRecovery: false,
      todayFn: () => '2026-12-22',
    });
    engine.stats.onboardingCompleted = true;

    const recorder = new SnapReplayRecorder();
    engine.onEvent((e) => recorder.onEngineEvent(e, engine));
    engine.startChallenge(decoded.data, 'playing');
    recorder.sample(engine, true);

    // Long orbit wait (~5 seconds = 300 ticks) verifies bounded rolling buffer never exceeds 120 frames
    for (let i = 0; i < 300; i++) {
      engine.update(1 / 60);
      recorder.sample(engine);
    }
    expect(recorder.getBufferLength()).toBeLessThanOrEqual(REPLAY_MAX_BUFFER_FRAMES);

    // Land 2 real perfect snaps to overtake Basil's targetScore=2
    for (let j = 0; j < 2; j++) {
      aimAndLaunchPerfect(engine);
      stepWithSampler(engine, recorder);
      for (let k = 0; k < 20; k++) {
        engine.update(1 / 60);
        recorder.sample(engine);
      }
    }
    expect(engine.score).toBeGreaterThan(2);

    const clip = recorder.getBestClip();
    expect(clip).not.toBeNull();
    expect(clip?.kind).toBe('rival_overtake');
    expect(clip?.label).toContain('RIVAL OVERTAKE');
    expect(clip?.hasRivalGhost).toBe(true);
    expect(clip?.frames.some((f) => f.rings.length >= 2)).toBe(true);
    expect(clip?.frames.some((f) => f.ghost?.isRival === true && f.ghost.label === 'Basil')).toBe(
      true
    );
  });

  it('handles zero/short runs cleanly without fake replays and clears stale clips between runs', () => {
    const engine = new OrbitSnapEngine({
      persist: false,
      enableStartInputGuard: false,
      enableFirstRunRecovery: false,
      todayFn: () => '2026-12-22',
    });
    engine.stats.onboardingCompleted = true;

    const recorder = new SnapReplayRecorder();
    engine.onEvent((e) => recorder.onEngineEvent(e, engine));

    // Run 1: Immediate crash at score 0 -> NO replay available
    engine.startRunInMode('endless');
    recorder.sample(engine, true);
    forceMissedCrash(engine, () => recorder.sample(engine));
    expect(engine.score).toBe(0);
    expect(recorder.hasReplay()).toBe(false);
    expect(recorder.getBestClip()).toBeNull();

    // Run 2: Real scored run -> produces authentic replay clip
    recorder.clear();
    engine.startRunInMode('endless');
    recorder.sample(engine, true);
    for (let i = 0; i < 15; i++) {
      engine.update(1 / 60);
      recorder.sample(engine);
    }
    aimAndLaunchPerfect(engine);
    stepWithSampler(engine, recorder);
    forceMissedCrash(engine, () => recorder.sample(engine));
    expect(recorder.hasReplay()).toBe(true);

    // Run 3: New run starts -> stale clip from Run 2 is cleared; immediate 0-score crash has NO replay!
    recorder.clear();
    engine.startRunInMode('endless');
    recorder.sample(engine, true);
    forceMissedCrash(engine, () => recorder.sample(engine));
    expect(engine.score).toBe(0);
    expect(recorder.hasReplay()).toBe(false);
  });

  it('isolates pause and revive discontinuities so clips never stitch frames across separate segments', () => {
    const engine = new OrbitSnapEngine({
      persist: false,
      enableStartInputGuard: false,
      enableFirstRunRecovery: false,
      todayFn: () => '2026-12-22',
    });
    engine.stats.onboardingCompleted = true;
    engine.stats.shards = 100;

    const recorder = new SnapReplayRecorder();
    engine.onEvent((e) => recorder.onEngineEvent(e, engine));

    engine.startRunInMode('endless');
    recorder.sample(engine, true);

    // Jump 1 -> capture peak in segment 0
    for (let i = 0; i < 12; i++) {
      engine.update(1 / 60);
      recorder.sample(engine);
    }
    aimAndLaunchPerfect(engine);
    stepWithSampler(engine, recorder);
    for (let i = 0; i < 10; i++) {
      engine.update(1 / 60);
      recorder.sample(engine);
    }

    // Pause & resume -> discontinuity increments segmentId and flushes active buffer
    const segBeforePause = recorder.getSegmentId();
    engine.pause();
    recorder.sample(engine);
    expect(recorder.getSegmentId()).toBe(segBeforePause + 1);
    expect(recorder.getBufferLength()).toBe(0);
    engine.resume();
    // Advance past post-resume anti-accidental-launch guard
    for (let i = 0; i < 25; i++) {
      engine.update(1 / 60);
      recorder.sample(engine);
    }

    // Crash & Revive -> another discontinuity increments segmentId cleanly
    forceMissedCrash(engine, () => recorder.sample(engine));
    expect(engine.phase).toBe('gameover');
    const segBeforeRevive = recorder.getSegmentId();
    const rev = engine.reviveRun('shards');
    expect(rev.ok).toBe(true);
    expect(recorder.getSegmentId()).toBe(segBeforeRevive + 1);

    // Every single frame in the finalized clip belongs strictly to ONE continuous segmentId
    const clip = recorder.getBestClip();
    expect(clip).not.toBeNull();
    if (clip) {
      for (const f of clip.frames) {
        expect(f.segmentId).toBe(clip.segmentId);
      }
      for (let i = 1; i < clip.frames.length; i++) {
        expect(clip.frames[i].t).toBeGreaterThanOrEqual(clip.frames[i - 1].t);
      }
    }
  });

  it('triggers brief neon slow motion around decisive peak in standard mode, disables slow-mo in reduced motion, and supports clean restart', () => {
    const engine = new OrbitSnapEngine({
      persist: false,
      enableStartInputGuard: false,
      enableFirstRunRecovery: false,
      todayFn: () => '2026-12-22',
    });
    engine.stats.onboardingCompleted = true;

    const recorder = new SnapReplayRecorder();
    engine.onEvent((e) => recorder.onEngineEvent(e, engine));

    engine.startRunInMode('endless');
    recorder.sample(engine, true);
    for (let i = 0; i < 20; i++) {
      engine.update(1 / 60);
      recorder.sample(engine);
    }
    aimAndLaunchPerfect(engine);
    stepWithSampler(engine, recorder);
    for (let i = 0; i < 60; i++) {
      engine.update(1 / 60);
      recorder.sample(engine);
    }

    const clip = recorder.getBestClip();
    expect(clip).not.toBeNull();
    if (!clip) return;

    // 1. Standard playback: enters brief slow-mo near peakTime and completes cleanly
    const player = new SnapReplayPlayer();
    player.load(clip, false);
    let sawSlowMo = false;
    let finished = false;
    for (let i = 0; i < 400; i++) {
      const st = player.step(1 / 60);
      expect(st).not.toBeNull();
      if (st?.inSlowMo) sawSlowMo = true;
      if (st?.finished) {
        finished = true;
        break;
      }
    }
    expect(sawSlowMo).toBe(true);
    expect(finished).toBe(true);

    // Replay again resets progress to 0
    player.restart();
    const restarted = player.step(0);
    expect(restarted?.progress).toBe(0);
    expect(restarted?.finished).toBe(false);

    // 2. Reduced motion playback: NEVER activates slow-mo flash/dilation, still finishes smoothly
    player.load(clip, true);
    let sawSlowMoReduced = false;
    let finishedReduced = false;
    for (let i = 0; i < 400; i++) {
      const st = player.step(1 / 60);
      if (st?.inSlowMo || (st && st.slowMoStrength > 0)) sawSlowMoReduced = true;
      if (st?.finished) {
        finishedReduced = true;
        break;
      }
    }
    expect(sawSlowMoReduced).toBe(false);
    expect(finishedReduced).toBe(true);
  });
});
