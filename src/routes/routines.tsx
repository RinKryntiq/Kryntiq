import { createFileRoute } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ArrowRight, CheckCircle2, Clock3, ListOrdered, Play, Sparkles } from "lucide-react";
import { Button, PageHeader } from "@/components/ui-bits";
import { RoutineRunner } from "@/components/RoutineRunner";
import { getScenario } from "@/game/scenarios";
import { getRoutine, PRE_RANKED_WARMUP, RANKED_ROUTINES, formatRoutineTime, routineSeconds, summarizeRoutine, type Routine, type RoutineId } from "@/lib/routines";
import { useHistory, type SessionResult } from "@/lib/store";
import { fmt } from "@/components/ui-bits";

export const Route = createFileRoute("/routines")({
  head: () => ({
    meta: [
      { title: "Routine Playlists — Crosshair Lab" },
      { name: "description", content: "One-click Valorant warmup routines with automatic drill transitions, aggregate results and shareable performance cards." },
      { property: "og:title", content: "Routine Playlists — Crosshair Lab" },
      { property: "og:description", content: "Automatic multi-drill Valorant routines with aggregate results and social-ready scorecards." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: RoutinesPage,
});

function RoutineCard({ routine, onStart, featured = false }: { routine: Routine; onStart: () => void; featured?: boolean }) {
  if (featured) return <section className="warmup-band">
    <div><div className="label-caps mb-2">All ranks · Medium · 10 min</div><h2 className="text-2xl font-semibold">{routine.name}</h2><p className="mt-3 max-w-2xl text-sm text-muted-foreground">{routine.description}</p><ol className="mt-6 flex items-center gap-5">{routine.steps.map((step, index) => <li key={step.drillId} className="flex items-center gap-3"><div><div className="text-xs text-muted-foreground">{formatRoutineTime(step.duration)}</div><div className="mt-1 text-sm font-medium">{getScenario(step.drillId)?.name}</div></div>{index < routine.steps.length - 1 && <ArrowRight size={14} className="text-muted-foreground" />}</li>)}</ol></div>
    <div className="flex items-start"><Clock3 size={24} className="text-muted-foreground" /></div>
  </section>;
  return <article className={`panel flex flex-col p-5 ${routine.id === "adaptive" ? "col-span-3" : ""}`}>
    <div className="flex items-center justify-between"><span className="label-caps">{routine.rank}</span><span className="chip"><Clock3 size={12} className="mr-1" />{formatRoutineTime(routineSeconds(routine))}</span></div>
    <h2 className="mt-3 text-lg font-semibold">{routine.name}</h2>
    <p className="mt-2 text-sm text-muted-foreground">{routine.description}</p>
    <ol className={`mt-4 flex-1 ${routine.id === "adaptive" ? "grid grid-cols-4 gap-5" : "space-y-2"}`}>{routine.steps.map((step, index) => <li key={`${step.drillId}-${index}`} className="flex items-center gap-2 py-2"><span className="metric w-4 text-xs text-muted-foreground">{index + 1}</span><div className="min-w-0 flex-1"><div className="text-sm">{getScenario(step.drillId)?.name}</div><div className="mt-1 text-xs capitalize text-muted-foreground">{step.difficulty} · {formatRoutineTime(step.duration)}</div></div></li>)}</ol>
    <Button className={`mt-5 ${routine.id === "adaptive" ? "self-start" : "w-full"}`} onClick={onStart}><Play size={14} />Start routine <ArrowRight size={14} /></Button>
  </article>;
}

interface RecentRun { id: string; name: string; total: number; date: number; results: SessionResult[]; routine: Routine }

function recentRoutineRuns(history: SessionResult[]): RecentRun[] {
  const groups = new Map<string, SessionResult[]>();
  for (const result of history) {
    if (!result.routineRunId || !result.routineId) continue;
    groups.set(result.routineRunId, [...(groups.get(result.routineRunId) ?? []), result]);
  }
  return Array.from(groups.entries()).map(([id, runs]) => {
    const latest = runs.at(-1);
    if (!latest) return null;
    const knownId = (["warmup", "adaptive", "foundation", "advanced", "elite", "daily"] as string[]).includes(latest.routineId ?? "") ? latest.routineId as RoutineId : "warmup";
    const deduped = Array.from(new Map(runs.map((run) => [run.routineIndex ?? 0, run])).values());
    return { id, name: latest.routineName ?? "Routine", total: latest.routineTotal ?? deduped.length, date: latest.date, results: deduped, routine: getRoutine(knownId, history) };
  }).filter((run): run is RecentRun => run !== null).sort((a, b) => b.date - a.date).slice(0, 3);
}

function RoutinesPage() {
  const history = useHistory();
  const [active, setActive] = useState<Routine | null>(null);
  const startRef = useRef<(() => void) | null>(null);
  const launch = (routine: Routine) => { flushSync(() => setActive(routine)); startRef.current?.(); };
  const adaptive = getRoutine("adaptive", history);
  const recent = recentRoutineRuns(history);

  if (active) return <RoutineRunner startRef={startRef} routine={active} onExit={() => setActive(null)} />;

  return (
    <div>
      <PageHeader title="Routine Playlists" sub="A complete session, already queued.">
        <Button variant="primary" onClick={() => launch(PRE_RANKED_WARMUP)}><Play size={16} /> Start 10-min warmup</Button>
      </PageHeader>
      <div className="page-body space-y-8">
        <section>
          <div className="mb-3 flex items-center gap-2"><ListOrdered size={17} className="text-muted-foreground" /><h2 className="font-display text-sm font-semibold uppercase tracking-widest">Pre-ranked warmup</h2></div>
          <div className="w-full"><RoutineCard routine={PRE_RANKED_WARMUP} featured onStart={() => launch(PRE_RANKED_WARMUP)} /></div>
        </section>
        <section>
          <div className="mb-3 flex items-center gap-2"><Sparkles size={17} className="text-muted-foreground" /><h2 className="font-display text-sm font-semibold uppercase tracking-widest">Adaptive & rank-targeted</h2></div>
          <div className="grid grid-cols-3 gap-4">
            <RoutineCard routine={adaptive} onStart={() => launch(getRoutine("adaptive", history))} />
            {RANKED_ROUTINES.map((routine) => <RoutineCard key={routine.id} routine={routine} onStart={() => launch(routine)} />)}
          </div>
        </section>
        {recent.length > 0 && <section>
          <h2 className="mb-3 font-display text-sm font-semibold uppercase tracking-widest">Recent routine runs</h2>
          <div className="grid grid-cols-3 gap-3">
            {recent.map((run) => {
              const summary = summarizeRoutine(run.routine, run.results);
              return <div key={run.id} className="panel p-4">
                <div className="flex items-center gap-2"><CheckCircle2 size={16} className={run.results.length === run.total ? "text-foreground" : "text-muted-foreground"} /><h3 className="font-semibold">{run.name}</h3></div>
                <div className="mt-1 text-xs text-muted-foreground">{new Date(run.date).toLocaleDateString()} · {run.results.length}/{run.total} drills</div>
                <div className="metric mt-3 text-sm">Score {Math.round(summary.score)} · Accuracy {fmt.pct(summary.accuracy)}</div>
              </div>;
            })}
          </div>
        </section>}
        <p className="max-w-3xl text-xs text-muted-foreground">Each completed drill is saved to your normal local statistics. Exiting early keeps completed drills but does not invent results for drills you did not play. Pointer lock still requires one click at the start of each drill.</p>
      </div>
    </div>
  );
}
