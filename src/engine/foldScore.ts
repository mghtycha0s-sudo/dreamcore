/*
 * The Fold score: a small composed piece, synthesised live with Web Audio, in
 * the spirit of 1980s dreamcore ambient. 72 bpm, D major, no drums.
 *
 * - Juno-like pads: two detuned sawtooths per note through a soft lowpass and
 *   a slow stereo chorus.
 * - A soft sine bass on the root.
 * - A vintage electric piano (FM, ratio 1, a short bright attack) playing
 *   broken chords.
 * - A bell lead (FM, ratio 3.5, plus a quiet octave) carrying a memorable
 *   eight-bar hook, with a dotted-eighth echo.
 * - Its own long, dark reverb. The tape wobble comes from the music bus.
 *
 * One cycle: intro (pads, piano) · hook A · answer B · hook A again · a quiet
 * breath with pads only; about two and a half minutes, then again. The
 * evening (mood → 1) closes the filters and softens the bell.
 */

const BPM = 72;
const BEAT = 60 / BPM;
const BAR = BEAT * 4;
const LOOKAHEAD = 0.6;

function hz(note: number): number {
  return 440 * 2 ** ((note - 69) / 12);
}

interface Chord { bass: number; pad: number[] }

const C = {
  Dmaj9: { bass: 38, pad: [54, 57, 61, 64] },
  Fsm7: { bass: 42, pad: [52, 57, 61, 66] },
  Gmaj7: { bass: 43, pad: [54, 59, 62, 66] },
  Asus4: { bass: 45, pad: [52, 57, 62, 64] },
  Bm11: { bass: 47, pad: [54, 57, 62, 64] },
  A7sus4: { bass: 45, pad: [55, 57, 62, 64] },
  A69: { bass: 45, pad: [54, 57, 61, 64] },
  Em9: { bass: 40, pad: [54, 55, 59, 62] }
} satisfies Record<string, Chord>;

const PROGRESSION_A: Chord[] = [C.Dmaj9, C.Fsm7, C.Gmaj7, C.Asus4, C.Bm11, C.Fsm7, C.Gmaj7, C.A7sus4];
const PROGRESSION_B: Chord[] = [C.Gmaj7, C.A69, C.Fsm7, C.Bm11, C.Em9, C.Fsm7, C.Gmaj7, C.Asus4];

/** [beat within the 8 bars, MIDI note, length in beats] */
type Line = [number, number, number][];

/** The hook: a rising four-note figure, a gentle fall, and the same answered higher. */
const HOOK_A: Line = [
  [0, 69, 1], [1, 74, 1], [2, 76, 1], [3, 78, 1],
  [4, 76, 2], [6, 73, 1], [7, 69, 1],
  [8, 71, 1.5], [9.5, 74, 0.5], [10, 78, 2],
  [12, 76, 3],
  [16, 69, 1], [17, 74, 1], [18, 76, 1], [19, 78, 1],
  [20, 81, 2], [22, 78, 1], [23, 76, 1],
  [24, 74, 1.5], [25.5, 76, 0.5], [26, 71, 2],
  [28, 69, 3]
];

const HOOK_B: Line = [
  [0, 78, 1.5], [1.5, 76, 0.5], [2, 74, 1], [3, 71, 1],
  [4, 73, 2], [6, 76, 2],
  [8, 81, 1.5], [9.5, 78, 0.5], [10, 76, 1], [11, 73, 1],
  [12, 74, 3],
  [16, 71, 1], [17, 76, 1], [18, 78, 1], [19, 79, 1],
  [20, 81, 2], [22, 76, 2],
  [24, 78, 1], [25, 76, 1], [26, 74, 1], [27, 71, 1],
  [28, 76, 2], [30, 69, 2]
];

type SectionKind = 'intro' | 'hookA' | 'hookB' | 'hookA2' | 'breath';
const CYCLE: SectionKind[] = ['intro', 'hookA', 'hookB', 'hookA2', 'breath'];

/** Broken-chord pattern of the piano: [beat in bar, index into the pad voicing]. */
const PIANO: [number, number][] = [[0, 0], [1.5, 2], [2, 1], [3, 3]];
const PIANO_SPARSE: [number, number][] = [[0, 1], [2.5, 3]];

export class FoldScore {
  private readonly padIn: GainNode;
  private readonly padFilter: BiquadFilterNode;
  private readonly leadIn: GainNode;
  private readonly reverbSend: GainNode;
  private readonly out: GainNode;
  private mood = 0.5;
  private nextBar = -1;
  private bar = 0;

  constructor(private readonly ctx: AudioContext, destination: AudioNode) {
    this.out = ctx.createGain();
    this.out.gain.value = 1;
    this.out.connect(destination);

    // Long, dark reverb of its own
    const reverb = ctx.createConvolver();
    reverb.normalize = false;
    const seconds = 5.2;
    const impulse = ctx.createBuffer(2, Math.round(seconds * ctx.sampleRate), ctx.sampleRate);
    for (let side = 0; side < 2; side++) {
      const channel = impulse.getChannelData(side);
      let smooth = 0;
      for (let i = 0; i < channel.length; i++) {
        const t = i / ctx.sampleRate;
        smooth += 0.22 * ((Math.random() * 2 - 1) - smooth);
        channel[i] = smooth * 0.018 * Math.min(1, t / 0.09) * Math.exp(-1.15 * t);
      }
    }
    reverb.buffer = impulse;
    this.reverbSend = ctx.createGain();
    this.reverbSend.gain.value = 1;
    this.reverbSend.connect(reverb).connect(this.out);

    // Pads: lowpass, then a slow stereo chorus (two modulated delays)
    this.padIn = ctx.createGain();
    this.padFilter = ctx.createBiquadFilter();
    this.padFilter.type = 'lowpass';
    this.padFilter.Q.value = 0.4;
    this.padFilter.frequency.value = 1800;
    this.padIn.connect(this.padFilter);
    const chorus = this.chorus();
    this.padFilter.connect(chorus.input);
    chorus.output.connect(this.out);
    const padVerb = ctx.createGain();
    padVerb.gain.value = 0.55;
    chorus.output.connect(padVerb).connect(this.reverbSend);

    // Lead: dotted-eighth echo with a darkening feedback, then plenty of reverb
    this.leadIn = ctx.createGain();
    const echo = ctx.createDelay(1.5);
    echo.delayTime.value = BEAT * 0.75;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.34;
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = 2400;
    const echoLevel = ctx.createGain();
    echoLevel.gain.value = 0.42;
    this.leadIn.connect(this.out);
    this.leadIn.connect(echo);
    echo.connect(tone).connect(feedback).connect(echo);
    tone.connect(echoLevel).connect(this.out);
    const leadVerb = ctx.createGain();
    leadVerb.gain.value = 0.85;
    this.leadIn.connect(leadVerb).connect(this.reverbSend);
    echoLevel.connect(leadVerb);
  }

  /** Fades the score in or out; when it comes back it starts again from the intro. */
  public setActive(active: boolean, immediate = false): void {
    const now = this.ctx.currentTime;
    this.out.gain.cancelScheduledValues(now);
    this.out.gain.setTargetAtTime(active ? 1 : 0, now, immediate ? 0.01 : 0.4);
    if (active) {
      this.bar = 0;
      this.nextBar = -1;
    }
  }

  public setMood(mood: number): void {
    this.mood = Math.min(1, Math.max(0, mood));
    const dark = this.mood ** 2;
    this.padFilter.frequency.setTargetAtTime(2100 - 1250 * dark, this.ctx.currentTime, 1.5);
  }

  /** Schedules every bar that starts within the lookahead. Call often (every ~100 ms). */
  public schedule(now: number): void {
    // Start fresh, or catch up after a pause without a burst of old notes
    if (this.nextBar < 0 || this.nextBar < now - 0.05) this.nextBar = now + 0.15;
    while (this.nextBar < now + LOOKAHEAD) {
      this.playBar(this.nextBar, this.bar);
      this.bar++;
      this.nextBar += BAR;
    }
  }

  private playBar(at: number, index: number): void {
    const section = CYCLE[Math.floor(index / 8) % CYCLE.length];
    const inSection = index % 8;
    const progression = section === 'hookB' ? PROGRESSION_B : PROGRESSION_A;
    const chord = progression[inSection];
    const dark = this.mood ** 2;
    const quiet = section === 'breath';

    // Pads and bass, a little longer than the bar so the chords flow into each other
    chord.pad.forEach((note, i) => this.pad(at, note, BAR + 0.4, (quiet ? 0.008 : 0.011) * (i === 0 ? 1.15 : 1), i));
    this.bass(at, chord.bass, BAR, quiet ? 0.04 : 0.06);

    // Piano: broken chords, sparse in the intro and the breath
    const pattern = section === 'intro' || quiet ? PIANO_SPARSE : PIANO;
    if (!(quiet && inSection % 2 === 1)) {
      for (const [beat, voice] of pattern) {
        this.piano(at + beat * BEAT, chord.pad[voice] + 12, (quiet ? 0.018 : 0.026) * (1 - 0.3 * dark));
      }
    }

    // The bell carries the hook
    const line = section === 'hookA' || section === 'hookA2' ? HOOK_A : section === 'hookB' ? HOOK_B : null;
    if (line) {
      const shift = section === 'hookA2' && dark > 0.5 ? -12 : 0;
      for (const [beat, note, length] of line) {
        if (beat < inSection * 4 || beat >= inSection * 4 + 4) continue;
        const when = at + (beat - inSection * 4) * BEAT;
        this.bell(when, note + shift, length * BEAT, 0.05 * (1 - 0.4 * dark));
      }
      // A soft harmony a third below on the second half of the repeated hook
      if (section === 'hookA2') {
        for (const [beat, note, length] of line) {
          if (beat < 16 || beat < inSection * 4 || beat >= inSection * 4 + 4) continue;
          const when = at + (beat - inSection * 4) * BEAT;
          this.piano(when, note - 4 + shift, 0.016 * (1 - 0.3 * dark), length * BEAT);
        }
      }
    }
  }

  private pad(at: number, note: number, length: number, level: number, i: number): void {
    const ctx = this.ctx;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.linearRampToValueAtTime(level, at + 1.1);
    gain.gain.setValueAtTime(level, at + length - 0.2);
    gain.gain.setTargetAtTime(0.0001, at + length - 0.2, 0.75);
    const pan = ctx.createStereoPanner();
    pan.pan.value = [-0.35, 0.3, -0.15, 0.4][i % 4];
    gain.connect(pan).connect(this.padIn);
    const end = at + length + 4;
    for (const cents of [-7, 6]) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = hz(note);
      osc.detune.value = cents + (Math.random() - 0.5) * 3;
      osc.connect(gain);
      osc.start(at);
      osc.stop(end);
    }
    window.setTimeout(() => { gain.disconnect(); pan.disconnect(); }, (end - ctx.currentTime + 0.5) * 1000);
  }

  private bass(at: number, note: number, length: number, level: number): void {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = hz(note);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.linearRampToValueAtTime(level, at + 0.35);
    gain.gain.setTargetAtTime(0.0001, at + length - 0.3, 0.5);
    osc.connect(gain).connect(this.out);
    osc.start(at);
    osc.stop(at + length + 3);
    osc.onended = () => gain.disconnect();
  }

  /** Vintage electric piano: FM with a short bright attack that softens. */
  private piano(at: number, note: number, level: number, length = 2.6): void {
    const ctx = this.ctx;
    const f = hz(note);
    const carrier = ctx.createOscillator();
    carrier.frequency.value = f;
    const mod = ctx.createOscillator();
    mod.frequency.value = f;
    const index = ctx.createGain();
    index.gain.setValueAtTime(f * 1.8, at);
    index.gain.setTargetAtTime(f * 0.25, at, 0.18);
    mod.connect(index).connect(carrier.frequency);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.linearRampToValueAtTime(level, at + 0.006);
    gain.gain.setTargetAtTime(level * 0.45, at + 0.006, 0.35);
    gain.gain.setTargetAtTime(0.0001, at + Math.max(0.5, length), 0.6);
    // Gentle tremolo
    const trem = ctx.createOscillator();
    trem.frequency.value = 4.2;
    const tremDepth = ctx.createGain();
    tremDepth.gain.value = level * 0.12;
    trem.connect(tremDepth).connect(gain.gain);
    const send = ctx.createGain();
    send.gain.value = 0.5;
    carrier.connect(gain);
    gain.connect(this.out);
    gain.connect(send).connect(this.reverbSend);
    const end = at + Math.max(0.5, length) + 3.5;
    for (const o of [carrier, mod, trem]) { o.start(at); o.stop(end); }
    carrier.onended = () => { gain.disconnect(); send.disconnect(); index.disconnect(); tremDepth.disconnect(); };
  }

  /** Bell lead: an inharmonic FM strike that rings out, and a quiet octave above. */
  private bell(at: number, note: number, length: number, level: number): void {
    const ctx = this.ctx;
    const f = hz(note);
    const carrier = ctx.createOscillator();
    carrier.frequency.value = f;
    const mod = ctx.createOscillator();
    mod.frequency.value = f * 3.5;
    const index = ctx.createGain();
    index.gain.setValueAtTime(f * 2.2, at);
    index.gain.setTargetAtTime(f * 0.15, at, 0.45);
    mod.connect(index).connect(carrier.frequency);
    const octave = ctx.createOscillator();
    octave.frequency.value = f * 2;
    const octaveGain = ctx.createGain();
    octaveGain.gain.value = 0.18;
    octave.connect(octaveGain);
    // Slow vibrato that only arrives on held notes
    const vib = ctx.createOscillator();
    vib.frequency.value = 5;
    const vibDepth = ctx.createGain();
    vibDepth.gain.setValueAtTime(0, at);
    vibDepth.gain.linearRampToValueAtTime(f * 0.004, at + 0.9);
    vib.connect(vibDepth).connect(carrier.frequency);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.linearRampToValueAtTime(level, at + 0.004);
    gain.gain.setTargetAtTime(level * 0.55, at + 0.004, 0.5);
    gain.gain.setTargetAtTime(0.0001, at + Math.max(0.3, length), 0.9);
    carrier.connect(gain);
    octaveGain.connect(gain);
    gain.connect(this.leadIn);
    const end = at + length + 5;
    for (const o of [carrier, mod, octave, vib]) { o.start(at); o.stop(end); }
    carrier.onended = () => { gain.disconnect(); index.disconnect(); octaveGain.disconnect(); vibDepth.disconnect(); };
  }

  /** Juno-like stereo chorus: the dry pad plus two slowly modulated delays, panned apart. */
  private chorus(): { input: GainNode; output: GainNode } {
    const ctx = this.ctx;
    const input = ctx.createGain();
    const output = ctx.createGain();
    input.connect(output);
    [[-0.7, 0.012, 0.51], [0.7, 0.015, 0.83]].forEach(([side, base, rate], i) => {
      const delay = ctx.createDelay(0.05);
      delay.delayTime.value = base;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = rate;
      const depth = ctx.createGain();
      depth.gain.value = i ? -0.0025 : 0.0025;
      lfo.connect(depth).connect(delay.delayTime);
      lfo.start();
      const pan = ctx.createStereoPanner();
      pan.pan.value = side;
      const level = ctx.createGain();
      level.gain.value = 0.7;
      input.connect(delay).connect(level).connect(pan).connect(output);
    });
    return { input, output };
  }
}
