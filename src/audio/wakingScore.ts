// Somewhere Before Waking · 72 bars at 75 BPM. The last chord rings into a
// copy of the intro. Both sides match from 3.8 to 6 s, clear of MP3 padding.
const STILL = new URL('./waking-still.mp3', import.meta.url).href;
const RHYTHM = new URL('./waking-rhythm.mp3', import.meta.url).href;
const CYCLE = 72 * 4 * 60 / 75;
const LOOP_START = 4.8;
const LOOP_END = LOOP_START + CYCLE;
const LEVEL = 0.38;

export type WakingMode = 'still' | 'beat' | 'auto';

// The rhythmic export is twice the difference between the two masters,
// including the softer bass under each kick. Keep the shared pad at unity.
function rhythmLevel(mode: WakingMode, mood: number): number {
  if (mode === 'still') return 0;
  if (mode === 'beat') return 0.5;
  // Fade from day (0.25) to gold (0.5) and back to still by dusk (0.75).
  const x = Math.max(0, 1 - 4 * Math.abs(mood - 0.5));
  return 0.5 * x * x * (3 - 2 * x);
}

export class WakingScore {
  private readonly controller = new AbortController();
  private readonly output: GainNode;
  private readonly rhythm: GainNode;
  private readonly sources: AudioBufferSourceNode[] = [];
  private startTime = 0;
  private loadingRhythm = false;
  private mode: WakingMode = 'still';

  constructor(
    private readonly ctx: AudioContext,
    destination: AudioNode,
    private readonly onError: (layer: 'still' | 'beat') => void
  ) {
    this.output = ctx.createGain();
    this.output.gain.value = 0;
    this.output.connect(destination);
    this.rhythm = ctx.createGain();
    this.rhythm.gain.value = 0;
    this.rhythm.connect(this.output);
    void this.load('still');
  }

  public setVolume(volume: number): void {
    this.output.gain.setTargetAtTime(LEVEL * volume, this.ctx.currentTime, 0.035);
  }

  public setMix(mode: WakingMode, mood: number): void {
    this.mode = mode;
    this.rhythm.gain.setTargetAtTime(rhythmLevel(mode, mood), this.ctx.currentTime, mode === 'auto' ? 1.5 : 0.32);
    this.ensureRhythm();
  }

  private ensureRhythm(): void {
    if (this.mode !== 'still' && this.sources.length === 1 && !this.loadingRhythm) {
      this.loadingRhythm = true;
      void this.load('beat');
    }
  }

  private async load(layer: 'still' | 'beat'): Promise<void> {
    const { signal } = this.controller;
    try {
      const response = await fetch(layer === 'still' ? STILL : RHYTHM, { signal });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      // Decode at the native rate even on 48/96 kHz devices to bound memory.
      const decoder = new OfflineAudioContext(2, 1, 32000);
      const buffer = await decoder.decodeAudioData(await response.arrayBuffer());
      if (signal.aborted) return;
      if (buffer.duration < LOOP_END) throw new Error('Incomplete soundtrack');
      const source = this.ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      source.loopStart = LOOP_START;
      source.loopEnd = LOOP_END;
      const when = this.ctx.currentTime + 0.05;
      if (layer === 'still') {
        this.startTime = when;
        source.connect(this.output);
        source.start(when);
      } else {
        // Join the same transport even when the beat is first requested many loops later.
        const elapsed = when - this.startTime;
        const offset = elapsed < LOOP_END ? elapsed : LOOP_START + (elapsed - LOOP_START) % CYCLE;
        const fade = this.ctx.createGain();
        fade.gain.setValueAtTime(0, when).linearRampToValueAtTime(1, when + 0.65);
        source.connect(fade).connect(this.rhythm);
        source.start(when, offset);
      }
      this.sources.push(source);
      this.ensureRhythm();
    } catch (error) {
      if (signal.aborted) return;
      console.warn('Somewhere Before Waking', layer, error);
      this.loadingRhythm = false;
      if (layer === 'still' || this.mode !== 'still') this.onError(layer);
    }
  }

  public dispose(): void {
    this.controller.abort();
    const now = this.ctx.currentTime;
    this.output.gain.setTargetAtTime(0, now, 0.25);
    for (const source of this.sources) source.stop(now + 1.8);
    this.sources.length = 0;
  }
}
