import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Play, ArrowUpRight } from "lucide-react";
import { DrillPreview } from "@/components/DrillCard";
import { drillRecord } from "@/lib/progress";
import { z } from "zod";
import { GameView } from "@/components/GameView";
import { Button, Field, PageHeader, Seg } from "@/components/ui-bits";
import { getScenario, SCENARIOS } from "@/game/scenarios";
import { useHistory, useSettings, type Difficulty } from "@/lib/store";
import { cm360 } from "@/lib/sens";

export const Route = createFileRoute("/play")({
  validateSearch: z.object({ drill: z.string().optional() }),
  head: () => ({
    meta: [
      { title: "Play a Drill — Crosshair Lab" },
      { name: "description", content: "Start a pointer-locked aim training drill with your real sensitivity." },
      { property: "og:title", content: "Play a Drill — Crosshair Lab" },
      { property: "og:description", content: "Start a pointer-locked aim training drill with your real sensitivity." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: PlayPage,
});

function PlayPage() {
  const { drill } = Route.useSearch();
  const navigate = useNavigate();
  const [settings] = useSettings();
  const history = useHistory();
  const sc = getScenario(drill ?? "flick") ?? SCENARIOS[0];
  const [difficulty, setDifficulty] = useState<Difficulty>(settings.difficulty);
  const [duration, setDuration] = useState(sc?.duration ?? 60);
  const [benchmark, setBenchmark] = useState(false);
  const [running, setRunning] = useState(false);
  const startRef = useRef<(() => void) | null>(null);
  const launch = () => { flushSync(() => setRunning(true)); startRef.current?.(); };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "Space" || e.repeat || running || (e.target instanceof HTMLElement && e.target.closest("input,textarea,select,button"))) return;
      e.preventDefault(); launch();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [running]);
  if (!sc) return null;
  const record = drillRecord(history, sc.id);
  return <div className="page-enter">
    <PageHeader title="Play Training" sub="Choose your focus." />
    <div className="page-body space-y-6">
      <div className="grid grid-cols-[1fr_1fr] gap-8">
        <section>
          <div className="label-caps">{sc.category} · {sc.skill}</div><h2 className="mt-2 text-2xl font-semibold">{sc.name}</h2>
          <div className="mt-5 overflow-hidden rounded-md border border-border"><DrillPreview scenario={sc} /></div>
          <p className="mt-4 text-sm leading-relaxed text-muted-foreground">{sc.description}</p>
          <ul className="mt-4 space-y-2 text-sm text-muted-foreground">{sc.tips.map((t) => <li key={t}>• {t}</li>)}</ul>
          <div className="mt-5 flex gap-8 text-xs text-muted-foreground"><span>Best score <strong className="metric ml-2 text-foreground">{record.best ?? "—"}</strong></span><span>Last result <strong className="metric ml-2 text-foreground">{record.last ? `${record.last.score} · ${Math.round(record.last.accuracy * 100)}%` : "Not played"}</strong></span></div>
        </section>
        <section className="space-y-5">
          <Field label="Difficulty"><Seg value={benchmark ? "medium" : difficulty} onChange={(v) => { setBenchmark(false); setDifficulty(v); }} options={[{ v: "easy", l: "Easy" }, { v: "medium", l: "Medium" }, { v: "hard", l: "Hard" }, { v: "custom", l: "Custom" }]} /></Field>
          <Field label="Duration (seconds)"><input className="field" type="number" min={15} max={300} value={duration} disabled={benchmark} onChange={(e) => setDuration(Math.max(15, Math.min(300, Number(e.target.value) || 60)))} /></Field>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={benchmark} onChange={(e) => { setBenchmark(e.target.checked); if (e.target.checked) setDuration(sc.duration); }} />Benchmark mode</label>
          <p className="text-xs text-muted-foreground">Fixed seed, medium difficulty and default duration for comparable runs.</p>
          <Button variant="primary" className="w-full py-4" onClick={launch}><Play size={17} />Start drill</Button>
        </section>
      </div>
      <footer className="flex items-start gap-6 border-y border-border py-4 text-xs text-muted-foreground"><div className="shrink-0"><span className="metric text-foreground">{cm360(settings.profile).toFixed(2)} cm/360</span> · {settings.profile.dpi} DPI · {settings.hFov}° FOV<br /><Link to="/calibration" className="mt-1 inline-block hover:text-foreground">Change sensitivity <ArrowUpRight size={12} className="inline" /></Link></div><p>Browser input, latency and movement are approximations, not identical to Valorant. Disable OS pointer acceleration; raw input is requested when supported.</p></footer>
      <section><h2 className="mb-4 text-lg font-semibold">Choose a drill</h2><div className="grid grid-cols-3 gap-3">{SCENARIOS.map((s) => <Button key={s.id} aria-pressed={sc.id === s.id} className={`justify-between text-left normal-case ${sc.id === s.id ? "border-muted-foreground bg-secondary" : "bg-card"}`} onClick={() => { setDuration(s.duration); navigate({ to: "/play", search: { drill: s.id } }); }}><span><span className="block text-sm">{s.name}</span><span className="block text-xs font-normal text-muted-foreground">{s.category} · {s.duration}s</span></span><ArrowUpRight size={14} /></Button>)}</div></section>
    </div>
    {running && <GameView key={`${sc.id}-${difficulty}-${benchmark}`} startRef={startRef} scenario={sc} settings={settings} difficulty={benchmark ? "medium" : difficulty} duration={benchmark ? sc.duration : duration} benchmark={benchmark} onExit={() => setRunning(false)} />}
  </div>;
}
