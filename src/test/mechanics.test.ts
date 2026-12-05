import { describe, expect, it } from "vitest";
import {
  BurstTracker,
  burstSpread,
  counterStrafeMs,
  DEFAULT_STRAFE,
  frictionForStopTime,
  HoldTracker,
  PeekBot,
  peekPattern,
  recoilKick,
  StrafeBot,
  summarizeCalibration,
  summarizeHolds,
} from "@/game/mechanics";
import { getScenario, SCENARIOS } from "@/game/scenarios";

function seeded(seed = 1) {
  let a = seed;
  return () => {
    a = (a * 1664525 + 1013904223) % 4294967296;
    return a / 4294967296;
  };
}

describe("burst recoil", () => {
  it("keeps the first bullets laser accurate and blooms from the third", () => {
    expect(burstSpread("vandal", 0)).toBe(0);
    expect(burstSpread("vandal", 1)).toBe(0);
    expect(burstSpread("vandal", 2)).toBeGreaterThan(0);
    expect(burstSpread("vandal", 99)).toBeLessThanOrEqual(2.5);
  });

  it("climbs upward and repeats the last kick for long sprays", () => {
    expect(recoilKick("vandal", 0).pitch).toBeGreaterThan(0);
    expect(recoilKick("vandal", 20)).toEqual(recoilKick("vandal", 3));
    expect(recoilKick("phantom", 1).pitch).toBeLessThan(recoilKick("vandal", 1).pitch);
  });
});

describe("BurstTracker", () => {
  it("groups shots inside the reset window and restarts after it", () => {
    const t = new BurstTracker();
    expect(t.shot(0, 400)).toBe(0);
    expect(t.shot(0.1, 400)).toBe(1);
    expect(t.shot(0.2, 400)).toBe(2);
    expect(t.shot(1, 400)).toBe(0);
  });

  it("reports per-bullet hit rates, falloff, full-hit bursts and sprays", () => {
    const t = new BurstTracker();
    // burst 1: 3 bullets, hit hit miss
    t.shot(0, 400);
    t.hit();
    t.shot(0.1, 400);
    t.hit();
    t.shot(0.2, 400);
    // burst 2: 2 bullets, both hit
    t.shot(2, 400);
    t.hit();
    t.shot(2.1, 400);
    t.hit();
    // burst 3: 5 bullets (spray), first hit only
    t.shot(4, 400);
    t.hit();
    for (let i = 1; i < 5; i++) t.shot(4 + i * 0.1, 400);
    const s = t.summary();
    expect(s.bursts).toBe(3);
    expect(s.hit1).toBe(1);
    expect(s.hit2).toBeCloseTo(2 / 3);
    expect(s.hit3).toBeCloseTo(0);
    expect(s.falloff).toBeCloseTo(1 - (2 / 3 + 0) / 2);
    expect(s.fullHits).toBe(1);
    expect(s.sprays).toBe(1);
  });

  it("leaves rates empty when nothing was fired", () => {
    const s = new BurstTracker().summary();
    expect(s.hit1).toBeNull();
    expect(s.falloff).toBeNull();
    expect(s.bursts).toBe(0);
  });
});

describe("StrafeBot", () => {
  it("strafes, stops completely, and never leaves its range", () => {
    const bot = new StrafeBot(DEFAULT_STRAFE, seeded(7));
    const dt = 1 / 120;
    let stoppedFrames = 0,
      fastFrames = 0,
      maxX = 0;
    for (let i = 0; i < 120 * 30; i++) {
      bot.update(dt, i * dt);
      if (bot.stopped) stoppedFrames++;
      if (bot.speed > DEFAULT_STRAFE.maxSpeed * 0.9) fastFrames++;
      maxX = Math.max(maxX, Math.abs(bot.x));
    }
    expect(stoppedFrames).toBeGreaterThan(120); // stands still for real stretches
    expect(fastFrames).toBeGreaterThan(120); // and also reaches full speed
    expect(maxX).toBeLessThanOrEqual(DEFAULT_STRAFE.range + 0.3 + 1e-9);
    expect(bot.speed).toBeLessThanOrEqual(DEFAULT_STRAFE.maxSpeed + 1e-9);
  });

  it("reports time since the stop only while stopped", () => {
    const bot = new StrafeBot(
      { ...DEFAULT_STRAFE, runTime: [0.2, 0.2], stopHold: [0.5, 0.5] },
      seeded(3),
      1,
    );
    const dt = 1 / 120;
    let t = 0,
      firstStop: number | null = null,
      sawMoving = false;
    for (; t < 3; t += dt) {
      bot.update(dt, t);
      if (!bot.stopped && t > 0.05) sawMoving = true;
      if (sawMoving && bot.stopped && firstStop === null) firstStop = t;
      if (firstStop !== null && Math.abs(t - (firstStop + 0.1)) < dt / 2) {
        expect(bot.msSinceStop(t)).toBeGreaterThan(80);
        expect(bot.msSinceStop(t)).toBeLessThan(130);
      }
    }
    expect(firstStop).not.toBeNull();
    const moving = new StrafeBot(DEFAULT_STRAFE, seeded(2), 1);
    for (let i = 0; i < 20; i++) moving.update(1 / 120, i / 120);
    expect(moving.stopped).toBe(false);
    expect(moving.msSinceStop(0.2)).toBeNull();
  });

  it("is deterministic for a given seed", () => {
    const run = () => {
      const bot = new StrafeBot(DEFAULT_STRAFE, seeded(11));
      for (let i = 0; i < 600; i++) bot.update(1 / 60, i / 60);
      return bot.x;
    };
    expect(run()).toBe(run());
  });
});

describe("PeekBot", () => {
  const simulate = (bot: PeekBot) => {
    const dt = 1 / 240;
    const windows: { start: number; end: number; committed: boolean }[] = [];
    let open: { start: number; committed: boolean } | null = null;
    for (let t = 0; t < 10 && !bot.done; t += dt) {
      bot.update(dt);
      if (bot.exposed && !open) open = { start: t, committed: bot.committed };
      if (!bot.exposed && open) {
        windows.push({ start: open.start, end: t, committed: open.committed });
        open = null;
      }
      if (open && bot.committed) open.committed = true;
    }
    if (open) windows.push({ start: open.start, end: 10, committed: true });
    return windows;
  };

  it("shoulder peek flashes once quickly, then commits", () => {
    const windows = simulate(new PeekBot(peekPattern("shoulder", seeded(1))));
    expect(windows.length).toBe(2);
    expect(windows[0]!.end - windows[0]!.start).toBeLessThan(0.3);
    expect(windows[1]!.committed).toBe(true);
    expect(windows[1]!.end - windows[1]!.start).toBeGreaterThan(0.6);
  });

  it("jiggle peek exposes three times, only the last committed", () => {
    const windows = simulate(new PeekBot(peekPattern("jiggle", seeded(2))));
    expect(windows.length).toBe(3);
    expect(windows.slice(0, 2).every((w) => w.end - w.start < 0.2)).toBe(true);
    expect(windows[2]!.committed).toBe(true);
  });

  it("finishes and stays hidden before the first open segment", () => {
    const bot = new PeekBot(peekPattern("shoulder", seeded(3)));
    bot.update(0.1);
    expect(bot.exposed).toBe(false);
    for (let i = 0; i < 2000; i++) bot.update(0.01);
    expect(bot.done).toBe(true);
  });
});

describe("HoldTracker", () => {
  const feed = (
    hold: HoldTracker,
    seconds: number,
    fn: (t: number) => [number, number],
    dt = 1 / 60,
  ) => {
    for (let t = 0; t < seconds; t += dt) hold.update(dt, ...fn(t));
  };

  it("measures a steady hold as low jitter and the right height bias", () => {
    const hold = new HoldTracker();
    feed(hold, 2, () => [0, 1]); // spot 1° above the crosshair => held low
    hold.finish();
    const s = summarizeHolds(hold.holds);
    expect(s.holdCount).toBe(1);
    expect(s.holdJitter).toBeCloseTo(0, 1);
    expect(s.holdErr).toBeCloseTo(1, 1);
    expect(s.holdBiasV).toBeCloseTo(1, 1);
  });

  it("measures a wobbling hold as higher jitter", () => {
    const steady = new HoldTracker(),
      wobble = new HoldTracker();
    feed(steady, 2, () => [0.2, 0.2]);
    feed(wobble, 2, (t) => [Math.sin(t * 12) * 1.5, Math.cos(t * 9) * 1.2]);
    steady.finish();
    wobble.finish();
    expect(summarizeHolds(wobble.holds).holdJitter!).toBeGreaterThan(
      summarizeHolds(steady.holds).holdJitter! + 3,
    );
  });

  it("ends a hold when the crosshair leaves, and ignores brief passes", () => {
    const hold = new HoldTracker();
    feed(hold, 1, () => [0, 0]);
    feed(hold, 0.5, () => [30, 0]); // flicked away
    feed(hold, 0.2, () => [0, 0]); // too short to settle
    hold.finish();
    expect(hold.holds.length).toBe(1);
    expect(summarizeHolds([])).toEqual({
      holdCount: 0,
      holdJitter: null,
      holdErr: null,
      holdBiasV: null,
    });
  });
});

describe("movement calibration", () => {
  it("needs at least five trials and clamps the threshold", () => {
    expect(summarizeCalibration([{ fraction: 0.2, ms: 100 }]).fraction).toBeNull();
    const trials = [0.02, 0.03, 0.01, 0.02, 0.02].map((fraction) => ({ fraction, ms: 90 }));
    expect(summarizeCalibration(trials).fraction).toBe(0.08);
    const mid = [0.2, 0.3, 0.25, 0.22, 0.4].map((fraction, i) => ({ fraction, ms: 100 + i * 10 }));
    const r = summarizeCalibration(mid);
    expect(r.fraction).toBeCloseTo(0.25);
    expect(r.stopMs).toBe(120);
  });

  it("fits friction so a counter-strafe takes the requested time", () => {
    const mv = { maxSpeed: 5.4, accel: 45 };
    const fraction = 0.25;
    for (const target of [35, 50, 70]) {
      const friction = frictionForStopTime(target, mv, fraction);
      expect(Math.abs(counterStrafeMs({ ...mv, friction }, fraction) - target)).toBeLessThan(5);
    }
  });

  it("reports the real stop time when the request is slower than acceleration allows", () => {
    const mv = { maxSpeed: 5.4, accel: 45 };
    const friction = frictionForStopTime(500, mv, 0.25);
    expect(friction).toBe(1); // floor: brake = accel + 1
    expect(counterStrafeMs({ ...mv, friction }, 0.25)).toBeCloseTo(((0.75 * 5.4) / 46) * 1000);
    // absurdly fast requests are floored at 30 ms rather than producing a huge friction
    expect(frictionForStopTime(1, mv, 0.25)).toBe(frictionForStopTime(30, mv, 0.25));
    expect(frictionForStopTime(1, mv, 0.25)).toBeLessThanOrEqual(300);
  });
});

describe("drill registry", () => {
  it("registers the new mechanics drills with unique ids", () => {
    const ids = SCENARIOS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ["burst-reset", "strafe-duel", "peek-duel", "move-calibrate"])
      expect(getScenario(id)).toBeDefined();
  });

  it("builds every scenario implementation without a browser", () => {
    for (const s of SCENARIOS) {
      const impl = s.create();
      expect(typeof impl.init).toBe("function");
    }
    expect(getScenario("move-calibrate")?.blindMovement).toBe(true);
    expect(getScenario("move-calibrate")?.movement).toBe(true);
  });
});
