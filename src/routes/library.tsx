import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Search } from "lucide-react";
import { DrillCard } from "@/components/DrillCard";
import { useHistory, useSettings } from "@/lib/store";
import { Button, PageHeader } from "@/components/ui-bits";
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
  const [category, setCategory] = useState("All");
  const [query, setQuery] = useState("");
  const [settings] = useSettings();
  const history = useHistory();
  const filtered = SCENARIOS.filter((s) => (category === "All" || category === "Core" && s.mvp || category === s.category) && `${s.name} ${s.skill} ${s.description}`.toLowerCase().includes(query.toLowerCase().trim()));
  return <div className="page-enter">
    <PageHeader title="Training Library" sub={`${SCENARIOS.length} drills. Find your next focus.`} />
    <div className="page-body space-y-6">
      <div className="relative max-w-sm"><Search size={16} className="absolute left-3 top-3 text-muted-foreground" /><input aria-label="Search drills" className="field pl-10" placeholder="Search drills…" value={query} onChange={(e) => setQuery(e.target.value)} /></div>
      <div className="flex flex-wrap gap-2" aria-label="Drill categories">{["All", "Core", ...CATS].map((c) => <Button key={c} className="filter-chip" aria-pressed={category === c} onClick={() => setCategory(c)}>{c}</Button>)}</div>
      <div className="flex justify-between text-xs text-muted-foreground"><span>{filtered.length} drills</span><span className="capitalize">Active difficulty · {settings.difficulty}</span></div>
      {filtered.length ? <div className="grid grid-cols-3 gap-4">{filtered.map((sc) => <DrillCard key={sc.id} scenario={sc} history={history} difficulty={settings.difficulty} preview />)}</div> : <div className="flex items-center justify-between py-10"><p className="text-sm text-muted-foreground">No drills match your search.</p><Button onClick={() => { setQuery(""); setCategory("All"); }}>Clear filters</Button></div>}
    </div>
  </div>;
}
