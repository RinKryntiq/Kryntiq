import { EYE, type Engine, type Target, type V3, dirFromAngles, vec } from "./engine";
import { movementAccurate, tapRemainingMs } from "./combat";
import { median, type SessionResult } from "@/lib/store";
import {
  BurstTracker, burstSpread, recoilKick, StrafeBot, DEFAULT_STRAFE, PeekBot, peekPattern,
  HoldTracker, summarizeHolds, summarizeCalibration, type CalibrationTrial,
} from "./mechanics";

export type Category = "Precision" | "Flicking" | "Tracking" | "Switching" | "Timing" | "Reaction" | "Tactical";

export interface ScenarioImpl {
  init(e: Engine): void;
  update?(e: Engine, dt: number): void;
  onHit?(e: Engine, t: Target, part: "head" | "body"): void;
  onMiss?(e: Engine): void;
  onExpire?(e: Engine, t: Target): void;
  beforeShot?(e: Engine): boolean;
  spread?(e: Engine): number;
  canHit?(e: Engine, t: Target): boolean;
  onTrackKill?(e: Engine, t: Target): void;
  /** Called once per shot after the hit/miss has been registered. */
  afterShot?(e: Engine, hit: boolean): void;
  /** Return true to keep a target alive after a hit (multi-bullet dummies). */
  keepAlive?(e: Engine, t: Target, part: "head" | "body"): boolean;
  /** Extra drill-specific fields merged into the saved session result. */
  summary?(e: Engine): Partial<SessionResult>;
}

export interface Scenario {
  id: string;
  name: string;
  category: Category;
  skill: string;
  description: string;
  tips: string[];
  duration: number;
  mvp?: boolean;
  tracking?: boolean;
  switching?: boolean;
  movement?: boolean;
  /** Hide the accurate-speed marker and status so the player's own feel is measured. */
  blindMovement?: boolean;
  tactical?: boolean;
  reactionOnClick?: boolean;
  accuracyWeight?: number;
  create(): ScenarioImpl;
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

// ---------------- mechanical drills ----------------

const precision: Scenario = {
  id: "precision", name: "Microshot Precision", category: "Precision", mvp: true, accuracyWeight: 3,
  skill: "Micro-adjustments", duration: 60,
  description: "Three small static targets clustered near the crosshair. Accuracy is weighted far above speed.",
  tips: ["Make one small, deliberate adjustment per target.", "If you miss, slow down — the score punishes misses cubically."],
  create: () => {
    const spawn = (e: Engine) => {
      for (let i = 0; i < 20; i++) {
        const yaw = e.rand(-7, 7), pitch = e.rand(-4, 4);
        const angR = (0.45 + e.rng() * 0.3) * e.diff.size;
        const p = vec.add(e.cam.pos, vec.scale(dirFromAngles(yaw, pitch), 10));
        if (e.targets.every((t) => !t.alive || vec.len(vec.sub(t.pos, p)) > 0.7)) {
          e.spawnSphere({ yaw, pitch, angR, dist: e.rand(8, 20) * 1 }); return;
        }
      }
    };
    return { init: (e) => { for (let i = 0; i < 3; i++) spawn(e); }, onHit: (e) => spawn(e) };
  },
};

const passive: Scenario = {
  id: "passive", name: "Passive Flow", category: "Precision", skill: "Relaxed control & stability", duration: 60,
  description: "Targets appear at a steady rhythm and vanish if ignored. Stay relaxed; avoid overshooting and wasted motion.",
  tips: ["Move only as far as needed — mouse travel is recorded.", "Grip pressure cannot be measured; watch overshoot and correction counts instead."],
  create: () => {
    let next = 0.4;
    return {
      init: () => {},
      update: (e) => {
        if (e.t >= next) {
          next = e.t + 1.1 * e.diff.interval;
          if (e.targets.filter((t) => t.alive).length < 2)
            e.spawnSphere({ yaw: e.rand(-12, 12), pitch: e.rand(-7, 7), angR: 1.0 * e.diff.size, ttl: 2.4 * e.diff.interval });
        }
      },
    };
  },
};

const flick: Scenario = {
  id: "flick", name: "Flick & Stop", category: "Flicking", mvp: true, skill: "Flick accuracy & controlled stopping", duration: 60,
  description: "One static target at a time at short, medium or long distance from your current aim. Randomised direction.",
  tips: ["Stop on the target, then click. Exits after entering are counted as overshoots.", "Long flicks: commit with the arm, finish with the wrist."],
  create: () => {
    const classes = [[5, 14], [15, 32], [33, 60]];
    const spawn = (e: Engine) => {
      const [a, b] = e.pick(classes) as [number, number];
      const d = e.rand(a, b), th = e.rng() * Math.PI * 2;
      e.spawnSphere({ yaw: e.cam.yaw + d * Math.cos(th), pitch: clamp(e.cam.pitch + d * Math.sin(th) * 0.5, -30, 30), angR: 1.1 * e.diff.size });
    };
    return { init: spawn, onHit: (e) => spawn(e) };
  },
};

const vertical: Scenario = {
  id: "vertical", name: "Vertical Control", category: "Flicking", skill: "Vertical stability", duration: 60,
  description: "Targets spawn almost directly above or below your crosshair, alternating small corrections and big elevation changes.",
  tips: ["Keep horizontal motion near zero.", "Compare vertical vs horizontal accuracy on the results screen."],
  create: () => {
    let big = false;
    const spawn = (e: Engine) => {
      big = !big;
      const d = big ? e.rand(12, 28) : e.rand(3, 8);
      let p = e.cam.pitch + (e.rng() < 0.5 ? -d : d);
      if (p > 32 || p < -32) p = e.cam.pitch - Math.sign(p) * d;
      e.spawnSphere({ yaw: e.cam.yaw + e.rand(-2, 2), pitch: clamp(p, -32, 32), angR: 1.0 * e.diff.size });
    };
    return { init: spawn, onHit: (e) => spawn(e) };
  },
};

function mover(e: Engine, t: Target, dt: number, yawLim = 35, pitchLim = 18) {
  const m = t.meta;
  m.timer -= dt;
  if (m.timer <= 0) {
    m.timer = e.rand(1.2, 2.8);
    m.pattern = e.pick(["h", "v", "d", "r", "h"]);
    const sp = e.rand(18, 42) * e.diff.speed;
    const dir = e.rng() < 0.5 ? -1 : 1;
    if (m.pattern === "h") { m.vy = sp * dir; m.vp = 0; }
    else if (m.pattern === "v") { m.vy = 0; m.vp = sp * 0.6 * dir; }
    else if (m.pattern === "d") { m.vy = sp * 0.7 * dir; m.vp = sp * 0.5 * (e.rng() < 0.5 ? -1 : 1); }
  }
  if (m.pattern === "r") { m.vy += e.rand(-200, 200) * dt * e.diff.speed; m.vp += e.rand(-140, 140) * dt * e.diff.speed; m.vy = clamp(m.vy, -50, 50); m.vp = clamp(m.vp, -30, 30); }
  m.ay += m.vy * dt; m.ap += m.vp * dt;
  if (Math.abs(m.ay - m.cy) > yawLim) { m.ay = m.cy + Math.sign(m.ay - m.cy) * yawLim; m.vy *= -1; }
  if (Math.abs(m.ap) > pitchLim) { m.ap = Math.sign(m.ap) * pitchLim; m.vp *= -1; }
  e.setAngles(t, m.ay, m.ap, m.dist);
}

const tracking: Scenario = {
  id: "tracking", name: "Smooth Tracking", category: "Tracking", mvp: true, tracking: true, skill: "Smooth tracking", duration: 45,
  description: "Keep the crosshair on a target that changes between horizontal, vertical, diagonal and unpredictable movement. No clicking needed.",
  tips: ["Match speed rather than chasing; lead slightly on direction changes.", "'Lost' counts how often you fall off the target."],
  create: () => ({
    init: (e) => {
      const t = e.spawnSphere({ yaw: 0, pitch: 0, angR: 1.3 * e.diff.size, trackable: true, isStatic: false });
      Object.assign(t.meta, { ay: 0, ap: 0, cy: 0, vy: 0, vp: 0, timer: 0, dist: 10 });
    },
    update: (e, dt) => { for (const t of e.targets) if (t.alive) mover(e, t, dt); },
  }),
};

const trackSwitch: Scenario = {
  id: "track-switch", name: "Track Switching", category: "Tracking", tracking: true, switching: true, skill: "Track switching & reacquisition", duration: 60,
  description: "Three moving targets with health. Hold your crosshair on one to drain it, then reacquire the next. Reacquisition time is measured.",
  tips: ["Pick the nearest target after each kill.", "Don't stop the mouse between targets — flow into the next track."],
  create: () => {
    const spawn = (e: Engine) => {
      const ay = e.cam.yaw + e.rand(-30, 30), ap = e.rand(-12, 12);
      const t = e.spawnSphere({ yaw: ay, pitch: ap, angR: 1.2 * e.diff.size, trackable: true, isStatic: false, hp: 0.9 / e.diff.size });
      Object.assign(t.meta, { ay, ap, cy: 0, vy: 0, vp: 0, timer: 0, dist: 10 });
    };
    return {
      init: (e) => { for (let i = 0; i < 3; i++) spawn(e); },
      update: (e, dt) => { for (const t of e.targets) if (t.alive) mover(e, t, dt, 40, 15); },
      onTrackKill: (e) => {
        if (e.lastKillT !== null) e.m.switchTimes.push((e.t - e.lastKillT) * 1000);
        e.lastKillT = e.t; e.reacqPending = e.t; spawn(e);
      },
    };
  },
};

const targetSwitch: Scenario = {
  id: "target-switch", name: "Ordered Target Switch", category: "Switching", mvp: true, switching: true, skill: "Target switching", duration: 60,
  description: "Three targets at mixed distances. Shoot them in numbered order — only the bright target counts. Wrong-target shots are recorded.",
  tips: ["Read the next number before you fire.", "Switch time is measured kill-to-kill."],
  create: () => {
    let seq = 1;
    const spawn = (e: Engine) => {
      const dist = e.rand(5, 25);
      e.spawnSphere({ yaw: e.cam.yaw * 0 + e.rand(-25, 25), pitch: e.rand(-12, 12), angR: (Math.asin(0.28 / dist) * 57.3) * e.diff.size * 1.4, dist, label: String(seq), meta: { seq: seq++ } });
    };
    const refresh = (e: Engine) => {
      const alive = e.targets.filter((t) => t.alive);
      const min = Math.min(...alive.map((t) => t.meta.seq));
      for (const t of alive) t.dim = t.meta.seq !== min;
    };
    return {
      init: (e) => { for (let i = 0; i < 3; i++) spawn(e); refresh(e); },
      canHit: (_e, t) => !t.dim,
      onHit: (e) => { spawn(e); refresh(e); },
    };
  },
};

const clickTiming: Scenario = {
  id: "click-timing", name: "Click Timing", category: "Timing", skill: "Click timing & first-shot precision", duration: 60, accuracyWeight: 2.5,
  description: "Stationary, strafing and briefly exposed targets. Click only when the crosshair is on target; spam is punished by accuracy.",
  tips: ["Let the target come to your crosshair on strafers.", "Brief exposures: prioritise a clean first shot."],
  create: () => {
    let wait = 0.3;
    const spawn = (e: Engine) => {
      const kind = e.pick(["static", "strafe", "brief"]);
      const yaw = e.cam.yaw + e.rand(-18, 18), pitch = e.rand(-8, 8);
      const ttl = kind === "brief" ? 0.75 * e.diff.interval : kind === "strafe" ? 2.5 : 1.6 * e.diff.interval;
      const t = e.spawnSphere({ yaw, pitch, angR: 1.0 * e.diff.size, ttl, isStatic: kind !== "strafe" });
      Object.assign(t.meta, { kind, y0: yaw, p0: pitch, ph: e.rng() * 6, amp: e.rand(4, 9), w: e.rand(2, 3.5) * e.diff.speed });
    };
    return {
      init: () => {},
      update: (e, dt) => {
        const alive = e.targets.some((t) => t.alive);
        if (!alive) { wait -= dt; if (wait <= 0) { spawn(e); wait = 0.35 * e.diff.interval; } }
        for (const t of e.targets) if (t.alive && t.meta.kind === "strafe")
          e.setAngles(t, t.meta.y0 + Math.sin(t.meta.ph + (e.t - t.spawnT) * t.meta.w) * t.meta.amp, t.meta.p0);
      },
    };
  },
};

const angleSwitch: Scenario = {
  id: "angle-switch", name: "Angle Switch & Return", category: "Switching", skill: "Angle switching & recentering", duration: 60,
  description: "A target appears at a random angle; after hitting it, return to the small home target at centre. Trains stopping and recentering.",
  tips: ["The home target is small: settle before clicking.", "Overshoot rate matters more than speed here."],
  create: () => {
    const out = (e: Engine) => {
      const d = e.rand(12, 45), th = e.rng() * Math.PI * 2;
      e.spawnSphere({ yaw: d * Math.cos(th), pitch: clamp(d * Math.sin(th) * 0.45, -22, 22), angR: 1.1 * e.diff.size });
    };
    return {
      init: out,
      onHit: (e, t) => { if (t.meta.home) out(e); else e.spawnSphere({ yaw: 0, pitch: 0, angR: 0.7 * e.diff.size, meta: { home: true } }); },
    };
  },
};

const reaction: Scenario = {
  id: "reaction", name: "Reaction Test", category: "Reaction", reactionOnClick: true, skill: "Reaction time", duration: 45,
  description: "Wait with your crosshair still. A target appears on your crosshair after a random delay — click as soon as you see it. Early clicks are flagged as anticipation.",
  tips: ["Don't guess the timing — early clicks reset the wait.", "Reaction here = target appearance → registered click (includes browser/display latency)."],
  create: () => {
    let waitUntil = 1.5;
    return {
      init: (e) => { e.hint = "WAIT…"; },
      beforeShot: (e) => {
        if (!e.targets.some((t) => t.alive)) { e.m.earlyClicks++; waitUntil = e.t + e.rand(1, 3); e.hint = "TOO EARLY — WAIT…"; return true; }
        return false;
      },
      update: (e) => {
        if (!e.targets.some((t) => t.alive) && e.t >= waitUntil) {
          e.hint = null;
          e.spawnSphere({ yaw: e.cam.yaw + e.rand(-1.5, 1.5), pitch: e.cam.pitch + e.rand(-1, 1), angR: 1.8, ttl: 1.5 });
        }
      },
      onHit: (e) => { waitUntil = e.t + e.rand(1, 3); e.hint = "WAIT…"; },
      onExpire: (e) => { waitUntil = e.t + e.rand(1, 3); e.hint = "WAIT…"; },
    };
  },
};

// ---------------- tactical environment ----------------

interface Corner { yaw: number; dist: number; side: 1 | -1; elev: number; label: string; edge: V3; T: V3; F: V3 }

function buildCorners(e: Engine, n: number, spread = 60): Corner[] {
  e.walls = [];
  e.floor = true;
  const corners: Corner[] = [];
  const step = (spread * 2) / n;
  for (let i = 0; i < n; i++) {
    const yaw = -spread + step * (i + 0.5) + e.rand(-step * 0.2, step * 0.2);
    const dist = e.rand(8, 16);
    const side: 1 | -1 = e.rng() < 0.5 ? 1 : -1;
    const elev = e.rng() < 0.2 ? 1.0 : 0;
    const F = dirFromAngles(yaw, 0);
    const T: V3 = [Math.cos((yaw * Math.PI) / 180), 0, Math.sin((yaw * Math.PI) / 180)];
    const edge: V3 = [F[0] * dist, elev, F[2] * dist];
    const far = vec.add(edge, vec.scale(T, side * 3));
    const w0: V3 = [...edge], w1: V3 = [...far];
    const w2: V3 = [far[0], elev + 3, far[2]], w3: V3 = [edge[0], elev + 3, edge[2]];
    e.walls.push({ p: [w0, w1, w2, w3], shade: e.rng(), guideY: elev + EYE });
    if (elev > 0) {
      const back = vec.add(edge, vec.scale(T, -side * 2.5));
      const b0: V3 = [far[0], 0, far[2]], b1: V3 = [back[0], 0, back[2]];
      e.walls.push({ p: [b1, b0, [far[0], elev, far[2]], [back[0], elev, back[2]]], shade: 0.1 });
    }
    corners.push({ yaw, dist, side, elev, label: String.fromCharCode(65 + i), edge, T, F });
  }
  return corners;
}

function headSpot(c: Corner): V3 { return [c.edge[0], c.elev + EYE, c.edge[2]]; }

/** Samples how still the crosshair stays on the nearest corner's head spot; paused while an enemy is visible. */
function trackHold(e: Engine, corners: Corner[], dt: number) {
  const hold: HoldTracker = (e.state.hold ??= new HoldTracker());
  if (e.targets.some((t) => t.alive && t.hittable !== false)) { hold.finish(); return; }
  let best: [number, number] | null = null, bd = Infinity;
  for (const c of corners) {
    const [h, v] = e.offsetOf(headSpot(c));
    const d = Math.hypot(h, v);
    if (d < bd) { bd = d; best = [h, v]; }
  }
  if (best) hold.update(dt, best[0], best[1]);
}

const holdSummary = (e: Engine): Partial<SessionResult> => {
  const hold = e.state.hold as HoldTracker | undefined;
  if (!hold) return {};
  hold.finish();
  return summarizeHolds(hold.holds);
};

/** Spawn an enemy hidden behind the corner's wall; it peeks out over time. */
function spawnPeeker(e: Engine, c: Corner, moving: boolean): Target {
  const base = vec.add(c.edge, vec.add(vec.scale(c.F, 0.6), vec.scale(c.T, c.side * 0.7)));
  const pos: V3 = [base[0], c.elev + EYE + e.rand(-0.05, 0.05), base[2]];
  const t = e.spawnHumanoid(pos, { isStatic: false, hittable: false });
  Object.assign(t.meta, { c, lat: 0.7, state: "peek", hold: e.rand(0.9, 1.6) * e.diff.interval, moving, visible: false });
  return t;
}

function updatePeeker(e: Engine, t: Target, dt: number, onGone: (t: Target) => void) {
  const m = t.meta, c: Corner = m.c;
  const sp = 4.5 * e.diff.speed;
  if (m.state === "peek") {
    m.lat -= sp * dt;
    if (m.lat <= -0.55) { m.lat = -0.55; m.state = m.moving ? "strafe" : "hold"; m.holdStart = e.t; }
  } else if (m.state === "strafe") {
    m.lat -= sp * 0.5 * dt;
    if (e.t - m.holdStart > m.hold) onGone(t);
  } else if (m.state === "hold" && e.t - m.holdStart > m.hold) onGone(t);
  const base = vec.add(c.edge, vec.add(vec.scale(c.F, 0.6), vec.scale(c.T, c.side * m.lat)));
  t.pos = [base[0], t.pos[1], base[2]];
  if (!m.visible && m.lat < 0.12) {
    m.visible = true; t.hittable = true;
    e.resetTiming(t);
    const [h, v] = e.offsetOf(t.pos);
    m.placementErr = Math.hypot(h, v);
    e.m.placement.push(m.placementErr);
    e.m.placementV.push(Math.abs(v));
  }
}

const crosshairPlacement: Scenario = {
  id: "crosshair-placement", name: "Crosshair Placement", category: "Tactical", tactical: true, skill: "Head-height crosshair placement", duration: 60,
  description: "Enemies peek from random corners with no warning. Keep your crosshair at head height on the most likely angle. Placement error is measured at the moment an enemy becomes visible.",
  tips: ["Follow the dashed head-height guide (toggle in Settings).", "Lower placement error = less adjustment needed after exposure."],
  create: () => {
    let corners: any[] = [], next = 1.2;
    return {
      init: (e) => { corners = buildCorners(e, 5); },
      summary: holdSummary,
      update: (e, dt) => {
        trackHold(e, corners, dt);
        const alive = e.targets.filter((t) => t.alive);
        if (!alive.length && e.t > next) spawnPeeker(e, e.pick(corners), e.rng() < 0.3);
        for (const t of alive) updatePeeker(e, t, dt, (tt) => { tt.alive = false; e.m.expired++; next = e.t + e.rand(0.8, 2); });
      },
      onHit: (e) => { next = e.t + e.rand(0.8, 2); },
    };
  },
};

const preAim: Scenario = {
  id: "pre-aim", name: "Pre-Aim Sequence", category: "Tactical", tactical: true, skill: "Pre-aiming corners", duration: 60,
  description: "Corners are cleared in sequence. The highlighted corner may hold an enemy — pre-aim its edge at head height. Empty corners are cleared by holding your crosshair on them.",
  tips: ["Pre-aim the edge, not the middle of the wall.", "Enemy presence is randomised every lap."],
  create: () => {
    let corners: any[] = [], idx = 0, armedAt = 0, checkT = 0, has = false, spawned = false;
    const arm = (e: Engine) => {
      if (idx >= corners.length) { corners = buildCorners(e, 5); idx = 0; }
      const c = corners[idx];
      e.markers = corners.map((k, i) => ({ pos: [k.edge[0], k.elev + 2.3, k.edge[2]] as V3, label: k.label, active: i === idx }));
      armedAt = e.t + e.rand(0.7, 1.4) * e.diff.interval; has = e.rng() < 0.75; spawned = false; checkT = 0;
      void c;
    };
    const advance = (e: Engine) => { idx++; arm(e); };
    return {
      init: (e) => { corners = buildCorners(e, 5); arm(e); },
      summary: holdSummary,
      update: (e, dt) => {
        trackHold(e, corners, dt);
        const c = corners[idx];
        if (has) {
          if (!spawned && e.t >= armedAt) { spawnPeeker(e, c, false); spawned = true; }
          for (const t of e.targets) if (t.alive) updatePeeker(e, t, dt, (tt) => { tt.alive = false; e.m.expired++; advance(e); });
        } else {
          if (e.angleTo(headSpot(c)) < 4) checkT += dt; else checkT = 0;
          if (checkT > 0.3) advance(e);
        }
      },
      onHit: (e) => advance(e),
    };
  },
};

const angleClearing: Scenario = {
  id: "angle-clearing", name: "Angle Clearing", category: "Tactical", tactical: true, skill: "Clearing one angle at a time", duration: 90,
  description: "Four corners, one or two hold enemies. Check corners by holding your crosshair at their edge. Unchecked enemies may peek while you look elsewhere — that counts as exposure. Review shows skipped angles.",
  tips: ["Clear the closest/most dangerous angle first, one at a time.", "Every round ends with a review of checked and skipped corners."],
  create: () => {
    let corners: any[] = [], enemies = new Set<number>(), checked: number[] = [], checkT: any[] = [], peekAt: any[] = [], round = 0, exposedRound = 0, roundEnd = -1;
    const newRound = (e: Engine) => {
      round++; corners = buildCorners(e, 4); enemies = new Set(); checked = []; checkT = [0, 0, 0, 0]; exposedRound = 0; roundEnd = -1;
      const n = e.rng() < 0.5 ? 1 : 2;
      while (enemies.size < n) enemies.add(Math.floor(e.rng() * 4));
      peekAt = corners.map(() => e.t + e.rand(2.5, 5) * e.diff.interval);
      e.markers = corners.map((k) => ({ pos: [k.edge[0], k.elev + 2.3, k.edge[2]] as V3, label: k.label }));
      e.targets = [];
    };
    const peek = (e: Engine, i: number) => {
      if (!enemies.has(i)) return;
      enemies.delete(i);
      const t = spawnPeeker(e, corners[i], false);
      t.meta.idx = i;
      if (e.angleTo(headSpot(corners[i])) > 12) { e.m.exposed++; exposedRound++; }
    };
    const endRound = (e: Engine) => {
      const skipped = corners.map((_, i) => i).filter((i) => !checked.includes(i));
      e.m.skipped += skipped.length;
      e.review.push(`Round ${round}: checked ${checked.map((i) => corners[i].label).join("→") || "none"}` +
        (skipped.length ? `, skipped ${skipped.map((i) => corners[i].label).join(", ")}` : ", all angles cleared") +
        (exposedRound ? `, caught off-angle ${exposedRound}×` : ""));
      roundEnd = e.t;
    };
    return {
      init: newRound,
      summary: holdSummary,
      update: (e, dt) => {
        trackHold(e, corners, dt);
        if (roundEnd >= 0) { if (e.t - roundEnd > 0.8) newRound(e); return; }
        corners.forEach((c, i) => {
          if (!checked.includes(i)) {
            if (e.angleTo(headSpot(c)) < 5) checkT[i] += dt; else checkT[i] = 0;
            if (checkT[i] > 0.25) { checked.push(i); e.markers[i]!.active = true; if (enemies.has(i)) peek(e, i); }
          }
          if (enemies.has(i) && e.t > peekAt[i]) peek(e, i);
        });
        for (const t of e.targets) if (t.alive) updatePeeker(e, t, dt, (tt) => { tt.alive = false; e.m.expired++; });
        if (enemies.size === 0 && !e.targets.some((t) => t.alive)) {
          // continue until all corners are checked or 1.2s idle after last enemy
          if (checked.length === corners.length || e.state.idle === undefined) e.state.idle = e.t;
          if (checked.length === corners.length || e.t - e.state.idle > 1.5) { e.state.idle = undefined; endRound(e); }
        }
      },
    };
  },
};

const firstBullet: Scenario = {
  id: "first-bullet", name: "First-Bullet Accuracy", category: "Tactical", tactical: true, skill: "Accurate single taps", duration: 60, accuracyWeight: 2.5,
  description: "Humanoid targets at varied range. Taps before your configured Vandal/Phantom training reset get heavy simulated spread — tap, don't spray.",
  tips: ["Aim for the head; headshot rate is tracked separately.", "Rushed shots (inside recovery) are counted."],
  create: () => {
    const spawn = (e: Engine) => {
      const d = e.rand(8, 30), yaw = e.rand(-25, 25);
      const F = dirFromAngles(yaw, 0);
      const t = e.spawnHumanoid([F[0] * d, EYE + e.rand(-0.1, 0.1), F[2] * d]);
      t.r = 0.13 * e.diff.size;
    };
    return {
      init: (e) => { e.floor = true; spawn(e); },
      beforeShot: (e) => { if (tapRemainingMs(e.t, e.lastShotT, e.o.settings.combat.resetMs) > 0) e.m.rushedShots++; return false; },
      spread: (e) => (tapRemainingMs(e.t, e.lastShotT, e.o.settings.combat.resetMs) > 0 ? 2.5 : 0),
      onHit: (e) => spawn(e),
    };
  },
};

const movement: Scenario = {
  id: "movement", name: "Move, Stop, Shoot", category: "Tactical", tactical: true, movement: true, skill: "Stopping before firing", duration: 60,
  description: "Strafe with WASD. Shots fired above the accuracy speed threshold get spread. Tap the opposite key to brake faster. Physics are a configurable approximation, not Valorant's engine.",
  tips: ["Watch the speed bar: green = accurate.", "Results split accuracy into stopped vs moving shots."],
  create: () => {
    const spawn = (e: Engine) => {
      const d = e.rand(10, 20), yaw = e.rand(-30, 30);
      const F = dirFromAngles(yaw, 0);
      e.spawnHumanoid([F[0] * d, EYE, F[2] * d]).r = 0.13 * e.diff.size;
    };
    return {
      init: (e) => { e.floor = true; spawn(e); spawn(e); },
      spread: (e) => {
        const mv = e.o.settings.movement, frac = e.speedNow / mv.maxSpeed;
        return movementAccurate(e.speedNow, mv.maxSpeed, mv.accurateFraction) ? 0 : mv.moveSpread * frac;
      },
      onHit: (e) => spawn(e),
    };
  },
};


// ---------------- recoil, strafing and peeking drills ----------------

const burstReset: Scenario = {
  id: "burst-reset", name: "Burst & Reset", category: "Tactical", tactical: true, accuracyWeight: 2.5,
  skill: "2–3 bullet bursts and recoil control", duration: 60,
  description: "A dummy that takes several hits. Fire controlled 2–3 bullet bursts, then wait for the reset bar before the next one. From the second bullet your view climbs (training recoil) and from the third it blooms — pull down to stay on the head. Results show the hit rate of every bullet.",
  tips: ["Aim a little low on the chest so the climb carries you to the head.", "Spraying past 3 bullets is counted — stop and reset.", "Weapon and reset time come from Settings → Gameplay (training presets, not game data)."],
  create: () => {
    const tracker = new BurstTracker();
    let idx = 0, active = false;
    const place = (e: Engine) => {
      for (const t of e.targets) e.kill(t);
      const d = e.rand(8, 22), yaw = e.rand(-25, 25), F = dirFromAngles(yaw, 0);
      const t = e.spawnHumanoid([F[0] * d, EYE + e.rand(-0.1, 0.1), F[2] * d]);
      t.r = 0.13 * e.diff.size;
      t.meta.fresh = true;
      active = false;
    };
    return {
      init: (e) => { e.floor = true; place(e); },
      beforeShot: (e) => { idx = tracker.shot(e.t, e.o.settings.combat.resetMs); active = true; return false; },
      spread: (e) => burstSpread(e.o.settings.combat.weapon, idx),
      keepAlive: () => true,
      onHit: (e, t) => {
        tracker.hit();
        if (idx === 0 && t.meta.fresh) { e.m.acq.push((e.t - t.spawnT) * 1000); t.meta.fresh = false; }
      },
      afterShot: (e) => {
        const kick = recoilKick(e.o.settings.combat.weapon, idx);
        e.cam.pitch = Math.max(-89, Math.min(89, e.cam.pitch + kick.pitch));
        e.cam.yaw += kick.yaw;
      },
      update: (e) => {
        if (active && e.t - e.lastShotT > e.o.settings.combat.resetMs / 1000 + 0.45) place(e);
      },
      summary: () => {
        const b = tracker.summary();
        return { burstHit1: b.hit1, burstHit2: b.hit2, burstHit3: b.hit3, burstFalloff: b.falloff, burstSprays: b.sprays, burstFullHits: b.fullHits };
      },
    };
  },
};

const strafeDuel: Scenario = {
  id: "strafe-duel", name: "Counter-Strafe Duel", category: "Tactical", tactical: true, accuracyWeight: 2,
  skill: "Shooting the moment a strafing enemy stops", duration: 60,
  description: "An enemy strafes ADAD and counter-strafes to a stop before peeking its next direction. A moving target is hard to hit; a stopped one is free. Wait for the stop and fire as it lands. Results show how many shots you took in the stop window and how fast.",
  tips: ["Don't chase the moving body — pre-aim where it will stop.", "Stop → shot is measured from the moment the bot drops below the accurate-speed threshold.", "Acquisition is timed from the bot's most recent stop."],
  create: () => {
    let bot: StrafeBot | null = null, target: Target | null = null, dist = 14, lastShotStopped = false;
    const stats = { shots: 0, stopShots: 0, stopHits: 0, movingHits: 0, stopMs: [] as number[] };
    const spawn = (e: Engine) => {
      dist = e.rand(10, 20);
      const range = 4;
      bot = new StrafeBot({
        ...DEFAULT_STRAFE, range, maxSpeed: DEFAULT_STRAFE.maxSpeed * e.diff.speed,
        stopHold: [DEFAULT_STRAFE.stopHold[0] * e.diff.interval, DEFAULT_STRAFE.stopHold[1] * e.diff.interval],
      }, e.rng);
      target = e.spawnHumanoid([0, EYE, -dist], { isStatic: false });
      target.r = 0.13 * e.diff.size;
    };
    let wasStopped = false;
    return {
      init: (e) => { e.floor = true; spawn(e); wasStopped = false; },
      update: (e, dt) => {
        if (!bot || !target?.alive) return;
        bot.update(dt, e.t);
        target.pos = [bot.x, EYE, -dist];
        const stopped = bot.stopped;
        if (stopped && !wasStopped) e.resetTiming(target);
        wasStopped = stopped;
      },
      beforeShot: (e) => {
        stats.shots++;
        const ms = bot?.msSinceStop(e.t) ?? null;
        lastShotStopped = ms !== null;
        if (ms !== null) { stats.stopShots++; stats.stopMs.push(ms); }
        return false;
      },
      onHit: (e) => {
        if (lastShotStopped) stats.stopHits++; else stats.movingHits++;
        spawn(e); wasStopped = false;
      },
      summary: () => ({
        stopShotRate: stats.shots ? stats.stopShots / stats.shots : null,
        stopToShotMs: median(stats.stopMs),
        stopHits: stats.stopHits,
        strafeMovingHits: stats.movingHits,
      }),
    };
  },
};

const peekDuel: Scenario = {
  id: "peek-duel", name: "Peek Duel", category: "Tactical", tactical: true, accuracyWeight: 2,
  skill: "Holding an angle against shoulder and jiggle peeks", duration: 75,
  description: "Enemies bait with a shoulder peek (out, back, then commit) or a jiggle peek (out-in-out-in, then commit). Hold your crosshair on the edge at head height and shoot what is actually exposed — shots at a hidden enemy are counted as wasted. Quick-peek hits are the hard ones.",
  tips: ["Keep the crosshair still on the edge; the peek will come to you.", "Don't swing at a hidden enemy — wasted shots are tracked.", "Placement error is measured every time the enemy becomes visible, plus how still you held the angle."],
  create: () => {
    let corners: Corner[] = [], next = 1, cur: { t: Target; bot: PeekBot; c: Corner; exposed: boolean } | null = null;
    const stats = { quick: 0, commit: 0, hidden: 0 };
    const place = (c: Corner, lat: number): V3 => {
      const b = vec.add(c.edge, vec.add(vec.scale(c.F, 0.6), vec.scale(c.T, c.side * lat)));
      return [b[0], c.elev + EYE, b[2]];
    };
    const spawn = (e: Engine) => {
      const c = e.pick(corners), kind = e.rng() < 0.5 ? "shoulder" : "jiggle";
      const bot = new PeekBot(peekPattern(kind, e.rng, e.diff.interval), 8 * e.diff.speed);
      const t = e.spawnHumanoid(place(c, 0.7), { isStatic: false, hittable: false });
      cur = { t, bot, c, exposed: false };
    };
    const schedule = (e: Engine) => { cur = null; next = e.t + e.rand(0.6, 1.4); };
    return {
      init: (e) => { corners = buildCorners(e, 3, 50); },
      summary: (e) => ({ ...holdSummary(e), quickPeekHits: stats.quick, commitPeekHits: stats.commit, hiddenShots: stats.hidden }),
      beforeShot: () => { if (cur && !cur.bot.exposed) stats.hidden++; return false; },
      onHit: (e) => { if (cur?.bot.committed) stats.commit++; else stats.quick++; schedule(e); },
      update: (e, dt) => {
        trackHold(e, corners, dt);
        if (!cur) { if (e.t >= next) spawn(e); return; }
        const { t, bot, c } = cur;
        bot.update(dt);
        t.pos = place(c, 0.7 - 1.25 * bot.p);
        if (bot.exposed && !cur.exposed) {
          t.hittable = true;
          e.resetTiming(t);
          const [h, v] = e.offsetOf(t.pos);
          t.meta.placementErr = Math.hypot(h, v);
          e.m.placement.push(t.meta.placementErr);
          e.m.placementV.push(Math.abs(v));
        } else if (!bot.exposed && cur.exposed) t.hittable = false;
        cur.exposed = bot.exposed;
        if (bot.done) { t.alive = false; e.m.expired++; schedule(e); }
      },
    };
  },
};

const MAX_CALIBRATION_TRIALS = 10;
const moveCalibrate: Scenario = {
  id: "move-calibrate", name: "Movement Feel Calibration", category: "Tactical", movement: true, blindMovement: true,
  skill: "Matching the trainer's stop threshold to your in-game feel", duration: 90,
  description: "Strafe to full speed with A/D, then counter-strafe and click the instant you would trust a shot to be accurate. There is no speed marker — this measures your feel. After 5+ trials you can apply the result to the movement simulation.",
  tips: ["Move exactly like you do in-game: tap the opposite key to counter-strafe.", "Click once per stop. Clicks before you've reached full speed are ignored.", "Nothing changes until you press Apply on the results screen."],
  create: () => {
    const trials: CalibrationTrial[] = [];
    let armed = false, decelAt: number | null = null;
    return {
      init: (e) => { e.floor = true; e.hint = "STRAFE (A / D) TO FULL SPEED"; },
      update: (e) => {
        if (trials.length >= MAX_CALIBRATION_TRIALS) return;
        const f = e.speedNow / e.o.settings.movement.maxSpeed;
        if (!armed) {
          if (f >= 0.95) { armed = true; decelAt = null; e.hint = "NOW STOP — CLICK WHEN YOU'D TRUST YOUR SHOT"; }
        } else if (decelAt === null && f < 0.9) decelAt = e.t;
      },
      beforeShot: (e) => {
        if (trials.length >= MAX_CALIBRATION_TRIALS) { e.hint = "ENOUGH TRIALS — PRESS ESC OR WAIT FOR THE TIMER"; return true; }
        if (!armed || decelAt === null) { e.hint = "REACH FULL SPEED, THEN STOP, THEN CLICK"; return true; }
        trials.push({ fraction: Math.min(1, e.speedNow / e.o.settings.movement.maxSpeed), ms: (e.t - decelAt) * 1000 });
        armed = false; decelAt = null;
        e.hint = trials.length >= MAX_CALIBRATION_TRIALS ? "DONE — PRESS ESC OR WAIT FOR THE TIMER" : `TRIAL ${trials.length}/${MAX_CALIBRATION_TRIALS} — STRAFE AGAIN`;
        return true;
      },
      summary: () => {
        const c = summarizeCalibration(trials);
        return { calibTrials: c.trials, calibFraction: c.fraction, calibStopMs: c.stopMs };
      },
    };
  },
};

export const SCENARIOS: Scenario[] = [
  precision, flick, tracking, targetSwitch, passive, vertical, trackSwitch, clickTiming, angleSwitch, reaction,
  crosshairPlacement, preAim, angleClearing, firstBullet, movement,
  burstReset, strafeDuel, peekDuel, moveCalibrate,
];

export const getScenario = (id: string) => SCENARIOS.find((s) => s.id === id);
