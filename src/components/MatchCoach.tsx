import { useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ArrowRight, LoaderCircle, Sparkles } from "lucide-react";
import { Button } from "./ui/button";
import { Textarea } from "./ui/textarea";
import { fmt } from "./ui-bits";
import { getScenario } from "@/game/scenarios";
import { matchInputSchema, trainingEvidence, type MatchInput, type MatchRecommendation } from "@/lib/match-coach";
import { recommendMatchDrills } from "@/lib/match-coach.functions";
import { useHistory } from "@/lib/store";

export function MatchCoach() {
  const history = useHistory();
  const sessions = trainingEvidence(history);
  const requestReview = useServerFn(recommendMatchDrills);
  const [notes, setNotes] = useState("");
  const [includeStats, setIncludeStats] = useState(true);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [review, setReview] = useState<{ recommendation: MatchRecommendation; sessions: MatchInput["sessions"]; notes: string } | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setError("");
    const input = matchInputSchema.safeParse({ notes, sessions: includeStats ? sessions : [] });
    if (!input.success) { setError(input.error.issues[0]?.message ?? "Please check your notes."); return; }
    if (!navigator.onLine) { setError("AI coaching needs an internet connection. Your offline drills and regular plan are still available."); return; }
    setPending(true);
    try {
      const result = await requestReview({ data: input.data });
      if (result.ok) setReview({ recommendation: result.recommendation, sessions: input.data.sessions, notes: input.data.notes });
      else setError(result.error);
    } catch {
      setError("Couldn’t reach the coach. Your notes and previous recommendations are still here.");
    } finally { setPending(false); }
  }

  return (
    <section aria-labelledby="match-coach-title" className="border-t border-border pt-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 id="match-coach-title" className="flex items-center gap-2 text-lg font-bold uppercase"><Sparkles className="size-5 text-muted-foreground" aria-hidden="true" /> Match review</h2>
        <span className="label-caps">AI coach</span>
      </div>
      <form onSubmit={submit} className="max-w-3xl space-y-3">
        <label htmlFor="match-notes" className="block text-sm font-semibold">What felt difficult in your recent match?</label>
        <Textarea id="match-notes" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} rows={4} disabled={pending}
          aria-describedby="match-sharing" placeholder="I kept flicking past heads when enemies swung, then fired before I had fully stopped…" className="resize-y bg-background" />
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <label className="flex items-center gap-2"><input type="checkbox" checked={includeStats} onChange={(e) => setIncludeStats(e.target.checked)} disabled={pending} className="size-4 accent-primary" />Include recorded stats ({sessions.length} recent sessions)</label>
          <span className="metric">{notes.length} / 2000</span>
        </div>
        <p id="match-sharing" className="text-xs text-muted-foreground">Submitting sends your notes{includeStats ? " and up to 40 recent training sessions" : " only"} to AI Gateway. Sensitivity stays unchanged.</p>
        {includeStats && sessions.length === 0 && <p className="text-xs text-warning">No recorded sessions yet. This review will be based on your notes only.</p>}
        <Button type="submit" disabled={pending || notes.trim().length < 10} variant="secondary" className="font-display">
          {pending ? <LoaderCircle className="motion-safe:animate-spin" aria-hidden="true" /> : <Sparkles aria-hidden="true" />}
          {pending ? "Reviewing match…" : "Recommend drills"}
        </Button>
        <div aria-live="polite" aria-atomic="true">
          {pending && <p role="status" className="text-sm text-muted-foreground">Matching your notes with training evidence…</p>}
          {error && <p role="alert" className="text-sm text-primary">{error}</p>}
        </div>
      </form>
      {review && <div className="mt-6 space-y-4" aria-label="Match recommendations">
        <div>
          <h3 className="font-display font-semibold uppercase">Your targeted drills</h3>
          <p className="mt-1 max-w-3xl text-sm">{review.recommendation.summary}</p>
          {review.notes !== notes.trim() && <p className="mt-1 text-xs text-warning">These recommendations are for your previous notes.</p>}
        </div>
        <ol className="grid gap-3 lg:grid-cols-3">
          {review.recommendation.drills.map((drill, index) => {
            const scenario = getScenario(drill.drillId);
            return <li key={drill.drillId} className="flex min-w-0 flex-col rounded-md border border-border bg-surface p-4">
              <div className="label-caps">{index + 1} · {scenario?.category} · {drill.evidenceSource === "both" ? "Notes + stats" : drill.evidenceSource === "stats" ? "Training stats" : "Match notes"}</div>
              <h4 className="mt-2 text-lg font-bold">{scenario?.name}</h4>
              <p className="mt-2 break-words text-sm text-muted-foreground">{drill.reason}</p>
              <p className="mt-3 break-words text-sm"><span className="font-semibold text-foreground">Focus: </span>{drill.focus}</p>
              {drill.sessionIds.length > 0 && <details className="mt-3 text-xs text-muted-foreground">
                <summary className="cursor-pointer">Recorded evidence ({drill.sessionIds.length} runs)</summary>
                <ul className="mt-2 space-y-2">{drill.sessionIds.map((id) => {
                  const run = review.sessions.find((s) => s.id === id);
                  return run ? <li key={id} className="break-words">{getScenario(run.drillId)?.name} · {run.difficulty}{run.benchmark ? " · benchmark" : ""}<br />{run.shots > 0 ? `${run.hits}/${run.shots} hits · ${fmt.pct(run.accuracy)} accuracy` : "No shots recorded"}{run.medianAcq !== null ? ` · ${fmt.ms(run.medianAcq)} acquisition` : ""}{run.medianReaction !== null ? ` · ${fmt.ms(run.medianReaction)} reaction` : ""}{run.earlyClicks > 0 ? ` · ${run.earlyClicks} early clicks` : ""}{run.overshoots > 0 ? ` · ${run.overshoots} overshoots` : ""}{run.trackingAcc !== null ? ` · ${fmt.pct(run.trackingAcc)} tracking` : ""}{run.placementErr !== null ? ` · ${fmt.deg(run.placementErr)} placement error` : ""}{run.movingShots > 0 ? ` · ${run.movingShots} moving shots` : ""}</li> : null;
                })}</ul>
              </details>}
              <Button asChild variant="secondary" className="mt-4 w-full"><Link to="/play" search={{ drill: drill.drillId }}>Train this drill<ArrowRight aria-hidden="true" /></Link></Button>
            </li>;
          })}
        </ol>
        <p className="max-w-3xl text-xs text-muted-foreground">{review.recommendation.caveat}</p>
      </div>}
    </section>
  );
}