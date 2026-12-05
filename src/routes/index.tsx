import { createFileRoute, Link } from "@tanstack/react-router";
import { fmt, PageHeader, Section, Stat } from "@/components/ui-bits";
import { getScenario, SCENARIOS } from "@/game/scenarios";
import { analyze } from "@/lib/coach";
import { cm360, edpi, profileLabel } from "@/lib/sens";
import { useHistory, useSettings } from "@/lib/store";
import { ArrowRight, ArrowUpRight, ArrowUp, ArrowDown, Crosshair, Library } from "lucide-react";
import { progressSummary, accuracyTrend } from "@/lib/progress";
import { ProgressChart } from "@/components/ProgressChart";
import { DrillCard } from "@/components/DrillCard";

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
  const [settings] = useSettings();
  const history = useHistory();
  const recent = history.slice(-5).reverse();
  const summary = progressSummary(history);
  const delta = accuracyTrend(history);
  const top = analyze(history)[0];
  const recommended = top?.drills[0] ?? "precision";
  const core = SCENARIOS.filter((sc) => sc.mvp || sc.id === "crosshair-placement");
  return <div className="page-enter">
    <PageHeader title="Dashboard" sub="A little more control. Every session.">
      <Link to="/routines" className="btn btn-primary">Start warmup <ArrowRight size={16} /></Link>
    </PageHeader>
    <div className="page-body space-y-7">
      <div className="flex items-center justify-between">
        <div className="profile-strip"><Crosshair size={16} /><span>{profileLabel(settings.profile)}</span><span className="metric">{settings.profile.sens} sens</span><span>{settings.profile.dpi} DPI</span><span className="metric">{edpi(settings.profile)?.toFixed(1) ?? "—"} eDPI</span><span>{cm360(settings.profile).toFixed(2)} cm/360</span></div>
        <Link to="/calibration" className="text-xs text-muted-foreground hover:text-foreground">Edit profile <ArrowUpRight size={12} className="inline" /></Link>
      </div>
      {history.length ? <div className="grid grid-cols-3 gap-4">
        <Stat label="Accuracy" value={fmt.pct(summary.accuracy)} hint={delta === null ? "All measured shooting sessions" : <span className="inline-flex items-center gap-1">{delta >= 0 ? <ArrowUp size={13} className="text-success" /> : <ArrowDown size={13} className="text-primary" />}{Math.abs(delta).toFixed(1)} pts vs previous {Math.min(5, Math.floor(history.filter((r) => r.shots > 0).length / 2))} runs</span>} />
        <Stat label="Median reaction" value={fmt.ms(summary.reaction)} hint={summary.reaction === null ? "No reaction measurements yet" : "Measured reaction sessions"} />
        <Stat label="Overshoots" value={summary.overshoots} hint={`${summary.sessions} completed sessions`} />
      </div> : <div className="flex items-center justify-between py-4"><p className="text-sm text-muted-foreground">Your progress starts with one drill.</p><Link to="/play" search={{ drill: "flick" }} className="btn btn-ghost">Play your first drill <ArrowRight size={16} /></Link></div>}
      <div className="grid grid-cols-[2fr_1fr] gap-8">
        <Section title="Accuracy over time" aside={<Link to="/stats" className="text-xs text-muted-foreground">View statistics <ArrowUpRight size={12} className="inline" /></Link>}><ProgressChart history={history} /></Section>
        <Section title="Your next focus"><div className="border-l-2 border-border pl-5"><div className="label-caps mb-3">{history.length < 3 ? "Get a baseline" : "From your recent sessions"}</div><h3 className="text-lg font-semibold">{top?.title ?? "Build a baseline"}</h3><p className="mt-3 text-sm leading-relaxed text-muted-foreground">{top?.detail}</p><Link to="/play" search={{ drill: recommended }} className="btn btn-ghost mt-5 w-full">Practice this <ArrowRight size={16} /></Link></div></Section>
      </div>
      <Section title="Core drills" aside={<Link to="/library" className="text-xs text-muted-foreground">All drills <ArrowUpRight size={12} className="inline" /></Link>}>
        <div className="grid grid-cols-3 gap-4">{core.map((sc) => <DrillCard key={sc.id} scenario={sc} history={history} difficulty={settings.difficulty} />)}<Link to="/library" className="panel drill-card flex flex-col items-center justify-center gap-3 p-6"><Library size={24} className="text-muted-foreground" /><span className="font-semibold">Explore more drills</span><span className="text-xs text-muted-foreground">{SCENARIOS.length} drills in the library</span></Link></div>
      </Section>
      {recent.length > 0 && <Section title="Recent sessions"><ul className="divide-y divide-border">{recent.map((r) => <li key={r.id} className="flex items-center justify-between py-3 text-sm"><span>{getScenario(r.drillId)?.name}<span className="ml-2 text-xs capitalize text-muted-foreground">{r.difficulty}</span></span><span className="metric text-xs text-muted-foreground">{r.trackingAcc !== null ? `Tracking ${fmt.pct(r.trackingAcc)}` : `Accuracy ${fmt.pct(r.accuracy)}`} · {fmt.ms(r.medianAcq)} · {r.score} score</span></li>)}</ul></Section>}
    </div>
  </div>;
}
