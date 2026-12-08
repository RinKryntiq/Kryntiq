import { z } from "zod";
import type { SessionResult } from "./store";

export const drillIds = ["precision", "passive", "flick", "vertical", "tracking", "track-switch", "target-switch", "click-timing", "angle-switch", "reaction", "crosshair-placement", "pre-aim", "angle-clearing", "first-bullet", "movement", "burst-reset", "strafe-duel", "peek-duel", "move-calibrate"] as const;
const nullableMetric = z.number().finite().nonnegative().nullable();
export const sessionEvidenceSchema = z.object({
  id: z.string().min(1).max(100), drillId: z.enum(drillIds),
  difficulty: z.enum(["easy", "medium", "hard", "custom"]), benchmark: z.boolean(),
  shots: z.number().int().nonnegative(), hits: z.number().int().nonnegative(),
  accuracy: z.number().min(0).max(1), medianAcq: nullableMetric,
  medianReaction: nullableMetric, overshoots: z.number().int().nonnegative(),
  earlyClicks: z.number().int().nonnegative(),
  undershoots: z.number().int().nonnegative(), corrections: z.number().int().nonnegative(),
  trackingAcc: z.number().min(0).max(1).nullable(), medianSwitch: nullableMetric,
  trackLosses: z.number().int().nonnegative(), medianReacq: nullableMetric,
  placementErr: nullableMetric, headshotRate: z.number().min(0).max(1).nullable(),
  movingShots: z.number().int().nonnegative(), stillAcc: z.number().min(0).max(1).nullable(),
  vAcc: z.number().min(0).max(1).nullable(), hAcc: z.number().min(0).max(1).nullable(),
});
export const matchInputSchema = z.object({
  notes: z.string().trim().min(10, "Describe what felt difficult in at least 10 characters.").max(2000),
  sessions: z.array(sessionEvidenceSchema).max(40),
});
export type MatchInput = z.infer<typeof matchInputSchema>;

/** Only share measured training fields, never profile, identifiers outside runs, or angle-review text. */
export function trainingEvidence(history: SessionResult[]): MatchInput["sessions"] {
  return history.slice(-40).flatMap((r) => {
    const parsed = sessionEvidenceSchema.safeParse(r);
    return parsed.success ? [parsed.data] : [];
  });
}

export const recommendationSchema = z.object({
  summary: z.string().min(1).max(1200),
  caveat: z.string().min(1).max(800),
  drills: z.array(z.object({
    drillId: z.enum(drillIds), reason: z.string().min(1).max(1000),
    focus: z.string().min(1).max(800),
    evidenceSource: z.enum(["notes", "stats", "both"]),
    sessionIds: z.array(z.string().max(100)).max(4),
  })).min(1).max(3),
}).superRefine((result, ctx) => {
  if (new Set(result.drills.map((d) => d.drillId)).size !== result.drills.length)
    ctx.addIssue({ code: "custom", message: "Duplicate drill recommendations" });
});
export type MatchRecommendation = z.infer<typeof recommendationSchema>;

export function validateRecommendation(value: unknown, sessions: MatchInput["sessions"]) {
  const result = recommendationSchema.parse(value);
  const known = new Set(sessions.map((s) => s.id));
  for (const drill of result.drills) {
    if (drill.sessionIds.some((id) => !known.has(id)) ||
        (drill.evidenceSource !== "notes" && drill.sessionIds.length === 0) ||
        (drill.evidenceSource === "notes" && drill.sessionIds.length !== 0))
      throw new Error("Recommendation cites unavailable measurements");
  }
  return result;
}