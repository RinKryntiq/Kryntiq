// Pure training-mechanics helpers (no DOM, no engine): burst recoil, bot movement,
// hold-drift measurement and movement calibration. Everything here is a deliberate
// training approximation — not Valorant's real recoil tables or movement code.
import type { TapWeapon } from "./combat";
import { median } from "@/lib/store";

type Rng = () => number;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const between = (rng: Rng, [a, b]: readonly [number, number]) => a + (b - a) * rng();

// ---------------------------------------------------------------- burst & recoil

export interface RecoilProfile {
  /** View climb (deg, +up) applied after bullet i; the last value repeats. */
  pitch: readonly number[];
  /** Deterministic sideways drift (deg, +right) applied after bullet i. */
  yaw: readonly number[];
  /** First bullet index (0-based) that receives random bloom. */
  bloomStart: number;
  bloomStep: number;
  bloomMax: number;
}

export const RECOIL: Record<TapWeapon, RecoilProfile> = {
  vandal: {
    pitch: [0.55, 0.7, 0.8, 0.85],
    yaw: [0.1, -0.15, 0.2, -0.2],
    bloomStart: 2,
    bloomStep: 0.35,
    bloomMax: 2.5,
  },
  phantom: {
    pitch: [0.35, 0.45, 0.5, 0.55],
    yaw: [0.05, -0.1, 0.12, -0.12],
    bloomStart: 2,
    bloomStep: 0.25,
    bloomMax: 2,
  },
};

const at = (arr: readonly number[], i: number) =>
  arr[Math.min(Math.max(0, i), arr.length - 1)] ?? 0;

/** View kick caused by firing bullet `index` (0-based) of a burst. */
export function recoilKick(weapon: TapWeapon, index: number): { pitch: number; yaw: number } {
  const p = RECOIL[weapon];
  return { pitch: at(p.pitch, index), yaw: at(p.yaw, index) };
}

/** Random bloom radius (deg) applied to bullet `index`; the first bullets are laser accurate. */
export function burstSpread(weapon: TapWeapon, index: number): number {
  const p = RECOIL[weapon];
  if (index < p.bloomStart) return 0;
  return Math.min(p.bloomMax, p.bloomStep * (index - p.bloomStart + 1));
}

export const BURST_BUCKETS = 3; // bullet 1, bullet 2, bullet 3+
/** Max bullets in a "clean" burst; longer ones count as spraying. */
export const BURST_LIMIT = 3;

export interface BurstSummary {
  hit1: number | null;
  hit2: number | null;
  hit3: number | null;
  falloff: number | null;
  sprays: number;
  fullHits: number;
  bursts: number;
}

/** Groups shots into bursts: a shot inside the reset window continues the current burst. */
export class BurstTracker {
  private last = -Infinity;
  private index = -1;
  private current: boolean[] = [];
  private lengths: number[] = [];
  private full = 0;
  readonly shots = new Array<number>(BURST_BUCKETS).fill(0);
  readonly hits = new Array<number>(BURST_BUCKETS).fill(0);

  /** Registers a shot at `now` (seconds) and returns its 0-based index within the burst. */
  shot(now: number, resetMs: number): number {
    if (now - this.last > resetMs / 1000) {
      this.close();
      this.index = 0;
    } else this.index++;
    this.last = now;
    this.shots[Math.min(this.index, BURST_BUCKETS - 1)]!++;
    this.current.push(false);
    return this.index;
  }

  /** Marks the most recent shot as a hit. */
  hit() {
    if (!this.current.length) return;
    this.current[this.current.length - 1] = true;
    this.hits[Math.min(this.index, BURST_BUCKETS - 1)]!++;
  }

  get currentIndex() {
    return this.index;
  }

  private close() {
    if (!this.current.length) return;
    this.lengths.push(this.current.length);
    if (this.current.length >= 2 && this.current.every(Boolean)) this.full++;
    this.current = [];
  }

  summary(): BurstSummary {
    this.close();
    const rate = (i: number) => (this.shots[i]! > 0 ? this.hits[i]! / this.shots[i]! : null);
    const [h1, h2, h3] = [rate(0), rate(1), rate(2)];
    const later = [h2, h3].filter((v): v is number => v !== null);
    const falloff =
      h1 !== null && later.length ? h1 - later.reduce((a, b) => a + b, 0) / later.length : null;
    return {
      hit1: h1,
      hit2: h2,
      hit3: h3,
      falloff,
      sprays: this.lengths.filter((n) => n > BURST_LIMIT).length,
      fullHits: this.full,
      bursts: this.lengths.length,
    };
  }
}

// ---------------------------------------------------------------- strafing bot

export interface StrafeCfg {
  maxSpeed: number; // m/s
  accel: number; // m/s²
  brake: number; // m/s² while counter-strafing
  range: number; // max lateral distance from centre (m)
  runTime: readonly [number, number]; // s of running before braking
  stopHold: readonly [number, number]; // s standing still after the stop
  stopFraction: number; // fraction of maxSpeed under which the bot counts as stopped
}

export const DEFAULT_STRAFE: StrafeCfg = {
  maxSpeed: 5.4,
  accel: 40,
  brake: 80,
  range: 3.5,
  runTime: [0.45, 1.1],
  stopHold: [0.25, 0.5],
  stopFraction: 0.25,
};

type StrafePhase = "run" | "brake" | "hold";

/** ADAD strafing with counter-strafe stops: run, brake hard, stand still, then go again. */
export class StrafeBot {
  x = 0;
  v = 0;
  dir: 1 | -1;
  phase: StrafePhase = "run";
  private timer: number;
  private stopStart: number | null = null;

  constructor(
    readonly cfg: StrafeCfg,
    private rng: Rng,
    startDir: 1 | -1 = rng() < 0.5 ? 1 : -1,
  ) {
    this.dir = startDir;
    this.timer = between(rng, cfg.runTime);
  }

  get speed() {
    return Math.abs(this.v);
  }
  get stopped() {
    return this.speed < this.cfg.stopFraction * this.cfg.maxSpeed;
  }
  /** Milliseconds since the bot became (shootably) stopped, or null while it is moving. */
  msSinceStop(now: number): number | null {
    return this.stopped && this.stopStart !== null
      ? Math.max(0, (now - this.stopStart) * 1000)
      : null;
  }

  update(dt: number, now: number) {
    const c = this.cfg;
    if (this.phase === "run") {
      this.v = clamp(this.v + this.dir * c.accel * dt, -c.maxSpeed, c.maxSpeed);
      this.timer -= dt;
      const heading = Math.sign(this.v) || this.dir;
      const edge = Math.abs(this.x) >= c.range && Math.sign(this.x) === heading;
      if (this.timer <= 0 || edge) this.phase = "brake";
    } else if (this.phase === "brake") {
      const dv = c.brake * dt;
      this.v = Math.abs(this.v) <= dv ? 0 : this.v - Math.sign(this.v) * dv;
      if (this.v === 0) {
        this.phase = "hold";
        this.timer = between(this.rng, c.stopHold);
      }
    } else {
      this.timer -= dt;
      if (this.timer <= 0) {
        // mostly reverse (ADAD), sometimes keep going; never walk out of range
        let next: 1 | -1 = this.rng() < 0.7 ? (this.dir === 1 ? -1 : 1) : this.dir;
        if (this.x >= c.range) next = -1;
        else if (this.x <= -c.range) next = 1;
        this.dir = next;
        this.phase = "run";
        this.timer = between(this.rng, c.runTime);
      }
    }
    this.x = clamp(this.x + this.v * dt, -c.range - 0.3, c.range + 0.3);
    if (this.stopped) {
      if (this.stopStart === null) this.stopStart = now;
    } else this.stopStart = null;
  }
}

// ---------------------------------------------------------------- peeking bot

export type PeekKind = "shoulder" | "jiggle";
export interface PeekSegment {
  open: boolean;
  dur: number;
}

/** The final open segment is the committed peek; earlier open segments are quick baits. */
export function peekPattern(kind: PeekKind, rng: Rng, interval = 1): PeekSegment[] {
  const wait = between(rng, [0.5, 1.0]) * interval;
  const commit = between(rng, [0.9, 1.4]) * interval;
  if (kind === "shoulder") {
    return [
      { open: false, dur: wait },
      { open: true, dur: 0.2 },
      { open: false, dur: between(rng, [0.35, 0.6]) },
      { open: true, dur: commit },
    ];
  }
  return [
    { open: false, dur: wait },
    { open: true, dur: 0.14 },
    { open: false, dur: 0.14 },
    { open: true, dur: 0.14 },
    { open: false, dur: 0.14 },
    { open: true, dur: commit },
  ];
}

/**
 * Exposure is a normalised 0..1 position that slides at a finite speed, so quick peeks are short.
 * The drill maps it to a lateral offset where 0.55 is roughly the wall edge, i.e. shootable.
 */
export class PeekBot {
  p = 0;
  private idx = 0;
  private timer: number;
  done = false;

  constructor(
    readonly segments: PeekSegment[],
    readonly speed = 8,
    readonly exposeAt = 0.55,
  ) {
    this.timer = segments[0]?.dur ?? 0;
    if (!segments.length) this.done = true;
  }

  get exposed() {
    return this.p >= this.exposeAt;
  }
  /** True during the last (committed) open segment. */
  get committed() {
    return this.idx === this.segments.length - 1 && !this.done;
  }

  update(dt: number) {
    if (this.done) return;
    const seg = this.segments[this.idx]!;
    const target = seg.open ? 1 : 0;
    this.p = clamp(
      this.p + Math.sign(target - this.p) * Math.min(Math.abs(target - this.p), this.speed * dt),
      0,
      1,
    );
    this.timer -= dt;
    if (this.timer <= 0) {
      if (this.idx >= this.segments.length - 1) {
        this.done = true;
        return;
      }
      this.idx++;
      this.timer = this.segments[this.idx]!.dur;
    }
  }
}

// ---------------------------------------------------------------- hold drift

export interface HoldRecord {
  dur: number;
  err: number;
  biasV: number;
  jitter: number;
}

/**
 * Measures how still the crosshair stays on an angle. Inputs are the angular offset (deg) of the
 * held spot from the crosshair (+h = spot to the right, +v = spot above the crosshair, so a positive
 * vertical bias means the crosshair is held LOW).
 */
export class HoldTracker {
  holds: HoldRecord[] = [];
  private holding = false;
  private candidate = 0;
  private dur = 0;
  private path = 0;
  private errSum = 0;
  private vSum = 0;
  private lastH = 0;
  private lastV = 0;

  constructor(
    private enter = 6,
    private exit = 12,
    private settle = 0.15,
    private minHold = 0.4,
  ) {}

  update(dt: number, h: number, v: number) {
    const d = Math.hypot(h, v);
    if (!this.holding) {
      this.candidate = d < this.enter ? this.candidate + dt : 0;
      if (this.candidate >= this.settle) {
        this.holding = true;
        this.dur = 0;
        this.path = 0;
        this.errSum = 0;
        this.vSum = 0;
        this.lastH = h;
        this.lastV = v;
      }
      return;
    }
    if (d > this.exit) {
      this.finish();
      return;
    }
    this.path += Math.hypot(h - this.lastH, v - this.lastV);
    this.errSum += d * dt;
    this.vSum += v * dt;
    this.dur += dt;
    this.lastH = h;
    this.lastV = v;
  }

  /** Ends the current hold (also call when an enemy appears or the session ends). */
  finish() {
    if (this.holding && this.dur >= this.minHold) {
      this.holds.push({
        dur: this.dur,
        err: this.errSum / this.dur,
        biasV: this.vSum / this.dur,
        jitter: this.path / this.dur,
      });
    }
    this.holding = false;
    this.candidate = 0;
    this.dur = 0;
  }
}

export interface HoldSummary {
  holdCount: number;
  holdJitter: number | null;
  holdErr: number | null;
  holdBiasV: number | null;
}

export function summarizeHolds(holds: HoldRecord[]): HoldSummary {
  return {
    holdCount: holds.length,
    holdJitter: median(holds.map((h) => h.jitter)),
    holdErr: median(holds.map((h) => h.err)),
    holdBiasV: median(holds.map((h) => h.biasV)),
  };
}

// ---------------------------------------------------------------- movement calibration

export const MIN_CALIBRATION_TRIALS = 5;
export const FRACTION_RANGE = [0.08, 0.5] as const;

export interface CalibrationTrial {
  fraction: number;
  ms: number;
}

export interface CalibrationResult {
  trials: number;
  fraction: number | null;
  stopMs: number | null;
}

/** Median speed fraction (and time since braking began) at which the player would trust a shot. */
export function summarizeCalibration(trials: CalibrationTrial[]): CalibrationResult {
  if (trials.length < MIN_CALIBRATION_TRIALS)
    return { trials: trials.length, fraction: null, stopMs: null };
  const f = median(trials.map((t) => t.fraction));
  return {
    trials: trials.length,
    fraction: f === null ? null : clamp(f, FRACTION_RANGE[0], FRACTION_RANGE[1]),
    stopMs: median(trials.map((t) => t.ms)),
  };
}

/**
 * Friction that makes a counter-strafe from full speed to `fraction` take `stopMs`.
 * The engine brakes at accel + friction while the opposite key is held.
 */
export function frictionForStopTime(
  stopMs: number,
  mv: { maxSpeed: number; accel: number },
  fraction: number,
): number {
  const seconds = Math.max(0.03, stopMs / 1000);
  const decel = ((1 - fraction) * mv.maxSpeed) / seconds;
  return clamp(Math.round(decel - mv.accel), 1, 300);
}

/** Counter-strafe time (ms) from full speed to `fraction` for the given movement settings. */
export function counterStrafeMs(
  mv: { maxSpeed: number; accel: number; friction: number },
  fraction: number,
): number {
  return (((1 - fraction) * mv.maxSpeed) / (mv.accel + mv.friction)) * 1000;
}
