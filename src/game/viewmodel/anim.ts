// Pure animation maths for the first-person weapon. No three.js and no DOM, so it is unit-tested.
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** Spring that is kicked by every shot and settles back to rest; repeated shots build up (capped). */
export class RecoilSpring {
  x = 0;
  v = 0;
  constructor(
    private stiffness = 260,
    private damping = 22,
    private impulse = 14,
    private max = 1.6,
  ) {}

  kick(strength = 1) {
    this.v += this.impulse * strength;
  }

  step(dt: number) {
    // sub-step so a long frame can't make the spring explode
    const n = Math.max(1, Math.ceil(dt / 0.008));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      this.v += (-this.stiffness * this.x - this.damping * this.v) * h;
      this.x += this.v * h;
    }
    this.x = clamp(this.x, -0.2, this.max);
  }

  /** Weapon pose for the current kick. Units are metres / radians in camera space. */
  get pose() {
    return { back: this.x * 0.05, rise: this.x * 0.012, pitch: this.x * 0.09 };
  }
}

/** Smoothly lags behind camera turns (degrees in, metres/radians out) and returns to centre. */
export class Sway {
  x = 0;
  y = 0;
  constructor(
    private gain = 0.0035,
    private limit = 0.045,
    private rate = 10,
  ) {}

  step(dYawDeg: number, dPitchDeg: number, dt: number) {
    const tx = clamp(-dYawDeg * this.gain * 20, -this.limit, this.limit);
    const ty = clamp(dPitchDeg * this.gain * 20, -this.limit, this.limit);
    const k = 1 - Math.exp(-this.rate * dt);
    this.x += (tx - this.x) * k;
    this.y += (ty - this.y) * k;
  }
}

/** Idle breathing plus a walking bob that scales with speed (0..1). */
export function bobOffset(t: number, speed: number) {
  const s = clamp(speed, 0, 1);
  const breathe = Math.sin(t * 1.6) * 0.0016;
  return {
    x: Math.sin(t * 8) * 0.006 * s,
    y: breathe + Math.abs(Math.sin(t * 8)) * 0.008 * s,
  };
}

export const INSPECT_SECONDS = 2.4;

export interface Pose {
  x: number;
  y: number;
  z: number;
  rx: number;
  ry: number;
  rz: number;
}

const ease = (u: number) => u * u * (3 - 2 * u);

/** Skin showcase: lift the weapon, roll it a full turn, tilt it toward the camera, bring it back. */
export function inspectPose(t: number): Pose | null {
  if (t < 0 || t >= INSPECT_SECONDS) return null;
  const u = t / INSPECT_SECONDS;
  const lift = u < 0.18 ? ease(u / 0.18) : u > 0.85 ? 1 - ease((u - 0.85) / 0.15) : 1;
  const roll =
    u > 0.18 && u < 0.7 ? ease((u - 0.18) / 0.52) * Math.PI * 2 : u >= 0.7 ? Math.PI * 2 : 0;
  const tilt = u > 0.7 && u < 0.85 ? Math.sin(((u - 0.7) / 0.15) * Math.PI) : 0;
  return {
    x: -0.08 * lift,
    y: 0.07 * lift,
    z: 0.06 * lift,
    rx: -0.25 * lift - 0.5 * tilt,
    ry: 0.5 * lift,
    rz: roll,
  };
}
