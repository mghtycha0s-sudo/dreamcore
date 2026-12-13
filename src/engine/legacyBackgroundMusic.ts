/**
 * Legacy Dreamcore background music engine (preserved backup of the original
 * D-Lydian pad drone & sparse motif soundtrack from AudioManager.ts).
 *
 * Kept intact so the project can switch back at any time via
 * `audioManager.setSoundtrackMode('legacy')` or by changing `DEFAULT_SOUNDTRACK`
 * in `src/engine/AudioManager.ts`.
 */

export type SoundtrackMode = 'nostalgia' | 'legacy';

export interface MusicBus {
  dry: GainNode;
  wet: GainNode;
}

export interface BackgroundMusicPlayer {
  start(): void;
  pause(): void;
  setMood(mood: number): void;
  setSanctuaryPresent?(present: boolean): void;
  dispose(): void;
}

interface PadVoice {
  oscillator: OscillatorNode;
  drift: OscillatorNode;
  breath: OscillatorNode;
  frequency: AudioParam;
  pitch: AudioParam;
  wobble: AudioParam;
  volume: AudioParam;
}

interface LegacyVoice {
  frequency: number;
  level: number;
  duration: number;
  attack: number;
  wave: PeriodicWave;
  pan: number;
  room: number;
  drift: number;
}

const PAD_NOTES = [38, 57, 64, 66];
// D Lydian: Dadd9, Amaj9/C#, Bm9, F#m9, E6/9.
const PAD_CHORDS = [
  PAD_NOTES,
  [37, 57, 68, 71],
  [35, 57, 61, 62],
  [42, 57, 64, 68],
  [40, 56, 61, 66],
];
const PAD_PAN = [-0.12, 0.44, -0.5, 0.3];
const PAD_LEVEL = [0.047, 0.027, 0.021, 0.019];
const NIGHT_DETUNE = [-2, 5, -24, -77];
const CHORD_INTERVAL = 34;
const CHORD_FADE = 10;
const PAD_FILTER_RATE = 0.063;
const PAD_FILTER_DEPTH = 130;
const TAPE_DELAY = [0.01, 0.013];
const TAPE_RATE = 0.15;
const TAPE_DEPTH = 0.00055;
const LOWPASS_Q = -3;
const MOTIFS = [
  [69, 73, 66],
  [69, 76, 73],
];
const FLOOR = 0.0001;

function hz(note: number): number {
  return 440 * 2 ** ((note - 69) / 12);
}

function unit(value: number): number {
  return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
}

export class LegacyBackgroundMusic implements BackgroundMusicPlayer {
  private readonly ctx: AudioContext;
  private readonly bus: MusicBus;
  private readonly keys: PeriodicWave;
  private readonly reed: PeriodicWave;
  private readonly outputGain: GainNode;
  private readonly wetOut: GainNode;
  private readonly tapeInput: ChannelSplitterNode;
  private readonly padFilter: BiquadFilterNode;
  private readonly padBanks: { gain: GainNode; voices: PadVoice[] }[] = [];
  private readonly continuousOscs: OscillatorNode[] = [];

  private mood: number;
  private chord = 0;
  private activeBank = 0;
  private nextChord: number;
  private nextPhrase: number;
  private phrase = 0;
  private scoreTimer: number | null = null;
  private paused = false;
  private disposed = false;

  constructor(
    ctx: AudioContext,
    bus: MusicBus,
    keys: PeriodicWave,
    reed: PeriodicWave,
    initialMood: number,
  ) {
    this.ctx = ctx;
    this.bus = bus;
    this.keys = keys;
    this.reed = reed;
    this.mood = unit(initialMood);

    this.outputGain = ctx.createGain();
    this.outputGain.gain.setValueAtTime(FLOOR, ctx.currentTime);
    this.outputGain.connect(this.bus.dry);

    this.wetOut = ctx.createGain();
    this.wetOut.gain.setValueAtTime(FLOOR, ctx.currentTime);
    this.wetOut.connect(this.bus.wet);

    this.tapeInput = this.createTapeDelay(ctx);

    this.padFilter = ctx.createBiquadFilter();
    this.padFilter.type = 'lowpass';
    this.padFilter.Q.value = LOWPASS_Q;
    this.padFilter.frequency.value = 2450 - 1650 * this.mood ** 2;
    this.modulate(ctx, this.padFilter.frequency, PAD_FILTER_RATE, PAD_FILTER_DEPTH);

    this.padFilter.connect(this.tapeInput);
    const padWetSend = ctx.createGain();
    padWetSend.gain.value = 0.32;
    this.padFilter.connect(padWetSend).connect(this.wetOut);

    this.padBanks.push(this.createPadBank(ctx, 1), this.createPadBank(ctx, 0));
    this.chord = 0;
    this.activeBank = 0;
    this.nextChord = ctx.currentTime + CHORD_INTERVAL;
    this.nextPhrase = ctx.currentTime + 0.45;

    this.setMood(this.mood);
  }

  public start(): void {
    if (this.disposed) return;
    this.paused = false;
    const now = this.ctx.currentTime;
    this.outputGain.gain.setTargetAtTime(1, now, 0.12);
    this.wetOut.gain.setTargetAtTime(1, now, 0.12);
    this.runScore();
  }

  public pause(): void {
    if (this.disposed) return;
    this.paused = true;
    this.stopScoreTimer();
    const now = this.ctx.currentTime;
    this.outputGain.gain.setTargetAtTime(FLOOR, now, 0.08);
    this.wetOut.gain.setTargetAtTime(FLOOR, now, 0.08);
  }

  public setMood(mood: number): void {
    this.mood = unit(mood);
    if (this.disposed) return;
    const now = this.ctx.currentTime;
    const darkness = this.mood ** 2;
    this.padFilter.frequency.setTargetAtTime(2450 - 1650 * darkness, now, 1.25);
    for (const { voices } of this.padBanks) {
      voices.forEach(({ pitch, wobble, volume }, i) => {
        pitch.setTargetAtTime(NIGHT_DETUNE[i] * darkness, now, 0.7);
        wobble.setTargetAtTime(1.6 + 8 * darkness, now, 0.9);
        volume.setTargetAtTime(PAD_LEVEL[i] * (1 + (i === 0 ? 0.55 : -0.18) * this.mood), now, 1);
      });
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.paused = true;
    this.stopScoreTimer();
    const now = this.ctx.currentTime;
    try {
      this.outputGain.gain.setTargetAtTime(FLOOR, now, 0.04);
      this.wetOut.gain.setTargetAtTime(FLOOR, now, 0.04);
    } catch {
      // Context may already be closing.
    }
    const stopAt = now + 0.16;
    for (const osc of this.continuousOscs) {
      try {
        osc.stop(stopAt);
      } catch {
        // Ignore already-stopped oscillators.
      }
    }
    for (const bank of this.padBanks) {
      for (const voice of bank.voices) {
        try {
          voice.oscillator.stop(stopAt);
          voice.drift.stop(stopAt);
          voice.breath.stop(stopAt);
        } catch {
          // Ignore already-stopped oscillators.
        }
      }
    }
    this.padBanks.length = 0;
    window.setTimeout(() => {
      try {
        this.outputGain.disconnect();
        this.wetOut.disconnect();
      } catch {
        // Ignore disconnect errors on closed context.
      }
    }, 220);
  }

  private createTapeDelay(ctx: AudioContext): ChannelSplitterNode {
    const splitter = ctx.createChannelSplitter(2);
    const merger = ctx.createChannelMerger(2);
    const flutter = ctx.createOscillator();
    flutter.frequency.value = TAPE_RATE;
    TAPE_DELAY.forEach((time, side) => {
      const delay = ctx.createDelay(0.03);
      delay.delayTime.value = time;
      const depth = ctx.createGain();
      depth.gain.value = side === 0 ? TAPE_DEPTH : -TAPE_DEPTH;
      flutter.connect(depth).connect(delay.delayTime);
      splitter.connect(delay, side);
      delay.connect(merger, 0, side);
    });
    flutter.start();
    this.continuousOscs.push(flutter);
    merger.connect(this.outputGain);
    return splitter;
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
      return {
        oscillator,
        drift,
        breath,
        frequency: oscillator.frequency,
        pitch: oscillator.detune,
        wobble: depth.gain,
        volume: gain.gain,
      };
    });
    return { gain: bank, voices };
  }

  private advanceChord(at: number): void {
    const outgoing = this.padBanks[this.activeBank].gain.gain;
    this.activeBank = 1 - this.activeBank;
    this.chord = (this.chord + 1) % PAD_CHORDS.length;
    const incoming = this.padBanks[this.activeBank];
    incoming.voices.forEach(({ frequency }, i) =>
      frequency.setValueAtTime(hz(PAD_CHORDS[this.chord][i]), at),
    );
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
    this.continuousOscs.push(lfo);
  }

  private runScore(): void {
    if (this.disposed || this.paused || this.ctx.state !== 'running' || this.scoreTimer !== null) {
      return;
    }
    const now = this.ctx.currentTime;
    if (now + 0.12 >= this.nextChord) this.advanceChord(Math.max(now + 0.018, this.nextChord));
    if (now + 0.12 >= this.nextPhrase) {
      const at = Math.max(now + 0.018, this.nextPhrase);
      const notes = MOTIFS[this.phrase++ % MOTIFS.length];
      const dark = Math.max(0, (this.mood - 0.4) / 0.6);
      notes.forEach((note, i) => {
        const when = at + [0, 0.67, 1.64][i];
        const pan = [0.18, -0.38, 0.28][i];
        this.playKey(when, note, 0.067 * (1 - dark), pan, 0.19 + dark);
        this.playKey(when, note - 12, 0.073 * dark, -pan, 1.2);
        this.playKey(when + 0.32, note - 12, 0.027 * (0.25 + 0.75 * this.mood), -pan, 0.85);
      });
      this.nextPhrase = at + 14 + Math.random() * 5;
    }
    this.scoreTimer = window.setTimeout(() => {
      this.scoreTimer = null;
      this.runScore();
    }, 100);
  }

  private playKey(at: number, note: number, level: number, pan: number, drift: number): void {
    if (level <= FLOOR) return;
    this.playTone(at, {
      frequency: hz(note),
      level,
      duration: 3.25,
      attack: 0.027,
      wave: this.keys,
      pan,
      room: 0.85,
      drift,
    });
  }

  private playTone(at: number, voice: LegacyVoice): void {
    const ctx = this.ctx;
    const end = at + voice.duration;
    const oscillator = ctx.createOscillator();
    oscillator.setPeriodicWave(voice.wave);
    oscillator.frequency.setValueAtTime(voice.frequency, at);

    const envelope = ctx.createGain();
    envelope.gain.setValueAtTime(FLOOR, at);
    envelope.gain.linearRampToValueAtTime(voice.level, at + voice.attack);
    envelope.gain.exponentialRampToValueAtTime(FLOOR, end);
    oscillator.connect(envelope);

    if (voice.drift) {
      const drift = ctx.createOscillator();
      drift.frequency.value = 0.65 + Math.random() * 0.38;
      const depth = ctx.createGain();
      depth.gain.value = voice.drift * 13;
      drift.connect(depth).connect(oscillator.detune);
      drift.start(at);
      drift.stop(end);
    }

    const position = ctx.createStereoPanner();
    position.pan.value = voice.pan;
    envelope.connect(position);
    position.connect(this.tapeInput);
    const send = ctx.createGain();
    send.gain.value = voice.room;
    position.connect(send).connect(this.wetOut);

    oscillator.onended = () => {
      envelope.disconnect();
      position.disconnect();
      send.disconnect();
    };
    oscillator.start(at);
    oscillator.stop(end);
  }

  private stopScoreTimer(): void {
    if (this.scoreTimer !== null) {
      window.clearTimeout(this.scoreTimer);
      this.scoreTimer = null;
    }
  }
}
