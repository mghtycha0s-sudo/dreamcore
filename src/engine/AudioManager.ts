// 100% Procedural Web Audio API Sound & Ambient Oud/Harp Synthesizer (zero external assets)

// Hijaz / Ancient Egyptian pentatonic-inflected frequencies (D4, F4, G4, A4, C5, D5, F5, A5)
const NILE_SCALE = [293.66, 349.23, 392.0, 440.0, 523.25, 587.33, 698.46, 880.0];

export class AudioManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private ambientTimer: number | null = null;

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(mute: boolean): void {
    this.muted = mute;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(mute ? 0.0 : 0.65, this.ctx.currentTime, 0.06);
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    if (!this.muted) {
      this.ensureContext();
      this.playPluckNote(587.33, 0.09);
    }
    return this.muted;
  }

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.65;
      this.masterGain.connect(this.ctx.destination);
      this.noiseBuffer = this.createNoiseBuffer(this.ctx);
      this.startAmbientLoop();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = ctx.sampleRate * 1.2;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private startAmbientLoop(): void {
    if (this.ambientTimer !== null) return;
    const scheduleNext = () => {
      const delayMs = 3400 + Math.random() * 4200;
      this.ambientTimer = window.setTimeout(() => {
        if (!this.muted && this.ctx && this.ctx.state === 'running') {
          const f1 = NILE_SCALE[Math.floor(Math.random() * NILE_SCALE.length)];
          this.playPluckNote(f1, 0.055);
          if (Math.random() > 0.48) {
            const f2 = NILE_SCALE[Math.floor(Math.random() * NILE_SCALE.length)];
            window.setTimeout(() => {
              if (!this.muted) this.playPluckNote(f2, 0.042);
            }, 260 + Math.random() * 220);
          }
        }
        scheduleNext();
      }, delayMs);
    };
    scheduleNext();
  }

  /**
   * Warm plucked harp / oud string note with gentle resonant decay
   */
  public playPluckNote(freq: number, volume = 0.08): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    const now = ctx.currentTime;
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(freq, now);

    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(freq * 2.0, now);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(freq * 4.2, now);
    filter.frequency.exponentialRampToValueAtTime(freq * 1.3, now + 1.4);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.014);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 2.1);

    const osc2Gain = ctx.createGain();
    osc2Gain.gain.value = 0.28;

    osc1.connect(filter);
    osc2.connect(osc2Gain);
    osc2Gain.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + 2.15);
    osc2.stop(now + 2.15);
  }

  /**
   * Warm tactile clay/sandstone "Plopp" + subtle pentatonic overtone when placing a building
   */
  public playBuild(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;

    // 1. Warm tactile pop (pitch-envelope sine)
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(145, now);
    osc.frequency.exponentialRampToValueAtTime(295, now + 0.055);
    osc.frequency.exponentialRampToValueAtTime(175, now + 0.14);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.22, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.17);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.18);

    // 2. Soft sand brush
    this.playFilteredNoise(1100, 3.0, 0.07, 0.09);

    // 3. Gentle pentatonic harp resonance
    const note = NILE_SCALE[Math.floor(Math.random() * 5)];
    this.playPluckNote(note, 0.065);
  }

  /**
   * Monumental golden triad chime when upgrading a Pyramid
   */
  public playUpgrade(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    this.playBuild();
    const chord = [293.66, 440.0, 587.33, 880.0];
    chord.forEach((f, idx) => {
      window.setTimeout(() => {
        this.playPluckNote(f, 0.085);
      }, idx * 85);
    });
  }

  /**
   * Gentle water splash & bubble ripple when digging an irrigation canal
   */
  public playCanal(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;

    // Filtered water splash swoosh
    this.playFilteredNoise(680, 2.2, 0.14, 0.24);

    // Dual water droplet bubbles
    const freqs = [340 + Math.random() * 90, 520 + Math.random() * 140];
    freqs.forEach((baseF, idx) => {
      const t0 = now + idx * 0.055;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(baseF * 0.72, t0);
      osc.frequency.exponentialRampToValueAtTime(baseF * 1.48, t0 + 0.09);

      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(0.12, t0 + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.13);

      osc.connect(g);
      g.connect(this.masterGain!);
      osc.start(t0);
      osc.stop(t0 + 0.14);
    });
  }

  /**
   * Soft dry sand pour & low thud when demolishing or filling a canal
   */
  public playDemolish(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;

    this.playFilteredNoise(540, 1.4, 0.13, 0.22);

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(130, now);
    osc.frequency.exponentialRampToValueAtTime(62, now + 0.16);

    g.gain.setValueAtTime(0.16, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.19);
  }

  public playRotate(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(620, now + 0.045);

    g.gain.setValueAtTime(0.08, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.055);

    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  public playInvalid(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(155, now);
    osc.frequency.linearRampToValueAtTime(118, now + 0.09);

    g.gain.setValueAtTime(0.09, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);

    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  private playFilteredNoise(
    centerFreq: number,
    q: number,
    peakGain: number,
    duration: number
  ): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(centerFreq, now);
    filter.frequency.exponentialRampToValueAtTime(centerFreq * 0.55, now + duration);
    filter.Q.value = q;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(peakGain, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0008, now + duration);

    src.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);

    const offset = Math.random() * 0.4;
    src.start(now, offset, duration + 0.02);
  }

  public dispose(): void {
    if (this.ambientTimer !== null) {
      clearTimeout(this.ambientTimer);
      this.ambientTimer = null;
    }
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
