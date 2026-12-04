import { describe, expect, it } from "vitest";
import { adaptiveDifficulty, getRoutine, PRE_RANKED_WARMUP, routineSeconds, routineShareText, summarizeRoutine } from "@/lib/routines";
import type { SessionResult } from "@/lib/store";

function result(overrides: Partial<SessionResult>): SessionResult {
  return {
    id: crypto.randomUUID(), drillId: "flick", date: 1, difficulty: "medium", benchmark: false,
    duration: 60, score: 100, shots: 10, hits: 8, accuracy: 0.8, medianAcq: 500, avgAcq: 520,
    medianReaction: null, overshoots: 0, undershoots: 0, corrections: 0, trackingAcc: null,
    trackLosses: 0, medianSwitch: null, medianReacq: null, placementErr: null, placementV: null,
    adjustment: null, headshotRate: null, earlyClicks: 0, expired: 0, wrongTarget: 0,
    vAcc: null, hAcc: null, stillAcc: null, movingShots: 0, rushedShots: 0, exposed: 0,
    skipped: 0, travelCm: 20, avgFps: 60, droppedFrames: 0, cm360: 54.43, review: [],
    ...overrides,
  };
}

describe("routine playlists", () => {
  it("uses the exact requested ten-minute pre-ranked warmup", () => {
    expect(PRE_RANKED_WARMUP.steps.map((s) => [s.drillId, s.duration])).toEqual([
      ["tracking", 120], ["precision", 180], ["angle-clearing", 180], ["movement", 120],
    ]);
    expect(routineSeconds(PRE_RANKED_WARMUP)).toBe(600);
  });

  it("adapts difficulty from measured accuracy", () => {
    expect(adaptiveDifficulty([])).toBe("medium");
    expect(adaptiveDifficulty([result({ accuracy: 0.5 })])).toBe("easy");
    expect(adaptiveDifficulty([result({ accuracy: 0.75 })])).toBe("medium");
    expect(adaptiveDifficulty([result({ accuracy: 0.9 })])).toBe("hard");
  });

  it("returns a valid four-drill adaptive playlist without warmup duplication", () => {
    const routine = getRoutine("adaptive", []);
    expect(routine.steps).toHaveLength(4);
    expect(routine.steps[0]?.drillId).toBe("passive");
    expect(new Set(routine.steps.map((s) => s.drillId)).size).toBe(4);
  });

  it("aggregates score and accuracy from shots, not an average of percentages", () => {
    const summary = summarizeRoutine(PRE_RANKED_WARMUP, [
      result({ score: 100, shots: 10, hits: 5, accuracy: 0.5 }),
      result({ score: 250, shots: 30, hits: 27, accuracy: 0.9 }),
    ]);
    expect(summary.score).toBe(350);
    expect(summary.accuracy).toBe(0.8);
    expect(summary.hits).toBe(32);
    expect(summary.shots).toBe(40);
  });

  it("uses real reaction medians and leaves unmeasured reaction empty", () => {
    const measured = summarizeRoutine(PRE_RANKED_WARMUP, [result({ medianReaction: 240 }), result({ medianReaction: 280 })]);
    expect(measured.medianReaction).toBe(260);
    expect(summarizeRoutine(PRE_RANKED_WARMUP, [result({ medianReaction: null })]).medianReaction).toBeNull();
  });

  it("includes score, accuracy, reaction and current eDPI in exported text", () => {
    const text = routineShareText(PRE_RANKED_WARMUP, [result({ medianReaction: 240 })], 240);
    expect(text).toContain("Score 100");
    expect(text).toContain("Accuracy 80%");
    expect(text).toContain("Median reaction 240 ms");
    expect(text).toContain("eDPI 240.0");
  });
});
