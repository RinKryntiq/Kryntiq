import { createFileRoute, Link } from "@tanstack/react-router";
import { PageHeader, Section } from "@/components/ui-bits";
import { getScenario } from "@/game/scenarios";
import { analyze, dailyPlan } from "@/lib/coach";
import { useHistory } from "@/lib/store";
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
  return (
    <div>
      <PageHeader title="Training Plan"><Link to="/routines" className="btn btn-primary">Open routine playlists</Link></PageHeader>
      <MatchCoach />
      <div className="grid gap-6 p-6 md:p-10 xl:grid-cols-[1fr_420px]">
        <Section title="Coach insights">
          <div className="space-y-3">
            {insights.map((i) => (
              <div key={i.title} className={`rounded-md border p-4 ${i.severity === "high" ? "border-primary" : "border-border"}`}>
                <div className="flex items-center gap-2">
                  <span className={`chip ${i.severity === "high" ? "chip-accent" : ""}`}>{i.severity}</span>
                  <h3 className="font-semibold">{i.title}</h3>
                </div>
                <p className="mt-2 text-sm text-muted-foreground">{i.detail}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {i.drills.map((d) => <Link key={d} to="/play" search={{ drill: d }} className="btn btn-ghost">{getScenario(d)?.name}</Link>)}
                </div>
              </div>
            ))}
          </div>
        </Section>
        <Section title={`Today · ${total} min`}>
          <ol className="space-y-2">
            {plan.map((b, i) => (
              <li key={i} className="flex items-start gap-3 rounded-md border border-border p-3">
                <span className="metric w-12 shrink-0 text-primary">{b.minutes}m</span>
                <div className="min-w-0 flex-1">
                  <div className="label-caps">{b.phase}</div>
                  {b.drill ? <Link to="/play" search={{ drill: b.drill }} className="font-semibold hover:text-primary">{getScenario(b.drill)?.name}</Link> : <div className="font-semibold">Valorant practice</div>}
                  <p className="text-xs text-muted-foreground">{b.note}</p>
                </div>
              </li>
            ))}
          </ol>
        </Section>
      </div>
    </div>
  );
}
