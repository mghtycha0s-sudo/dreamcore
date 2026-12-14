import { Color, MathUtils } from 'three';

// Linear RGB. Each stop pairs a shadow, a pearl reflection and a light source.
// The final transition runs from night back to morning.
const palette = [
  [new Color(0.52, 0.39, 1.0), new Color(0.20, 1.0, 0.76), new Color(1.0, 0.56, 0.32)],
  [new Color(0.12, 0.54, 1.0), new Color(0.08, 1.0, 0.84), new Color(1.0, 0.30, 0.28)],
  [new Color(0.52, 0.12, 1.0), new Color(1.0, 0.12, 0.56), new Color(1.0, 0.58, 0.10)],
  [new Color(0.36, 0.07, 1.0), new Color(0.06, 0.64, 1.0), new Color(1.0, 0.12, 0.52)],
  [new Color(0.13, 0.10, 0.90), new Color(0.02, 0.95, 1.0), new Color(0.72, 0.75, 1.0)]
];

/** Only this snapshot crosses into Vue. A null snapshot hides the panel. */
export interface PrismaState {
  strength: number;
  colour: boolean;
  breathing: boolean;
  patterns: boolean;
  reducedMotion: boolean;
}

export type PrismaAction = 'toggle' | 'colour' | 'breathing' | 'patterns' | 'increase' | 'decrease';

const shortcuts = new Map<string, PrismaAction>([
  ['p', 'toggle'], ['f', 'colour'], ['b', 'breathing'], ['k', 'patterns'],
  ['+', 'increase'], ['=', 'increase'], ['-', 'decrease']
]);

/** One session-local mix shared by the final grade and the light halos. */
export class Prisma {
  readonly uniforms = {
    uPrisma: { value: 0 },
    uPrismaPhase: { value: 0 },
    uPrismaBreath: { value: 0 },
    uPrismaPattern: { value: 0 },
    uPrismaShade: { value: new Color() },
    uPrismaPearl: { value: new Color() },
    uPrismaLight: { value: new Color() }
  };
  private readonly reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  private active = false;
  private colour = true;
  private breathing = true;
  private patterns = true;
  private strength = 80;
  private envelope = 0;
  private colourMix = 1;
  private breathMix = 0;
  private patternMix = 0;

  constructor(private readonly onChange?: (state: PrismaState | null) => void) {
    this.reduceMotion.addEventListener('change', this.publish);
  }

  dispose(): void {
    this.reduceMotion.removeEventListener('change', this.publish);
  }

  private publish = (): void => {
    this.onChange?.(this.active ? {
      strength: this.strength,
      colour: this.colour,
      breathing: this.breathing && !this.reduceMotion.matches,
      patterns: this.patterns,
      reducedMotion: this.reduceMotion.matches
    } : null);
  };

  setMood(position: number): void {
    const index = Math.floor(position);
    const from = palette[index % palette.length];
    const to = palette[(index + 1) % palette.length];
    const f = position - index;
    this.uniforms.uPrismaShade.value.lerpColors(from[0], to[0], f);
    this.uniforms.uPrismaPearl.value.lerpColors(from[1], to[1], f);
    this.uniforms.uPrismaLight.value.lerpColors(from[2], to[2], f);
  }

  handleKey(event: KeyboardEvent): boolean {
    const action = shortcuts.get(event.key.toLowerCase());
    if (!action || (!this.active && action !== 'toggle')) return false;
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return false;
    if (event.target instanceof HTMLElement && (event.target.isContentEditable ||
      event.target.closest('dialog, textarea, select, input:not([type="range"])'))) return false;
    event.preventDefault();
    if (!event.repeat) this.control(action);
    return true;
  }

  control(action: PrismaAction): void {
    if (action === 'toggle') {
      this.active = !this.active;
      this.envelope = 0;
      this.uniforms.uPrisma.value = 0;
      this.uniforms.uPrismaPhase.value = 0;
      this.uniforms.uPrismaBreath.value = 0;
      this.uniforms.uPrismaPattern.value = 0;
      this.colourMix = Number(this.colour);
      this.breathMix = 0;
      this.patternMix = 0;
    } else if (!this.active) {
      return;
    } else if (action === 'colour') {
      this.colour = !this.colour;
    } else if (action === 'patterns') {
      this.patterns = !this.patterns;
    } else if (action === 'breathing') {
      if (this.reduceMotion.matches) return;
      this.breathing = !this.breathing;
    } else {
      const step = action === 'increase' ? 10 : -10;
      this.strength = MathUtils.clamp(this.strength + step, 10, 100);
    }
    this.publish();
  }

  update(dt: number): void {
    if (!this.active) return;
    this.envelope = Math.min(1, this.envelope + dt / 1.5);
    const strength = MathUtils.smoothstep(this.envelope, 0, 1) * this.strength / 100;
    // The grade and bloom share uPrisma. The two material effects keep their own mix.
    this.colourMix = MathUtils.clamp(this.colourMix + (this.colour ? dt : -dt) / 0.45, 0, 1);
    this.uniforms.uPrisma.value = strength * MathUtils.smoothstep(this.colourMix, 0, 1);
    if (this.reduceMotion.matches) {
      this.breathMix = 0;
    } else {
      this.uniforms.uPrismaPhase.value += dt * 0.26;
      this.breathMix = MathUtils.clamp(this.breathMix + (this.breathing ? dt : -dt) / 0.75, 0, 1);
    }
    this.uniforms.uPrismaBreath.value = strength * MathUtils.smoothstep(this.breathMix, 0, 1);
    // The rosettes remain visible and still when motion is reduced.
    this.patternMix = MathUtils.clamp(this.patternMix + (this.patterns ? dt : -dt) / 0.65, 0, 1);
    this.uniforms.uPrismaPattern.value = strength * MathUtils.smoothstep(this.patternMix, 0, 1);
  }
}
