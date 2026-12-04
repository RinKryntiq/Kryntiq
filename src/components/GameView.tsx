import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Engine, type Phase } from "@/game/engine";
import type { Scenario } from "@/game/scenarios";
import { diffParams, saveSession, useHistory, type Difficulty, type SessionResult, type Settings } from "@/lib/store";
import { ResultsView } from "./ResultsView";

interface Props {
  scenario: Scenario;
  settings: Settings;
  difficulty: Difficulty;
  duration: number;
  benchmark: boolean;
  onExit: () => void;
  onComplete?: (result: SessionResult) => void;
  onSessionSaved?: (result: SessionResult) => void;
  sessionMeta?: Partial<SessionResult>;
  contextLabel?: string;
  resultActions?: (restart: () => void) => ReactNode;
}

export function GameView({ scenario, settings, difficulty, duration, benchmark, onExit, onComplete, onSessionSaved, sessionMeta, contextLabel, resultActions }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<Engine | null>(null);
  const hudRef = useRef<HTMLDivElement>(null);
  const fpsRef = useRef<HTMLDivElement>(null);
  const [phase, setPhase] = useState<Phase>("ready");
  const [result, setResult] = useState<SessionResult | null>(null);
  const [runKey, setRunKey] = useState(0);
  const history = useHistory();

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const seed = benchmark ? 1337 : Math.floor(Math.random() * 1e9);
    const e = new Engine(c, {
      settings, scenario, difficulty, duration, seed, benchmark,
      diff: benchmark ? { size: 1, speed: 1, interval: 1 } : diffParams(settings, difficulty),
      onPhase: setPhase,
      onHud: (h) => {
        if (hudRef.current) {
          const m = Math.floor(h.time / 60), s = Math.floor(h.time % 60);
          hudRef.current.textContent = `${m}:${String(s).padStart(2, "0")}   ${scenario.tracking && !scenario.switching ? h.extra : `${h.hits}/${h.shots}  ${Math.round(h.acc * 100)}%`}`;
        }
        if (fpsRef.current) fpsRef.current.textContent = `${Math.round(h.fps)} FPS`;
      },
      onEnd: (r) => {
        const finished = sessionMeta ? { ...r, ...sessionMeta } : r;
        if (onComplete) onComplete(finished);
        else { saveSession(finished); setResult(finished); onSessionSaved?.(finished); }
      },
    });
    engineRef.current = e;
    return () => { e.destroy(); engineRef.current = null; };
  }, [runKey, scenario, settings, difficulty, duration, benchmark, onComplete, onSessionSaved, sessionMeta]);

  const start = () => engineRef.current?.lock();
  const restart = () => { setResult(null); setRunKey((k) => k + 1); };
  const fullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else wrapRef.current?.requestFullscreen?.().catch(() => {});
  };

  return (
    <div ref={wrapRef} className="fixed inset-0 z-50 bg-background">
      <canvas ref={canvasRef} className="block h-full w-full cursor-crosshair" onClick={phase === "ready" || phase === "paused" ? start : undefined} />
      {phase !== "ended" && (
        <div className="pointer-events-none absolute left-1/2 top-3 -translate-x-1/2 text-center">
          <div ref={hudRef} className="metric whitespace-pre text-sm text-foreground/80" />
        </div>
      )}
      {settings.showFps && phase !== "ended" && <div ref={fpsRef} className="metric pointer-events-none absolute right-3 top-3 text-xs text-muted-foreground" />}

      {(phase === "ready" || phase === "paused") && (
        <div className="game-overlay absolute inset-0 grid place-items-center p-6">
          <div className="panel w-full max-w-md p-6 text-center">
            {contextLabel && <div className="label-caps mb-2 text-primary">{contextLabel}</div>}
            <div className="label-caps">{scenario.category} · {benchmark ? "Benchmark" : difficulty}</div>
            <h2 className="mt-1 text-2xl font-bold uppercase">{phase === "paused" ? "Paused" : scenario.name}</h2>
            <p className="mt-2 text-sm text-muted-foreground">{scenario.description}</p>
            <ul className="mt-3 space-y-1 text-left text-xs text-muted-foreground">
              {scenario.tips.map((t) => <li key={t}>• {t}</li>)}
            </ul>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <button className="btn btn-primary" onClick={start} autoFocus>{phase === "paused" ? "Resume" : "Click to start"}</button>
              {phase === "paused" && <button className="btn btn-ghost" onClick={restart}>Restart</button>}
              <button className="btn btn-ghost" onClick={fullscreen}>Fullscreen</button>
              <button className="btn btn-ghost" onClick={onExit}>Quit</button>
            </div>
            <p className="mt-4 text-xs text-muted-foreground">Locks your mouse to the game. Press Esc to pause and release it · R restarts{scenario.movement ? " · WASD moves" : ""}.</p>
          </div>
        </div>
      )}

      {phase === "ended" && result && (
        <div className="game-overlay absolute inset-0 overflow-y-auto p-6">
          <div className="mx-auto max-w-3xl">
            {contextLabel && <div className="label-caps mb-2 text-primary">{contextLabel}</div>}
            <div className="label-caps">Session complete · {benchmark ? "Benchmark" : difficulty}</div>
            <h2 className="mb-4 text-3xl font-bold uppercase">{scenario.name}</h2>
            <ResultsView r={result} sc={scenario} history={history} />
            <div className="mt-6 flex flex-wrap gap-2">
              {resultActions ? resultActions(restart) : <>
                <button className="btn btn-primary" onClick={restart}>Play again</button>
                <Link to="/stats" className="btn btn-ghost">Statistics</Link>
                <button className="btn btn-ghost" onClick={onExit}>Back</button>
              </>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
