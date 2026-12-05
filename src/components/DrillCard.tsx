import { Link } from "@tanstack/react-router";
import { ArrowUpRight, Clock3, Crosshair } from "lucide-react";
import type { Scenario } from "@/game/scenarios";
import { drillRecord } from "@/lib/progress";
import type { Difficulty, SessionResult } from "@/lib/store";

export function DrillPreview({ scenario }: { scenario: Scenario }) {
  return <svg viewBox="0 0 320 120" className="drill-preview w-full" aria-label={`${scenario.name} target preview`} role="img">
    <path d="M0 100H320M0 60H320M80 0V120M160 0V120M240 0V120" className="preview-grid" />
    {scenario.tracking ? <path d="M45 80Q120 0 175 70T275 35" className="preview-path" /> : <path d="M95 78L160 48L245 70" className="preview-path" />}
    <circle cx="95" cy="78" r="12" className="preview-target" /><circle cx="245" cy="70" r="16" className="preview-target" />
    <circle cx="160" cy="48" r="8" className="preview-target" />
    <path d="M160 31V40M160 56V65M143 48H152M168 48H177" className="preview-crosshair" />
  </svg>;
}

export function DrillCard({ scenario, history, difficulty, preview = false }: { scenario: Scenario; history: SessionResult[]; difficulty: Difficulty; preview?: boolean }) {
  const record = drillRecord(history, scenario.id);
  return <Link to="/play" search={{ drill: scenario.id }} className="panel drill-card group block overflow-hidden">
    {preview && <DrillPreview scenario={scenario} />}
    <div className="p-5">
      <div className="mb-3 flex items-center justify-between text-xs text-muted-foreground"><span>{scenario.category}{scenario.mvp ? " · Core" : ""}</span><ArrowUpRight size={16} /></div>
      <h3 className="text-lg font-semibold">{scenario.name}</h3>
      <p className="mt-1 text-xs text-muted-foreground">{scenario.skill}</p>
      <div className="mt-4 flex items-center gap-3 text-xs text-muted-foreground"><span className="flex items-center gap-1"><Clock3 size={12} />{scenario.duration}s</span><span className="capitalize">{difficulty}</span><Crosshair size={12} className="ml-auto" /></div>
      <div className="mt-4 flex justify-between border-t border-border pt-3 text-xs"><span className="text-muted-foreground">Best <span className="metric text-foreground">{record.best ?? "—"}</span></span><span className="text-muted-foreground">{record.last ? new Date(record.last.date).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "Not played"}</span></div>
    </div>
  </Link>;
}