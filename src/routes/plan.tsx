import { createFileRoute, Link } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ArrowRight, Clock3 } from "lucide-react";
import { RoutineRunner } from "@/components/RoutineRunner";
import { getRoutine, type Routine } from "@/lib/routines";
import { Button, PageHeader } from "@/components/ui-bits";
import { getScenario } from "@/game/scenarios";
import { analyze, dailyPlan } from "@/lib/coach";
import { useHistory, usePlanChecks } from "@/lib/store";
import { MatchCoach } from "@/components/MatchCoach";

export const Route = createFileRoute("/plan")({
  head: () => ({
    meta: [
      { title: "Personal Training Plan — Crosshair Lab" },
      { name: "description", content: "AI match reviews, targeted aim drills, recorded-stat insights and your daily training plan." },
      { property: "og:title", content: "Personal Training Plan — Crosshair Lab" },
      { property: "og:description", content: "AI match reviews, targeted aim drills, recorded-stat insights and your daily training plan." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: PlanPage,
});

function PlanPage() {
  const history = useHistory();
  const insights = analyze(history);
  const plan = dailyPlan(insights);
  const total = plan.reduce((a, b) => a + b.minutes, 0);
  const [checks, setCheck] = usePlanChecks();
  const [active, setActive] = useState<Routine | null>(null);
  const startRef = useRef<(() => void) | null>(null);
  const today = new Date().toLocaleDateString("en-CA");
  const launch = () => { flushSync(() => setActive(getRoutine("daily", history))); startRef.current?.(); };
  if (active) return <RoutineRunner startRef={startRef} routine={active} onExit={() => setActive(null)} />;
  return <div className="page-enter">
    <PageHeader title="Training Plan" sub="Today's focus, one drill at a time."><Button variant="primary" onClick={launch}>Start plan <ArrowRight size={16} /></Button></PageHeader>
    <div className="page-body space-y-8">
      <section>
        <div className="mb-4 flex items-center justify-between"><h2 className="text-2xl font-semibold">Today's plan</h2><span className="chip"><Clock3 size={12} className="mr-1" />{total} min</span></div>
        <p className="mb-3 text-xs text-muted-foreground">{total - 10} min in-app training · 10 min in Valorant</p>
        <ol>{plan.map((block, index) => {
          const key = `${today}:${index}:${block.drill ?? "valorant"}`;
          return <li key={key} className="plan-row"><input aria-label={`Mark ${block.drill ? getScenario(block.drill)?.name : "Valorant practice"} ${index + 1} done`} type="checkbox" checked={checks[key] ?? false} onChange={(e) => setCheck(key, e.target.checked)} /><span className="metric w-10 text-sm text-muted-foreground">{String(index + 1).padStart(2, "0")}</span>{block.drill ? <Link to="/play" search={{ drill: block.drill }} className={`min-w-0 flex-1 hover:text-foreground ${checks[key] ? "text-muted-foreground" : ""}`}><span className="text-sm font-semibold">{getScenario(block.drill)?.name}</span><span className="ml-3 text-xs text-muted-foreground">{block.phase}</span><p className="mt-1 text-xs text-muted-foreground">{block.note}</p></Link> : <div className="flex-1"><span className="text-sm font-semibold">Valorant practice</span><p className="mt-1 text-xs text-muted-foreground">{block.note}</p></div>}<span className="metric text-sm text-muted-foreground">{block.minutes} min</span>{block.drill && <ArrowRight size={14} className="text-muted-foreground" />}</li>;
        })}</ol>
      </section>
      {history.length >= 3 && <details className="border-y border-border py-5"><summary className="cursor-pointer text-lg font-semibold">Coach insights <span className="ml-2 text-xs font-normal text-muted-foreground">{insights.length} observations</span></summary><div className="mt-5 grid grid-cols-3 gap-5">{insights.map((insight) => <div key={insight.title}><h3 className="font-semibold">{insight.title}</h3><p className="mt-2 text-sm text-muted-foreground">{insight.detail}</p><Link to="/play" search={{ drill: insight.drills[0] ?? "precision" }} className="btn btn-ghost mt-4">Practice this <ArrowRight size={14} /></Link></div>)}</div></details>}
      <MatchCoach />
    </div>
  </div>;
}
