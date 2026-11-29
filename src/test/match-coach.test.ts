import { describe, expect, it } from "vitest";
import { matchInputSchema, sessionEvidenceSchema, trainingEvidence, validateRecommendation } from "@/lib/match-coach";
import type { SessionResult } from "@/lib/store";

const run: SessionResult = {
  id: "run-1", drillId: "flick", date: 1795950000000, difficulty: "medium", benchmark: true,
  duration: 60, score: 120, shots: 20, hits: 12, accuracy: 0.6, medianAcq: 500, avgAcq: 520,
  medianReaction: null, overshoots: 6, undershoots: 1, corrections: 4, trackingAcc: null,
  trackLosses: 0, medianSwitch: null, medianReacq: null, placementErr: null, placementV: null,
  adjustment: null, headshotRate: null, earlyClicks: 0, expired: 0, wrongTarget: 0, vAcc: 0.5,
  hAcc: 0.7, stillAcc: null, movingShots: 0, rushedShots: 0, exposed: 0, skipped: 0,
  travelCm: 200, avgFps: 60, droppedFrames: 0, cm360: 34.4, review: ["private angle notes"],
};
const recommendation = {
  summary: "Controlled stopping", caveat: "Training is not match telemetry.",
  drills: [{ drillId: "precision", reason: "Your notes and recorded overshoots suggest stopping practice.", focus: "Stop before firing.", evidenceSource: "both", sessionIds: ["run-1"] }],
};

describe("Match coach grounding", () => {
  it("passes recorded stats without inventing missing measurements", () => {
    const evidence = trainingEvidence([run]);
    expect(evidence[0]?.accuracy).toBe(0.6);
    expect(evidence[0]?.overshoots).toBe(6);
    expect(evidence[0]?.medianReaction).toBeNull();
    expect(evidence[0]?.difficulty).toBe("medium");
    expect(evidence[0]?.benchmark).toBe(true);
  });
  it("does not send sensitivity or review text", () => {
    const evidence = trainingEvidence([run]);
    expect(evidence[0]).not.toHaveProperty("cm360");
    expect(evidence[0]).not.toHaveProperty("review");
    expect(run.cm360).toBe(34.4);
  });
  it("keeps only the latest 40 measured sessions", () => {
    const evidence = trainingEvidence(Array.from({ length: 45 }, (_, n) => ({ ...run, id: `run-${n}` })));
    expect(evidence).toHaveLength(40);
    expect(evidence[0]?.id).toBe("run-5");
  });
  it("accepts notes without stats rather than fabricating a history", () => {
    expect(matchInputSchema.parse({ notes: "I fired while moving.", sessions: [] }).sessions).toEqual([]);
    expect(validateRecommendation({ ...recommendation, drills: [{ ...recommendation.drills[0], evidenceSource: "notes", sessionIds: [] }] }, []).drills[0]?.evidenceSource).toBe("notes");
  });
  it("rejects empty notes and oversized requests", () => {
    expect(matchInputSchema.safeParse({ notes: "   ", sessions: [] }).success).toBe(false);
    expect(matchInputSchema.safeParse({ notes: "x".repeat(2001), sessions: [] }).success).toBe(false);
    expect(matchInputSchema.safeParse({ notes: "Match difficulty", sessions: Array(41).fill(sessionEvidenceSchema.parse(run)) }).success).toBe(false);
  });
  it("rejects drills that do not exist", () => {
    expect(() => validateRecommendation({ ...recommendation, drills: [{ ...recommendation.drills[0], drillId: "made-up" }] }, trainingEvidence([run]))).toThrow();
  });
  it("rejects fabricated stats citations and uncited stats claims", () => {
    expect(() => validateRecommendation(recommendation, [])).toThrow();
    expect(() => validateRecommendation({ ...recommendation, drills: [{ ...recommendation.drills[0], sessionIds: [] }] }, trainingEvidence([run]))).toThrow();
    expect(validateRecommendation(recommendation, trainingEvidence([run])).drills[0]?.sessionIds).toEqual(["run-1"]);
  });
});