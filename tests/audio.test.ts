import { afterEach, describe, expect, it, vi } from 'vitest';
import { SoundEngine } from '../src/game/audio';

function createMockAudioContext() {
  const startedOscs: { type: string; freq: number; startTime: number }[] = [];
  const startedBuffers: { startTime: number }[] = [];

  const makeParam = (initial = 0) => ({
    value: initial,
    setValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
    setTargetAtTime: vi.fn(),
    cancelScheduledValues: vi.fn(),
  });

  const ctx = {
    state: 'running' as AudioContextState,
    currentTime: 0.1,
    sampleRate: 44100,
    destination: {},
    resume: vi.fn().mockResolvedValue(undefined),
    suspend: vi.fn().mockResolvedValue(undefined),
    createDynamicsCompressor: vi.fn(() => ({
      threshold: makeParam(-14),
      knee: makeParam(18),
      ratio: makeParam(4),
      attack: makeParam(0.004),
      release: makeParam(0.14),
      connect: vi.fn(),
    })),
    createGain: vi.fn(() => ({
      gain: makeParam(1),
      connect: vi.fn(),
    })),
    createBiquadFilter: vi.fn(() => ({
      type: 'lowpass',
      frequency: makeParam(1000),
      Q: makeParam(1),
      connect: vi.fn(),
    })),
    createOscillator: vi.fn(() => {
      const osc = {
        type: 'sine',
        frequency: makeParam(440),
        connect: vi.fn(),
        start: vi.fn((t: number) => {
          startedOscs.push({ type: osc.type, freq: osc.frequency.value, startTime: t });
        }),
        stop: vi.fn(),
      };
      return osc;
    }),
    createBuffer: vi.fn((_ch: number, len: number) => ({
      getChannelData: () => new Float32Array(len),
    })),
    createBufferSource: vi.fn(() => ({
      buffer: null,
      connect: vi.fn(),
      start: vi.fn((t: number) => {
        startedBuffers.push({ startTime: t });
      }),
      stop: vi.fn(),
    })),
  };

  return { ctx, startedOscs, startedBuffers };
}

describe('SoundEngine music & shooting SFX', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('starts background synthwave sequencer immediately on unlock and fires layered shooting SFX on launch', () => {
    const mock = createMockAudioContext();
    vi.stubGlobal('window', {
      AudioContext: vi.fn(() => mock.ctx),
      setInterval: vi.fn(() => 1),
    });

    const sound = new SoundEngine(false, false);
    sound.unlock();

    // Background music must have immediately scheduled pad/bass/arp/kick oscillators
    expect(mock.startedOscs.length).toBeGreaterThanOrEqual(4);

    const oscsBeforeLaunch = mock.startedOscs.length;
    const buffersBeforeLaunch = mock.startedBuffers.length;

    // Trigger launch (shooting to next orbit)
    sound.handleEvent({ type: 'launch' });

    // Layered shooting SFX schedules 3 oscillators (sawtooth pew + triangle punch + sine sparkle) + 1 noise whoosh
    expect(mock.startedOscs.length - oscsBeforeLaunch).toBe(3);
    expect(mock.startedBuffers.length - buffersBeforeLaunch).toBe(1);

    // Bullet-Time Graze SFX schedules 4 oscillators (sub bass-swoosh + electric zip) + 1 filtered noise swoosh
    const oscsBeforeGraze = mock.startedOscs.length;
    const buffersBeforeGraze = mock.startedBuffers.length;
    sound.handleEvent({ type: 'graze', score: 4 });
    expect(mock.startedOscs.length - oscsBeforeGraze).toBe(4);
    expect(mock.startedBuffers.length - buffersBeforeGraze).toBe(1);
  });

  it('supports switching between Synthwave, Chiptune 8-Bit, and Deep Space themes cleanly', () => {
    for (const theme of ['synthwave', 'chiptune', 'deepspace'] as const) {
      const mock = createMockAudioContext();
      vi.stubGlobal('window', {
        AudioContext: vi.fn(() => mock.ctx),
        setInterval: vi.fn(() => 1),
      });

      const sound = new SoundEngine(false, false, theme);
      sound.setMusicState({ phase: 'playing', tier: 1, fever: false });
      sound.unlock();
      expect(sound.getTheme()).toBe(theme);
      expect(mock.startedOscs.length).toBeGreaterThanOrEqual(3);
    }
  });
});
