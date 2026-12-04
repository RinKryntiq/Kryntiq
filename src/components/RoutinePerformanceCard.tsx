import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Copy, Download, RotateCcw, Share2, X } from "lucide-react";
import { getScenario } from "@/game/scenarios";
import { edpi } from "@/lib/sens";
import { useSettings } from "@/lib/store";
import { formatRoutineTime, routineShareText, summarizeRoutine, type Routine, type RoutineSummary } from "@/lib/routines";
import type { SessionResult } from "@/lib/store";
import { fmt } from "./ui-bits";

function canvasColors(canvas: HTMLCanvasElement) {
  const styles = getComputedStyle(canvas);
  const token = (name: string) => styles.getPropertyValue(name).trim();
  return {
    background: token("--background"), surface: token("--surface"), surface2: token("--surface-2"),
    foreground: token("--foreground"), muted: token("--muted-foreground"), primary: token("--primary"),
    success: token("--success"), border: token("--border"),
  };
}

function drawPerformanceCard(canvas: HTMLCanvasElement, routine: Routine, results: SessionResult[], summary: RoutineSummary, currentEdpi: number | null) {
  const context = canvas.getContext("2d");
  if (!context) return;
  const colors = canvasColors(canvas);
  const date = new Date(results.at(-1)?.date ?? Date.now()).toLocaleDateString("en", { month: "short", day: "numeric", year: "numeric" });
  context.fillStyle = colors.background;
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = colors.primary;
  context.fillRect(0, 0, 12, canvas.height);
  context.font = "600 24px 'Chakra Petch', sans-serif";
  context.fillText("CROSSHAIR LAB / ROUTINE COMPLETE", 58, 62);
  context.fillStyle = colors.foreground;
  context.font = "700 48px 'Chakra Petch', sans-serif";
  context.fillText(routine.name.toUpperCase(), 58, 124, 1080);
  context.fillStyle = colors.muted;
  context.font = "400 22px 'IBM Plex Sans', sans-serif";
  context.fillText(`${date}  ·  ${summary.completed}/${routine.steps.length} drills  ·  ${formatRoutineTime(summary.totalSeconds)}`, 58, 164);

  const stats = [
    ["AGGREGATE SCORE", Math.round(summary.score).toLocaleString("en")],
    ["ACCURACY", fmt.pct(summary.accuracy)],
    ["MEDIAN REACTION", fmt.ms(summary.medianReaction)],
    ["CURRENT eDPI", currentEdpi?.toFixed(1) ?? "Custom"],
  ];
  stats.forEach(([label, value], index) => {
    const x = 58 + index * 278;
    context.fillStyle = colors.surface;
    context.fillRect(x, 202, 256, 126);
    context.strokeStyle = colors.border;
    context.strokeRect(x + 0.5, 202.5, 255, 125);
    context.fillStyle = colors.muted;
    context.font = "600 16px 'Chakra Petch', sans-serif";
    context.fillText(label!, x + 18, 234);
    context.fillStyle = label === "AGGREGATE SCORE" ? colors.primary : colors.foreground;
    context.font = "500 34px 'JetBrains Mono', monospace";
    context.fillText(value!, x + 18, 292, 220);
  });

  context.fillStyle = colors.muted;
  context.font = "600 16px 'Chakra Petch', sans-serif";
  context.fillText("DRILL", 58, 374);
  context.fillText("PERFORMANCE", 620, 374);
  context.fillText("SCORE", 960, 374);
  results.slice(0, 4).forEach((result, index) => {
    const y = 410 + index * 46;
    context.fillStyle = index % 2 ? colors.surface : colors.surface2;
    context.fillRect(48, y - 28, 1090, 42);
    context.fillStyle = colors.foreground;
    context.font = "500 20px 'IBM Plex Sans', sans-serif";
    context.fillText(getScenario(result.drillId)?.name ?? result.drillId, 58, y, 520);
    const performance = result.trackingAcc !== null ? `Tracking ${fmt.pct(result.trackingAcc)}` : `Accuracy ${fmt.pct(result.accuracy)} · ${result.hits}/${result.shots} hits`;
    context.fillStyle = colors.muted;
    context.font = "400 19px 'JetBrains Mono', monospace";
    context.fillText(performance, 620, y, 310);
    context.fillStyle = colors.foreground;
    context.fillText(String(Math.round(result.score)), 960, y);
  });
  context.fillStyle = colors.muted;
  context.font = "400 15px 'IBM Plex Sans', sans-serif";
  context.fillText("Reaction is the median of drill medians; — means no reaction measurement. Stored and exported on this device.", 58, 606);
}

async function copyText(text: string) {
  if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text);
  const area = document.createElement("textarea");
  area.value = text;
  area.style.position = "fixed";
  area.style.opacity = "0";
  document.body.appendChild(area);
  area.select();
  const copied = document.execCommand("copy");
  area.remove();
  if (!copied) throw new Error("Copy unavailable");
}

export function RoutinePerformanceCard({ routine, results, onRestart, onExit }: { routine: Routine; results: SessionResult[]; onRestart: () => void; onExit: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [settings] = useSettings();
  const [status, setStatus] = useState("");
  const [canShare, setCanShare] = useState(false);
  const currentEdpi = edpi(settings.profile);
  const summary = useMemo(() => summarizeRoutine(routine, results), [results, routine]);
  const shareText = routineShareText(routine, results, currentEdpi);

  useEffect(() => {
    if (canvasRef.current) drawPerformanceCard(canvasRef.current, routine, results, summary, currentEdpi);
    setCanShare(typeof navigator.share === "function");
  }, [currentEdpi, results, routine, summary]);

  const imageBlob = () => new Promise<Blob>((resolve, reject) => {
    const canvas = canvasRef.current;
    if (!canvas) return reject(new Error("Card unavailable"));
    canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("Image export failed")), "image/png");
  });

  const download = async () => {
    try {
      const url = URL.createObjectURL(await imageBlob());
      const link = document.createElement("a");
      link.href = url;
      link.download = `crosshair-lab-${routine.id}-${new Date().toISOString().slice(0, 10)}.png`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setStatus("PNG downloaded — ready for Discord or social media.");
    } catch {
      setStatus("Could not export the image. Try Copy results instead.");
    }
  };

  const share = async () => {
    try {
      const blob = await imageBlob();
      const file = new File([blob], "crosshair-lab-routine.png", { type: "image/png" });
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: routine.name, text: shareText });
      else await navigator.share({ title: routine.name, text: shareText });
      setStatus("Share sheet opened.");
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      setStatus("Sharing is unavailable here. Download the PNG instead.");
    }
  };

  return (
    <div className="mx-auto max-w-6xl p-5 md:p-10">
      <div className="label-caps text-primary">Routine complete</div>
      <h1 className="mt-1 text-3xl font-bold uppercase md:text-4xl">{routine.name}</h1>
      <p className="mt-2 text-sm text-muted-foreground">Your aggregate scorecard and social-ready performance card.</p>
      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          ["Aggregate score", Math.round(summary.score).toLocaleString("en")],
          ["Accuracy", fmt.pct(summary.accuracy)],
          ["Median reaction", fmt.ms(summary.medianReaction)],
          ["Current eDPI", currentEdpi?.toFixed(1) ?? "Custom"],
        ].map(([label, value]) => <div key={label} className="panel p-4"><div className="label-caps">{label}</div><div className="metric mt-1 text-2xl">{value}</div></div>)}
      </div>
      <canvas ref={canvasRef} width={1200} height={630} className="mt-6 h-auto w-full rounded-md border border-border" aria-label="Shareable routine performance card" />
      <div className="mt-4 flex flex-wrap gap-2">
        <button className="btn btn-primary" onClick={download}><Download size={16} /> Download PNG</button>
        {canShare && <button className="btn btn-ghost" onClick={share}><Share2 size={16} /> Share card</button>}
        <button className="btn btn-ghost" onClick={async () => {
          try { await copyText(shareText); setStatus("Results copied to clipboard."); }
          catch { setStatus("Could not copy automatically. Download the PNG instead."); }
        }}><Copy size={16} /> Copy results</button>
        <button className="btn btn-ghost" onClick={onRestart}><RotateCcw size={16} /> Run again</button>
        <button className="btn btn-ghost" onClick={onExit}><X size={16} /> Back to routines</button>
      </div>
      <p className="mt-3 flex items-center gap-2 text-sm text-muted-foreground" aria-live="polite">{status && <Check size={15} className="text-success" />}{status}</p>
      <div className="mt-6 overflow-x-auto rounded-md border border-border">
        <table className="w-full min-w-[560px] text-sm">
          <thead className="bg-surface-2 text-left"><tr><th className="label-caps p-3">Drill</th><th className="label-caps p-3">Performance</th><th className="label-caps p-3">Acquisition</th><th className="label-caps p-3">Score</th></tr></thead>
          <tbody>{results.map((result) => <tr key={result.id} className="border-t border-border">
            <td className="p-3">{getScenario(result.drillId)?.name ?? result.drillId}</td>
            <td className="metric p-3">{result.trackingAcc !== null ? `Tracking ${fmt.pct(result.trackingAcc)}` : `${fmt.pct(result.accuracy)} · ${result.hits}/${result.shots}`}</td>
            <td className="metric p-3">{fmt.ms(result.medianAcq)}</td>
            <td className="metric p-3">{Math.round(result.score)}</td>
          </tr>)}</tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-muted-foreground">Reaction is the median of drill medians and shows — when no drill measured reaction. Aggregate score combines different drill scoring rules, so use the per-drill metrics for comparisons.</p>
    </div>
  );
}
