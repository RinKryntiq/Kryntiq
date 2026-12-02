import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { z } from "zod";
import { GameView } from "@/components/GameView";
import { Field, PageHeader, Seg } from "@/components/ui-bits";
import { getScenario, SCENARIOS } from "@/game/scenarios";
import { useSettings, type Difficulty } from "@/lib/store";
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
  const sc = getScenario(drill ?? "flick") ?? SCENARIOS[0]!;
  const [difficulty, setDifficulty] = useState<Difficulty>(settings.difficulty);
  const [duration, setDuration] = useState(sc.duration);
  const [benchmark, setBenchmark] = useState(false);
  const [running, setRunning] = useState(false);

  return (
    <div>
      <PageHeader title="Play Training" sub="Pick a drill, set difficulty, then start. Your mouse is locked to the game until you press Esc." />
      <div className="grid gap-6 p-6 md:p-10 lg:grid-cols-[1fr_360px]">
        <div className="panel p-6">
          <div className="label-caps">{sc.category} · {sc.skill}</div>
          <h2 className="mt-1 text-3xl font-bold uppercase">{sc.name}</h2>
          <p className="mt-3 text-muted-foreground">{sc.description}</p>
          <ul className="mt-4 space-y-1 text-sm text-muted-foreground">{sc.tips.map((t) => <li key={t}>• {t}</li>)}</ul>
          <div className="mt-6 grid gap-5 sm:grid-cols-2">
            <Field label="Drill">
              <select className="field" value={sc.id} onChange={(e) => { const n = getScenario(e.target.value)!; setDuration(n.duration); navigate({ to: "/play", search: { drill: n.id } }); }}>
                {SCENARIOS.map((s) => <option key={s.id} value={s.id}>{s.category} — {s.name}</option>)}
              </select>
            </Field>
            <Field label="Duration (seconds)">
              <input className="field" type="number" min={15} max={300} value={duration} disabled={benchmark} onChange={(e) => setDuration(Math.max(15, Math.min(300, Number(e.target.value) || 60)))} />
            </Field>
            <Field label="Difficulty" hint={difficulty === "custom" ? "Custom values are set in Settings." : undefined}>
              <Seg value={benchmark ? "medium" : difficulty} onChange={(v) => { setBenchmark(false); setDifficulty(v); }} options={[{ v: "easy", l: "Easy" }, { v: "medium", l: "Medium" }, { v: "hard", l: "Hard" }, { v: "custom", l: "Custom" }]} />
            </Field>
            <Field label="Benchmark mode" hint="Fixed seed, medium difficulty and default duration so runs on different days are comparable.">
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={benchmark} onChange={(e) => { setBenchmark(e.target.checked); if (e.target.checked) setDuration(sc.duration); }} /> Use benchmark
              </label>
            </Field>
          </div>
          <button className="btn btn-primary mt-8 w-full sm:w-auto" onClick={() => setRunning(true)}>Start drill</button>
        </div>
        <aside className="space-y-4">
          <div className="panel p-5 text-sm">
            <div className="label-caps">Active sensitivity</div>
            <div className="metric mt-1 text-2xl">{cm360(settings.profile).toFixed(1)} cm/360</div>
            <div className="mt-1 text-muted-foreground">FOV {settings.hFov}° · {settings.profile.dpi} DPI</div>
            <Link to="/calibration" className="mt-3 inline-block text-primary underline-offset-4 hover:underline">Change sensitivity</Link>
          </div>
          <div className="panel p-5 text-xs text-muted-foreground">
            Browser input is an approximation of a native game: display latency, FOV rendering and movement physics are not identical to Valorant. For 1:1 counts, disable OS pointer acceleration (Windows "Enhance pointer precision") — Chromium also requests raw input when available.
          </div>
        </aside>
      </div>
      {running && <GameView key={`${sc.id}-${difficulty}-${benchmark}`} scenario={sc} settings={settings} difficulty={benchmark ? "medium" : difficulty} duration={benchmark ? sc.duration : duration} benchmark={benchmark} onExit={() => setRunning(false)} />}
    </div>
  );
}
