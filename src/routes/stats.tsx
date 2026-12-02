import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, BarChart, Bar } from "recharts";
import { fmt, PageHeader, Section, Stat } from "@/components/ui-bits";
import { getScenario, SCENARIOS } from "@/game/scenarios";
import { clearHistory, mean, median, useHistory, type SessionResult } from "@/lib/store";

export const Route = createFileRoute("/stats")({
  head: () => ({
    meta: [
      { title: "Statistics & Progress — Crosshair Lab" },
      { name: "description", content: "Accuracy, acquisition, reaction and tracking trends with personal bests." },
      { property: "og:title", content: "Statistics & Progress — Crosshair Lab" },
      { property: "og:description", content: "Accuracy, acquisition, reaction and tracking trends with personal bests." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: StatsPage,
});

const axis = { stroke: "var(--color-muted-foreground)", fontSize: 11 };
const tip = { contentStyle: { background: "var(--color-popover)", border: "1px solid var(--color-border)", fontSize: 12 } };

function Trend({ data, keys }: { data: Record<string, number | null | string>[]; keys: { k: string; c: string; n: string }[] }) {
  if (data.length < 2) return <p className="text-sm text-muted-foreground">Play at least 2 sessions to see a trend.</p>;
  return (
    <div className="h-56">
      <ResponsiveContainer>
        <LineChart data={data}>
          <CartesianGrid stroke="var(--color-border)" strokeDasharray="3 3" />
          <XAxis dataKey="i" tick={axis} stroke="var(--color-border)" />
          <YAxis tick={axis} stroke="var(--color-border)" width={40} />
          <Tooltip {...tip} />
          {keys.map((k) => <Line key={k.k} type="monotone" dataKey={k.k} name={k.n} stroke={k.c} dot={false} strokeWidth={2} connectNulls />)}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

function StatsPage() {
  const history = useHistory();
  const [drill, setDrill] = useState("all");
  const [benchOnly, setBenchOnly] = useState(false);
  const rows = useMemo(() => history.filter((h) => (drill === "all" || h.drillId === drill) && (!benchOnly || h.benchmark)), [history, drill, benchOnly]);

  const data = rows.slice(-60).map((r, i) => ({
    i: i + 1,
    acc: r.shots ? Math.round(r.accuracy * 100) : null,
    track: r.trackingAcc !== null ? Math.round(r.trackingAcc * 100) : null,
    acq: r.medianAcq !== null ? Math.round(r.medianAcq) : null,
    rt: r.medianReaction !== null ? Math.round(r.medianReaction) : null,
  }));

  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - (6 - i));
    const end = d.getTime() + 86400000;
    const ds = history.filter((h) => h.date >= d.getTime() && h.date < end);
    return { i: d.toLocaleDateString(undefined, { weekday: "short" }), sessions: ds.length, minutes: Math.round(ds.reduce((a, h) => a + h.duration, 0) / 60) };
  });
  const accs = rows.filter((r) => r.shots > 5).slice(-10).map((r) => r.accuracy);
  const m = mean(accs);
  const sd = m !== null && accs.length > 1 ? Math.sqrt(accs.reduce((a, x) => a + (x - m) ** 2, 0) / accs.length) : null;

  const pbs = SCENARIOS.map((s) => {
    const hs = history.filter((h) => h.drillId === s.id);
    if (!hs.length) return null;
    const best = hs.reduce((a, b) => (b.score > a.score ? b : a));
    return { s, best, n: hs.length, bestAcc: Math.max(...hs.map((h) => h.accuracy)) };
  }).filter(Boolean) as { s: (typeof SCENARIOS)[number]; best: SessionResult; n: number; bestAcc: number }[];

  const byDiff = (["easy", "medium", "hard", "custom"] as const).map((d) => {
    const hs = rows.filter((h) => h.difficulty === d);
    return { d, n: hs.length, acc: mean(hs.filter((h) => h.shots).map((h) => h.accuracy)), acq: median(hs.map((h) => h.medianAcq).filter((x): x is number => x !== null)) };
  });

  const sum = (k: keyof SessionResult) => rows.reduce((a, r) => a + ((r[k] as number) || 0), 0);

  return (
    <div>
      <PageHeader title="Statistics & Progress" sub="Every metric is shown separately so you can see exactly what improved and what got worse.">
        <div className="flex flex-wrap items-center gap-3">
          <select className="field w-56" value={drill} onChange={(e) => setDrill(e.target.value)}>
            <option value="all">All drills</option>
            {SCENARIOS.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={benchOnly} onChange={(e) => setBenchOnly(e.target.checked)} /> Benchmarks only</label>
        </div>
      </PageHeader>
      <div className="space-y-6 p-6 md:p-10">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label="Sessions" value={rows.length} />
          <Stat label="Avg accuracy" value={fmt.pct(mean(rows.filter((r) => r.shots).map((r) => r.accuracy)))} />
          <Stat label="Median acquisition" value={fmt.ms(median(rows.map((r) => r.medianAcq).filter((x): x is number => x !== null)))} hint={`Avg ${fmt.ms(mean(rows.map((r) => r.avgAcq).filter((x): x is number => x !== null)))}`} />
          <Stat label="Consistency (last 10)" value={sd !== null ? `±${(sd * 100).toFixed(1)} pts` : "—"} hint="Std. dev. of accuracy — lower is steadier" />
          <Stat label="Overshoots / undershoots" value={`${sum("overshoots")} / ${sum("undershoots")}`} />
          <Stat label="Avg tracking" value={fmt.pct(mean(rows.map((r) => r.trackingAcc).filter((x): x is number => x !== null)))} />
          <Stat label="Median switch time" value={fmt.ms(median(rows.map((r) => r.medianSwitch).filter((x): x is number => x !== null)))} />
          <Stat label="Median reaction" value={fmt.ms(median(rows.map((r) => r.medianReaction).filter((x): x is number => x !== null)))} />
        </div>

        <div className="grid gap-6 xl:grid-cols-2">
          <Section title="Accuracy & tracking (%)"><Trend data={data} keys={[{ k: "acc", c: "var(--color-chart-1)", n: "Accuracy" }, { k: "track", c: "var(--color-chart-2)", n: "Tracking" }]} /></Section>
          <Section title="Acquisition & reaction (ms)"><Trend data={data} keys={[{ k: "acq", c: "var(--color-chart-3)", n: "Median acquisition" }, { k: "rt", c: "var(--color-chart-2)", n: "Median reaction" }]} /></Section>
          <Section title="Weekly consistency">
            <div className="h-48">
              <ResponsiveContainer>
                <BarChart data={days}>
                  <XAxis dataKey="i" tick={axis} stroke="var(--color-border)" />
                  <YAxis tick={axis} stroke="var(--color-border)" width={30} allowDecimals={false} />
                  <Tooltip {...tip} />
                  <Bar dataKey="minutes" name="Minutes" fill="var(--color-chart-1)" />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <p className="text-xs text-muted-foreground">{days.filter((d) => d.sessions).length}/7 days trained this week.</p>
          </Section>
          <Section title="Performance by difficulty">
            <table className="w-full text-sm">
              <thead><tr className="text-left"><th className="label-caps pb-2">Difficulty</th><th className="label-caps pb-2">Sessions</th><th className="label-caps pb-2">Accuracy</th><th className="label-caps pb-2">Median acq.</th></tr></thead>
              <tbody>{byDiff.map((b) => <tr key={b.d} className="border-t border-border"><td className="py-2 capitalize">{b.d}</td><td className="metric">{b.n}</td><td className="metric">{fmt.pct(b.acc)}</td><td className="metric">{fmt.ms(b.acq)}</td></tr>)}</tbody>
            </table>
          </Section>
        </div>

        <Section title="Personal bests">
          {pbs.length === 0 ? <p className="text-sm text-muted-foreground">No sessions yet.</p> : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {pbs.map(({ s, best, n, bestAcc }) => (
                <div key={s.id} className="rounded-md border border-border p-3">
                  <div className="font-display font-semibold uppercase">{s.name}</div>
                  <div className="metric mt-1 text-sm">Best score {best.score} · best acc {fmt.pct(bestAcc)}</div>
                  <div className="text-xs text-muted-foreground">{n} sessions</div>
                </div>
              ))}
            </div>
          )}
        </Section>

        <Section title="Session history" aside={history.length > 0 && <button className="btn btn-ghost" onClick={() => { if (confirm("Delete all saved sessions?")) clearHistory(); }}>Clear history</button>}>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left">{["Date", "Drill", "Diff", "Score", "Acc", "Med acq", "Track", "Over/Under", "Placement"].map((h) => <th key={h} className="label-caps pb-2 pr-3">{h}</th>)}</tr></thead>
              <tbody>
                {rows.slice(-50).reverse().map((r) => (
                  <tr key={r.id} className="border-t border-border">
                    <td className="py-2 pr-3 text-xs text-muted-foreground">{new Date(r.date).toLocaleString()}</td>
                    <td className="pr-3">{getScenario(r.drillId)?.name ?? r.drillId}{r.benchmark && <span className="chip chip-accent ml-2">B</span>}</td>
                    <td className="pr-3 capitalize">{r.difficulty}</td>
                    <td className="metric pr-3">{r.score}</td>
                    <td className="metric pr-3">{r.shots ? fmt.pct(r.accuracy) : "—"}</td>
                    <td className="metric pr-3">{fmt.ms(r.medianAcq)}</td>
                    <td className="metric pr-3">{fmt.pct(r.trackingAcc)}</td>
                    <td className="metric pr-3">{r.overshoots}/{r.undershoots}</td>
                    <td className="metric">{fmt.deg(r.placementErr)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-4 text-xs text-muted-foreground">A higher aim-trainer score does not automatically mean a higher Valorant rank — game sense, positioning and utility matter too.</p>
        </Section>
      </div>
    </div>
  );
}
