import { mean, median, type SessionResult } from "./store";

export interface Insight { title: string; detail: string; drills: string[]; severity: "high" | "medium" | "info" }

const MECH = ["precision", "flick", "vertical", "target-switch", "angle-switch", "click-timing", "passive"];

/** Transparent rules over recorded stats only. Each rule states its threshold. */
export function analyze(history: SessionResult[]): Insight[] {
  const recent = history.slice(-40);
  const out: Insight[] = [];
  if (recent.length < 3) {
    return [{ title: "Not enough data yet", detail: "Play at least 3 sessions (ideally the MVP drills) so the coach has measurements to work with.", drills: ["precision", "flick", "tracking", "target-switch"], severity: "info" }];
  }
  const mech = recent.filter((r) => MECH.includes(r.drillId) && r.shots > 5);
  const acc = mean(mech.map((r) => r.accuracy));
  const acq = median(mech.map((r) => r.medianAcq).filter((x): x is number => x !== null));
  const hits = mech.reduce((a, r) => a + r.hits, 0);
  const over = mech.reduce((a, r) => a + r.overshoots, 0);
  const under = mech.reduce((a, r) => a + r.undershoots, 0);
  const overRate = hits ? over / hits : 0;

  if (overRate > 0.35)
    out.push({ title: `High overshoot rate (${Math.round(overRate * 100)}% of hits)`, detail: "Rule: overshoots / hits > 35%. Slow the last part of each flick and practise controlled stopping and micro-adjustments.", drills: ["angle-switch", "precision", "passive"], severity: "high" });
  if (under > over * 1.5 && under > 10)
    out.push({ title: "You tend to undershoot", detail: `Rule: undershoots (${under}) > 1.5× overshoots (${over}). Commit to the full flick distance; check your sensitivity is not too low for comfort.`, drills: ["flick"], severity: "medium" });
  if (acc !== null && acq !== null && acc < 0.7 && acq < 650)
    out.push({ title: "Fast but inaccurate", detail: `Rule: accuracy ${Math.round(acc * 100)}% < 70% with median acquisition ${Math.round(acq)} ms < 650 ms. Switch to precision-first drills and only speed up once accuracy is stable.`, drills: ["precision", "click-timing", "first-bullet"], severity: "high" });
  if (acc !== null && acq !== null && acc > 0.85 && acq > 800)
    out.push({ title: "Accurate but slow", detail: `Rule: accuracy > 85% with median acquisition ${Math.round(acq)} ms > 800 ms. Gradually raise difficulty (hard / smaller interval) while keeping accuracy above 80%.`, drills: ["flick", "target-switch"], severity: "medium" });

  const tr = recent.filter((r) => r.trackingAcc !== null);
  const trAcc = mean(tr.map((r) => r.trackingAcc as number));
  if (trAcc !== null && trAcc < 0.55)
    out.push({ title: `Tracking needs work (${Math.round(trAcc * 100)}% on target)`, detail: "Rule: average tracking accuracy < 55%. Focus on matching target speed smoothly instead of reacting late.", drills: ["tracking", "track-switch"], severity: "high" });

  const v = mean(mech.map((r) => r.vAcc).filter((x): x is number => x !== null));
  const h = mean(mech.map((r) => r.hAcc).filter((x): x is number => x !== null));
  if (v !== null && h !== null && h - v > 0.1)
    out.push({ title: "Vertical accuracy lags horizontal", detail: `Rule: vertical ${Math.round(v * 100)}% vs horizontal ${Math.round(h * 100)}% (gap > 10 pts).`, drills: ["vertical"], severity: "medium" });

  const tac = recent.filter((r) => r.placementErr !== null);
  const pe = median(tac.map((r) => r.placementErr as number));
  if (pe !== null && pe > 6) {
    const strongMech = acc !== null && acc > 0.8;
    out.push({ title: strongMech ? "Good mechanics, weak crosshair placement" : `Crosshair placement error ${pe.toFixed(1)}°`, detail: `Rule: median placement error > 6° at enemy exposure.${strongMech ? " Your aim-trainer accuracy is good, so prioritise placement, angle clearing, movement and real Valorant practice over more flicking." : ""}`, drills: ["crosshair-placement", "pre-aim", "angle-clearing"], severity: "high" });
  }
  const rs = recent.filter((r) => r.drillId === "reaction");
  const early = rs.reduce((a, r) => a + r.earlyClicks, 0), rh = rs.reduce((a, r) => a + r.hits, 0);
  if (rh > 0 && early / rh > 0.15)
    out.push({ title: "Anticipating instead of reacting", detail: `Rule: early clicks ${early} > 15% of reactions. Wait for the visual cue; guessing inflates reaction numbers.`, drills: ["reaction"], severity: "medium" });
  const mv = recent.filter((r) => r.drillId === "movement" && r.shots > 0);
  const movingShare = mv.reduce((a, r) => a + r.movingShots, 0) / Math.max(1, mv.reduce((a, r) => a + r.shots, 0));
  if (mv.length && movingShare > 0.25)
    out.push({ title: "Shooting while moving", detail: `Rule: ${Math.round(movingShare * 100)}% of shots fired above the accuracy speed threshold (> 25%). Stop before you shoot.`, drills: ["movement"], severity: "high" });

  const bursts = recent.filter((r) => r.drillId === "burst-reset" && r.burstFalloff != null);
  const falloff = mean(bursts.map((r) => r.burstFalloff as number));
  if (falloff !== null && falloff > 0.25)
    out.push({ title: `Bullets 2–3 fall off (${Math.round(falloff * 100)} pts below bullet 1)`, detail: "Rule: average burst falloff > 25 points. Your first bullet is fine but the climb isn't being pulled down — start the pull right after the first shot and keep bursts to 2–3 bullets.", drills: ["burst-reset", "first-bullet"], severity: "high" });
  const sprays = bursts.reduce((a, r) => a + (r.burstSprays ?? 0), 0);
  if (bursts.length && sprays >= 3 * bursts.length)
    out.push({ title: "Spraying past 3 bullets", detail: `Rule: at least 3 over-long bursts per session (${sprays} in ${bursts.length}). Stop at 3 and wait for the reset.`, drills: ["burst-reset"], severity: "medium" });

  const duels = recent.filter((r) => r.drillId === "strafe-duel" && r.stopShotRate != null);
  const stopRate = mean(duels.map((r) => r.stopShotRate as number));
  if (stopRate !== null && stopRate < 0.4)
    out.push({ title: `Firing at a moving target (only ${Math.round(stopRate * 100)}% of shots at the stop)`, detail: "Rule: under 40% of strafe-duel shots fired while the enemy is stopped. Pre-aim where the enemy will stop and shoot as it lands.", drills: ["strafe-duel", "movement"], severity: "high" });

  const peeks = recent.filter((r) => r.drillId === "peek-duel" && r.shots > 0);
  const hidden = peeks.reduce((a, r) => a + (r.hiddenShots ?? 0), 0), peekShots = peeks.reduce((a, r) => a + r.shots, 0);
  if (peekShots >= 10 && hidden / peekShots > 0.25)
    out.push({ title: `Swinging at hidden enemies (${Math.round((hidden / peekShots) * 100)}% of peek shots)`, detail: "Rule: over 25% of peek-duel shots fired with nobody exposed. Hold the angle and let the peek come to you.", drills: ["peek-duel", "angle-clearing"], severity: "medium" });

  const holds = recent.filter((r) => r.holdJitter != null);
  const jitter = median(holds.map((r) => r.holdJitter as number));
  if (jitter !== null && holds.length >= 3 && jitter > 3)
    out.push({ title: `Crosshair drifts while holding an angle (${jitter.toFixed(1)}°/s)`, detail: "Rule: median hold jitter > 3°/s over at least 3 sessions. Relax your grip and hold still on the edge instead of micro-correcting.", drills: ["peek-duel", "crosshair-placement"], severity: "medium" });
  const bias = median(holds.map((r) => r.holdBiasV).filter((x): x is number => x != null));
  if (bias !== null && holds.length >= 3 && Math.abs(bias) > 1.5)
    out.push({ title: `You hold ${bias > 0 ? "below" : "above"} head height (${Math.abs(bias).toFixed(1)}°)`, detail: "Rule: median vertical hold bias beyond 1.5° over at least 3 sessions. Use the dashed head-height guide to recalibrate.", drills: ["crosshair-placement", "angle-clearing"], severity: "medium" });

  if (!out.length) out.push({ title: "No major weakness detected", detail: "Your recorded metrics are within all rule thresholds. Keep running benchmarks to track consistency, and spend more time in real matches.", drills: ["flick", "tracking", "crosshair-placement"], severity: "info" });
  return out;
}

export interface PlanBlock { phase: string; minutes: number; drill?: string; note: string }

export function dailyPlan(insights: Insight[]): PlanBlock[] {
  const focus = Array.from(new Set(insights.flatMap((i) => i.drills))).slice(0, 3);
  while (focus.length < 3) for (const d of ["flick", "tracking", "crosshair-placement"]) if (!focus.includes(d) && focus.length < 3) focus.push(d);
  return [
    { phase: "Warm-up", minutes: 4, drill: "passive", note: "Relaxed grip, no score chasing." },
    { phase: "Warm-up", minutes: 4, drill: "tracking", note: "Smooth, light movements." },
    { phase: "Benchmark", minutes: 3, drill: "flick", note: "Run in benchmark mode to compare across days." },
    ...focus.map((d) => ({ phase: "Focus", minutes: 6, drill: d, note: "Medium difficulty; move up only after 3 consistent runs." })),
    { phase: "Tactical", minutes: 5, drill: "pre-aim", note: "Head height, one angle at a time." },
    { phase: "Real game", minutes: 10, note: "Valorant Range or Deathmatch: focus purely on crosshair placement and stopping before firing." },
  ];
}
