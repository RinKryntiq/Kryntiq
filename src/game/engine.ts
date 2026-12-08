import { downsample, shotPoint, MAX_PATHS, MAX_SHOTS, type PathPoint, type ShotPoint } from "./analytics";
import { degPerCount } from "@/lib/sens";
import { median, mean, type Settings, type SessionResult, type Difficulty } from "@/lib/store";
import type { Scenario, ScenarioImpl } from "./scenarios";
import { drawCrosshair } from "@/lib/crosshair";
import { movementAccurate, StopTiming, tapRemainingMs } from "./combat";

export type V3 = [number, number, number];
export const D2R = Math.PI / 180;
export const R2D = 180 / Math.PI;
export const EYE = 1.6;

export interface Target {
  id: number;
  pos: V3;
  r: number; // world radius (sphere or head)
  kind: "sphere" | "humanoid";
  alive: boolean;
  spawnT: number;
  ttl?: number | undefined;
  hp?: number | undefined;
  maxHp?: number | undefined;
  trackable?: boolean | undefined;
  isStatic: boolean;
  label?: string | undefined;
  dim?: boolean;
  hittable?: boolean | undefined; // false = hidden (behind cover, not yet visible)
  meta: any;
  // telemetry
  firstMoveT: number | null;
  moveAccum: number;
  inside: boolean;
  entered: boolean;
  exits: number;
  corrections: number;
  lastMove: [number, number] | null;
  travelDeg: number;
  spawnOffset: [number, number];
  onTarget: boolean;
  trackingFromPlacement?: boolean;
}

export interface Wall {
  p: [V3, V3, V3, V3]; // p0 -> p1 = u edge, p0 -> p3 = v edge (rectangle)
  shade: number; // 0..1 lightness tweak
  guideY?: number;
}
export interface Marker {
  pos: V3;
  label?: string | undefined;
  active?: boolean;
}

export interface Metrics {
  shots: number; hits: number; headshots: number; bodyHits: number; misses: number;
  expired: number; wrongTarget: number; earlyClicks: number;
  acq: number[]; reaction: number[]; switchTimes: number[]; reacq: number[];
  overshoots: number; undershoots: number; corrections: number;
  trackOn: number; trackTotal: number; trackLosses: number;
  vShots: number; vHits: number; hShots: number; hHits: number;
  placement: number[]; placementV: number[]; adjustment: number[];
  movingShots: number; movingHits: number; stillShots: number; stillHits: number;
  rushedShots: number; exposed: number; skipped: number;
  travelCounts: number;
  frameTimes: number[];
}

function newMetrics(): Metrics {
  return {
    shots: 0, hits: 0, headshots: 0, bodyHits: 0, misses: 0, expired: 0, wrongTarget: 0, earlyClicks: 0,
    acq: [], reaction: [], switchTimes: [], reacq: [], overshoots: 0, undershoots: 0, corrections: 0,
    trackOn: 0, trackTotal: 0, trackLosses: 0, vShots: 0, vHits: 0, hShots: 0, hHits: 0,
    placement: [], placementV: [], adjustment: [], movingShots: 0, movingHits: 0, stillShots: 0, stillHits: 0,
    rushedShots: 0, exposed: 0, skipped: 0, travelCounts: 0, frameTimes: [],
  };
}

export type Phase = "ready" | "countdown" | "play" | "paused" | "ended";

export interface EngineOpts {
  settings: Settings;
  scenario: Scenario;
  difficulty: Difficulty;
  diff: { size: number; speed: number; interval: number };
  duration: number;
  seed: number;
  benchmark: boolean;
  onPhase: (p: Phase) => void;
  onHud: (h: { time: number; hits: number; shots: number; acc: number; fps: number; extra: string }) => void;
  onEnd: (r: SessionResult) => void;
  /** Fired for every shot (after the gunshot sound), e.g. to animate the first-person weapon. */
  onShot?: () => void;
}

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
export const vec = { sub, add, scale, dot, len };

export function dirFromAngles(yawDeg: number, pitchDeg: number): V3 {
  const y = yawDeg * D2R, p = pitchDeg * D2R;
  return [Math.sin(y) * Math.cos(p), Math.sin(p), -Math.cos(y) * Math.cos(p)];
}

function mulberry32(a: number) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

import { Sfx } from "./feedback";
import { resolveShotSound } from "./viewmodel/skins";

type Fx = { x: number; y: number; vx: number; vy: number; life: number; max: number };

export class Engine {
  canvas: HTMLCanvasElement;
  g: CanvasRenderingContext2D;
  o: EngineOpts;
  impl: ScenarioImpl;
  rng: () => number;
  cam = { pos: [0, EYE, 0] as V3, yaw: 0, pitch: 0, vel: [0, 0, 0] as V3 };
  targets: Target[] = [];
  walls: Wall[] = [];
  markers: Marker[] = [];
  review: string[] = [];
  shotMap: ShotPoint[] = [];
  flickPaths: PathPoint[][] = [];
  private livePaths = new Map<number, PathPoint[]>();
  m = newMetrics();
  t = 0;
  phase: Phase = "ready";
  countdown = 0;
  hint: string | null = null;
  state: any = {};
  lastShotT = -10;
  lastKillT: number | null = null;
  reacqPending: number | null = null;
  floor = false;
  private nextId = 1;
  private raf = 0;
  private last = 0;
  private hudT = 0;
  private keys = new Set<string>();
  private recentMove: [number, number] = [0, 0];
  private frameMove: [number, number] = [0, 0];
  private deg: number;
  private w = 0; private h = 0; private f = 1; private dpr = 1;
  private fwd: V3 = [0, 0, -1]; private right: V3 = [1, 0, 0]; private up: V3 = [0, 1, 0];
  private fpsAcc: number[] = [];
  private destroyed = false;
  private ended = false;
  private sfx: Sfx;
  private streak = 0;
  private hitmark = 0; private hitHead = false;
  private fx: Fx[] = [];
  private stopTiming = new StopTiming();
  private hudColors: { foreground: string; muted: string; success: string; primary: string; surface: string };

  constructor(canvas: HTMLCanvasElement, o: EngineOpts) {
    this.canvas = canvas;
    this.g = canvas.getContext("2d", { alpha: false, desynchronized: true }) as CanvasRenderingContext2D;
    this.o = o;
    const css = getComputedStyle(document.documentElement);
    this.hudColors = {
      foreground: css.getPropertyValue("--foreground").trim(), muted: css.getPropertyValue("--muted-foreground").trim(),
      success: css.getPropertyValue("--success").trim(), primary: css.getPropertyValue("--primary").trim(), surface: css.getPropertyValue("--surface-2").trim(),
    };
    this.sfx = new Sfx({ ...o.settings.feedback, shotSound: resolveShotSound(o.settings) });
    this.deg = degPerCount(o.settings.profile);
    this.rng = mulberry32(o.seed);
    this.impl = o.scenario.create();
    this.impl.init(this);
    this.bind();
    this.resize();
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.loop);
  }

  get diff() { return this.o.diff; }
  get speedNow() { return Math.hypot(this.cam.vel[0], this.cam.vel[2]); }
  rand(a: number, b: number) { return a + (b - a) * this.rng(); }
  pick<T>(arr: T[]): T { return arr[Math.floor(this.rng() * arr.length)] as T; }

  // ---------- input / lifecycle ----------
  private onMove = (e: MouseEvent) => {
    if (document.pointerLockElement !== this.canvas) return;
    if (this.phase !== "play" && this.phase !== "countdown") return;
    const dx = e.movementX, dy = e.movementY;
    // ignore absurd spikes some browsers emit on lock
    if (Math.abs(dx) > 2000 || Math.abs(dy) > 2000) return;
    const ddy = dx * this.deg, ddp = -dy * this.deg;
    this.cam.yaw += ddy;
    this.cam.pitch = Math.max(-89, Math.min(89, this.cam.pitch + ddp));
    if (this.phase === "play") {
      this.m.travelCounts += Math.hypot(dx, dy);
      this.frameMove[0] += ddy; this.frameMove[1] += ddp;
    }
  };
  private onDown = (e: MouseEvent) => {
    if (document.pointerLockElement !== this.canvas) return;
    if (e.button === 0 && this.phase === "play") this.shoot();
  };
  private onKey = (e: KeyboardEvent) => {
    if (document.pointerLockElement !== this.canvas) return;
    const k = e.code;
    if (e.type === "keydown") {
      if (["KeyW", "KeyA", "KeyS", "KeyD"].includes(k)) {
        e.preventDefault();
        if (!this.keys.has(k) && this.speedNow === 0) this.stopTiming.clear();
        this.keys.add(k);
      }
      if (k === "KeyR" && document.pointerLockElement === this.canvas) this.restart();
    } else {
      if (this.keys.has(k) && this.phase === "play" && this.o.scenario.movement) this.stopTiming.release(this.t);
      this.keys.delete(k);
    }
  };
  private onLockChange = () => {
    const locked = document.pointerLockElement === this.canvas;
    if (locked) {
      if (this.phase === "ready" || this.phase === "paused") {
        this.countdown = this.phase === "ready" ? 3 : 1;
        this.setPhase("countdown");
      }
    } else if (this.phase === "play" || this.phase === "countdown") {
      this.keys.clear();
      this.stopTiming.clear();
      this.setPhase("paused");
    }
  };
  private onBlur = () => {
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
    this.keys.clear();
    this.stopTiming.clear();
    if (this.phase === "play" || this.phase === "countdown") this.setPhase("paused");
  };
  private onResize = () => this.resize();

  private bind() {
    document.addEventListener("mousemove", this.onMove);
    document.addEventListener("mousedown", this.onDown);
    document.addEventListener("keydown", this.onKey);
    document.addEventListener("keyup", this.onKey);
    document.addEventListener("pointerlockchange", this.onLockChange);
    window.addEventListener("blur", this.onBlur);
    document.addEventListener("visibilitychange", this.onBlur);
    window.addEventListener("resize", this.onResize);
  }

  destroy() {
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    document.removeEventListener("mousemove", this.onMove);
    document.removeEventListener("mousedown", this.onDown);
    document.removeEventListener("keydown", this.onKey);
    document.removeEventListener("keyup", this.onKey);
    document.removeEventListener("pointerlockchange", this.onLockChange);
    window.removeEventListener("blur", this.onBlur);
    document.removeEventListener("visibilitychange", this.onBlur);
    window.removeEventListener("resize", this.onResize);
    this.sfx.destroy();
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
  }

  async lock() {
    this.sfx.unlock();
    try {
      // unadjustedMovement bypasses OS pointer acceleration where supported (Chromium)
      const anyCanvas = this.canvas as any;
      const p = anyCanvas.requestPointerLock({ unadjustedMovement: true });
      if (p && typeof p.then === "function") await p;
    } catch {
      try {
        const p2 = (this.canvas as any).requestPointerLock();
        if (p2 && typeof p2.then === "function") await p2;
      } catch {
        /* user will see the overlay still */
      }
    }
  }

  restart() {
    this.targets = []; this.walls = []; this.markers = []; this.review = []; this.shotMap = []; this.flickPaths = []; this.livePaths.clear();
    this.m = newMetrics(); this.t = 0; this.state = {}; this.hint = null;
    this.cam = { pos: [0, EYE, 0], yaw: 0, pitch: 0, vel: [0, 0, 0] };
    this.lastKillT = null; this.reacqPending = null; this.ended = false; this.fpsAcc = [];
    this.streak = 0; this.hitmark = 0; this.fx = [];
    this.lastShotT = -10; this.stopTiming = new StopTiming(); this.keys.clear();
    this.rng = mulberry32(this.o.seed);
    this.impl = this.o.scenario.create();
    this.impl.init(this);
    if (document.pointerLockElement === this.canvas) { this.countdown = 3; this.setPhase("countdown"); }
    else this.setPhase("ready");
  }

  private setPhase(p: Phase) { this.phase = p; this.o.onPhase(p); }

  private resize() {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = this.canvas.clientWidth; this.h = this.canvas.clientHeight;
    this.canvas.width = Math.round(this.w * this.dpr);
    this.canvas.height = Math.round(this.h * this.dpr);
    const s = this.o.settings;
    const vfov = 2 * Math.atan(Math.tan((s.hFov * D2R) / 2) / s.fovAspect);
    this.f = this.h / 2 / Math.tan(vfov / 2);
  }

  // ---------- spawning helpers ----------
  spawnSphere(o: { yaw: number; pitch: number; angR: number; dist?: number; ttl?: number; trackable?: boolean; isStatic?: boolean; label?: string; hp?: number; meta?: Record<string, any> }): Target {
    const dist = o.dist ?? 10;
    const pos = add(this.cam.pos, scale(dirFromAngles(o.yaw, o.pitch), dist));
    return this.addTarget({ pos, r: dist * Math.sin(o.angR * D2R), kind: "sphere", ttl: o.ttl, trackable: o.trackable, isStatic: o.isStatic ?? true, label: o.label, hp: o.hp, maxHp: o.hp, meta: o.meta ?? {} });
  }
  spawnHumanoid(pos: V3, o: { ttl?: number; isStatic?: boolean; hittable?: boolean; meta?: Record<string, any> } = {}): Target {
    return this.addTarget({ pos, r: 0.13, kind: "humanoid", ttl: o.ttl, isStatic: o.isStatic ?? true, hittable: o.hittable ?? true, meta: o.meta ?? {} });
  }
  private addTarget(p: any): Target {
    const off = this.offsetOf(p.pos);
    const t: Target = {
      id: this.nextId++, alive: true, spawnT: this.t, firstMoveT: null, moveAccum: 0, inside: false, entered: false,
      exits: 0, corrections: 0, lastMove: null, travelDeg: 0, spawnOffset: off, onTarget: false, hittable: true, ...p,
    } as Target;
    this.targets.push(t);
    return t;
  }
  /** Mark a target as freshly "visible" so timing telemetry starts now. */
  resetTiming(t: Target) {
    t.spawnT = this.t; t.firstMoveT = null; t.moveAccum = 0; t.travelDeg = 0; t.inside = false; t.entered = false;
    t.exits = 0; t.corrections = 0; t.lastMove = null; t.spawnOffset = this.offsetOf(t.pos);
  }
  setAngles(t: Target, yaw: number, pitch: number, dist = 10) {
    t.pos = add(this.cam.pos, scale(dirFromAngles(yaw, pitch), dist));
  }

  /** Angular offset (deg) of a point from the crosshair: [horizontal, vertical]. */
  offsetOf(p: V3): [number, number] {
    this.basis();
    const d = sub(p, this.cam.pos);
    const z = dot(d, this.fwd);
    return [Math.atan2(dot(d, this.right), z) * R2D, Math.atan2(dot(d, this.up), z) * R2D];
  }
  angleTo(p: V3): number {
    const d = sub(p, this.cam.pos);
    const l = len(d) || 1;
    return Math.acos(Math.max(-1, Math.min(1, dot(d, this.fwd) / l))) * R2D;
  }
  angRadius(t: Target) {
    const dist = len(sub(t.pos, this.cam.pos));
    return Math.asin(Math.min(1, t.r / dist)) * R2D;
  }

  private basis() {
    const y = this.cam.yaw * D2R, p = this.cam.pitch * D2R;
    const sy = Math.sin(y), cy = Math.cos(y), sp = Math.sin(p), cp = Math.cos(p);
    this.fwd = [sy * cp, sp, -cy * cp];
    this.right = [cy, 0, sy];
    this.up = [-sy * sp, cp, cy * sp];
  }

  // ---------- shooting ----------
  private rayDir(): V3 {
    const spread = this.impl.spread ? this.impl.spread(this) : 0;
    if (spread <= 0) return this.fwd;
    const a = this.rng() * Math.PI * 2, r = Math.sqrt(this.rng()) * spread;
    return dirFromAngles(this.cam.yaw + Math.cos(a) * r, this.cam.pitch + Math.sin(a) * r);
  }

  private shoot() {
    // Mouse events can arrive between frames: ray casts must use the latest view angles.
    this.basis();
    // Approximate Vandal/Phantom cyclic rate in weapon-focused drills.
    // Other aim drills remain uncapped so speed comparisons are not affected.
    const gunplay = ["first-bullet", "burst-reset", "movement", "strafe-duel", "peek-duel"].includes(this.o.scenario.id);
    if (gunplay) {
      const secondsPerShot = this.o.settings.combat.weapon === "phantom" ? 1 / 11 : 1 / 9.75;
      if (this.t - this.lastShotT < secondsPerShot) return;
    }
    if (this.impl.beforeShot && this.impl.beforeShot(this)) return;
    const mv = this.o.settings.movement;
    const moving = !movementAccurate(this.speedNow, mv.maxSpeed, mv.accurateFraction);
    if (this.o.scenario.movement) {
      this.stopTiming.shot(this.t, !moving);
      if (moving) this.m.movingShots++; else this.m.stillShots++;
    }
    this.m.shots++;
    this.sfx.shot();
    this.o.onShot?.();
    const dir = this.rayDir();
    this.lastShotT = this.t;
    const o = this.cam.pos;
    let best: { t: Target; d: number; part: "head" | "body" } | null = null;
    for (const t of this.targets) {
      if (!t.alive || t.hittable === false) continue;
      const hd = raySphere(o, dir, t.pos, t.r);
      if (hd !== null && (!best || hd < best.d)) best = { t, d: hd, part: "head" };
      if (t.kind === "humanoid") {
        const bd = rayBody(o, dir, t.pos);
        if (bd !== null && (!best || bd < best.d - 0.001)) best = { t, d: bd, part: "body" };
      }
    }
    if (best) {
      for (const w of this.walls) {
        const wd = rayQuad(o, dir, w.p);
        if (wd !== null && wd < best.d) { best = null; break; }
      }
    }
    if (best && this.impl.canHit && !this.impl.canHit(this, best.t)) {
      this.m.wrongTarget++;
      best = null;
    }
    this.recordShot(best?.t ?? null);
    if (best) this.registerHit(best.t, best.part, moving);
    else this.registerMiss();
    this.impl.afterShot?.(this, best !== null);
  }

  /** Crosshair position relative to target centre, in target radii. */
  private relAim(t: Target): PathPoint {
    const [ox, oy] = this.offsetOf(t.pos);
    const r = this.angRadius(t) || 1;
    return [-ox / r, -oy / r];
  }

  private recordShot(hitT: Target | null) {
    if (this.shotMap.length >= MAX_SHOTS) return;
    let t = hitT;
    if (!t || t.kind === "humanoid") {
      let nd = Infinity; t = null;
      for (const c of this.targets) {
        if (!c.alive || c.hittable === false || c.kind === "humanoid") continue;
        const a = this.angleTo(c.pos) / (this.angRadius(c) || 1);
        if (a < nd) { nd = a; t = c; }
      }
    }
    if (!t) return;
    const [x, y] = this.relAim(t);
    const p = shotPoint(x, y, !!hitT && hitT === t);
    if (p) this.shotMap.push(p);
  }

  private classify(t: Target) {
    const [h, v] = t.spawnOffset;
    return Math.abs(v) > Math.abs(h) ? "v" : "h";
  }

  private registerHit(t: Target, part: "head" | "body", moving: boolean) {
    const m = this.m;
    m.hits++;
    if (t.kind === "humanoid") { if (part === "head") m.headshots++; else m.bodyHits++; }
    if (this.o.scenario.movement && !moving) m.stillHits++;
    if (this.o.scenario.movement && moving) m.movingHits++;
    if (this.impl.keepAlive?.(this, t, part)) {
      // multi-bullet dummy: it takes the hit but stays up, so timing/path telemetry is left alone
      this.feedbackHit(t, part === "head" && t.kind === "humanoid");
      this.impl.onHit?.(this, t, part);
      return;
    }
    const acqMs = (this.t - t.spawnT) * 1000;
    if (!this.o.scenario.reactionOnClick) m.acq.push(acqMs);
    if (this.o.scenario.reactionOnClick) m.reaction.push(acqMs);
    else if (t.firstMoveT !== null) {
      const rt = (t.firstMoveT - t.spawnT) * 1000;
      if (rt >= 100) m.reaction.push(rt);
    }
    if (t.meta.placementErr !== undefined) m.adjustment.push(t.travelDeg);
    if (this.o.scenario.switching && this.lastKillT !== null) m.switchTimes.push((this.t - this.lastKillT) * 1000);
    this.lastKillT = this.t;
    if (t.isStatic) {
      if (this.classify(t) === "v") { m.vShots++; m.vHits++; } else { m.hShots++; m.hHits++; }
      if (t.exits > 0) m.overshoots++;
      m.corrections += t.corrections;
    }
    const live = this.livePaths.get(t.id);
    if (live && live.length > 2 && t.isStatic && this.flickPaths.length < MAX_PATHS) {
      live.push(this.relAim(t));
      this.flickPaths.push(downsample(live));
    }
    this.livePaths.delete(t.id);
    t.alive = false;
    this.feedbackHit(t, part === "head" && t.kind === "humanoid");
    this.sfx.kill();
    this.impl.onHit?.(this, t, part);
  }

  private registerMiss() {
    const m = this.m;
    m.misses++;
    this.streak = 0;
    this.sfx.miss();
    let near: Target | null = null, nd = Infinity;
    for (const t of this.targets) {
      if (!t.alive || t.hittable === false) continue;
      const a = this.angleTo(t.pos);
      if (a < nd) { nd = a; near = t; }
    }
    if (near && near.isStatic && nd < 25) {
      if (this.classify(near) === "v") m.vShots++; else m.hShots++;
      const [ox, oy] = this.offsetOf(near.pos);
      const [mx, my] = this.recentMove;
      // target still "ahead" in the direction of travel = undershoot, else overshoot
      if (Math.hypot(mx, my) > 0.05) {
        if (ox * mx + oy * my > 0) m.undershoots++; else m.overshoots++;
      }
    }
    this.impl.onMiss?.(this);
  }

  kill(t: Target) { t.alive = false; }

  private feedbackHit(t: Target, head: boolean) {
    const fb = this.o.settings.feedback;
    this.streak++;
    this.sfx.hit(this.streak, head);
    if (fb.hitmarkers) { this.hitmark = 0.14; this.hitHead = head; }
    if (fb.particles) {
      const pc = this.proj(t.pos);
      if (pc) {
        for (let i = 0; i < 14; i++) {
          const a = Math.random() * Math.PI * 2, sp = 120 + Math.random() * 260, life = 0.25 + Math.random() * 0.2;
          this.fx.push({ x: pc[0], y: pc[1], vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life, max: life });
        }
        if (this.fx.length > 300) this.fx.splice(0, this.fx.length - 300);
      }
    }
  }

  private drawFx(dt: number) {
    const g = this.g;
    if (this.fx.length) {
      g.fillStyle = this.o.settings.targetColor;
      for (const p of this.fx) {
        p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.9; p.vy *= 0.9;
        g.globalAlpha = Math.max(0, p.life / p.max);
        g.fillRect(p.x - 1.5, p.y - 1.5, 3, 3);
      }
      g.globalAlpha = 1;
      this.fx = this.fx.filter((p) => p.life > 0);
    }
    if (this.hitmark > 0) {
      this.hitmark -= dt;
      const cx = this.w / 2, cy = this.h / 2, a = Math.max(0, this.hitmark / 0.14);
      g.globalAlpha = a;
      g.strokeStyle = this.hitHead ? "#ffd166" : "#ffffff";
      g.lineWidth = 2;
      g.beginPath();
      const i = 7, o = 13;
      for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
        g.moveTo(cx + sx * i, cy + sy * i); g.lineTo(cx + sx * o, cy + sy * o);
      }
      g.stroke();
      g.globalAlpha = 1;
    }
  }

  // ---------- main loop ----------
  private loop = (now: number) => {
    if (this.destroyed) return;
    const dtRaw = (now - this.last) / 1000;
    this.last = now;
    const dt = Math.min(dtRaw, 0.1);
    if (this.phase === "countdown") {
      this.countdown -= dt;
      if (this.countdown <= 0) this.setPhase("play");
    } else if (this.phase === "play") {
      this.m.frameTimes.length < 60000 && this.m.frameTimes.push(dtRaw * 1000);
      this.fpsAcc.push(dtRaw);
      if (this.fpsAcc.length > 60) this.fpsAcc.shift();
      this.step(dt);
    }
    this.render();
    this.drawFx(dt);
    this.hudT += dt;
    if (this.hudT > 0.1) {
      this.hudT = 0;
      const fps = this.fpsAcc.length ? 1 / (this.fpsAcc.reduce((a, b) => a + b, 0) / this.fpsAcc.length) : 0;
      this.o.onHud({
        time: Math.max(0, this.o.duration - this.t), hits: this.m.hits, shots: this.m.shots,
        acc: this.m.shots ? this.m.hits / this.m.shots : 0, fps,
        extra: this.o.scenario.tracking ? `Track ${this.m.trackTotal ? Math.round((this.m.trackOn / this.m.trackTotal) * 100) : 0}%` : "",
      });
    }
    this.raf = requestAnimationFrame(this.loop);
  };

  private step(dt: number) {
    this.t += dt;
    this.basis();
    const fm = this.frameMove;
    const fmMag = Math.hypot(fm[0], fm[1]);
    // decaying recent movement vector for over/undershoot classification
    this.recentMove = [this.recentMove[0] * 0.8 + fm[0], this.recentMove[1] * 0.8 + fm[1]];

    if (this.o.scenario.movement) {
      this.moveStep(dt);
      const mv = this.o.settings.movement;
      this.stopTiming.update(this.t, movementAccurate(this.speedNow, mv.maxSpeed, mv.accurateFraction));
    }

    let anyActiveTrack = false, onActive = false;
    for (const t of this.targets) {
      if (!t.alive) continue;
      if (t.ttl !== undefined && this.t - t.spawnT > t.ttl) {
        t.alive = false; this.m.expired++; this.impl.onExpire?.(this, t); continue;
      }
      if (t.hittable === false) continue;
      if (t.isStatic && t.kind !== "humanoid" && this.flickPaths.length < MAX_PATHS) {
        const lp = this.livePaths.get(t.id) ?? [];
        if (lp.length < 600) lp.push(this.relAim(t));
        this.livePaths.set(t.id, lp);
      }
      t.travelDeg += fmMag;
      if (t.firstMoveT === null) {
        t.moveAccum += fmMag;
        if (t.moveAccum > 0.5) t.firstMoveT = this.t;
      }
      const ang = this.angleTo(t.pos), ar = this.angRadius(t);
      const inside = ang <= ar;
      if (t.isStatic) {
        if (inside && !t.inside) t.entered = true;
        if (!inside && t.inside && t.entered) t.exits++;
        if (ang < ar * 4 && fmMag > 0.03) {
          if (t.lastMove && t.lastMove[0] * fm[0] + t.lastMove[1] * fm[1] < 0) t.corrections++;
          t.lastMove = [fm[0], fm[1]];
        }
      }
      t.inside = inside;
      if (t.trackable && !t.dim) {
        anyActiveTrack = true;
        if (inside) {
          onActive = true;
          if (this.reacqPending !== null) { this.m.reacq.push((this.t - this.reacqPending) * 1000); this.reacqPending = null; }
          if (t.hp !== undefined) {
            t.hp -= dt;
            if (t.hp <= 0) { t.alive = false; this.m.hits++; this.feedbackHit(t, false); this.impl.onTrackKill?.(this, t); }
          }
        }
        if (t.onTarget && !inside) this.m.trackLosses++;
        t.onTarget = inside;
      }
    }
    if (anyActiveTrack) { this.m.trackTotal += dt; if (onActive) this.m.trackOn += dt; }
    this.frameMove = [0, 0];
    this.impl.update?.(this, dt);
    this.targets = this.targets.filter((t) => t.alive || this.t - t.spawnT < 0.0001);
    if (this.t >= this.o.duration && !this.ended) this.finish();
  }

  private moveStep(dt: number) {
    const mv = this.o.settings.movement;
    const y = this.cam.yaw * D2R;
    const fx = Math.sin(y), fz = -Math.cos(y), rx = Math.cos(y), rz = Math.sin(y);
    let ix = 0, iz = 0;
    if (this.keys.has("KeyW")) { ix += fx; iz += fz; }
    if (this.keys.has("KeyS")) { ix -= fx; iz -= fz; }
    if (this.keys.has("KeyD")) { ix += rx; iz += rz; }
    if (this.keys.has("KeyA")) { ix -= rx; iz -= rz; }
    const il = Math.hypot(ix, iz);
    const v = this.cam.vel;
    if (il > 0) {
      ix /= il; iz /= il;
      // pressing against current velocity brakes with accel + friction (counter-strafe approximation)
      const along = v[0] * ix + v[2] * iz;
      const a = along < 0 ? mv.accel + mv.friction : mv.accel;
      v[0] += ix * a * dt; v[2] += iz * a * dt;
    } else {
      const sp = Math.hypot(v[0], v[2]);
      const ns = Math.max(0, sp - mv.friction * dt);
      if (sp > 0) { v[0] *= ns / sp; v[2] *= ns / sp; }
    }
    const sp = Math.hypot(v[0], v[2]);
    if (sp > mv.maxSpeed) { v[0] *= mv.maxSpeed / sp; v[2] *= mv.maxSpeed / sp; }
    const p = this.cam.pos;
    p[0] = Math.max(-6, Math.min(6, p[0] + v[0] * dt));
    p[2] = Math.max(-3, Math.min(3, p[2] + v[2] * dt));
  }

  private finish() {
    this.ended = true;
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
    this.setPhase("ended");
    this.o.onEnd(this.summarize());
  }

  summarize(): SessionResult {
    const m = this.m, sc = this.o.scenario;
    const acc = m.shots ? m.hits / m.shots : 0;
    const trackingAcc = m.trackTotal > 0 ? m.trackOn / m.trackTotal : null;
    const ft = m.frameTimes;
    const medFt = median(ft) ?? 16.7;
    const dropped = ft.filter((x) => x > medFt * 1.5).length;
    const avgFt = mean(ft) ?? 16.7;
    let score: number;
    if (sc.tracking && !sc.switching) score = Math.round((trackingAcc ?? 0) * 10000);
    else if (sc.tracking) score = Math.round((trackingAcc ?? 0) * 5000 + m.hits * 150);
    else score = Math.round(m.hits * 100 * Math.pow(acc, sc.accuracyWeight ?? 1.5));
    const travelCm = (m.travelCounts / this.o.settings.profile.dpi) * 2.54;
    const tactical = !!sc.tactical;
    return {
      id: `${Date.now()}-${Math.floor(Math.random() * 1e6)}`,
      drillId: sc.id, date: Date.now(), difficulty: this.o.difficulty, benchmark: this.o.benchmark,
      duration: this.o.duration, score, shots: m.shots, hits: m.hits, accuracy: acc,
      medianAcq: median(m.acq), avgAcq: mean(m.acq), medianReaction: median(m.reaction),
      overshoots: m.overshoots, undershoots: m.undershoots, corrections: m.corrections,
      trackingAcc, trackLosses: m.trackLosses, medianSwitch: median(m.switchTimes), medianReacq: median(m.reacq),
      placementErr: median(m.placement), placementV: median(m.placementV), adjustment: median(m.adjustment),
      headshotRate: tactical && m.hits ? m.headshots / m.hits : null,
      earlyClicks: m.earlyClicks, expired: m.expired, wrongTarget: m.wrongTarget,
      vAcc: m.vShots ? m.vHits / m.vShots : null, hAcc: m.hShots ? m.hHits / m.hShots : null,
      stillAcc: m.stillShots ? m.stillHits / m.stillShots : null, movingShots: m.movingShots,
      rushedShots: m.rushedShots, exposed: m.exposed, skipped: m.skipped,
      travelCm, avgFps: 1000 / avgFt, droppedFrames: dropped,
      cm360: (360 / this.deg / this.o.settings.profile.dpi) * 2.54,
      review: this.review.slice(-20),
      ...(this.shotMap.length ? { shotMap: this.shotMap.slice() } : {}),
      ...(this.flickPaths.length ? { flickPaths: this.flickPaths.slice() } : {}),
      ...(sc.movement ? { medianStopMs: median(this.stopTiming.stops), medianReleaseShotMs: median(this.stopTiming.shots) } : {}),
      ...(this.impl.summary?.(this) ?? {}),
      ...(sc.id === "first-bullet" ? { tapResetMs: this.o.settings.combat.resetMs, tapWeapon: this.o.settings.combat.weapon } : {}),
    };
  }

  // ---------- rendering ----------
  private proj(p: V3): [number, number, number] | null {
    const d = sub(p, this.cam.pos);
    const z = dot(d, this.fwd);
    if (z < 0.05) return null;
    return [this.w / 2 + (dot(d, this.right) / z) * this.f, this.h / 2 - (dot(d, this.up) / z) * this.f, z];
  }

  private render() {
    const g = this.g, s = this.o.settings, w = this.w, h = this.h;
    this.basis();
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.fillStyle = s.bgColor;
    g.fillRect(0, 0, w, h);

    // horizon + floor
    const hy = h / 2 + Math.tan(this.cam.pitch * D2R) * this.f;
    if (this.floor) {
      g.fillStyle = "rgba(0,0,0,0.28)";
      g.fillRect(0, Math.max(0, hy), w, h - Math.max(0, hy));
    }
    // reference grid every 15° yaw (subtle)
    g.strokeStyle = "rgba(255,255,255,0.05)";
    g.lineWidth = 1;
    g.beginPath();
    const base = Math.round(this.cam.yaw / 15) * 15;
    for (let a = base - 90; a <= base + 90; a += 15) {
      const p1 = this.proj(add(this.cam.pos, scale(dirFromAngles(a, -40), 50)));
      const p2 = this.proj(add(this.cam.pos, scale(dirFromAngles(a, 40), 50)));
      if (p1 && p2) { g.moveTo(p1[0], p1[1]); g.lineTo(p2[0], p2[1]); }
    }
    g.moveTo(0, hy); g.lineTo(w, hy);
    g.stroke();

    type Item = { z: number; draw: () => void };
    const items: Item[] = [];
    for (const wl of this.walls) {
      const pts = wl.p.map((p) => this.proj(p)) as ([number, number, number] | null)[];
      if (pts.some((p) => !p)) continue;
      const pp = pts as [number, number, number][] as any;
      const cz = (pp[0][2] + pp[1][2] + pp[2][2] + pp[3][2]) / 4;
      items.push({
        z: cz, draw: () => {
          const l = 34 + wl.shade * 18;
          g.fillStyle = `hsl(215 12% ${l}%)`;
          g.beginPath(); g.moveTo(pp[0][0], pp[0][1]);
          for (let i = 1; i < 4; i++) g.lineTo(pp[i][0], pp[i][1]);
          g.closePath(); g.fill();
          g.strokeStyle = "rgba(0,0,0,0.35)"; g.lineWidth = 1.5; g.stroke();
          if (wl.guideY !== undefined && s.headGuides && this.o.scenario.tactical) {
            const [a, b] = [wl.p[0], wl.p[1]];
            const g1 = this.proj([a[0], wl.guideY, a[2]]), g2 = this.proj([b[0], wl.guideY, b[2]]);
            if (g1 && g2) {
              g.setLineDash([6, 6]); g.strokeStyle = "rgba(255,210,90,0.55)"; g.lineWidth = 1.5;
              g.beginPath(); g.moveTo(g1[0], g1[1]); g.lineTo(g2[0], g2[1]); g.stroke(); g.setLineDash([]);
            }
          }
        },
      });
    }
    for (const t of this.targets) {
      if (!t.alive) continue;
      const pc = this.proj(t.pos);
      if (!pc) continue;
      items.push({ z: pc[2], draw: () => this.drawTarget(t, pc) });
    }
    items.sort((a, b) => b.z - a.z);
    for (const it of items) it.draw();

    for (const mk of this.markers) {
      const p = this.proj(mk.pos);
      if (!p) continue;
      g.fillStyle = mk.active ? "rgba(255,210,90,0.95)" : "rgba(255,255,255,0.35)";
      const r = mk.active ? 7 : 5;
      g.beginPath(); g.moveTo(p[0], p[1] - r); g.lineTo(p[0] + r, p[1]); g.lineTo(p[0], p[1] + r); g.lineTo(p[0] - r, p[1]); g.closePath(); g.fill();
      if (mk.label) { g.font = "600 12px 'Chakra Petch', sans-serif"; g.textAlign = "center"; g.fillText(mk.label, p[0], p[1] - 12); }
    }

    if (this.o.scenario.movement) {
      const frac = Math.min(1, this.speedNow / s.movement.maxSpeed);
      const ok = movementAccurate(this.speedNow, s.movement.maxSpeed, s.movement.accurateFraction);
      const col = this.hudColors;
      g.fillStyle = col.surface; g.fillRect(w / 2 - 80, h - 80, 160, 6);
      g.fillStyle = ok ? col.success : col.primary; g.fillRect(w / 2 - 80, h - 80, 160 * frac, 6);
      const blind = !!this.o.scenario.blindMovement; // calibration hides the answer
      if (!blind) { g.fillStyle = col.foreground; g.fillRect(w / 2 - 80 + s.movement.accurateFraction * 160, h - 82, 1, 10); }
      g.font = "500 11px 'JetBrains Mono', monospace"; g.textAlign = "center";
      g.fillStyle = ok ? col.success : col.primary;
      if (!blind) g.fillText(ok ? "ACCURATE" : "MOVING — INACCURATE", w / 2, h - 92);
      if (blind) {
        ["KeyW", "KeyA", "KeyS", "KeyD"].forEach((key, i) => {
          const x = w / 2 - 74 + i * 38;
          g.fillStyle = this.keys.has(key) ? col.success : col.surface; g.fillRect(x, h - 136, 32, 28);
          g.fillStyle = this.keys.has(key) ? col.surface : col.foreground; g.fillText(key.slice(3), x + 16, h - 118);
        });
      } else if (s.combat.movementGuide) {
        ["KeyW", "KeyA", "KeyS", "KeyD"].forEach((key, i) => {
          const x = w / 2 - 74 + i * 38;
          g.fillStyle = this.keys.has(key) ? col.success : col.surface; g.fillRect(x, h - 136, 32, 28);
          g.fillStyle = this.keys.has(key) ? col.surface : col.foreground; g.fillText(key.slice(3), x + 16, h - 118);
        });
        const timing = this.stopTiming;
        g.fillStyle = col.foreground;
        g.fillText(`Release → accurate: ${timing.lastStopMs === null ? "—" : Math.round(timing.lastStopMs) + " ms"}`, w / 2, h - 52);
        g.fillText(`Release → shot: ${timing.lastShotMs === null ? "—" : Math.round(timing.lastShotMs) + " ms"}`, w / 2, h - 34);
        g.fillStyle = col.muted; g.fillText(`SIMULATION · <${Math.round(s.movement.accurateFraction * 100)}% speed · frame timing`, w / 2, h - 16);
      }
    }

    if ((this.o.scenario.id === "first-bullet" || this.o.scenario.id === "burst-reset") && s.combat.tapGuide) {
      const remaining = tapRemainingMs(this.t, this.lastShotT, s.combat.resetMs);
      const col = this.hudColors, bw = Math.min(220, w - 40);
      g.fillStyle = col.surface; g.fillRect((w - bw) / 2, h - 48, bw, 6);
      g.fillStyle = remaining > 0 ? col.primary : col.success;
      g.fillRect((w - bw) / 2, h - 48, bw * (1 - remaining / s.combat.resetMs), 6);
      g.font = "500 12px 'JetBrains Mono', monospace"; g.textAlign = "center";
      g.fillText(remaining > 0 ? `RESET ${Math.ceil(remaining)} ms` : "READY TO TAP", w / 2, h - 60);
      g.fillStyle = col.muted;
      g.fillText(`${s.combat.weapon.toUpperCase()} · ${s.combat.resetMs} ms · training preset`, w / 2, h - 22);
    }

    if (this.hint) {
      g.font = "600 18px 'Chakra Petch', sans-serif"; g.textAlign = "center";
      g.fillStyle = "rgba(255,255,255,0.75)"; g.fillText(this.hint, w / 2, h * 0.3);
    }
    if (this.phase === "countdown") {
      g.font = "700 64px 'Chakra Petch', sans-serif"; g.textAlign = "center";
      g.fillStyle = "rgba(255,255,255,0.9)"; g.fillText(String(Math.ceil(this.countdown)), w / 2, h / 2 - 60);
    }
    this.drawCrosshair();
  }

  private drawTarget(t: Target, pc: [number, number, number]) {
    const g = this.g, col = this.o.settings.targetColor;
    const rs = (t.r / pc[2]) * this.f;
    g.globalAlpha = t.dim ? 0.35 : 1;
    if (t.kind === "humanoid") {
      const top = this.proj([t.pos[0], t.pos[1] - 0.16, t.pos[2]]);
      const bot = this.proj([t.pos[0], t.pos[1] - 1.6, t.pos[2]]);
      if (top && bot) {
        const bw = (0.25 / pc[2]) * this.f;
        g.fillStyle = "#2a3140";
        g.fillRect(top[0] - bw, top[1], bw * 2, bot[1] - top[1]);
        g.fillStyle = col; g.globalAlpha *= 0.55;
        g.fillRect(top[0] - bw, top[1], bw * 2, Math.max(2, (bot[1] - top[1]) * 0.04));
        g.globalAlpha = t.dim ? 0.35 : 1;
      }
    }
    g.fillStyle = col;
    g.beginPath(); g.arc(pc[0], pc[1], Math.max(1.5, rs), 0, Math.PI * 2); g.fill();
    if (rs > 6) {
      g.fillStyle = "rgba(255,255,255,0.22)";
      g.beginPath(); g.arc(pc[0] - rs * 0.3, pc[1] - rs * 0.3, rs * 0.35, 0, Math.PI * 2); g.fill();
    }
    if (t.hp !== undefined && t.maxHp) {
      g.fillStyle = "rgba(0,0,0,0.5)"; g.fillRect(pc[0] - 20, pc[1] - rs - 12, 40, 4);
      g.fillStyle = "rgba(255,255,255,0.9)"; g.fillRect(pc[0] - 20, pc[1] - rs - 12, 40 * Math.max(0, t.hp / t.maxHp), 4);
    }
    if (t.label) {
      g.font = `700 ${Math.max(11, Math.min(22, rs))}px 'Chakra Petch', sans-serif`;
      g.textAlign = "center"; g.textBaseline = "middle";
      g.fillStyle = "rgba(0,0,0,0.75)"; g.fillText(t.label, pc[0], pc[1] + 1);
      g.textBaseline = "alphabetic";
    }
    g.globalAlpha = 1;
  }

  private drawCrosshair() {
    drawCrosshair(this.g, this.o.settings.crosshair, Math.round(this.w / 2), Math.round(this.h / 2));
  }
}

// ---------- geometry ----------
function raySphere(o: V3, d: V3, c: V3, r: number): number | null {
  const oc = sub(o, c);
  const b = dot(oc, d), cc = dot(oc, oc) - r * r;
  const disc = b * b - cc;
  if (disc < 0) return null;
  const t = -b - Math.sqrt(disc);
  return t > 0 ? t : null;
}
function rayBody(o: V3, d: V3, head: V3): number | null {
  // vertical billboard facing the camera on the horizontal plane
  const n: V3 = [o[0] - head[0], 0, o[2] - head[2]];
  const nl = Math.hypot(n[0], n[2]) || 1;
  n[0] /= nl; n[2] /= nl;
  const denom = dot(d, n);
  if (Math.abs(denom) < 1e-6) return null;
  const t = dot(sub(head, o), n) / denom;
  if (t <= 0) return null;
  const p = add(o, scale(d, t));
  const lat = Math.hypot(p[0] - head[0], p[2] - head[2]);
  if (lat > 0.25) return null;
  if (p[1] > head[1] - 0.16 || p[1] < head[1] - 1.6) return null;
  return t;
}
function rayQuad(o: V3, d: V3, q: [V3, V3, V3, V3]): number | null {
  const u = sub(q[1], q[0]), v = sub(q[3], q[0]);
  const n: V3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const denom = dot(d, n);
  if (Math.abs(denom) < 1e-9) return null;
  const t = dot(sub(q[0], o), n) / denom;
  if (t <= 0) return null;
  const p = sub(add(o, scale(d, t)), q[0]);
  const a = dot(p, u) / dot(u, u), b = dot(p, v) / dot(v, v);
  return a >= 0 && a <= 1 && b >= 0 && b <= 1 ? t : null;
}
