import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ResultsView } from "@/components/ResultsView";
import { counterStrafeMs } from "@/game/mechanics";
import { getScenario } from "@/game/scenarios";
import { DEFAULT_SETTINGS, getSettingsSnapshot, type SessionResult } from "@/lib/store";

const base = {
  id: "r1",
  drillId: "move-calibrate",
  date: 1,
  difficulty: "medium",
  benchmark: false,
  duration: 90,
  score: 0,
  shots: 0,
  hits: 0,
  accuracy: 0,
  medianAcq: null,
  avgAcq: null,
  medianReaction: null,
  overshoots: 0,
  undershoots: 0,
  corrections: 0,
  trackingAcc: null,
  trackLosses: 0,
  medianSwitch: null,
  medianReacq: null,
  placementErr: null,
  placementV: null,
  adjustment: null,
  headshotRate: null,
  earlyClicks: 0,
  expired: 0,
  wrongTarget: 0,
  vAcc: null,
  hAcc: null,
  stillAcc: null,
  movingShots: 0,
  rushedShots: 0,
  exposed: 0,
  skipped: 0,
  travelCm: 0,
  avgFps: 60,
  droppedFrames: 0,
  cm360: 34,
  review: [],
} as SessionResult;

describe("movement calibration results", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  });

  it("changes nothing until Apply is pressed, then applies the threshold only", () => {
    const r = { ...base, calibTrials: 8, calibFraction: 0.18, calibStopMs: 95 };
    render(<ResultsView r={r} sc={getScenario("move-calibrate")!} history={[]} />);
    expect(getSettingsSnapshot().movement.accurateFraction).toBe(
      DEFAULT_SETTINGS.movement.accurateFraction,
    );
    fireEvent.click(screen.getByRole("button", { name: "Apply threshold" }));
    const mv = getSettingsSnapshot().movement;
    expect(mv.accurateFraction).toBe(0.18);
    expect(mv.friction).toBe(DEFAULT_SETTINGS.movement.friction);
  });

  it("can also fit friction to the measured stop time", () => {
    const r = { ...base, calibTrials: 8, calibFraction: 0.2, calibStopMs: 70 };
    render(<ResultsView r={r} sc={getScenario("move-calibrate")!} history={[]} />);
    fireEvent.click(screen.getByRole("button", { name: /match stop time/i }));
    const mv = getSettingsSnapshot().movement;
    expect(mv.accurateFraction).toBe(0.2);
    expect(Math.abs(counterStrafeMs(mv, 0.2) - 70)).toBeLessThan(6);
  });

  it("asks for more trials instead of offering Apply", () => {
    const r = { ...base, calibTrials: 2, calibFraction: null, calibStopMs: null };
    render(<ResultsView r={r} sc={getScenario("move-calibrate")!} history={[]} />);
    expect(screen.queryByRole("button", { name: "Apply threshold" })).toBeNull();
    expect(screen.getByText(/at least 5 trials/i)).toBeInTheDocument();
  });
});
