import { useCallback, useState } from "react";
import { ArrowDown, ArrowUp, Check, Play, RotateCcw, Undo2 } from "lucide-react";
import { GameView } from "./GameView";
import { Button, Field, Seg } from "./ui-bits";
import { getScenario } from "@/game/scenarios";
import { bracketCandidates, cm360, edpi, GAMES, narrowBracket, PSA_ROUNDS, PSA_TEST_SECONDS, startBracket, type PsaChoice, type SensBracket, type SensProfile } from "@/lib/sens";
import { useSettings, type SessionResult, type Settings } from "@/lib/store";

type Side = "lower" | "higher";
type Pair = Partial<Record<Side, SessionResult>>;
interface Round { bracket: SensBracket; choice: PsaChoice; results: Pair }

export function SensitivityFinder() {
  const [saved, setSaved] = useSettings();
  const [base, setBase] = useState("0.15");
  const [drill, setDrill] = useState("precision");
  const [profile, setProfile] = useState<SensProfile | null>(null);
  const [bracket, setBracket] = useState<SensBracket | null>(null);
  const [rounds, setRounds] = useState<Round[]>([]);
  const [results, setResults] = useState<Pair>({});
  const [active, setActive] = useState<{ side: Side; settings: Settings } | null>(null);
  const [applied, setApplied] = useState(false);
  const candidates = bracket ? bracketCandidates(bracket) : null;
  const complete = rounds.length === PSA_ROUNDS;
  const scenario = getScenario(drill);
  const valid = Number.isFinite(Number(base)) && Number(base) > 0 && saved.profile.game !== "custom" && saved.profile.dpi > 0;

  const onComplete = useCallback((r: SessionResult) => {
    if (!active) return;
    setResults((old) => ({ ...old, [active.side]: r }));
    setActive(null);
  }, [active]);

  function start() {
    if (!valid) return;
    setProfile({ ...saved.profile, sens: Number(base) });
    setBracket(startBracket(Number(base)));
    setRounds([]); setResults({}); setApplied(false);
  }

  function launch(side: Side) {
    if (!candidates || !profile || complete) return;
    setActive({ side, settings: { ...saved, profile: { ...profile, sens: candidates[side] }, hFov: profile.game === "custom" ? saved.hFov : GAMES[profile.game].hFov } });
  }

  function choose(choice: PsaChoice) {
    if (!bracket || !results.lower || !results.higher || complete) return;
    setRounds([...rounds, { bracket, choice, results }]);
    setBracket(narrowBracket(bracket, choice));
    setResults({});
  }

  function undo() {
    const previous = rounds.at(-1);
    if (!previous) return;
    setBracket(previous.bracket); setResults(previous.results);
    setRounds(rounds.slice(0, -1)); setApplied(false);
  }

  const finalProfile = profile && candidates ? { ...profile, sens: candidates.midpoint } : null;

  return (
    <section aria-labelledby="psa-title" className="border-b border-border px-6 py-6 md:px-10">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="label-caps">Personal calibration</div>
          <h2 id="psa-title" className="text-xl font-bold uppercase">PSA Sensitivity Finder</h2>
          <p className="mt-1 text-sm text-muted-foreground">Preference-based estimate, not a guaranteed optimal sensitivity. Your saved profile stays unchanged until Apply.</p>
        </div>
        {bracket && <div className="flex gap-2">
          <Button onClick={undo} disabled={!rounds.length || applied} aria-label="Undo last comparison" title="Undo last comparison"><Undo2 size={16} /></Button>
          <Button onClick={() => { setBracket(null); setRounds([]); setResults({}); setApplied(false); }} aria-label="Reset sensitivity finder" title="Reset sensitivity finder"><RotateCcw size={16} /></Button>
        </div>}
      </div>

      {!bracket && <div className="grid max-w-3xl items-end gap-4 sm:grid-cols-3">
        <Field label="Starting sensitivity"><input className="field" type="number" min="0.000001" step="0.001" value={base} onChange={(e) => setBase(e.target.value)} /></Field>
        <Field label="Comparison drill"><select className="field" value={drill} onChange={(e) => setDrill(e.target.value)}><option value="precision">Microshot Precision</option><option value="tracking">Smooth Tracking</option></select></Field>
        <Button variant="primary" disabled={!valid} onClick={start}><Play size={16} />Begin comparison</Button>
        <p className="text-xs text-muted-foreground sm:col-span-3">{saved.profile.game === "custom" ? "Select a named game profile to compare in-game sensitivity." : `${GAMES[saved.profile.game].name} · ${saved.profile.dpi} DPI · 6 rounds · 30 seconds per test`}</p>
      </div>}

      {bracket && candidates && profile && !complete && <>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <span className="label-caps">Round {rounds.length + 1} / {PSA_ROUNDS} · {scenario?.name}</span>
          <span className="metric text-xs text-muted-foreground">{profile.dpi} DPI · saved sens {saved.profile.sens}</span>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {(["lower", "higher"] as const).map((side) => {
            const p = { ...profile, sens: candidates[side] };
            const r = results[side];
            return <div key={side} className="border border-border bg-surface p-4">
              <div className="flex items-center justify-between"><span className="label-caps">{side} sensitivity</span>{r && <Check size={16} className="text-success" aria-label="Test complete" />}</div>
              <div className="metric my-2 text-3xl">{p.sens.toFixed(6)}</div>
              <div className="metric mb-4 text-xs text-muted-foreground">{edpi(p)?.toFixed(1)} eDPI · {cm360(p).toFixed(2)} cm/360</div>
              <Button onClick={() => launch(side)}><Play size={16} />{r ? "Retest" : "Test"} {side} · 30s</Button>
              <div className="mt-4 min-h-16 text-sm" aria-live="polite">{r ? <>
                <div>{r.trackingAcc === null ? `${r.hits}/${r.shots} hits · ${Math.round(r.accuracy * 100)}% accuracy` : `${Math.round(r.trackingAcc * 100)}% on target · ${r.trackLosses} tracking losses`}</div>
                <div className="text-xs text-muted-foreground">{r.medianAcq === null ? "" : `${Math.round(r.medianAcq)} ms acquisition · `}{r.overshoots} overshoots · {r.undershoots} undershoots</div>
              </> : <span className="text-muted-foreground">Not tested</span>}</div>
            </div>;
          })}
        </div>
        <div className="mt-5">
          <div className="label-caps mb-2">Which felt more controlled?</div>
          <div className="flex flex-wrap gap-2">
            <Button disabled={!results.lower || !results.higher} onClick={() => choose("lower")}><ArrowDown size={16} />Lower felt better</Button>
            <Button disabled={!results.lower || !results.higher} onClick={() => choose("higher")}><ArrowUp size={16} />Higher felt better</Button>
            <Button disabled={!results.lower || !results.higher} onClick={() => choose("equal")}>About equal</Button>
          </div>
        </div>
      </>}

      {complete && finalProfile && <div aria-live="polite">
        <div className="label-caps">Your preferred bracket midpoint</div>
        <div className="metric my-2 text-4xl text-primary">{finalProfile.sens.toFixed(6)}</div>
        <p className="metric text-sm">{edpi(finalProfile)?.toFixed(1)} eDPI · {cm360(finalProfile).toFixed(2)} cm/360</p>
        <p className="my-4 max-w-2xl text-sm text-muted-foreground">Confirm this estimate over several matches; fatigue and practice affect comparisons. Applying changes only your trainer, not your game or mouse DPI.</p>
        <Button variant="primary" disabled={applied} onClick={() => {
          setSaved({ ...saved, profile: finalProfile, hFov: finalProfile.game === "custom" ? saved.hFov : GAMES[finalProfile.game].hFov });
          setApplied(true);
        }}><Check size={16} />{applied ? "Applied to profile" : "Apply to profile"}</Button>
      </div>}

      {rounds.length > 0 && <div className="mt-6 overflow-x-auto">
        <table className="w-full text-left text-xs"><caption className="label-caps mb-2 text-left">Bracket history</caption><thead className="text-muted-foreground"><tr><th className="py-2">Round</th><th>Lower</th><th>Higher</th><th>Preference</th></tr></thead><tbody>
          {rounds.map((r, i) => { const c = bracketCandidates(r.bracket); return <tr key={i} className="border-t border-border"><td className="py-2">{i + 1}</td><td className="metric">{c.lower.toFixed(6)}</td><td className="metric">{c.higher.toFixed(6)}</td><td className="capitalize">{r.choice}</td></tr>; })}
        </tbody></table>
      </div>}
      {active && scenario && <GameView scenario={scenario} settings={active.settings} difficulty="medium" duration={PSA_TEST_SECONDS} benchmark onExit={() => setActive(null)} onComplete={onComplete} />}
    </section>
  );
}