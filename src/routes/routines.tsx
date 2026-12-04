import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { ArrowRight, CheckCircle2, Clock3, ListOrdered, Play, Sparkles } from "lucide-react";
import { PageHeader } from "@/components/ui-bits";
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
  return (
    <article className={`panel flex flex-col p-5 ${featured ? "border-primary" : ""}`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="label-caps">{routine.rank}</div>
          <h2 className="mt-1 font-display text-xl font-bold uppercase">{routine.name}</h2>
        </div>
        <span className="chip chip-accent shrink-0"><Clock3 size={12} className="mr-1" />{formatRoutineTime(routineSeconds(routine))}</span>
      </div>
      <p className="mt-3 text-sm text-muted-foreground">{routine.description}</p>
      <ol className="mt-5 flex-1 space-y-2">
        {routine.steps.map((step, index) => (
          <li key={`${step.drillId}-${index}`} className="flex items-center gap-3 rounded-md border border-border bg-background p-3">
            <span className="metric w-5 text-xs text-primary">{index + 1}</span>
            <div className="min-w-0 flex-1">
              <div className="font-semibold">{getScenario(step.drillId)?.name}</div>
              <div className="text-xs capitalize text-muted-foreground">{step.difficulty}</div>
            </div>
            <span className="metric text-xs text-muted-foreground">{formatRoutineTime(step.duration)}</span>
          </li>
        ))}
      </ol>
      <button className="btn btn-primary mt-5 w-full" onClick={onStart}><Play size={16} /> Start routine <ArrowRight size={16} /></button>
    </article>
  );
}

interface RecentRun { id: string; name: string; total: number; date: number; results: SessionResult[]; routine: Routine }

function recentRoutineRuns(history: SessionResult[]): RecentRun[] {
  const groups = new Map<string, SessionResult[]>();
  for (const result of history) {
    if (!result.routineRunId || !result.routineId) continue;
    groups.set(result.routineRunId, [...(groups.get(result.routineRunId) ?? []), result]);
  }
  return Array.from(groups.entries()).map(([id, runs]) => {
    const latest = runs.at(-1)!;
    const knownId = (["warmup", "adaptive", "foundation", "advanced", "elite"] as string[]).includes(latest.routineId!) ? latest.routineId as RoutineId : "warmup";
    const deduped = Array.from(new Map(runs.map((run) => [run.routineIndex ?? 0, run])).values());
    return { id, name: latest.routineName ?? "Routine", total: latest.routineTotal ?? deduped.length, date: latest.date, results: deduped, routine: getRoutine(knownId, history) };
  }).sort((a, b) => b.date - a.date).slice(0, 3);
}

function RoutinesPage() {
  const history = useHistory();
  const [active, setActive] = useState<Routine | null>(null);
  const adaptive = getRoutine("adaptive", history);
  const recent = recentRoutineRuns(history);

  if (active) return <RoutineRunner routine={active} onExit={() => setActive(null)} />;

  return (
    <div>
      <PageHeader title="Routine Playlists" sub="Start once. Drills advance automatically after a five-second results pause, ending with one aggregate scorecard.">
        <button className="btn btn-primary" onClick={() => setActive(PRE_RANKED_WARMUP)}><Play size={16} /> Start 10-min warmup</button>
      </PageHeader>
      <div className="space-y-8 p-6 md:p-10">
        <section>
          <div className="mb-3 flex items-center gap-2"><ListOrdered size={17} className="text-primary" /><h2 className="font-display text-sm font-semibold uppercase tracking-widest">Pre-ranked warmup</h2></div>
          <div className="max-w-2xl"><RoutineCard routine={PRE_RANKED_WARMUP} featured onStart={() => setActive(PRE_RANKED_WARMUP)} /></div>
        </section>
        <section>
          <div className="mb-3 flex items-center gap-2"><Sparkles size={17} className="text-primary" /><h2 className="font-display text-sm font-semibold uppercase tracking-widest">Adaptive & rank-targeted</h2></div>
          <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-4">
            <RoutineCard routine={adaptive} onStart={() => setActive(getRoutine("adaptive", history))} />
            {RANKED_ROUTINES.map((routine) => <RoutineCard key={routine.id} routine={routine} onStart={() => setActive(routine)} />)}
          </div>
        </section>
        {recent.length > 0 && <section>
          <h2 className="mb-3 font-display text-sm font-semibold uppercase tracking-widest">Recent routine runs</h2>
          <div className="grid gap-3 md:grid-cols-3">
            {recent.map((run) => {
              const summary = summarizeRoutine(run.routine, run.results);
              return <div key={run.id} className="panel p-4">
                <div className="flex items-center gap-2"><CheckCircle2 size={16} className={run.results.length === run.total ? "text-success" : "text-muted-foreground"} /><h3 className="font-semibold">{run.name}</h3></div>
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
