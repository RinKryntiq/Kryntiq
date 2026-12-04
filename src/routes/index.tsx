import { createFileRoute, Link } from "@tanstack/react-router";
import { fmt, PageHeader, Section, Stat } from "@/components/ui-bits";
import { getScenario, SCENARIOS } from "@/game/scenarios";
import { analyze } from "@/lib/coach";
import { cm360, edpi, profileLabel } from "@/lib/sens";
import { mean, useHistory, useSettings } from "@/lib/store";
import { formatRoutineTime, PRE_RANKED_WARMUP, routineSeconds } from "@/lib/routines";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Crosshair Lab — Valorant Aim Trainer in Your Browser" },
      { name: "description", content: "Playable aim drills, real cm/360 sensitivity matching, progress stats and a personal coach." },
      { property: "og:title", content: "Crosshair Lab — Valorant Aim Trainer" },
      { property: "og:description", content: "Playable aim drills, real cm/360 sensitivity matching, progress stats and a personal coach." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Dashboard,
});

function Dashboard() {
  const [s] = useSettings();
  const history = useHistory();
  const recent = history.slice(-5).reverse();
  const top = analyze(history)[0]!;
  const week = history.filter((h) => h.date > Date.now() - 7 * 86400000);
  return (
    <div>
      <PageHeader title="Dashboard" sub="Accurate, repeatable mouse control first. Scores second.">
        <div className="flex flex-wrap gap-2">
          <Link to="/routines" className="btn btn-primary">Start routine</Link>
          <Link to="/play" search={{ drill: "flick" }} className="btn btn-ghost">Single drill</Link>
        </div>
      </PageHeader>
      <div className="space-y-6 p-6 md:p-10">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label="Profile" value={profileLabel(s.profile)} hint={`${s.profile.game !== "custom" ? `sens ${s.profile.sens} · ` : ""}${s.profile.dpi} DPI`} />
          <Stat label="eDPI" value={edpi(s.profile)?.toFixed(1) ?? "—"} />
          <Stat label="cm / 360" value={cm360(s.profile).toFixed(2)} hint="Calculated" />
          <Stat label="This week" value={`${week.length} sessions`} hint={`Avg accuracy ${fmt.pct(mean(week.filter((w) => w.shots).map((w) => w.accuracy)))}`} />
        </div>
        <Section title="10-Min Pre-Ranked Warmup" aside={<span className="chip chip-accent">{formatRoutineTime(routineSeconds(PRE_RANKED_WARMUP))}</span>}>
          <div className="flex flex-wrap items-center justify-between gap-5">
            <div>
              <p className="text-sm text-muted-foreground">2 min Smooth Tracking → 3 min Microshot Precision → 3 min Angle Clearing → 2 min Move, Stop, Shoot</p>
              <p className="mt-2 text-xs text-muted-foreground">Automatic transitions · Aggregate scorecard · Social-ready PNG export</p>
            </div>
            <Link to="/routines" className="btn btn-primary shrink-0">Open warmup</Link>
          </div>
        </Section>
        <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
          <Section title="Core drills">
            <div className="grid gap-3 sm:grid-cols-2">
              {SCENARIOS.filter((x) => x.mvp).concat(SCENARIOS.filter((x) => x.id === "crosshair-placement")).map((sc) => (
                <Link key={sc.id} to="/play" search={{ drill: sc.id }} className="group rounded-md border border-border p-4 transition-colors hover:border-primary">
                  <div className="label-caps">{sc.category}</div>
                  <div className="mt-1 font-display text-lg font-bold uppercase group-hover:text-primary">{sc.name}</div>
                  <div className="text-xs text-muted-foreground">{sc.skill}</div>
                </Link>
              ))}
            </div>
          </Section>
          <Section title="Coach">
            <h3 className="font-semibold">{top.title}</h3>
            <p className="mt-2 text-sm text-muted-foreground">{top.detail}</p>
            <Link to="/plan" className="btn btn-ghost mt-4">Open training plan</Link>
          </Section>
        </div>
        <Section title="Recent sessions" aside={<Link to="/stats" className="text-sm text-primary">All stats →</Link>}>
          {recent.length === 0 ? <p className="text-sm text-muted-foreground">No sessions yet — start with Flick &amp; Stop.</p> : (
            <ul className="divide-y divide-border">
              {recent.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                  <span>{getScenario(r.drillId)?.name} <span className="text-xs capitalize text-muted-foreground">· {r.difficulty}</span></span>
                  <span className="metric text-muted-foreground">{r.trackingAcc !== null ? `track ${fmt.pct(r.trackingAcc)}` : `acc ${fmt.pct(r.accuracy)}`} · {fmt.ms(r.medianAcq)} · score {r.score}</span>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>
    </div>
  );
}
