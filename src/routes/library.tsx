import { createFileRoute, Link } from "@tanstack/react-router";
import { PageHeader } from "@/components/ui-bits";
import { SCENARIOS, type Category } from "@/game/scenarios";

export const Route = createFileRoute("/library")({
  head: () => ({
    meta: [
      { title: "Training Library — Crosshair Lab" },
      { name: "description", content: "Precision, flicking, tracking, switching, reaction and Valorant tactical drills." },
      { property: "og:title", content: "Training Library — Crosshair Lab" },
      { property: "og:description", content: "Precision, flicking, tracking, switching, reaction and Valorant tactical drills." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: LibraryPage,
});

const CATS: Category[] = ["Precision", "Flicking", "Tracking", "Switching", "Timing", "Reaction", "Tactical"];

function LibraryPage() {
  return (
    <div>
      <PageHeader title="Training Library" sub={`${SCENARIOS.length} playable drills. MVP drills are marked core.`} />
      <div className="space-y-8 p-6 md:p-10">
        {CATS.map((c) => (
          <section key={c}>
            <h2 className="label-caps mb-3">{c}</h2>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {SCENARIOS.filter((s) => s.category === c).map((s) => (
                <Link key={s.id} to="/play" search={{ drill: s.id }} className="panel group block p-5 transition-colors hover:border-primary">
                  <div className="flex items-center justify-between">
                    <h3 className="font-bold uppercase">{s.name}</h3>
                    {s.mvp && <span className="chip chip-accent">Core</span>}
                  </div>
                  <div className="mt-1 text-xs text-muted-foreground">{s.skill} · {s.duration}s</div>
                  <p className="mt-3 text-sm text-muted-foreground">{s.description}</p>
                  <span className="mt-4 inline-block font-display text-xs uppercase tracking-widest text-primary">Play →</span>
                </Link>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
