import { analyze, dailyPlan } from "./coach";
import { getScenario } from "@/game/scenarios";
import { mean, median, type Difficulty, type SessionResult } from "./store";

export type RoutineId = "warmup" | "adaptive" | "foundation" | "advanced" | "elite" | "daily";

export interface RoutineStep {
  drillId: string;
  duration: number;
  difficulty: Difficulty;
}

export interface Routine {
  id: RoutineId;
  name: string;
  rank: string;
  description: string;
  steps: RoutineStep[];
}

export interface RoutineSummary {
  score: number;
  accuracy: number | null;
  hits: number;
  shots: number;
  medianReaction: number | null;
  medianAcquisition: number | null;
  trackingAccuracy: number | null;
  totalSeconds: number;
  completed: number;
}

const step = (drillId: string, duration: number, difficulty: Difficulty = "medium"): RoutineStep => {
  if (!getScenario(drillId)) throw new Error(`Unknown routine drill: ${drillId}`);
  return { drillId, duration, difficulty };
};

/** The requested pre-ranked routine: exactly ten minutes in the stated order. */
export const PRE_RANKED_WARMUP: Routine = {
  id: "warmup",
  name: "10-Min Pre-Ranked Warmup",
  rank: "All ranks",
  description: "A complete pre-match warmup: smooth control, precision, angle clearing, then stopping before you shoot.",
  steps: [step("tracking", 120), step("precision", 180), step("angle-clearing", 180), step("movement", 120)],
};

export const RANKED_ROUTINES: Routine[] = [
  {
    id: "foundation",
    name: "Fundamentals Circuit",
    rank: "Iron–Gold",
    description: "Build relaxed control, small corrections, head-height placement and disciplined movement.",
    steps: [step("passive", 60, "easy"), step("precision", 90, "easy"), step("crosshair-placement", 90, "easy"), step("movement", 60)],
  },
  {
    id: "advanced",
    name: "Duelist Circuit",
    rank: "Platinum–Diamond",
    description: "Push controlled flick speed, target transitions, first-bullet accuracy and pre-aiming.",
    steps: [step("flick", 90), step("target-switch", 90), step("first-bullet", 90), step("pre-aim", 90)],
  },
  {
    id: "elite",
    name: "Precision Under Pressure",
    rank: "Ascendant+",
    description: "Harder targets and faster transitions, finishing with tactical angle discipline.",
    steps: [step("precision", 90, "hard"), step("angle-switch", 90, "hard"), step("track-switch", 90, "hard"), step("angle-clearing", 120, "hard")],
  },
];

export function adaptiveDifficulty(history: SessionResult[]): Difficulty {
  const measured = history.slice(-12).filter((r) => r.shots >= 5);
  const accuracy = mean(measured.map((r) => r.accuracy));
  if (accuracy === null) return "medium";
  if (accuracy < 0.6) return "easy";
  if (accuracy > 0.85) return "hard";
  return "medium";
}

export function adaptiveRoutine(history: SessionResult[]): Routine {
  const focus = Array.from(new Set(analyze(history).flatMap((insight) => insight.drills)))
    .filter((id) => id !== "passive" && getScenario(id));
  for (const fallback of ["flick", "tracking", "crosshair-placement", "precision"]) {
    if (focus.length >= 3) break;
    if (!focus.includes(fallback)) focus.push(fallback);
  }
  const difficulty = adaptiveDifficulty(history);
  return {
    id: "adaptive",
    name: "Adaptive Weakness Circuit",
    rank: "Based on recent stats",
    description: "A relaxed warm-up followed by three drills selected by the same transparent rules as your training plan.",
    steps: [step("passive", 60, "easy"), ...focus.slice(0, 3).map((id) => step(id, 90, difficulty))],
  };
}

export function getRoutine(id: RoutineId, history: SessionResult[]): Routine {
  if (id === "warmup") return PRE_RANKED_WARMUP;
  if (id === "daily") return {
    id: "daily", name: "Today's Training Plan", rank: "Personal plan",
    description: "Complete the in-app drills, then finish your real-game practice in Valorant.",
    steps: dailyPlan(analyze(history)).flatMap((block) => block.drill ? [step(block.drill, block.minutes * 60)] : []),
  };
  if (id === "adaptive") return adaptiveRoutine(history);
  return RANKED_ROUTINES.find((routine) => routine.id === id) ?? PRE_RANKED_WARMUP;
}

export function routineSeconds(routine: Routine): number {
  return routine.steps.reduce((total, item) => total + item.duration, 0);
}

export function formatRoutineTime(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const remainder = Math.round(seconds % 60);
  return remainder ? `${minutes}m ${remainder}s` : `${minutes} min`;
}

/** Aggregate only measured values; reaction is the median of session medians. */
export function summarizeRoutine(routine: Routine, results: SessionResult[]): RoutineSummary {
  const shots = results.reduce((total, result) => total + result.shots, 0);
  const hits = results.reduce((total, result) => total + result.hits, 0);
  return {
    score: results.reduce((total, result) => total + result.score, 0),
    accuracy: shots ? hits / shots : null,
    hits,
    shots,
    medianReaction: median(results.map((r) => r.medianReaction).filter((v): v is number => v !== null)),
    medianAcquisition: median(results.map((r) => r.medianAcq).filter((v): v is number => v !== null)),
    trackingAccuracy: mean(results.map((r) => r.trackingAcc).filter((v): v is number => v !== null)),
    totalSeconds: results.reduce((total, result) => total + result.duration, 0),
    completed: Math.min(results.length, routine.steps.length),
  };
}

export function routineShareText(routine: Routine, results: SessionResult[], currentEdpi: number | null): string {
  const summary = summarizeRoutine(routine, results);
  const pct = (value: number | null) => value === null ? "—" : `${Math.round(value * 100)}%`;
  const ms = (value: number | null) => value === null ? "—" : `${Math.round(value)} ms`;
  const lines = results.map((result) => {
    const scenario = getScenario(result.drillId);
    const performance = result.trackingAcc !== null ? `tracking ${pct(result.trackingAcc)}` : `accuracy ${pct(result.accuracy)}`;
    return `${scenario?.name ?? result.drillId}: ${Math.round(result.score)} score · ${performance}`;
  });
  return [
    `CROSSHAIR LAB — ${routine.name}`,
    `${summary.completed}/${routine.steps.length} drills · ${formatRoutineTime(summary.totalSeconds)}`,
    `Score ${Math.round(summary.score)} · Accuracy ${pct(summary.accuracy)} · Median reaction ${ms(summary.medianReaction)}`,
    `eDPI ${currentEdpi?.toFixed(1) ?? "Custom"}`,
    "",
    ...lines,
  ].join("\n");
}
