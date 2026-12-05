import { useSettings, type SessionResult } from "@/lib/store";
import type { Scenario } from "@/game/scenarios";
import { counterStrafeMs, frictionForStopTime, MIN_CALIBRATION_TRIALS } from "@/game/mechanics";
import { Button, fmt, Stat } from "./ui-bits";
import { ShotAnalytics } from "./ShotAnalytics";

type Row = { label: string; value: string; prev?: number | null; cur?: number | null; higherBetter?: boolean };

export function metricRows(r: SessionResult, sc: Scenario, prev?: Partial<Record<keyof SessionResult, number | null>>): Row[] {
  const rows: Row[] = [];
  const add = (label: string, key: keyof SessionResult, f: (v: number | null) => string, higherBetter = true) => {
    const v = r[key] as number | null;
    if (v === null || v === undefined) return;
    rows.push({ label, value: f(v), cur: v, prev: prev?.[key] ?? null, higherBetter });
  };
  if (sc.id === "move-calibrate") {
    add("Calibration trials", "calibTrials", (v) => fmt.num(v));
    add("Your accurate-speed threshold", "calibFraction", (v) => (v === null ? "—" : `${Math.round(v * 100)}% of max speed`));
    add("Brake → click (your stop feel)", "calibStopMs", fmt.ms);
    return rows;
  }
  if (sc.tracking) {
    add("Tracking accuracy", "trackingAcc", fmt.pct);
    add("Lost track", "trackLosses", (v) => fmt.num(v), false);
    add("Median reacquire", "medianReacq", fmt.ms, false);
  }
  if (!sc.tracking || sc.switching) {
    add("Accuracy", "accuracy", fmt.pct);
    rows.push({ label: "Hits / shots", value: `${r.hits} / ${r.shots}` });
  }
  add("Median acquisition", "medianAcq", fmt.ms, false);
  add("Average acquisition", "avgAcq", fmt.ms, false);
  add("Median reaction", "medianReaction", fmt.ms, false);
  add("Median switch time", "medianSwitch", fmt.ms, false);
  if (!sc.tracking && !sc.tactical) {
    add("Overshoots", "overshoots", (v) => fmt.num(v), false);
    add("Undershoots", "undershoots", (v) => fmt.num(v), false);
    add("Corrections", "corrections", (v) => fmt.num(v), false);
    add("Vertical accuracy", "vAcc", fmt.pct);
    add("Horizontal accuracy", "hAcc", fmt.pct);
  }
  if (sc.tactical) {
    add("Placement error", "placementErr", fmt.deg, false);
    add("Vertical placement error", "placementV", fmt.deg, false);
    add("Adjustment after exposure", "adjustment", fmt.deg, false);
    add("Headshot rate", "headshotRate", fmt.pct);
  }
  if (sc.id === "first-bullet") {
    add("Rushed shots", "rushedShots", (v) => fmt.num(v), false);
    if (r.tapWeapon && r.tapResetMs) rows.push({ label: "Training tap reset", value: `${r.tapWeapon} · ${r.tapResetMs} ms` });
  }
  if (sc.movement) {
    add("Accuracy when stopped", "stillAcc", fmt.pct); add("Shots while moving", "movingShots", (v) => fmt.num(v), false);
    add("Release → accurate (simulation)", "medianStopMs", fmt.ms, false);
    add("Release → first accurate shot", "medianReleaseShotMs", fmt.ms);
    const timingRow = rows[rows.length - 1]; if (timingRow?.label === "Release → first accurate shot") delete timingRow.higherBetter;
  }
  if (sc.id === "burst-reset") {
    add("Bullet 1 hit rate", "burstHit1", fmt.pct);
    add("Bullet 2 hit rate", "burstHit2", fmt.pct);
    add("Bullet 3+ hit rate", "burstHit3", fmt.pct);
    add("Falloff after bullet 1", "burstFalloff", fmt.pct, false);
    add("Full-hit bursts", "burstFullHits", (v) => fmt.num(v));
    add("Sprays (more than 3 bullets)", "burstSprays", (v) => fmt.num(v), false);
  }
  if (sc.id === "strafe-duel") {
    add("Shots fired as target stops", "stopShotRate", fmt.pct);
    add("Stop → shot", "stopToShotMs", fmt.ms, false);
    add("Hits on a stopped target", "stopHits", (v) => fmt.num(v));
    add("Hits on a moving target", "strafeMovingHits", (v) => fmt.num(v));
  }
  if (sc.id === "peek-duel") {
    add("Hits on quick peeks", "quickPeekHits", (v) => fmt.num(v));
    add("Hits on committed peeks", "commitPeekHits", (v) => fmt.num(v));
    add("Shots at a hidden enemy", "hiddenShots", (v) => fmt.num(v), false);
  }
  if (r.holdCount) {
    add("Hold jitter", "holdJitter", (v) => (v === null ? "—" : `${v.toFixed(1)}°/s`), false);
    add("Hold error from head spot", "holdErr", fmt.deg, false);
    add("Hold height", "holdBiasV", (v) => (v === null ? "—" : Math.abs(v) < 0.3 ? "on head height" : `${Math.abs(v).toFixed(1)}° too ${v > 0 ? "low" : "high"}`), false);
  }
  if (sc.id === "angle-clearing") { add("Exposed (off-angle)", "exposed", (v) => fmt.num(v), false); add("Skipped angles", "skipped", (v) => fmt.num(v), false); }
  if (sc.reactionOnClick) add("Early clicks", "earlyClicks", (v) => fmt.num(v), false);
  if (r.expired) add("Expired / escaped", "expired", (v) => fmt.num(v), false);
  if (r.wrongTarget) add("Wrong-target shots", "wrongTarget", (v) => fmt.num(v), false);
  add("Mouse travel", "travelCm", (v) => `${(v ?? 0).toFixed(0)} cm`);
  const lastRow = rows[rows.length - 1]; if (lastRow) delete lastRow.higherBetter;
  return rows;
}

export function ResultsView({ r, sc, history }: { r: SessionResult; sc: Scenario; history: SessionResult[] }) {
  const prevRuns = history.filter((h) => h.drillId === r.drillId && h.id !== r.id && h.difficulty === r.difficulty).slice(-5);
  const prev: Partial<Record<keyof SessionResult, number | null>> = {};
  if (prevRuns.length) {
    for (const k of Object.keys(r) as (keyof SessionResult)[]) {
      const vals = prevRuns.map((p) => p[k]).filter((v): v is number => typeof v === "number");
      prev[k] = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
    }
  }
  const rows = metricRows(r, sc, prev);
  const [settings, setSettings] = useSettings();
  const calibrated = sc.id === "move-calibrate" && r.calibFraction != null;
  const applyFraction = () => {
    if (r.calibFraction == null) return;
    setSettings({ ...settings, movement: { ...settings.movement, accurateFraction: Math.round(r.calibFraction * 100) / 100 } });
  };
  const applyStopTime = () => {
    if (r.calibFraction == null || r.calibStopMs == null) return;
    const fraction = Math.round(r.calibFraction * 100) / 100;
    setSettings({ ...settings, movement: { ...settings.movement, accurateFraction: fraction, friction: frictionForStopTime(r.calibStopMs, settings.movement, fraction) } });
  };
  const fittedStop = calibrated && r.calibStopMs != null && r.calibFraction != null
    ? counterStrafeMs({ ...settings.movement, friction: frictionForStopTime(r.calibStopMs, settings.movement, Math.round(r.calibFraction * 100) / 100) }, Math.round(r.calibFraction * 100) / 100)
    : null;
  return (
    <div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Score" value={r.score} hint="Summary only — read the metrics below" />
        <Stat label="Avg FPS" value={r.avgFps.toFixed(0)} hint={`${r.droppedFrames} frame-time spikes`} />
        <Stat label="cm / 360" value={r.cm360.toFixed(1)} hint="Profile used this session" />
      </div>
      <div className="mt-4 overflow-hidden rounded-md border border-border">
        <table className="w-full text-sm">
          <thead className="bg-surface-2 text-left">
            <tr><th className="label-caps p-2.5">Metric</th><th className="label-caps p-2.5">This run</th><th className="label-caps p-2.5">vs last {prevRuns.length || 0} avg</th></tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              let delta = "";
              let tone = "text-muted-foreground";
              if (row.prev !== null && row.prev !== undefined && row.cur !== null && row.cur !== undefined && row.higherBetter !== undefined) {
                const d = row.cur - row.prev;
                const better = row.higherBetter ? d > 0 : d < 0;
                if (Math.abs(d) > 1e-6) { tone = better ? "text-success" : "text-primary"; delta = better ? "▲ improved" : "▼ worse"; }
                else delta = "=";
              }
              return (
                <tr key={row.label} className="border-t border-border">
                  <td className="p-2.5">{row.label}</td>
                  <td className="metric p-2.5">{row.value}</td>
                  <td className={`p-2.5 text-xs ${tone}`}>{delta || "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {sc.id === "move-calibrate" && (
        <div className="mt-4 panel p-4">
          <div className="label-caps mb-2">Apply to movement simulation</div>
          {calibrated ? (
            <>
              <p className="text-sm text-muted-foreground">
                Currently accurate below {Math.round(settings.movement.accurateFraction * 100)}% of max speed. Your trials suggest {Math.round((r.calibFraction ?? 0) * 100)}%
                {r.calibStopMs != null ? `, reached about ${Math.round(r.calibStopMs)} ms after you started braking` : ""}. Nothing changes until you press a button.
                {fittedStop !== null && ` Matching the stop time gives a ${Math.round(fittedStop)} ms counter-strafe${r.calibStopMs != null && Math.abs(fittedStop - r.calibStopMs) > 15 ? ` (the closest your acceleration allows — your feel was ${Math.round(r.calibStopMs)} ms)` : ""}.`}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button variant="primary" onClick={applyFraction}>Apply threshold</Button>
                <Button onClick={applyStopTime}>Apply threshold + match stop time (adjusts friction)</Button>
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">Complete at least {MIN_CALIBRATION_TRIALS} trials (strafe to full speed, stop, then click) to get a result. You made {r.calibTrials ?? 0}.</p>
          )}
        </div>
      )}
      <ShotAnalytics r={r} />
      {r.review.length > 0 && (
        <div className="mt-4 panel p-4">
          <div className="label-caps mb-2">Angle review</div>
          <ul className="space-y-1 text-sm">{r.review.map((l, i) => <li key={i} className="metric text-xs">{l}</li>)}</ul>
        </div>
      )}
    </div>
  );
}
