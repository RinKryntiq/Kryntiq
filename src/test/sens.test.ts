import { describe, expect, it } from "vitest";
import { bracketCandidates, cm360, edpi, narrowBracket, PSA_ROUNDS, PSA_TEST_SECONDS, startBracket } from "@/lib/sens";
import { DEFAULT_SETTINGS } from "@/lib/store";

describe("PSA sensitivity math", () => {
  it("starts at 0.15 with 0.075 and 0.225 comparisons", () => {
    const c = bracketCandidates(startBracket(0.15));
    expect(c.lower).toBeCloseTo(0.075);
    expect(c.higher).toBeCloseTo(0.225);
    expect(c.midpoint).toBe(0.15);
  });
  it("halves the window around a lower preference", () => {
    expect(narrowBracket(startBracket(0.15), "lower")).toEqual({ low: 0, high: 0.15 });
  });
  it("halves the window around a higher preference", () => {
    expect(narrowBracket(startBracket(0.15), "higher")).toEqual({ low: 0.15, high: 0.3 });
  });
  it("keeps the central half for equally comfortable tests", () => {
    const b = narrowBracket(startBracket(0.15), "equal");
    expect(b.low).toBeCloseTo(0.075); expect(b.high).toBeCloseTo(0.225);
  });
  it("uses six rounds of 30-second paired tests", () => {
    expect(PSA_ROUNDS).toBe(6); expect(PSA_TEST_SECONDS).toBe(30);
  });
  it("never mutates the profile while calculating brackets", () => {
    const profile = Object.freeze({ game: "valorant" as const, sens: 0.15, dpi: 1600, customCm360: 34.4 });
    let b = startBracket(profile.sens);
    for (let i = 0; i < 6; i++) b = narrowBracket(b, "higher");
    expect(bracketCandidates(b).midpoint).toBeCloseTo(0.29765625);
    expect(profile.sens).toBe(0.15);
  });
  it("calculates the new 1600 DPI baseline honestly", () => {
    expect(DEFAULT_SETTINGS.profile.sens).toBe(0.15);
    expect(edpi(DEFAULT_SETTINGS.profile)).toBe(240);
    expect(cm360(DEFAULT_SETTINGS.profile)).toBeCloseTo(54.428571);
  });
  it("rejects invalid starting values", () => {
    for (const base of [0, -1, Infinity, NaN]) expect(() => startBracket(base)).toThrow();
  });
});