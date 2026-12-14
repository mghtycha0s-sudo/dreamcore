import { FoldScore } from './foldScore';
import { WakingScore, type WakingMode } from '../audio/wakingScore';

export type MusicStyle = 'waking' | 'fold' | 'original';
export const DEFAULT_MUSIC_STYLE: MusicStyle = 'waking';

export type ActionSound = 'build' | 'upgrade' | 'canal' | 'demolish' | 'rotate' | 'invalid';
export type RailSound = 'brake' | 'departure';

export interface ActionSoundDetails {
  buildingType?: string;
  brush?: { count: number; continued: boolean };
}

interface Voice {
  frequency: number;
  endFrequency?: number;
  level: number;
  duration: number;
  attack?: number;
  wave?: OscillatorType | PeriodicWave;
  pan?: number;
  room?: number;
  cutoff?: [number, number];
  drift?: number;
}

interface MixBus {
  dry: GainNode;
  wet: GainNode;
}

interface PadVoice {
  frequency: AudioParam;
  pitch: AudioParam;
  wobble: AudioParam;
  volume: AudioParam;
}

const PAD_NOTES = [38, 57, 64, 66];
// D Lydian: Dadd9, Amaj9/C#, Bm9, F#m9, E6/9.
const PAD_CHORDS = [PAD_NOTES, [37, 57, 68, 71], [35, 57, 61, 62], [42, 57, 64, 68], [40, 56, 61, 66]];
const PAD_PAN = [-0.12, 0.44, -0.5, 0.3];
const PAD_LEVEL = [0.047, 0.027, 0.021, 0.019];
const NIGHT_DETUNE = [-2, 5, -24, -77];
const CHORD_INTERVAL = 34;
const CHORD_FADE = 10;
const PAD_FILTER_RATE = 0.063;
const PAD_FILTER_DEPTH = 130;
const TAPE_DELAY = [0.010, 0.013];
const ORIGINAL_TAPE_RATE = 0.15;
const ORIGINAL_TAPE_DEPTH = 0.00055;
// A VHS wobble for the fold score: about ±5 cents, slowly
const FOLD_TAPE_RATE = 0.32;
const FOLD_TAPE_DEPTH = 0.0016;
const STYLE_FADE = 1.2;
const AMBIENCE_LEVEL = 0.022;
const WATER_LEVEL = 0.064;
const AMBIENCE_FILTER_RATE = 0.054;
const LOWPASS_Q = -3;
const MOTIFS = [[69, 73, 66], [69, 76, 73]];
const MASTER_LEVEL = 0.72;
const FLOOR = 0.0001;

function hz(note: number): number {
  return 440 * 2 ** ((note - 69) / 12);
}

function unit(value: number): number {
  return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
}

export class AudioManager {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private room!: ConvolverNode;
  private music!: MixBus;
  private sfx!: MixBus;
  private noise!: AudioBuffer;
  private keys!: PeriodicWave;
  private reed!: PeriodicWave;
  private readonly padBanks: { gain: GainNode; voices: PadVoice[] }[] = [];
  private padFilter!: BiquadFilterNode;
  private ambienceGain!: GainNode;
  private ambienceFilter!: BiquadFilterNode;
  private machineGain!: GainNode;
  private machinePan!: StereoPannerNode;
  private muted = false;
  private musicVolume = 1;
  private sfxVolume = 1;
  private mood = 0.5;
  private waterAmount = 0;
  private sanctuary = false;
  private chord = 0;
  private score: FoldScore | null = null;
  private waking: WakingScore | null = null;
  private wakingMode: WakingMode = 'still';
  private musicStyle: MusicStyle = DEFAULT_MUSIC_STYLE;
  private originalGain!: GainNode;
  private tapeFlutter!: OscillatorNode;
  private readonly tapeDepths: GainNode[] = [];
  private activeBank = 0;
  private nextChord = 0;
  private scoreTimer: number | null = null;
  private nextPhrase = 0;
  private phrase = 0;
  private nextBrushContact = 0;
  private nearMachineSince: number | null = null;
  private nextJingle = 0;

  constructor(private readonly onScoreError: (layer: 'still' | 'beat') => void = () => {}) {}

  public start(): void {
    if (this.muted) return;
    if (!this.ctx) {
      if (navigator.userActivation?.hasBeenActive === false) return;
      const Context = window.AudioContext ||
        (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Context) return;

      const ctx = new Context();
      this.ctx = ctx;
      this.master = ctx.createGain();
      this.master.gain.setValueAtTime(0, ctx.currentTime);
      this.master.gain.setTargetAtTime(MASTER_LEVEL, ctx.currentTime, 0.09);
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -12;
      limiter.ratio.value = 6;
      this.master.connect(limiter).connect(ctx.destination);

      this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const noise = this.noise.getChannelData(0);
      for (let i = 0; i < noise.length; i++) noise[i] = Math.random() * 2 - 1;

      this.room = ctx.createConvolver();
      this.room.normalize = false;
      const impulse = ctx.createBuffer(2, 2.8 * ctx.sampleRate, ctx.sampleRate);
      for (let side = 0; side < 2; side++) {
        const channel = impulse.getChannelData(side);
        let smooth = 0;
        for (let i = 0; i < channel.length; i++) {
          const time = i / ctx.sampleRate;
          smooth += 0.36 * (noise[(i + side * 11113) % noise.length] - smooth);
          channel[i] = smooth * 0.01 * Math.min(1, time / 0.055) * Math.exp(-1.9 * time);
        }
        channel[Math.round((0.073 + 0.017 * side) * ctx.sampleRate)] += 0.22;
        channel[Math.round((0.239 - 0.031 * side) * ctx.sampleRate)] += 0.15;
      }
      this.room.buffer = impulse;
      this.room.connect(this.master);
      this.music = this.createBus(this.createTapeDelay(ctx), this.musicVolume);
      this.sfx = this.createBus(this.master, this.sfxVolume);
      this.keys = ctx.createPeriodicWave(new Float32Array(6), Float32Array.of(0, 1, 0.27, 0.24, 0.04, 0.13));
      this.reed = ctx.createPeriodicWave(new Float32Array(5), Float32Array.of(0, 1, 0.23, 0.17, 0.04));
      this.startBeds(ctx);
      this.nextPhrase = ctx.currentTime + 0.45;
    }

    const ctx = this.ctx;
    if (ctx.state === 'running') {
      this.runScore();
    } else {
      ctx.resume().then(() => {
        if (this.ctx === ctx) this.runScore();
      }).catch(() => {});
    }
  }

  public setMusicVolume(value: number): void {
    this.musicVolume = unit(value);
    if (this.ctx) this.setBusVolume(this.music, this.musicVolume);
    this.syncWaking();
  }

  public setWakingMode(mode: WakingMode): void {
    this.wakingMode = mode;
    this.syncWaking();
  }

  private syncWaking(): void {
    if (!this.ctx || this.musicStyle !== 'waking') return;
    if (!this.waking && !this.muted && this.musicVolume > 0) {
      // The recording already contains tape drift and reverb.
      this.waking = new WakingScore(this.ctx, this.master, this.onScoreError);
    }
    this.waking?.setVolume(this.musicVolume);
    this.waking?.setMix(this.wakingMode, this.mood);
  }

  public setMusicStyle(style: MusicStyle): void {
    if (style === this.musicStyle) return;
    this.musicStyle = style;
    if (this.ctx) this.applyMusicStyle(false);
  }

  /** Only the two synthesised pieces need the note scheduler. */
  private applyMusicStyle(immediate: boolean): void {
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    const fold = this.musicStyle === 'fold';
    const original = this.musicStyle === 'original';
    if (this.musicStyle === 'waking') {
      this.stopScoreTimer();
      this.syncWaking();
    } else {
      this.waking?.dispose();
      this.waking = null;
    }
    if (fold && !this.score) {
      this.score = new FoldScore(ctx, this.music.dry);
      this.score.setMood(this.mood);
    }
    if (original && this.padBanks.length === 0) {
      this.padBanks.push(this.createPadBank(ctx, 1), this.createPadBank(ctx, 0));
      this.chord = this.activeBank = 0;
      this.nextChord = now + CHORD_INTERVAL;
      this.setMood(this.mood);
    }
    if (original) this.nextPhrase = Math.max(this.nextPhrase, now + 2);
    const fade = immediate ? 0.01 : STYLE_FADE / 3;
    this.originalGain.gain.cancelScheduledValues(now);
    this.originalGain.gain.setTargetAtTime(original ? 1 : 0, now, fade);
    this.score?.setActive(fold, immediate);
    this.tapeFlutter.frequency.setTargetAtTime(fold ? FOLD_TAPE_RATE : ORIGINAL_TAPE_RATE, now, fade);
    this.tapeDepths.forEach((depth, side) => {
      const amount = fold ? FOLD_TAPE_DEPTH : ORIGINAL_TAPE_DEPTH;
      depth.gain.setTargetAtTime(side === 0 ? amount : -amount, now, fade);
    });
    if (!immediate) this.runScore();
  }

  public setSfxVolume(value: number): void {
    this.sfxVolume = unit(value);
    if (this.ctx) this.setBusVolume(this.sfx, this.sfxVolume);
  }

  public setMuted(muted: boolean): void {
    if (this.muted === muted) return;
    this.muted = muted;
    const ctx = this.ctx;
    if (ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : MASTER_LEVEL, ctx.currentTime, 0.06);
    }
    if (this.muted) {
      this.stopScoreTimer();
      this.nearMachineSince = null;
    } else {
      this.syncWaking();
      this.runScore();
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    if (!this.muted) this.playAction('rotate');
    return this.muted;
  }

  public setMood(mood: number): void {
    this.mood = unit(mood);
    const ctx = this.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    const darkness = this.mood ** 2;
    this.padFilter.frequency.setTargetAtTime(2450 - 1650 * darkness, now, 1.25);
    this.score?.setMood(this.mood);
    if (this.wakingMode === 'auto') this.waking?.setMix('auto', this.mood);
    for (const { voices } of this.padBanks) {
      voices.forEach(({ pitch, wobble, volume }, i) => {
        pitch.setTargetAtTime(NIGHT_DETUNE[i] * darkness, now, 0.7);
        wobble.setTargetAtTime(1.6 + 8 * darkness, now, 0.9);
        volume.setTargetAtTime(PAD_LEVEL[i] * (1 + (i === 0 ? 0.55 : -0.18) * this.mood), now, 1);
      });
    }
    this.updateAmbience();
  }

  public setWaterAmount(amount: number): void {
    const water = unit(amount);
    if (water === this.waterAmount) return;
    this.waterAmount = water;
    this.updateAmbience();
  }

  public setSanctuaryPresent(present: boolean): void {
    if (present === this.sanctuary) return;
    this.sanctuary = present;
    this.updateAmbience();
  }

  private createBus(dryOutput: AudioNode, volume: number): MixBus {
    const ctx = this.ctx!;
    const dry = ctx.createGain();
    const wet = ctx.createGain();
    dry.gain.value = wet.gain.value = volume;
    dry.connect(dryOutput);
    wet.connect(this.room);
    return { dry, wet };
  }

  private setBusVolume(bus: MixBus, volume: number): void {
    const now = this.ctx!.currentTime;
    // Keep the dry signal and its reverb send at the same relative level.
    bus.dry.gain.setTargetAtTime(volume, now, 0.035);
    bus.wet.gain.setTargetAtTime(volume, now, 0.035);
  }

  private createTapeDelay(ctx: AudioContext): ChannelSplitterNode {
    const splitter = ctx.createChannelSplitter(2);
    const merger = ctx.createChannelMerger(2);
    const flutter = ctx.createOscillator();
    flutter.frequency.value = ORIGINAL_TAPE_RATE;
    this.tapeFlutter = flutter;
    TAPE_DELAY.forEach((time, side) => {
      const delay = ctx.createDelay(0.03);
      delay.delayTime.value = time;
      const depth = ctx.createGain();
      depth.gain.value = side === 0 ? ORIGINAL_TAPE_DEPTH : -ORIGINAL_TAPE_DEPTH;
      this.tapeDepths.push(depth);
      flutter.connect(depth).connect(delay.delayTime);
      splitter.connect(delay, side);
      delay.connect(merger, 0, side);
    });
    flutter.start();
    merger.connect(this.master);
    return splitter;
  }

  private startBeds(ctx: AudioContext): void {
    this.padFilter = ctx.createBiquadFilter();
    this.padFilter.type = 'lowpass';
    this.padFilter.Q.value = LOWPASS_Q;
    this.padFilter.frequency.value = 2450 - 1650 * this.mood ** 2;
    this.modulate(ctx, this.padFilter.frequency, PAD_FILTER_RATE, PAD_FILTER_DEPTH);
    this.originalGain = ctx.createGain();
    this.padFilter.connect(this.originalGain);
    this.connect(this.originalGain, null, 0.32, this.music);
    this.chord = this.activeBank = 0;
    this.nextChord = ctx.currentTime + CHORD_INTERVAL;
    this.startAmbience(ctx);
    this.applyMusicStyle(true);
    this.setMood(this.mood);

    this.machineGain = ctx.createGain();
    this.machineGain.gain.value = 0;
    this.machinePan = ctx.createStereoPanner();
    this.machineGain.connect(this.machinePan).connect(this.sfx.dry);
    const hum = ctx.createOscillator();
    hum.setPeriodicWave(this.reed);
    hum.frequency.value = 50;
    const flutter = ctx.createOscillator();
    flutter.frequency.value = 2.6;
    const depth = ctx.createGain();
    depth.gain.value = 13;
    flutter.connect(depth).connect(hum.detune);
    hum.connect(this.machineGain);
    hum.start();
    flutter.start();
  }

  private createPadBank(ctx: AudioContext, level: number): { gain: GainNode; voices: PadVoice[] } {
    const bank = ctx.createGain();
    bank.gain.value = level;
    bank.connect(this.padFilter);
    const voices = PAD_NOTES.map((note, i) => {
      const oscillator = ctx.createOscillator();
      oscillator.setPeriodicWave(this.reed);
      oscillator.frequency.value = hz(note);
      const drift = ctx.createOscillator();
      drift.frequency.value = 0.16 + i * 0.071;
      const depth = ctx.createGain();
      drift.connect(depth).connect(oscillator.detune);
      const gain = ctx.createGain();
      gain.gain.value = 0;
      const breath = ctx.createOscillator();
      breath.frequency.value = 0.085 + i * 0.021;
      const breathDepth = ctx.createGain();
      breathDepth.gain.value = PAD_LEVEL[i] * 0.22;
      breath.connect(breathDepth).connect(gain.gain);
      const panner = ctx.createStereoPanner();
      panner.pan.value = PAD_PAN[i];
      oscillator.connect(gain).connect(panner).connect(bank);
      oscillator.start();
      drift.start();
      breath.start(ctx.currentTime + 0.5);
      return { frequency: oscillator.frequency, pitch: oscillator.detune, wobble: depth.gain, volume: gain.gain };
    });
    return { gain: bank, voices };
  }

  private advanceChord(at: number): void {
    const outgoing = this.padBanks[this.activeBank].gain.gain;
    this.activeBank = 1 - this.activeBank;
    this.chord = (this.chord + 1) % PAD_CHORDS.length;
    const incoming = this.padBanks[this.activeBank];
    incoming.voices.forEach(({ frequency }, i) => frequency.setValueAtTime(hz(PAD_CHORDS[this.chord][i]), at));
    // Retune the silent bank before bringing it up to avoid pitch glides.
    outgoing.setValueAtTime(1, at).linearRampToValueAtTime(0, at + CHORD_FADE);
    incoming.gain.gain.setValueAtTime(0, at).linearRampToValueAtTime(1, at + CHORD_FADE);
    this.nextChord = at + CHORD_INTERVAL;
  }

  private modulate(ctx: AudioContext, param: AudioParam, rate: number, amount: number): void {
    const lfo = ctx.createOscillator();
    lfo.frequency.value = rate;
    const depth = ctx.createGain();
    depth.gain.value = amount;
    lfo.connect(depth).connect(param);
    lfo.start();
  }

  private startAmbience(ctx: AudioContext): void {
    const buffer = ctx.createBuffer(1, 7 * ctx.sampleRate, ctx.sampleRate);
    const noise = buffer.getChannelData(0);
    const fade = 0.035 * ctx.sampleRate;
    let brown = 0;
    for (let i = 0; i < noise.length; i++) {
      brown = 0.985 * brown + 0.036 * (Math.random() * 2 - 1);
      noise[i] = brown * Math.min(1, i / fade, (noise.length - 1 - i) / fade);
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    this.ambienceFilter = ctx.createBiquadFilter();
    this.ambienceFilter.type = 'lowpass';
    this.ambienceFilter.Q.value = LOWPASS_Q;
    this.modulate(ctx, this.ambienceFilter.frequency, AMBIENCE_FILTER_RATE, 65);
    this.ambienceGain = ctx.createGain();
    this.ambienceGain.gain.value = 0;
    source.connect(this.ambienceFilter).connect(this.ambienceGain);
    this.connect(this.ambienceGain, 0, 0.18, this.music);
    source.start();
  }

  private updateAmbience(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    const cutoff = 420 + 1060 * this.waterAmount + (this.sanctuary ? 150 : 0) - 110 * this.mood ** 2;
    this.ambienceFilter.frequency.setTargetAtTime(cutoff, now, 1.2);
    this.ambienceGain.gain.setTargetAtTime(AMBIENCE_LEVEL + WATER_LEVEL * this.waterAmount, now, 1.2);
  }

  private runScore(): void {
    if (this.musicStyle === 'waking') return;
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || this.muted || this.scoreTimer !== null) return;
    const now = ctx.currentTime;
    const fold = this.musicStyle === 'fold';
    if (fold) this.score?.schedule(now);
    if (!fold && this.padBanks.length && now + 0.12 >= this.nextChord) this.advanceChord(Math.max(now + 0.018, this.nextChord));
    if (!fold && now + 0.12 >= this.nextPhrase) {
      const at = Math.max(now + 0.018, this.nextPhrase);
      const notes = MOTIFS[this.phrase++ % MOTIFS.length];
      const dark = Math.max(0, (this.mood - 0.4) / 0.6);
      notes.forEach((note, i) => {
        const when = at + [0, 0.67, 1.64][i];
        const pan = [0.18, -0.38, 0.28][i];
        this.key(when, note, 0.067 * (1 - dark), pan, 0.19 + dark, this.music);
        this.key(when, note - 12, 0.073 * dark, -pan, 1.2, this.music);
        this.key(when + 0.32, note - 12, 0.027 * (0.25 + 0.75 * this.mood), -pan, 0.85, this.music);
      });
      this.nextPhrase = at + 14 + Math.random() * 5;
    }
    this.scoreTimer = window.setTimeout(() => {
      this.scoreTimer = null;
      this.runScore();
    }, 100);
  }

  public setVendingProximity(level: number, pan: number): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    this.machineGain.gain.setTargetAtTime(0.067 * level, now, 0.25);
    this.machinePan.pan.setTargetAtTime(pan, now, 0.18);
    if (level < 0.36 || this.muted) {
      this.nearMachineSince = null;
      return;
    }
    this.nearMachineSince ??= now;
    if (now < this.nextJingle || now - this.nearMachineSince < 4.5) return;
    this.nextJingle = now + 95 + Math.random() * 55;
    const lastNote = this.mood >= 0.6 ? 62 : 66;
    [69, 64, lastNote].forEach((note, i) => {
      this.key(now + i * 0.24, note, level * 0.056, pan, 1.15);
    });
  }

  public playAction(kind: ActionSound, { buildingType, brush }: ActionSoundDetails = {}): void {
    this.start();
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    if (brush) {
      if (brush.continued && now < this.nextBrushContact) return;
      this.nextBrushContact = now + 0.047;
    }
    const varied = 0.95 + Math.random() * 0.1;
    const room = brush?.continued ? 0 : 0.42;
    switch (kind) {
      case 'build': {
        const count = Math.min(brush?.count ?? 1, 3);
        for (let i = 0; i < count; i++) {
          this.placeBuilding(now + i * 0.024, buildingType, varied + i * 0.035, i === 0 ? room : 0);
        }
        break;
      }
      case 'upgrade':
        this.placeBuilding(now, buildingType, varied, room);
        if (!brush?.continued) {
          this.key(now + 0.08, 57, 0.082, -0.26, 0.25);
          this.key(now + 0.22, 66, 0.075, 0.32, 0.48);
        }
        break;
      case 'canal':
        this.splash(now, varied, room);
        break;
      case 'demolish':
        this.grain(now, 840, 240, 1.9, 0.25, 0.31, room);
        this.tone(now, { frequency: 148, endFrequency: 49, level: 0.24, duration: 0.29, wave: 'triangle', room });
        break;
      case 'rotate':
        this.tone(now, { frequency: 390 * varied, endFrequency: 538, level: 0.09, duration: 0.079, wave: 'triangle', room: 0.13 });
        break;
      case 'invalid':
        this.tone(now, { frequency: 159, endFrequency: 109, level: 0.13, duration: 0.14, room: 0.08 });
        break;
    }
  }

  public playRail(cue: RailSound, level: number, pan: number): void {
    if (this.muted || this.ctx?.state !== 'running' || level < 0.02) return;
    const now = this.ctx.currentTime;
    if (cue === 'brake') {
      this.grain(now, 1380, 340, 2.8, level * 0.13, 0.68, 0.27, pan);
      this.tone(now + 0.04, { frequency: 236, endFrequency: 158, wave: 'triangle', level: level * 0.031,
        duration: 0.56, attack: 0.09, pan, room: 0.35 });
      this.grain(now + 0.53, 420, 190, 1.7, level * 0.09, 0.16, 0.22, pan);
    } else {
      this.tone(now, { frequency: hz(62), endFrequency: hz(62) * 0.99, wave: this.reed,
        level: level * 0.095, duration: 0.39, attack: 0.065, pan, room: 0.48 });
      this.grain(now + 0.18, 320, 570, 1.6, level * 0.085, 0.33, 0.18, pan);
    }
  }

  private placeBuilding(at: number, type: string | undefined, pitch: number, room: number): void {
    switch (type) {
      case 'dream_pool':
      case 'water_column':
      case 'mirror_lighthouse':
      case 'park_spiral_slide':
      case 'park_wave_slides':
        this.tone(at, { frequency: 1460 * pitch, level: 0.13, duration: 0.13, room });
        this.splash(at + 0.05, pitch, room * 1.6);
        break;
      case 'dream_door':
        this.grain(at, 2900, 900, 2, 0.26, 0.085, room * 0.5);
        this.tone(at, { frequency: 270 * pitch, level: 0.21, duration: 0.11, room });
        this.tone(at + 0.04, {
          frequency: 116 * pitch, endFrequency: 80, level: 0.23, duration: 2.2, attack: 0.84,
          wave: 'sawtooth', cutoff: [1370, 410], pan: -0.72, room: 0.85, drift: 0.45
        });
        this.tone(at + 0.2, {
          frequency: 173 * pitch, endFrequency: 112, level: 0.16, duration: 2.45, attack: 0.92,
          wave: 'sawtooth', cutoff: [690, 1260], pan: 0.76, room: 0.85, drift: 0.34
        });
        break;
      case 'dream_path':
      case 'park_fence':
      case 'park_queue':
        this.grain(at, 2600, 1160, 1.7, 0.28, 0.058, room);
        this.tone(at, { frequency: 483 * pitch, level: 0.14, duration: 0.08, room });
        break;
      case 'dream_grove':
      case 'blossom_tree':
      case 'cypress_tree':
      case 'pine_tree':
      case 'willow_tree':
        this.grain(at, 1380, 3500, 1.3, 0.28, 0.22, room);
        this.tone(at, { frequency: 194 * pitch, endFrequency: 242, level: 0.093, duration: 0.17, room });
        break;
      case 'floating_orb':
      case 'pearl_sphere':
        this.tone(at, { frequency: 224 * pitch, endFrequency: 364, level: 0.19, duration: 0.48, room, drift: 0.4 });
        this.key(at + 0.085, 76, 0.061, 0.48, 0.9);
        break;
      case 'market_shop':
      case 'vending_machine':
      case 'phone_booth':
      case 'park_entrance':
        this.grain(at, 3200, 440, 2.3, 0.24, 0.16, room);
        this.key(at + 0.055, 69, 0.09, -0.16, 0.9);
        break;
      case 'park_carousel':
        [69, 73, 78].forEach((note, i) => {
          this.tone(at + 0.087 * i, {
            frequency: hz(note), level: 0.078 - 0.012 * i, duration: 0.38,
            wave: this.keys, pan: -0.22 + 0.22 * i, room
          });
        });
        break;
      case 'park_coaster':
        for (let i = 0; i < 3; i++) {
          this.grain(at + 0.039 * i, 950, 410, 1.5, 0.075 - 0.014 * i, 0.089, room);
        }
        this.tone(at, { frequency: hz(50), level: 0.045, duration: 0.21, wave: 'triangle', room });
        break;
      case 'park_ferris_wheel':
      case 'park_ferris_wheel_large':
        this.tone(at, { frequency: hz(type.endsWith('_large') ? 45 : 50), level: 0.11,
          duration: 0.54, attack: 0.045, wave: 'triangle', room });
        break;
      case 'park_teacups':
      case 'park_swing_ride': {
        const note = type === 'park_teacups' ? 76 : 81;
        this.tone(at, { frequency: hz(note), level: 0.077, duration: 0.47, wave: this.keys, room });
        this.tone(at, { frequency: hz(note + 12), level: 0.029, duration: 0.16, room });
        break;
      }
      default:
        this.grain(at, 2320, 1200, 1.7, 0.24, 0.072, room * 0.66);
        this.tone(at, { frequency: 183 * pitch, level: 0.26, duration: 0.17, room });
        this.tone(at + 0.011, { frequency: 497 * pitch, level: 0.125, duration: 0.14, room });
        this.tone(at + 0.017, { frequency: 1183 * pitch, level: 0.068, duration: 0.09, room });
    }
  }

  private splash(at: number, pitch: number, room: number): void {
    this.grain(at, 2260, 720, 1.65, 0.25, 0.32, room);
    [428, 690, 530].forEach((frequency, i) => {
      const f = frequency * pitch;
      this.tone(at + [0.027, 0.128, 0.263][i], {
        frequency: f * 0.54, endFrequency: f, level: 0.135 - i * 0.028,
        duration: 0.17, pan: -0.62 + i * 0.59, room
      });
    });
  }

  private key(at: number, note: number, level: number, pan: number, drift: number, bus = this.sfx): void {
    if (level <= FLOOR) return;
    this.tone(at, {
      frequency: hz(note), level, duration: 3.25, attack: 0.027,
      wave: this.keys, pan, room: 0.85, drift
    }, bus);
  }

  private tone(at: number, voice: Voice, bus = this.sfx): void {
    const ctx = this.ctx!;
    const end = at + voice.duration;
    const oscillator = ctx.createOscillator();
    if (typeof voice.wave === 'object') oscillator.setPeriodicWave(voice.wave);
    else oscillator.type = voice.wave ?? 'sine';
    oscillator.frequency.setValueAtTime(voice.frequency, at);
    if (voice.endFrequency) oscillator.frequency.exponentialRampToValueAtTime(voice.endFrequency, end);
    const envelope = this.envelope(at, voice.attack ?? 0.006, voice.duration, voice.level);
    if (voice.cutoff) {
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.value = 2.4;
      filter.frequency.setValueAtTime(voice.cutoff[0], at);
      filter.frequency.exponentialRampToValueAtTime(voice.cutoff[1], end);
      oscillator.connect(filter).connect(envelope);
    } else {
      oscillator.connect(envelope);
    }
    if (voice.drift) {
      const drift = ctx.createOscillator();
      drift.frequency.value = 0.65 + Math.random() * 0.38;
      const depth = ctx.createGain();
      depth.gain.value = voice.drift * 13;
      drift.connect(depth).connect(oscillator.detune);
      drift.start(at);
      drift.stop(end);
    }
    oscillator.onended = this.connect(envelope, voice.pan ?? 0, voice.room ?? 0, bus);
    oscillator.start(at);
    oscillator.stop(end);
  }

  private grain(at: number, from: number, to: number, q: number, level: number, duration: number, room: number, pan = 0): void {
    const ctx = this.ctx!;
    const source = ctx.createBufferSource();
    source.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = q;
    filter.frequency.setValueAtTime(from, at);
    filter.frequency.exponentialRampToValueAtTime(to, at + duration);
    const envelope = this.envelope(at, 0.009, duration, level);
    source.connect(filter).connect(envelope);
    source.onended = this.connect(envelope, pan, room);
    source.start(at, Math.random() * 0.55, duration);
  }

  private envelope(at: number, attack: number, duration: number, level: number): GainNode {
    const envelope = this.ctx!.createGain();
    envelope.gain.setValueAtTime(FLOOR, at);
    envelope.gain.linearRampToValueAtTime(level, at + attack);
    envelope.gain.exponentialRampToValueAtTime(FLOOR, at + duration);
    return envelope;
  }

  private connect(source: AudioNode, pan: number | null, room: number, bus = this.sfx): () => void {
    const ctx = this.ctx!;
    let position: StereoPannerNode | undefined;
    if (pan !== null) {
      position = ctx.createStereoPanner();
      position.pan.value = pan;
      source.connect(position);
    }
    const output = position ?? source;
    output.connect(bus.dry);
    const send = room > 0 ? ctx.createGain() : null;
    if (send) {
      send.gain.value = room;
      output.connect(send).connect(bus.wet);
    }
    return () => {
      source.disconnect();
      position?.disconnect();
      send?.disconnect();
    };
  }

  private stopScoreTimer(): void {
    if (this.scoreTimer !== null) {
      window.clearTimeout(this.scoreTimer);
      this.scoreTimer = null;
    }
  }

  public dispose(): void {
    this.stopScoreTimer();
    this.waking?.dispose();
    this.waking = null;
    const ctx = this.ctx;
    this.ctx = null;
    this.padBanks.length = 0;
    ctx?.close().catch(() => {});
  }
}
