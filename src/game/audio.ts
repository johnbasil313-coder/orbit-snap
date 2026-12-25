
import type { AudioThemeId, GameEvent, GamePhase } from './types';

// Pentatonic major scale (C5 -> E6) for ascending Perfect Snap dopamine hits
const PERFECT_NOTES_HZ = [
  523.25, // C5
  587.33, // D5
  659.25, // E5
  783.99, // G5
  880.0, // A5
  1046.5, // C6
  1174.66, // D6
  1318.51, // E6
];

// Catchy Neon Synthwave 4-bar progression in A minor (Am -> F -> C -> G)
const PROGRESSION = [
  {
    bass: 110.0, // A2 (audible even on small laptop/phone speakers!)
    sub: 55.0, // A1
    pad: [220.0, 261.63, 329.63], // A3, C4, E4
    arp: [220.0, 329.63, 440.0, 523.25, 440.0, 329.63, 392.0, 329.63],
    lead: [659.25, 0, 587.33, 523.25, 0, 440.0, 523.25, 587.33],
  },
  {
    bass: 87.31, // F2
    sub: 43.65, // F1
    pad: [174.61, 220.0, 261.63], // F3, A3, C4
    arp: [174.61, 261.63, 349.23, 440.0, 349.23, 261.63, 329.63, 261.63],
    lead: [523.25, 0, 659.25, 587.33, 0, 523.25, 440.0, 0],
  },
  {
    bass: 130.81, // C3
    sub: 65.41, // C2
    pad: [261.63, 329.63, 392.0], // C4, E4, G4
    arp: [261.63, 392.0, 523.25, 659.25, 523.25, 392.0, 493.88, 392.0],
    lead: [783.99, 0, 659.25, 523.25, 587.33, 0, 659.25, 0],
  },
  {
    bass: 98.0, // G2
    sub: 49.0, // G1
    pad: [196.0, 246.94, 293.66], // G3, B3, D4
    arp: [196.0, 293.66, 392.0, 493.88, 392.0, 293.66, 440.0, 293.66],
    lead: [587.33, 0, 783.99, 659.25, 587.33, 493.88, 587.33, 0],
  },
];

// Chiptune 8-Bit energetic arcade progression (Em -> C -> G -> D)
const CHIPTUNE_PROGRESSION = [
  {
    bass: 82.41, // E2
    arp: [329.63, 392.0, 493.88, 659.25], // E4 G4 B4 E5
    lead: [659.25, 783.99, 987.77, 0, 783.99, 659.25, 587.33, 659.25],
  },
  {
    bass: 65.41, // C2
    arp: [261.63, 329.63, 392.0, 523.25], // C4 E4 G4 C5
    lead: [523.25, 659.25, 783.99, 0, 659.25, 523.25, 493.88, 523.25],
  },
  {
    bass: 98.0, // G2
    arp: [392.0, 493.88, 587.33, 783.99], // G4 B4 D5 G5
    lead: [783.99, 987.77, 1174.66, 0, 987.77, 783.99, 659.25, 783.99],
  },
  {
    bass: 73.42, // D2
    arp: [293.66, 369.99, 440.0, 587.33], // D4 F#4 A4 D5
    lead: [587.33, 739.99, 880.0, 739.99, 587.33, 0, 493.88, 587.33],
  },
];

// Deep Space hypnotic cosmic progression (Dm9 -> Bbmaj7 -> Fmaj7 -> Csus2)
const DEEPSPACE_PROGRESSION = [
  {
    bass: 73.42, // D2
    pad: [146.83, 220.0, 261.63, 329.63], // D3 A3 C4 E4
    bell: [587.33, 0, 0, 659.25, 0, 880.0, 0, 0],
  },
  {
    bass: 58.27, // Bb1
    pad: [116.54, 174.61, 220.0, 293.66], // Bb2 F3 A3 D4
    bell: [523.25, 0, 587.33, 0, 0, 698.46, 0, 0],
  },
  {
    bass: 87.31, // F2
    pad: [174.61, 220.0, 261.63, 329.63], // F3 A3 C4 E4
    bell: [659.25, 0, 0, 523.25, 0, 698.46, 0, 0],
  },
  {
    bass: 65.41, // C2
    pad: [130.81, 196.0, 261.63, 293.66], // C3 G3 C4 D4
    bell: [587.33, 0, 523.25, 0, 392.0, 0, 523.25, 0],
  },
];

// Each chart has a tonal centre, four bass roots, drum grid and two-bar call.
// Pitch digits index a minor pentatonic scale. Dots leave space for timing cues.
const charts = [
  [122,110,[0,-4,3,-2],'K...S..kK...S...','0.2.4..32.1.2.4.','5..42.3.1..20...','triangle'],
  [116,146.83,[0,3,-2,-5],'K..kS...K.k.S...','4..1..3.2...0.1.','5.4..2..3..1..0.','sine'],
  [132,98,[0,0,-2,3],'K..KS.k...K.S.k.','0..0.2..1.0..3..','2.1..0.4..3.2...','sawtooth'],
  [136,82.41,[0,-2,0,3],'K..k..K.S..K..k.','0...3.2..0...1..','0..2..4.3...2.0.','triangle'],
  [124,130.81,[0,-5,3,-2],'K...S.K...k.S...','..5.4..2..4.3..1','..4.2..0.1..2...','sine'],
  [119,92.5,[0,3,5,3],'K....kS.K..kS...','..0..3..1..2..4.','..2.0..1..3..0..','triangle'],
  [126,123.47,[0,-4,-2,3],'K...S...K..KS..k','0...2...4..5..3.','2..3.4..5...4...','sine'],
  [129,103.83,[0,-2,3,-5],'K.k...S..K..S.k.','3..0.4....1..0..','4...1.3..5..2...','square'],
  [138,116.54,[0,5,3,0],'K..K..S.K..K..S.','0..2..4..1..3..5','4..3..1..2..0...','triangle'],
  [121,87.31,[0,-2,-4,-2],'K...S..K..K.S...','0.1..2.0....3.2.','4.2..1..0..1..2.','sawtooth'],
  [140,110,[0,3,-5,-2],'K..kS.K.K.k.S.K.','0.1.2.4.5.4.2.1.','1.2.3.5.4..2..0.','triangle']
] as const;
const intervals=[0,3,5,7,10,12];

export interface MusicState {
  phase: GamePhase;
  tier: number;
  fever: boolean;
}

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterComp: DynamicsCompressorNode | null = null;
  private sfxBus: GainNode | null = null;
  private musicMaster: GainNode | null = null;
  private musicFilter: BiquadFilterNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private muted: boolean;
  private musicMuted: boolean;
  private pbCuesEnabled = true;
  private theme: AudioThemeId;
  private musicState: MusicState = { phase: 'title', tier: 0, fever: false };

  private schedulerId: number | null = null;
  private nextStepTime = 0;
  private currentStep = 0;

  constructor(muted = false, musicMuted = false, theme: AudioThemeId = 'synthwave') {
    this.muted = muted;
    this.musicMuted = musicMuted;
    this.theme = theme;
  }

  public getTheme(): AudioThemeId {
    return this.theme;
  }

  public setTheme(theme: AudioThemeId): void {
    if (this.theme === theme) return;
    this.theme = theme;
    this.syncAudioBuses();
  }

  public playShopUnlock(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => {
      this.playTone(f, f * 1.01, 0.22, 'triangle', 0.22, i * 0.05);
    });
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    this.syncAudioBuses();
  }

  public isMusicMuted(): boolean {
    return this.musicMuted;
  }

  public setMusicMuted(musicMuted: boolean): void {
    this.musicMuted = musicMuted;
    this.syncAudioBuses();
  }

  public setPbCuesEnabled(enabled: boolean): void {
    this.pbCuesEnabled = enabled;
  }

  public setMusicState(state: MusicState): void {
    this.musicState = state;
    this.syncAudioBuses();
  }

  public setPaused(paused: boolean): void {
    if (!this.ctx) return;
    if (paused && this.ctx.state === 'running') {
      void this.ctx.suspend().catch(() => {});
    } else if (!paused && (this.ctx.state === 'suspended'||String(this.ctx.state)==='interrupted') && !this.muted) {
      void this.ctx.resume().catch(() => {});
      this.nextStepTime = this.ctx.currentTime + 0.05;
    }
  }

  /** Must be invoked inside a user gesture handler to unlock iOS/Android/Chrome audio */
  public unlock(): void {
    if (typeof window === 'undefined') return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.setupBuses(this.ctx);
      this.startSequencer();
    }

    if (this.ctx.state === 'suspended'||String(this.ctx.state)==='interrupted') {
      void this.ctx
        .resume()
        .then(() => {
          if (!this.ctx) return;
          this.nextStepTime = this.ctx.currentTime + 0.02;
          this.syncAudioBuses();
          this.pumpSequencer();
        })
        .catch(() => {});
    } else {
      this.syncAudioBuses();
      this.pumpSequencer();
    }
  }

  private setupBuses(ctx: AudioContext): void {
    // Master dynamics compressor keeps both music & SFX punchy and distortion-free
    this.masterComp = ctx.createDynamicsCompressor();
    this.masterComp.threshold.value = -14;
    this.masterComp.knee.value = 18;
    this.masterComp.ratio.value = 4;
    this.masterComp.attack.value = 0.004;
    this.masterComp.release.value = 0.14;
    this.masterComp.connect(ctx.destination);

    this.sfxBus = ctx.createGain();
    this.sfxBus.gain.value = 0.9;
    this.sfxBus.connect(this.masterComp);

    this.musicFilter = ctx.createBiquadFilter();
    this.musicFilter.type = 'lowpass';
    this.musicFilter.frequency.value = 2600;
    this.musicFilter.Q.value = 0.7;

    this.musicMaster = ctx.createGain();
    this.musicMaster.gain.value = 0.0001;

    this.musicFilter.connect(this.musicMaster);
    this.musicMaster.connect(this.masterComp);


    // Precompute reusable 0.3s white noise buffer for shooting whoosh, hats, snare, crash
    const len = Math.floor(ctx.sampleRate * 0.3);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buf;
  }

  private syncAudioBuses(): void {
    if (!this.ctx || !this.musicMaster || !this.musicFilter || !this.sfxBus) return;
    const now = this.ctx.currentTime;
    const musicAudible = !this.muted && !this.musicMuted;

    this.sfxBus.gain.cancelScheduledValues(now);
    this.sfxBus.gain.setTargetAtTime(this.muted ? 0.0001 : 0.92, now, 0.02);

    let targetGain = 0.0001;
    let targetCutoff = 1400;

    if (musicAudible) {
      if (this.musicState.phase === 'title') {
        targetGain = 0.48;
        targetCutoff = 1800;
      } else if (this.musicState.phase === 'gameover') {
        targetGain = 0.3;
        targetCutoff = 760;
      } else {
        targetGain = this.musicState.fever ? 0.68 : 0.58;
        targetCutoff = this.musicState.fever
          ? 7500
          : Math.min(6200, 3200 + this.musicState.tier * 650);
      }
    }

    this.musicMaster.gain.cancelScheduledValues(now);
    this.musicMaster.gain.setTargetAtTime(targetGain, now, 0.08);

    this.musicFilter.frequency.cancelScheduledValues(now);
    this.musicFilter.frequency.setTargetAtTime(targetCutoff, now, 0.12);
  }

  private startSequencer(): void {
    if (this.schedulerId !== null || !this.ctx) return;
    this.nextStepTime = this.ctx.currentTime + 0.03;
    this.currentStep = 0;

    this.schedulerId = window.setInterval(() => {
      this.pumpSequencer();
    }, 30);
  }

  private pumpSequencer(): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    if (this.muted || this.musicMuted) {
      this.nextStepTime = this.ctx.currentTime + 0.05;
      return;
    }

    // Prevent scheduling catch-up storm if browser throttled timers
    if (this.nextStepTime < this.ctx.currentTime - 0.1) {
      this.nextStepTime = this.ctx.currentTime + 0.02;
    }

    const lookahead = 0.14;
    while (this.nextStepTime < this.ctx.currentTime + lookahead) {
      this.scheduleMusicStep(this.currentStep, this.nextStepTime);
      const bpm = this.getCurrentBpm();
      const sixteenthDur = 60 / bpm / 4;
      this.nextStepTime += sixteenthDur;
      this.currentStep = (this.currentStep + 1) % 64;
    }
  }

  private getCurrentBpm(): number {
    if(charts[this.destination] && this.musicState.phase==='playing')
      return charts[this.destination][0]+Math.min(4,this.musicState.tier)*2+(this.musicState.fever?5:0);
    if (this.theme === 'chiptune') {
      if (this.musicState.phase === 'title') return 124;
      if (this.musicState.phase === 'gameover') return 116;
      const base = 128 + Math.min(this.musicState.tier, 5) * 5;
      return this.musicState.fever ? base + 6 : base;
    }
    if (this.theme === 'deepspace') {
      if (this.musicState.phase === 'title') return 94;
      if (this.musicState.phase === 'gameover') return 90;
      const base = 98 + Math.min(this.musicState.tier, 5) * 4;
      return this.musicState.fever ? base + 5 : base;
    }
    if (this.musicState.phase === 'title') return 114;
    if (this.musicState.phase === 'gameover') return 110;
    const base = 118 + Math.min(this.musicState.tier, 5) * 6;
    return this.musicState.fever ? base + 5 : base;
  }

  public destination = -1;

  private phrase=0;
  private scoreWorld(step:number,time:number){
    const id=this.destination, chart=charts[id];
    if(!chart || this.musicState.phase!=='playing')return;
    if(step===0)this.phrase=(this.phrase+1)%4;
    const [,root,roots,grid,call,response,voice]=chart;
    const bar=Math.floor(step/16)%4, beat=step%16, d=15/this.getCurrentBpm();
    const bass=root*2**(roots[bar]/12);
    const drum=grid[beat];
    if(drum==='K'||drum==='k')this.scheduleKick(time,drum==='K'?.55:.32);
    if(drum==='S')this.scheduleSnare(time,.22);
    if(beat%4===2 || (this.musicState.fever&&beat%2))this.scheduleHiHat(time,.10);
    if(drum==='K'||beat===(id%2?7:10))this.scheduleBassNote(bass,time,d*2.7,.23);
    if(beat===0){
      this.scheduleSubNote(bass/2,time,d*6,.16);
      if([0,5,6,9].includes(id))for(const mult of [2,3])this.schedulePadNote(bass*mult,time,d*14,.082);
    }
    const key=(bar%2?response:call)[beat];
    if(key===undefined||key==='.')return;
    const degree=Number(key);
    const answer=bar>=2 && this.phrase%2===0;
    const hz=root*4*2**(intervals[answer?5-degree:degree]/12);
    const wave=this.theme==='chiptune'?'square':this.theme==='deepspace'?'sine':voice;
    const level=wave==='square'?.072:wave==='sawtooth'?.092:.19;
    this.schedulePluck(hz,time,d*([1,4,6].includes(id)?3.9:1.75),level,wave);
    if(id===4||id===1)this.schedulePluck(hz*(id===4?2:.5),time+d*.12,d*2,.082,'sine');
    if(id===3||id===9)this.scheduleLeadNote(hz/2,time,d*2,.12);
    if((id===5||id===7||this.musicState.fever)&&beat<13)this.schedulePluck(hz,time+d*2,d*1.6,.065,'sine');
  }

  private scheduleMusicStep(step: number, time: number): void {
    if (!this.ctx || !this.musicFilter) return;

    if(charts[this.destination]&&this.musicState.phase==='playing'){
      this.scoreWorld(step,time);
      return;
    }
    if (this.theme === 'chiptune') {
      this.scheduleChiptuneStep(step, time);
      return;
    }
    if (this.theme === 'deepspace') {
      this.scheduleDeepSpaceStep(step, time);
      return;
    }

    const bar = Math.floor(step / 16) % PROGRESSION.length;
    const stepInBar = step % 16;
    const chord = PROGRESSION[bar];
    const { phase, tier, fever } = this.musicState;
    const playing = phase === 'playing';
    const stepDur = 60 / this.getCurrentBpm() / 4;

    // 1. Warm atmospheric chord pad on beat 1 of each bar
    if (stepInBar === 0) {
      for (const freq of chord.pad) {
        this.schedulePadNote(freq, time, stepDur * 15.5, playing ? 0.075 : 0.09);
      }
    }

    // 2. Driving 8th-note synthwave bassline (dual mid-bass + sub for laptop & headphone punch)
    if (stepInBar % 2 === 0) {
      const octaveUp = playing && tier >= 2 && stepInBar % 4 === 2;
      const bassFreq = octaveUp ? chord.bass * 1.5 : chord.bass;
      const accent = stepInBar % 4 === 0 ? 1.0 : 0.8;
      this.scheduleBassNote(bassFreq, time, stepDur * 1.65, (playing ? 0.34 : 0.24) * accent);
      if (stepInBar % 4 === 0) {
        this.scheduleSubNote(chord.sub, time, stepDur * 3.2, playing ? 0.28 : 0.18);
      }
    }

    // 3. Bright neon synth arpeggio
    if (stepInBar % 2 === 0 || (playing && (tier >= 1 || fever))) {
      const arpIdx = Math.floor(stepInBar / 2) % chord.arp.length;
      const noteIdx = stepInBar % 2 === 0 ? arpIdx : (arpIdx + 2) % chord.arp.length;
      let freq = chord.arp[noteIdx];
      if (fever && stepInBar % 4 === 3) freq *= 2;
      const vol = stepInBar % 2 === 0 ? 0.19 : 0.11;
      this.schedulePluck(freq, time, stepDur * 1.45, vol, 'triangle');
    }

    // 4. Electronic arcade groove (kick, hat, snare)
    if (playing) {
      if (stepInBar % 4 === 0) {
        this.scheduleKick(time, tier >= 1 ? 0.65 : 0.52);
      }
      if (stepInBar % 4 === 2 || (tier >= 2 && stepInBar % 2 === 1)) {
        this.scheduleHiHat(time, stepInBar % 4 === 2 ? 0.14 : 0.065);
      }
      if ((tier >= 1 || fever || bar % 2 === 1) && (stepInBar === 4 || stepInBar === 12)) {
        this.scheduleSnare(time, tier >= 1 || fever ? 0.28 : 0.18);
      }
    } else if (phase === 'title' && stepInBar % 4 === 0) {
      // Gentle heartbeat pulse on title screen
      this.scheduleKick(time, 0.28);
    }

    // 5. Catchy synthwave lead melody (enters subtly on Tier 0 bars 2/4, full melody on Tier 1+ & Fever!)
    const playLead = playing && (tier >= 1 || fever || bar === 1 || bar === 3);
    if (playLead && stepInBar % 2 === 0) {
      const leadFreq = chord.lead[stepInBar / 2];
      if (leadFreq > 0) {
        const freq = fever ? leadFreq * 2 : leadFreq;
        const vol = tier >= 1 || fever ? 0.14 : 0.095;
        this.scheduleLeadNote(freq, time, stepDur * 2.2, vol);
      }
    }
  }

  private scheduleChiptuneStep(step: number, time: number): void {
    const bar = Math.floor(step / 16) % CHIPTUNE_PROGRESSION.length;
    const stepInBar = step % 16;
    const chord = CHIPTUNE_PROGRESSION[bar];
    const { phase, tier, fever } = this.musicState;
    const playing = phase === 'playing';
    const stepDur = 60 / this.getCurrentBpm() / 4;

    // 1. Bouncing 8-bit square bass (octave jump on off-beats)
    if (stepInBar % 2 === 0) {
      const oct = stepInBar % 4 === 2 ? 2 : 1;
      this.schedulePluck(chord.bass * oct, time, stepDur * 1.4, playing ? 0.22 : 0.14, 'square');
    }

    // 2. Classic rapid 16th-note chiptune arpeggio
    if (playing || stepInBar % 2 === 0) {
      const arpNote = chord.arp[stepInBar % chord.arp.length] * (fever ? 2 : 1);
      this.schedulePluck(arpNote, time, stepDur * 0.85, playing ? 0.13 : 0.09, 'square');
    }

    // 3. Upbeat retro arcade lead
    if (playing && stepInBar % 2 === 0) {
      const lead = chord.lead[stepInBar / 2];
      if (lead > 0) {
        this.schedulePluck(
          fever ? lead * 1.5 : lead,
          time,
          stepDur * 1.75,
          tier >= 1 || fever ? 0.15 : 0.11,
          'square'
        );
      }
    }

    // 4. Snappy 8-bit drums
    if (playing) {
      if (stepInBar % 4 === 0) this.scheduleKick(time, 0.56);
      if (stepInBar === 4 || stepInBar === 12) this.scheduleSnare(time, 0.24);
      if (stepInBar % 2 === 1) this.scheduleHiHat(time, 0.085);
    }
  }

  private scheduleDeepSpaceStep(step: number, time: number): void {
    const bar = Math.floor(step / 16) % DEEPSPACE_PROGRESSION.length;
    const stepInBar = step % 16;
    const chord = DEEPSPACE_PROGRESSION[bar];
    const { phase, tier, fever } = this.musicState;
    const playing = phase === 'playing';
    const stepDur = 60 / this.getCurrentBpm() / 4;

    // 1. Lush cosmic harmonic pad across each bar
    if (stepInBar === 0) {
      for (const freq of chord.pad) {
        this.schedulePadNote(freq, time, stepDur * 15.8, playing ? 0.095 : 0.11);
      }
      this.scheduleSubNote(chord.bass, time, stepDur * 14, playing ? 0.34 : 0.24);
    }

    // 2. Deep pulsing sub swell on beat 3
    if (stepInBar === 8) {
      this.scheduleSubNote(chord.bass * (tier >= 2 ? 1.5 : 1), time, stepDur * 7.5, playing ? 0.26 : 0.16);
    }

    // 3. Crystalline cosmic bell chimes + echo shimmer
    if (stepInBar % 2 === 0) {
      const bell = chord.bell[stepInBar / 2];
      if (bell > 0) {
        const freq = fever ? bell * 2 : bell;
        this.schedulePluck(freq, time, stepDur * 4.2, 0.16, 'sine');
        this.schedulePluck(freq * 1.5, time + stepDur * 1.5, stepDur * 3.0, 0.075, 'sine');
      }
    }

    // 4. Soft hypnotic cosmic pulse kick & airy hats
    if (playing) {
      if (stepInBar === 0 || stepInBar === 10 || (tier >= 1 && stepInBar === 8)) {
        this.scheduleKick(time, 0.44);
      }
      if (tier >= 1 && stepInBar % 4 === 2) {
        this.scheduleHiHat(time, 0.065);
      }
    }
  }

  private scheduleBassNote(freq: number, time: number, dur: number, vol: number): void {
    if (!this.ctx || !this.musicFilter) return;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, time);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(980, time);
    filter.frequency.exponentialRampToValueAtTime(240, time + dur);
    filter.Q.value = 1.8;

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(vol, time + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicFilter);
    osc.start(time);
    osc.stop(time + dur + 0.02);
  }

  private scheduleSubNote(freq: number, time: number, dur: number, vol: number): void {
    if (!this.ctx || !this.musicFilter) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, time);

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(vol, time + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    osc.connect(gain);
    gain.connect(this.musicFilter);
    osc.start(time);
    osc.stop(time + dur + 0.02);
  }

  private schedulePadNote(freq: number, time: number, dur: number, vol: number): void {
    if (!this.ctx || !this.musicFilter) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, time);

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(vol, time + 0.22);
    gain.gain.setValueAtTime(vol, Math.max(time + 0.23, time + dur - 0.35));
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    osc.connect(gain);
    gain.connect(this.musicFilter);
    osc.start(time);
    osc.stop(time + dur + 0.04);
  }

  private schedulePluck(
    freq: number,
    time: number,
    dur: number,
    vol: number,
    type: OscillatorType
  ): void {
    if (!this.ctx || !this.musicFilter) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, time);

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(vol, time + 0.007);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    osc.connect(gain);
    gain.connect(this.musicFilter);
    osc.start(time);
    osc.stop(time + dur + 0.02);
  }

  private scheduleLeadNote(freq: number, time: number, dur: number, vol: number): void {
    if (!this.ctx || !this.musicFilter) return;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, time);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2400, time);
    filter.frequency.exponentialRampToValueAtTime(900, time + dur);

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(vol, time + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicFilter);
    osc.start(time);
    osc.stop(time + dur + 0.02);
  }

  private scheduleKick(time: number, vol: number): void {
    if (!this.ctx || !this.musicFilter) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(145, time);
    osc.frequency.exponentialRampToValueAtTime(42, time + 0.11);

    gain.gain.setValueAtTime(vol, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.15);

    osc.connect(gain);
    gain.connect(this.musicFilter);
    osc.start(time);
    osc.stop(time + 0.17);
  }

  private scheduleHiHat(time: number, vol: number): void {
    if (!this.ctx || !this.musicFilter || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 6800;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.048);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicFilter);
    src.start(time);
    src.stop(time + 0.06);
  }

  private scheduleSnare(time: number, vol: number): void {
    if (!this.ctx || !this.musicFilter || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1850;
    filter.Q.value = 0.65;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.13);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicFilter);
    src.start(time);
    src.stop(time + 0.15);
  }

  public handleEvent(event: GameEvent): void {
    if (event.snapshot) {
      this.setTheme(event.snapshot.audioTheme);
      this.setMusicState({
        phase: event.snapshot.phase,
        tier: event.snapshot.tier,
        fever: event.snapshot.feverActive,
      });
    }

    if (this.muted) return;
    switch (event.type) {
      case 'launch':
        this.playLaunch();
        break;
      case 'snap':
        this.playSnap();
        break;
      case 'perfect':

        this.playPerfect(event.streak ?? 1);
        break;
      case 'feverStart':
        this.playFeverStart();
        break;
      case 'tierUp':
        this.playTierUp();
        break;
      case 'warp':
        this.playWarp();
        break;
      case 'graze':
        this.playGraze();
        break;
      case 'glitchWarn':
        this.playGlitchWarn();
        break;
      case 'glitchFlip':
        this.playGlitchFlip();
        break;
      case 'shard':
        this.playShard();
        break;
      case 'chronoCollect':
        this.playChronoCollect();
        break;
      case 'shieldSave':
        this.playShieldSave();
        break;
      case 'freeRecovery':
        this.playFreeRecovery();
        break;
      case 'reviveStart':
        this.playFreeRecovery();
        break;
      case 'reviveShieldSave':
        this.playShieldSave();
        break;
      case 'pbClose5':
        if (this.pbCuesEnabled) this.playPbClose(false);
        break;
      case 'pbClose1':
        if (this.pbCuesEnabled) this.playPbClose(true);
        break;
      case 'newBest':
        if (this.pbCuesEnabled) this.playNewBest();
        break;
      case 'progressionUpdated':
        if (event.progression?.leveledUp) {
          this.playLevelUp();
        } else if (
          event.progression &&
          (event.progression.completedMissionTitles.length > 0 ||
            event.progression.unlockedAchievementNames.length > 0)
        ) {
          this.playMissionComplete();
        }
        break;
      case 'decayWarn':
        this.playDecayTick();
        break;
      case 'crash':
        this.playCrash();
        break;
      default:
        break;
    }
  }

  /** Ensures AudioContext exists and resumes so SFX never get silently dropped on first tap */
  private ensureSfxContext(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx) this.unlock();
    if (!this.ctx || !this.sfxBus) return null;
    if (this.ctx.state === 'suspended'||String(this.ctx.state)==='interrupted') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    delay = 0
  ): void {
    const ctx = this.ensureSfxContext();
    if (!ctx || !this.sfxBus) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  /** Crisp, unmistakable neon plasma slingshot shooting sound */
  private playLaunch(): void {
    const ctx = this.ensureSfxContext();
    if (!ctx || !this.sfxBus) return;

    // 1. Punchy arcade laser "pew!" pitch drop
    this.playTone(920, 210, 0.13, 'sawtooth', 0.24);
    this.playTone(640, 175, 0.11, 'triangle', 0.34);

    // 2. High-energy upward slingshot sparkle
    this.playTone(340, 1180, 0.095, 'sine', 0.22, 0.01);

    // 3. Crisp filtered air-burst propulsion whoosh
    if (this.noiseBuffer) {
      const now = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1100, now);
      filter.frequency.exponentialRampToValueAtTime(3800, now + 0.11);
      filter.Q.value = 1.6;

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.28, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.sfxBus);
      src.start(now);
      src.stop(now + 0.13);
    }
  }

  private playFreeRecovery(): void {
    // Warm, uplifting emerald safety-net chime
    this.playTone(392.0, 523.25, 0.16, 'triangle', 0.24);
    this.playTone(523.25, 659.25, 0.2, 'sine', 0.2, 0.06);
    this.playTone(783.99, 783.99, 0.22, 'sine', 0.16, 0.12);
  }

  private playSnap(): void {
    this.playTone(440, 523.25, 0.13, 'triangle', 0.28);
    this.playTone(880, 880, 0.1, 'sine', 0.14, 0.015);
  }

  private playPerfect(streak: number): void {
    const idx = Math.min(Math.max(0, streak - 1), PERFECT_NOTES_HZ.length - 1);
    const base = PERFECT_NOTES_HZ[idx];
    this.playTone(base, base * 1.01, 0.26, 'triangle', 0.32);
    this.playTone(base * 1.5, base * 1.5, 0.22, 'sine', 0.18, 0.02);
    this.playTone(base * 2, base * 2, 0.18, 'sine', 0.12, 0.045);
  }

  private playFeverStart(): void {
    const chord = [523.25, 659.25, 783.99, 1046.5, 1318.51];
    chord.forEach((freq, i) => {
      this.playTone(freq, freq * 1.02, 0.34, 'triangle', 0.22, i * 0.035);
    });
  }

  private playTierUp(): void {
    const sweep = [440, 554.37, 659.25, 880];
    sweep.forEach((freq, i) => {
      this.playTone(freq, freq * 1.015, 0.28, 'triangle', 0.24, i * 0.055);
    });
  }

  private playWarp(): void {
    this.playTone(280, 1480, 0.32, 'sawtooth', 0.18);
    this.playTone(523.25, 1046.5, 0.26, 'triangle', 0.24, 0.04);
    this.playTone(1318.51, 1567.98, 0.22, 'sine', 0.18, 0.1);
  }

  /** Crisp Bullet-Time Graze: time-warp bass-swoosh + electric near-miss zip */
  private playGraze(): void {
    const ctx = this.ensureSfxContext();
    if (!ctx || !this.sfxBus) return;
    const now = ctx.currentTime;

    // 1. Sub-bass time-dilation drop
    this.playTone(155, 44, 0.21, 'sine', 0.34);
    this.playTone(230, 68, 0.17, 'triangle', 0.2);

    // 2. Electric near-miss zip & crystalline spark
    this.playTone(1240, 3150, 0.075, 'sawtooth', 0.14);
    this.playTone(1760, 2640, 0.105, 'sine', 0.18, 0.02);

    // 3. Filtered noise bass-swoosh
    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(2200, now);
      filter.frequency.exponentialRampToValueAtTime(320, now + 0.19);
      filter.Q.value = 1.8;

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.24, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.sfxBus);
      src.start(now);
      src.stop(now + 0.21);
    }

    // 4. Subtle brief lowpass dip on background music to accentuate slow-motion
    if (this.musicFilter && !this.musicMuted) {
      const targetCutoff = this.musicState.fever
        ? 7500
        : Math.min(6200, 3200 + this.musicState.tier * 650);
      this.musicFilter.frequency.cancelScheduledValues(now);
      this.musicFilter.frequency.setValueAtTime(Math.min(targetCutoff, 1800), now);
      this.musicFilter.frequency.exponentialRampToValueAtTime(480, now + 0.045);
      this.musicFilter.frequency.exponentialRampToValueAtTime(targetCutoff, now + 0.24);
    }
  }

  private playGlitchWarn(): void {
    this.playTone(780, 960, 0.045, 'triangle', 0.11);
    this.playTone(960, 1140, 0.045, 'sine', 0.09, 0.055);
  }

  private playGlitchFlip(): void {
    this.playTone(640, 320, 0.06, 'square', 0.11);
    this.playTone(360, 760, 0.07, 'triangle', 0.14, 0.045);
  }

  private playShard(): void {
    this.playTone(1318.51, 1318.51, 0.12, 'sine', 0.22);
    this.playTone(1975.53, 1975.53, 0.16, 'triangle', 0.2, 0.045);
  }

  /** Subtle icy crystalline chime for Chrono Crystal pickup */
  private playChronoCollect(): void {
    this.playTone(1174.66, 1567.98, 0.18, 'sine', 0.16);
    this.playTone(1760.0, 2349.32, 0.22, 'sine', 0.12, 0.045);
    this.playTone(880.0, 783.99, 0.24, 'triangle', 0.1, 0.08);
  }

  /** Subtle optional Personal-Best proximity cue (5 away vs 1 away) */
  private playPbClose(oneAway: boolean): void {
    if (oneAway) {
      this.playTone(783.99, 1046.5, 0.16, 'triangle', 0.16);
      this.playTone(1046.5, 1318.51, 0.18, 'sine', 0.13, 0.05);
    } else {
      this.playTone(587.33, 783.99, 0.14, 'sine', 0.12);
    }
  }

  private playShieldSave(): void {
    this.playTone(329.63, 659.25, 0.22, 'sawtooth', 0.18);
    this.playTone(880, 1174.66, 0.26, 'triangle', 0.24, 0.03);
  }

  private playNewBest(): void {
    const fanfare = [659.25, 783.99, 1046.5];
    fanfare.forEach((freq, i) => {
      this.playTone(freq, freq, 0.26, 'triangle', 0.24, i * 0.075);
    });
  }

  private playLevelUp(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      this.playTone(freq, freq * 1.01, 0.24, 'triangle', 0.18, i * 0.06);
    });
  }

  private playMissionComplete(): void {
    this.playTone(659.25, 783.99, 0.18, 'sine', 0.15);
    this.playTone(987.77, 1046.5, 0.22, 'triangle', 0.14, 0.07);
  }

  private playDecayTick(): void {
    this.playTone(720, 440, 0.06, 'sine', 0.16);
  }

  private playCrash(): void {
    const ctx = this.ensureSfxContext();
    if (!ctx || !this.sfxBus) return;

    // Punchy sub-bass drop
    this.playTone(165, 36, 0.36, 'sawtooth', 0.32);
    this.playTone(105, 28, 0.4, 'sine', 0.38);

    // Brief filtered noise shatter
    if (!this.noiseBuffer) return;
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 950;

    const gain = ctx.createGain();
    const now = ctx.currentTime;
    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxBus);
    noise.start(now);
    noise.stop(now + 0.19);
  }
}
