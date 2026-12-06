// Headless integration tests: the real Engine and scenarios, stepped by hand with exact aiming.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Engine, EYE, R2D, type EngineOpts, type V3 } from "@/game/engine";
import { getScenario } from "@/game/scenarios";
import { DEFAULT_SETTINGS, type SessionResult } from "@/lib/store";

type Internals = { step(dt: number): void; shoot(): void; basis(): void };

let canvas: HTMLCanvasElement;
let engines: Engine[] = [];

beforeEach(() => {
  canvas = document.createElement("canvas");
  const noop = new Proxy({}, { get: () => () => {}, set: () => true });
  vi.spyOn(canvas, "getContext").mockReturnValue(noop as unknown as CanvasRenderingContext2D);
  vi.stubGlobal("requestAnimationFrame", () => 0);
  vi.stubGlobal("cancelAnimationFrame", () => {});
  Object.defineProperty(document, "pointerLockElement", { get: () => canvas, configurable: true });
  Object.defineProperty(document, "exitPointerLock", {
    value: () => {},
    configurable: true,
    writable: true,
  });
});

afterEach(() => {
  for (const e of engines) e.destroy();
  engines = [];
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  Reflect.deleteProperty(document, "pointerLockElement");
  Reflect.deleteProperty(document, "exitPointerLock");
});

function make(id: string, seed = 7, settings = DEFAULT_SETTINGS, extra: Partial<EngineOpts> = {}) {
  const e = new Engine(canvas, {
    settings,
    scenario: getScenario(id)!,
    difficulty: "medium",
    diff: { size: 1, speed: 1, interval: 1 },
    duration: 600,
    seed,
    benchmark: false,
    onPhase: () => {},
    onHud: () => {},
    onEnd: () => {},
    ...extra,
  });
  engines.push(e);
  e.phase = "play";
  return e;
}
const step = (e: Engine, seconds: number, dt = 1 / 120) => {
  for (let t = 0; t < seconds; t += dt) (e as unknown as Internals).step(dt);
};
const shoot = (e: Engine) => (e as unknown as Internals).shoot();
function aimAt(e: Engine, p: V3) {
  const d: V3 = [p[0] - e.cam.pos[0], p[1] - e.cam.pos[1], p[2] - e.cam.pos[2]];
  e.cam.yaw = Math.atan2(d[0], -d[2]) * R2D;
  e.cam.pitch = Math.asin(d[1] / Math.hypot(d[0], d[1], d[2])) * R2D;
  (e as unknown as Internals).basis(); // the engine refreshes this every frame; do it by hand
}
const alive = (e: Engine) => e.targets.filter((t) => t.alive);
const result = (e: Engine): SessionResult => e.summarize();

describe("Burst & Reset drill", () => {
  it("keeps the dummy up, records per-bullet hits, and kicks the view upward", () => {
    const e = make("burst-reset");
    const dummy = alive(e)[0]!;
    dummy.pos = [0, EYE, -10];
    aimAt(e, dummy.pos);
    const pitch0 = e.cam.pitch;
    shoot(e);
    expect(alive(e)[0]).toBe(dummy); // still standing after a hit
    expect(e.cam.pitch).toBeGreaterThan(pitch0); // recoil climb after the shot
    step(e, 0.1);
    aimAt(e, dummy.pos);
    shoot(e);
    step(e, 0.1);
    aimAt(e, dummy.pos);
    shoot(e);
    const r = result(e);
    expect(r.shots).toBe(3);
    expect(r.hits).toBe(3);
    expect(r.burstHit1).toBe(1);
    expect(r.burstHit2).toBe(1);
    expect(r.burstFullHits).toBe(1);
    expect(r.burstSprays).toBe(0);
  });

  it("loses later bullets at range when the climb is not pulled down", () => {
    const e = make("burst-reset");
    const dummy = alive(e)[0]!;
    dummy.pos = [0, EYE, -22];
    aimAt(e, dummy.pos);
    shoot(e);
    step(e, 0.1);
    shoot(e);
    step(e, 0.1);
    shoot(e); // never re-aims
    const r = result(e);
    expect(r.burstHit1).toBe(1);
    expect(r.burstHit2).toBe(0);
    expect(r.burstFalloff).toBeGreaterThan(0.5);
  });

  it("flags sprays and relocates the dummy after the reset", () => {
    const e = make("burst-reset");
    const dummy = alive(e)[0]!;
    dummy.pos = [0, EYE, -10];
    for (let i = 0; i < 5; i++) {
      aimAt(e, dummy.pos);
      shoot(e);
      step(e, 0.08);
    }
    expect(result(e).burstSprays).toBe(1);
    step(e, 1.2);
    expect(alive(e)[0]).not.toBe(dummy); // moved on after the reset window
  });
});

describe("Counter-Strafe Duel drill", () => {
  it("scores a shot at the stop versus a shot at a moving bot", () => {
    const e = make("strafe-duel");
    const bot = () => alive(e)[0]!;
    // wait until the bot has stopped for a moment, then shoot it
    let guard = 0;
    while (guard++ < 6000) {
      step(e, 1 / 120);
      const t = bot();
      if (e.state && Math.abs(t.pos[0]) >= 0 && t.meta) {
        // the bot exposes its stop through resetTiming; use position stillness instead
        const before = t.pos[0];
        step(e, 1 / 120);
        if (Math.abs(bot().pos[0] - before) < 1e-9) break;
      }
    }
    expect(guard).toBeLessThan(6000);
    step(e, 0.05);
    aimAt(e, bot().pos);
    shoot(e);
    let r = result(e);
    expect(r.hits).toBe(1);
    expect(r.stopHits).toBe(1);
    expect(r.stopShotRate).toBe(1);
    expect(r.stopToShotMs).not.toBeNull();

    // now fire while the new bot is still running
    step(e, 0.2);
    const t = bot();
    aimAt(e, t.pos);
    shoot(e);
    r = result(e);
    expect(r.shots).toBe(2);
    expect(r.stopShotRate).toBeLessThan(1);
  });

  it("keeps the bot inside its lane for a long run", () => {
    const e = make("strafe-duel", 3);
    let max = 0;
    for (let i = 0; i < 120 * 40; i++) {
      step(e, 1 / 120);
      max = Math.max(max, Math.abs(alive(e)[0]!.pos[0]));
    }
    expect(max).toBeLessThan(5);
  });
});

describe("Peek Duel drill", () => {
  it("keeps the enemy hidden at first and counts shots at nothing", () => {
    const e = make("peek-duel");
    step(e, 1.05);
    const t = alive(e)[0]!;
    expect(t.hittable).toBe(false);
    shoot(e);
    expect(result(e).hiddenShots).toBe(1);
  });

  it("registers hits on quick and committed peeks, with placement error recorded", () => {
    const e = make("peek-duel", 5);
    let quick = 0,
      commit = 0;
    for (let round = 0; round < 8; round++) {
      // run until an enemy becomes hittable, then shoot it
      let guard = 0;
      while (guard++ < 120 * 8) {
        step(e, 1 / 120);
        const t = alive(e).find((x) => x.hittable);
        if (t) {
          step(e, 0.03);
          aimAt(e, t.pos);
          shoot(e);
          break;
        } // a human needs a few frames to react
      }
      const r = result(e);
      quick = r.quickPeekHits ?? 0;
      commit = r.commitPeekHits ?? 0;
      step(e, 2.5); // let the next one come
    }
    expect(quick + commit).toBeGreaterThanOrEqual(5);
    expect(result(e).placementErr).not.toBeNull();
  });
});

describe("Hold drift tracking", () => {
  it("records a still hold on a corner and a wobbling hold as more jittery", () => {
    const steady = make("pre-aim", 9);
    const spot = (e: Engine): V3 => {
      const q = e.walls[0]!.p[0];
      return [q[0], q[1] + EYE, q[2]];
    };
    // remove any enemy chance: just hold the first corner's head spot
    aimAt(steady, spot(steady));
    step(steady, 3);
    const a = result(steady);
    expect(a.holdCount).toBeGreaterThanOrEqual(1);
    expect(a.holdJitter!).toBeLessThan(0.5);
    expect(a.holdErr!).toBeLessThan(0.5);

    const wobbly = make("pre-aim", 9);
    const s = spot(wobbly);
    for (let i = 0; i < 360; i++) {
      aimAt(wobbly, s);
      wobbly.cam.yaw += Math.sin(i * 0.5) * 1.5;
      wobbly.cam.pitch += Math.cos(i * 0.4) * 1.2;
      step(wobbly, 1 / 120);
    }
    const b = result(wobbly);
    expect(b.holdCount).toBeGreaterThanOrEqual(1);
    expect(b.holdJitter!).toBeGreaterThan(a.holdJitter! + 2);
  });

  it("reports a low hold as a positive vertical bias", () => {
    const e = make("pre-aim", 9);
    const q = e.walls[0]!.p[0];
    aimAt(e, [q[0], q[1] + EYE + 0.4, q[2]]); // crosshair below the spot
    // 'below' = spot above the crosshair: aim at a point lower than the spot
    aimAt(e, [q[0], q[1] + EYE - 0.4, q[2]]);
    step(e, 3);
    expect(result(e).holdBiasV!).toBeGreaterThan(0.5);
  });
});

describe("Movement calibration drill", () => {
  it("ignores clicks until full speed, then records the speed fraction at the click", () => {
    const e = make("move-calibrate");
    const max = DEFAULT_SETTINGS.movement.maxSpeed;
    shoot(e); // too early: no trial
    expect(result(e).calibTrials).toBe(0);
    for (let trial = 0; trial < 6; trial++) {
      e.cam.vel = [max, 0, 0];
      step(e, 1 / 120); // armed at full speed
      // brake until under 20% of max, then click
      let guard = 0;
      while (e.speedNow / max > 0.2 && guard++ < 600) {
        e.cam.vel[0] *= 0.93;
        step(e, 1 / 120);
      }
      shoot(e);
    }
    const r = result(e);
    expect(r.calibTrials).toBe(6);
    expect(r.calibFraction!).toBeGreaterThan(0.08);
    expect(r.calibFraction!).toBeLessThan(0.3);
    expect(r.calibStopMs!).toBeGreaterThan(0);
    expect(r.shots).toBe(0); // calibration clicks are not shots
  });

  it("returns no calibration with too few trials", () => {
    const e = make("move-calibrate");
    expect(result(e).calibFraction).toBeNull();
  });
});

describe("Engine sound hooks", () => {
  it("plays the gunshot on every shot and the kill sound only on kills", async () => {
    const { Sfx } = await import("@/game/feedback");
    const shot = vi.spyOn(Sfx.prototype, "shot");
    const kill = vi.spyOn(Sfx.prototype, "kill");
    const burst = make("burst-reset");
    const dummy = alive(burst)[0]!;
    dummy.pos = [0, EYE, -10];
    aimAt(burst, dummy.pos);
    shoot(burst); // hit, but the dummy stays up
    expect(shot).toHaveBeenCalledTimes(1);
    expect(kill).not.toHaveBeenCalled();

    const strafe = make("strafe-duel");
    step(strafe, 0.05);
    aimAt(strafe, alive(strafe)[0]!.pos);
    shoot(strafe); // kills the bot
    expect(shot).toHaveBeenCalledTimes(2);
    expect(kill).toHaveBeenCalledTimes(1);
  });
});

describe("Weapon viewmodel hook", () => {
  it("notifies the viewmodel once per shot, hit or miss", () => {
    let shots = 0;
    const e = make("burst-reset", 7, DEFAULT_SETTINGS, { onShot: () => shots++ });
    const dummy = alive(e)[0]!;
    dummy.pos = [0, EYE, -10];
    aimAt(e, dummy.pos);
    shoot(e);
    e.cam.yaw += 40;
    (e as unknown as { basis(): void }).basis();
    shoot(e);
    expect(shots).toBe(2);
  });

  it("uses the gunshot that matches the chosen skin", async () => {
    const { Sfx } = await import("@/game/feedback");
    const seen: string[] = [];
    vi.spyOn(Sfx.prototype, "shot").mockImplementation(function (this: {
      s: { shotSound: string };
    }) {
      seen.push(this.s.shotSound);
    });
    const settings = {
      ...DEFAULT_SETTINGS,
      viewmodel: { enabled: true, skin: "aurora", hand: "right" as const },
    };
    const e = make("burst-reset", 7, settings);
    shoot(e);
    expect(seen).toEqual(["plasma"]);
  });
});
