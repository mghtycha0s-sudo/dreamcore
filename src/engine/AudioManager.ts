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

const PAD_NOTES = [38, 57, 64, 66];
const PAD_PAN = [-0.12, 0.44, -0.5, 0.3];
const PAD_LEVEL = [0.047, 0.027, 0.021, 0.019];
const NIGHT_DETUNE = [-2, 5, -24, -77];
const MOTIFS = [[69, 73, 66], [69, 76, 73]];
const MASTER_LEVEL = 0.72;
const FLOOR = 0.0001;

function hz(note: number): number {
  return 440 * 2 ** ((note - 69) / 12);
}

export class AudioManager {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private room!: ConvolverNode;
  private noise!: AudioBuffer;
  private keys!: PeriodicWave;
  private reed!: PeriodicWave;
  private readonly pad: { pitch: AudioParam; wobble: AudioParam; volume: AudioParam }[] = [];
  private machineGain!: GainNode;
  private machinePan!: StereoPannerNode;
  private muted = false;
  private mood = 0.5;
  private scoreTimer: number | null = null;
  private nextPhrase = 0;
  private phrase = 0;
  private nextBrushContact = 0;
  private nearMachineSince: number | null = null;
  private nextJingle = 0;

  public start(): void {
    if (this.muted) return;
    if (!this.ctx) {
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
      this.keys = ctx.createPeriodicWave(new Float32Array(6), Float32Array.of(0, 1, 0.27, 0.24, 0.04, 0.13));
      this.reed = ctx.createPeriodicWave(new Float32Array(5), Float32Array.of(0, 1, 0.23, 0.17, 0.04));
      this.startBeds(ctx);
      this.nextPhrase = ctx.currentTime + 0.45;
    }

    const ctx = this.ctx;
    if (ctx.state === 'running') {
      this.runScore();
    } else {
      ctx.resume().then(() => this.runScore()).catch(() => {});
    }
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    const ctx = this.ctx;
    if (ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : MASTER_LEVEL, ctx.currentTime, 0.06);
    }
    if (this.muted) {
      this.stopScoreTimer();
      this.nearMachineSince = null;
    } else {
      this.start();
      this.playAction('rotate');
    }
    return this.muted;
  }

  public setMood(mood: number): void {
    this.mood = mood;
    const ctx = this.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    this.pad.forEach(({ pitch, wobble, volume }, i) => {
      pitch.setTargetAtTime(NIGHT_DETUNE[i] * mood ** 2, now, 0.7);
      wobble.setTargetAtTime(1.6 + 8 * mood ** 2, now, 0.9);
      volume.setTargetAtTime(PAD_LEVEL[i] * (1 + (i === 0 ? 0.55 : -0.18) * mood), now, 1);
    });
  }

  private startBeds(ctx: AudioContext): void {
    PAD_NOTES.forEach((note, i) => {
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
      oscillator.connect(gain);
      this.connect(gain, PAD_PAN[i], 0.32);
      this.pad.push({ pitch: oscillator.detune, wobble: depth.gain, volume: gain.gain });
      oscillator.start();
      drift.start();
      breath.start(ctx.currentTime + 0.5);
    });
    this.setMood(this.mood);

    this.machineGain = ctx.createGain();
    this.machineGain.gain.value = 0;
    this.machinePan = ctx.createStereoPanner();
    this.machineGain.connect(this.machinePan).connect(this.master);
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

  private runScore(): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || this.muted || this.scoreTimer !== null) return;
    const now = ctx.currentTime;
    if (now + 0.12 >= this.nextPhrase) {
      const at = Math.max(now + 0.018, this.nextPhrase);
      const notes = MOTIFS[this.phrase++ % MOTIFS.length];
      const dark = Math.max(0, (this.mood - 0.4) / 0.6);
      notes.forEach((note, i) => {
        const when = at + [0, 0.67, 1.64][i];
        const pan = [0.18, -0.38, 0.28][i];
        this.key(when, note, 0.067 * (1 - dark), pan, 0.19 + dark);
        this.key(when, note - 12, 0.073 * dark, -pan, 1.2);
        this.key(when + 0.32, note - 12, 0.027 * (0.25 + 0.75 * this.mood), -pan, 0.85);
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

  private key(at: number, note: number, level: number, pan: number, drift: number): void {
    if (level <= FLOOR) return;
    this.tone(at, {
      frequency: hz(note), level, duration: 3.25, attack: 0.027,
      wave: this.keys, pan, room: 0.85, drift
    });
  }

  private tone(at: number, voice: Voice): void {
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
    oscillator.onended = this.connect(envelope, voice.pan ?? 0, voice.room ?? 0);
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

  private connect(source: AudioNode, pan: number, room: number): () => void {
    const ctx = this.ctx!;
    const position = ctx.createStereoPanner();
    position.pan.value = pan;
    source.connect(position).connect(this.master);
    const send = room > 0 ? ctx.createGain() : null;
    if (send) {
      send.gain.value = room;
      position.connect(send).connect(this.room);
    }
    return () => {
      source.disconnect();
      position.disconnect();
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
    const ctx = this.ctx;
    this.ctx = null;
    this.pad.length = 0;
    ctx?.close().catch(() => {});
  }
}
