import { describe, expect, it } from "vitest";
import { importValorantCrosshair } from "@/lib/crosshair";
import { movementAccurate, StopTiming, tapRemainingMs, TAP_PRESETS } from "@/game/combat";
import { getScenario } from "@/game/scenarios";
import { DEFAULT_SETTINGS } from "@/lib/store";
import type { Engine } from "@/game/engine";

describe("Valorant static crosshair codes", () => {
  it("reads cyan primary lines, dot, outlines and disabled outer lines", () => {
    const { crosshair } = importValorantCrosshair("0;P;c;5;h;0;d;1;z;3;0l;4;0o;2;0t;1;0a;1;1b;0");
    expect(crosshair).toMatchObject({ color: "#00ffff", outline: false, dot: true, dotSize: 3, size: 4, gap: 2, thickness: 1, opacity: 1, outer: { size: 0 } });
  });
  it("uses only primary settings and reads custom RGB colors", () => {
    const { crosshair } = importValorantCrosshair("0;s;1;P;c;8;u;AABBCCFF;0l;5;A;c;7;0l;20");
    expect(crosshair.color).toBe("#AABBCC"); expect(crosshair.size).toBe(5);
  });
  it("rejects malformed or out-of-range codes without changing defaults", () => {
    const before = JSON.stringify(DEFAULT_SETTINGS);
    for (const code of ["bad", "0;P", "0;P;0l", "0;P;0l;99", "0;P;0o;NaN", "0;P;c;8;u;bad", "0;P;0l;", "0;P;h;0.5"]) expect(() => importValorantCrosshair(code)).toThrow();
    expect(JSON.stringify(DEFAULT_SETTINGS)).toBe(before);
    expect(DEFAULT_SETTINGS.profile.sens).toBe(0.15);
  });
});
describe("movement accuracy and simulation timing", () => {
  it("requires less than 25% of maximum speed", () => {
    expect(movementAccurate(1.349, 5.4, 0.25)).toBe(true);
    expect(movementAccurate(1.35, 5.4, 0.25)).toBe(false);
    expect(movementAccurate(2, 5.4, 0.25)).toBe(false);
  });
  it("records release-to-accurate and first accurate shot separately", () => {
    const timing = new StopTiming(); timing.release(1);
    timing.update(1.05, false); expect(timing.stops).toEqual([]);
    timing.update(1.12, true); timing.update(1.2, true); timing.shot(1.25, true); timing.shot(2, true);
    expect(timing.stops).toHaveLength(1); expect(timing.stops[0]).toBeCloseTo(120);
    expect(timing.shots).toEqual([250]);
  });
  it("does not invent an accurate-shot delay for a moving shot or after pause", () => {
    const timing = new StopTiming(); timing.release(1); timing.shot(1.05, false);
    expect(timing.shots).toEqual([]); expect(timing.lastShotMs).toBeNull();
    timing.release(2); timing.clear(); timing.update(3, true); expect(timing.stops).toEqual([]);
  });
});
describe("tap cadence", () => {
  it("uses configurable training presets and returns ready at reset", () => {
    expect(TAP_PRESETS).toEqual({ vandal: 400, phantom: 350 });
    expect(tapRemainingMs(1.3, 1, 400)).toBeCloseTo(100);
    expect(tapRemainingMs(1.5, 1, 400)).toBe(0);
    expect(tapRemainingMs(1, -10, 400)).toBe(0);
  });
  it("penalizes early taps with spread and counts rushed shots in the actual drill", () => {
    const impl = getScenario("first-bullet")?.create();
    if (!impl?.spread || !impl.beforeShot) throw new Error("First-bullet drill is missing.");
    const e = { t: 1.2, lastShotT: 1, o: { settings: DEFAULT_SETTINGS }, m: { rushedShots: 0 } } as unknown as Engine;
    impl.beforeShot(e); expect(e.m.rushedShots).toBe(1); expect(impl.spread(e)).toBe(2.5);
    e.t = 1.5; impl.beforeShot(e); expect(e.m.rushedShots).toBe(1); expect(impl.spread(e)).toBe(0);
  });
});