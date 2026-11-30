import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Field, PageHeader, Section, Seg, Stat } from "@/components/ui-bits";
import { cm360, convertSens, degPerCount, edpi, GAMES, type GameId } from "@/lib/sens";
import { useSettings } from "@/lib/store";
import { SensitivityFinder } from "@/components/SensitivityFinder";

export const Route = createFileRoute("/calibration")({
  head: () => ({
    meta: [
      { title: "Sensitivity Calibration — Crosshair Lab" },
      { name: "description", content: "Match Valorant and CS2 sensitivity by cm/360, convert between games and measure your mouse." },
      { property: "og:title", content: "Sensitivity Calibration — Crosshair Lab" },
      { property: "og:description", content: "Match Valorant and CS2 sensitivity by cm/360, convert between games and measure your mouse." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: CalibrationPage,
});

type RealGame = Exclude<GameId, "custom">;

function CalibrationPage() {
  const [s, setS] = useSettings();
  const [draft, setDraft] = useState(s.profile);
  useEffect(() => setDraft(s.profile), [s.profile]);
  const dirty = JSON.stringify(draft) !== JSON.stringify(s.profile);
  const valid = draft.dpi > 0 && (draft.game === "custom" ? draft.customCm360 > 0 : draft.sens > 0);

  const [conv, setConv] = useState({ from: "valorant" as RealGame, sens: 0.15, dpi: 1600, to: "cs2" as RealGame, toDpi: 1600 });
  const converted = convertSens(conv.from, conv.sens, conv.dpi, conv.to, conv.toDpi);
  const [measured, setMeasured] = useState("");
  const expected = valid ? cm360(draft) : 0;
  const mVal = Number(measured);

  return (
    <div>
      <PageHeader title="Sensitivity" sub="Configured values are what you type. Calculated values come from documented engine formulas. Measured values come from you. The app never changes your sensitivity unless you press Save or Apply." />
      <SensitivityFinder />
      <div className="grid gap-6 p-6 md:p-10 xl:grid-cols-2">
        <Section title="Profile">
          <div className="space-y-4">
            <Field label="Game">
              <Seg value={draft.game} onChange={(g) => setDraft({ ...draft, game: g })} options={[{ v: "valorant", l: "Valorant" }, { v: "cs2", l: "CS2" }, { v: "overwatch2", l: "OW2" }, { v: "custom", l: "Custom" }]} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              {draft.game === "custom" ? (
                <Field label="cm / 360 (configured)"><input className="field" type="number" step="0.1" value={draft.customCm360} onChange={(e) => setDraft({ ...draft, customCm360: Number(e.target.value) })} /></Field>
              ) : (
                <Field label="In-game sensitivity (configured)"><input className="field" type="number" step="0.001" value={draft.sens} onChange={(e) => setDraft({ ...draft, sens: Number(e.target.value) })} /></Field>
              )}
              <Field label="Mouse DPI (configured)"><input className="field" type="number" step="50" value={draft.dpi} onChange={(e) => setDraft({ ...draft, dpi: Number(e.target.value) })} /></Field>
            </div>
            {draft.game !== "custom" && <p className="text-xs text-muted-foreground">{GAMES[draft.game].name}: {GAMES[draft.game].yaw}° per count × sensitivity. {GAMES[draft.game].fovNote}</p>}
            {valid && (
              <div className="grid gap-3 sm:grid-cols-3">
                <Stat label="eDPI (calculated)" value={edpi(draft)?.toFixed(1) ?? "—"} />
                <Stat label="cm/360 (calculated)" value={cm360(draft).toFixed(2)} hint={`${(cm360(draft) / 2.54).toFixed(2)} in`} />
                <Stat label="Deg / count" value={degPerCount(draft).toFixed(5)} />
              </div>
            )}
            <div className="flex gap-2">
              <button className="btn btn-primary" disabled={!dirty || !valid} onClick={() => setS({ ...s, profile: draft, hFov: draft.game !== "custom" && draft.game !== s.profile.game ? GAMES[draft.game].hFov : s.hFov })}>Save profile</button>
              {dirty && <button className="btn btn-ghost" onClick={() => setDraft(s.profile)}>Discard</button>}
            </div>
            {dirty && <p className="text-xs text-warning">Unsaved — the trainer still uses {cm360(s.profile).toFixed(2)} cm/360.</p>}
          </div>
        </Section>

        <Section title="Converter (cm/360 match)">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="From game"><select className="field" value={conv.from} onChange={(e) => setConv({ ...conv, from: e.target.value as RealGame })}>{Object.entries(GAMES).map(([k, g]) => <option key={k} value={k}>{g.name}</option>)}</select></Field>
            <Field label="To game"><select className="field" value={conv.to} onChange={(e) => setConv({ ...conv, to: e.target.value as RealGame })}>{Object.entries(GAMES).map(([k, g]) => <option key={k} value={k}>{g.name}</option>)}</select></Field>
            <Field label="Sensitivity"><input className="field" type="number" step="0.001" value={conv.sens} onChange={(e) => setConv({ ...conv, sens: Number(e.target.value) })} /></Field>
            <Field label="DPI"><input className="field" type="number" value={conv.dpi} onChange={(e) => setConv({ ...conv, dpi: Number(e.target.value), toDpi: Number(e.target.value) })} /></Field>
            <Field label="Target DPI"><input className="field" type="number" value={conv.toDpi} onChange={(e) => setConv({ ...conv, toDpi: Number(e.target.value) })} /></Field>
          </div>
          <div className="mt-4 panel bg-surface-2 p-4">
            <div className="label-caps">{GAMES[conv.to].name} sensitivity</div>
            <div className="metric text-3xl text-primary">{isFinite(converted) ? converted.toFixed(4) : "—"}</div>
            <p className="mt-1 text-xs text-muted-foreground">Formula: sens × yaw<sub>from</sub> × DPI / (yaw<sub>to</sub> × DPI<sub>to</sub>). Valorant 0.07, CS2 0.022, OW2 0.0066 °/count. Matches 360° distance only; FOV differences change how small movements feel.</p>
          </div>
        </Section>

        <Section title="Compare an in-game 360">
          <p className="text-sm text-muted-foreground">In Valorant's Range, mark a spot, move the mouse along a ruler until you turn exactly 360°, and enter the distance.</p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <Field label="Measured cm/360"><input className="field" type="number" step="0.1" value={measured} onChange={(e) => setMeasured(e.target.value)} placeholder="e.g. 34.5" /></Field>
            <Stat label="Expected (calculated)" value={expected ? `${expected.toFixed(2)} cm` : "—"} />
          </div>
          {mVal > 0 && expected > 0 && (
            <p className="mt-3 text-sm">
              Difference: <span className="metric">{(((mVal - expected) / expected) * 100).toFixed(1)}%</span>.{" "}
              {Math.abs(mVal - expected) / expected < 0.03 ? "Within 3% — measurement error is likely." : "Over 3% — check your real DPI (mice often differ from the label) with the tool below, or OS acceleration."}
            </p>
          )}
        </Section>

        <DpiTool onApply={(dpi) => setS({ ...s, profile: { ...s.profile, dpi } })} />

        <TurnTest />
      </div>
    </div>
  );
}

function useLockCounter() {
  const ref = useRef<HTMLDivElement>(null);
  const [counts, setCounts] = useState({ x: 0, y: 0 });
  const [locked, setLocked] = useState(false);
  useEffect(() => {
    const onChange = () => setLocked(document.pointerLockElement === ref.current);
    const onMove = (e: MouseEvent) => {
      if (document.pointerLockElement !== ref.current) return;
      setCounts((c) => ({ x: c.x + e.movementX, y: c.y + e.movementY }));
    };
    document.addEventListener("pointerlockchange", onChange);
    document.addEventListener("mousemove", onMove);
    return () => { document.removeEventListener("pointerlockchange", onChange); document.removeEventListener("mousemove", onMove); };
  }, []);
  const lock = async () => {
    setCounts({ x: 0, y: 0 });
    const el = ref.current as any;
    try { const p = el.requestPointerLock({ unadjustedMovement: true }); if (p?.then) await p; }
    catch { try { el.requestPointerLock(); } catch { /* ignore */ } }
  };
  return { ref, counts, locked, lock };
}

function DpiTool({ onApply }: { onApply: (dpi: number) => void }) {
  const { ref, counts, locked, lock } = useLockCounter();
  const [cm, setCm] = useState("10");
  const est = Number(cm) > 0 ? Math.abs(counts.x) / (Number(cm) / 2.54) : 0;
  return (
    <Section title="Estimate real DPI (physical)">
      <p className="text-sm text-muted-foreground">Place the mouse at the edge of a ruler. Click the box, move exactly the distance below horizontally, then press Esc. This is an estimate: browsers can't read hardware DPI, and OS pointer scaling can affect counts.</p>
      <div ref={ref} onClick={lock} className={`mt-4 grid h-28 cursor-pointer place-items-center rounded-md border-2 border-dashed ${locked ? "border-primary" : "border-border"}`}>
        <div className="text-center">
          <div className="metric text-2xl">{Math.abs(counts.x)} counts</div>
          <div className="text-xs text-muted-foreground">{locked ? "Measuring — press Esc when done" : "Click to start measuring"}</div>
        </div>
      </div>
      <div className="mt-4 grid items-end gap-4 sm:grid-cols-3">
        <Field label="Distance moved (cm)"><input className="field" type="number" value={cm} onChange={(e) => setCm(e.target.value)} /></Field>
        <Stat label="Estimated DPI" value={est ? Math.round(est) : "—"} />
        <button className="btn btn-ghost" disabled={!est || locked} onClick={() => onApply(Math.round(est))}>Apply estimated DPI</button>
      </div>
    </Section>
  );
}

function TurnTest() {
  const [s] = useSettings();
  const { ref, counts, locked, lock } = useLockCounter();
  const deg = counts.x * degPerCount(s.profile);
  const cmMoved = (Math.abs(counts.x) / s.profile.dpi) * 2.54;
  return (
    <Section title="In-trainer 360 test">
      <p className="text-sm text-muted-foreground">Uses your saved profile. Move your usual in-game 360 distance — it should read about 360°.</p>
      <div ref={ref} onClick={lock} className={`mt-4 grid h-28 cursor-pointer place-items-center rounded-md border-2 border-dashed ${locked ? "border-primary" : "border-border"}`}>
        <div className="text-center">
          <div className="metric text-3xl">{deg.toFixed(1)}°</div>
          <div className="text-xs text-muted-foreground">{cmMoved.toFixed(1)} cm at configured DPI · {locked ? "Esc to stop" : "Click to start"}</div>
        </div>
      </div>
    </Section>
  );
}
