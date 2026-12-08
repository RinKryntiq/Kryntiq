import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { Link } from "@tanstack/react-router";
import { Engine, type Phase } from "@/game/engine";
import type { Scenario } from "@/game/scenarios";
import type { Viewmodel } from "@/game/viewmodel/viewmodel";
import { weaponShape } from "@/game/viewmodel/skins";
import {
  diffParams,
  saveSession,
  useHistory,
  type Difficulty,
  type SessionResult,
  type Settings,
} from "@/lib/store";
import { ResultsView } from "./ResultsView";
import { Button } from "./ui-bits";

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
  startRef?: RefObject<(() => void) | null>;
}

export function GameView({
  scenario,
  settings,
  difficulty,
  duration,
  benchmark,
  onExit,
  onComplete,
  onSessionSaved,
  sessionMeta,
  contextLabel,
  resultActions,
  startRef,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<Engine | null>(null);
  const vmCanvasRef = useRef<HTMLCanvasElement>(null);
  const vmRef = useRef<Viewmodel | null>(null);
  const hudRef = useRef<HTMLDivElement>(null);
  const fpsRef = useRef<HTMLDivElement>(null);
  const [phase, setPhase] = useState<Phase>("ready");
  const [result, setResult] = useState<SessionResult | null>(null);
  const [runKey, setRunKey] = useState(0);
  const history = useHistory();

  useLayoutEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const seed = benchmark ? 1337 : Math.floor(Math.random() * 1e9);
    const e = new Engine(c, {
      settings,
      scenario,
      difficulty,
      duration,
      seed,
      benchmark,
      diff: benchmark ? { size: 1, speed: 1, interval: 1 } : diffParams(settings, difficulty),
      onPhase: setPhase,
      onShot: () => vmRef.current?.fire(),
      onHud: (h) => {
        if (hudRef.current) {
          const m = Math.floor(h.time / 60),
            s = Math.floor(h.time % 60);
          hudRef.current.textContent = `${m}:${String(s).padStart(2, "0")}   ${scenario.tracking && !scenario.switching ? h.extra : `${h.hits}/${h.shots}  ${Math.round(h.acc * 100)}%`}`;
        }
        if (fpsRef.current) fpsRef.current.textContent = `${Math.round(h.fps)} FPS`;
      },
      onEnd: (r) => {
        const finished = sessionMeta ? { ...r, ...sessionMeta } : r;
        if (onComplete) onComplete(finished);
        else {
          saveSession(finished);
          setResult(finished);
          onSessionSaved?.(finished);
        }
      },
    });
    engineRef.current = e;
    if (startRef)
      startRef.current = () => {
        void e.lock();
      };
    return () => {
      e.destroy();
      engineRef.current = null;
      if (startRef) startRef.current = null;
    };
  }, [
    runKey,
    scenario,
    settings,
    difficulty,
    duration,
    benchmark,
    onComplete,
    onSessionSaved,
    sessionMeta,
    startRef,
  ]);

  // First-person weapon: loaded on demand so three.js stays out of the main bundle.
  const vmEnabled = settings.viewmodel.enabled,
    vmSkin = settings.viewmodel.skin,
    vmHand = settings.viewmodel.hand,
    vmWeapon = settings.combat.weapon,
    maxSpeed = settings.movement.maxSpeed;
  useEffect(() => {
    if (!vmEnabled) return;
    let cancelled = false;
    void import("@/game/viewmodel/viewmodel").then(({ Viewmodel }) => {
      const c = vmCanvasRef.current;
      if (cancelled || !c) return;
      vmRef.current = Viewmodel.create(c, {
        skin: vmSkin,
        weapon: weaponShape(vmWeapon),
        hand: vmHand,
        getState: () => {
          const e = engineRef.current;
          return e
            ? {
                yaw: e.cam.yaw,
                pitch: e.cam.pitch,
                speed: e.speedNow / maxSpeed,
                visible: e.phase !== "ended",
              }
            : { yaw: 0, pitch: 0, speed: 0, visible: false };
        },
      });
    });
    return () => {
      cancelled = true;
      vmRef.current?.destroy();
      vmRef.current = null;
    };
  }, [vmEnabled, vmSkin, vmHand, vmWeapon, maxSpeed, runKey]);

  useEffect(() => {
    const onInspect = (event: KeyboardEvent) => {
      if (
        event.code === "KeyF" &&
        !event.repeat &&
        document.pointerLockElement === canvasRef.current
      )
        vmRef.current?.inspect();
    };
    document.addEventListener("keydown", onInspect);
    return () => document.removeEventListener("keydown", onInspect);
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.code !== "Space" || event.repeat || (phase !== "ready" && phase !== "paused"))
        return;
      if (
        event.target instanceof HTMLElement &&
        event.target.closest("button,input,textarea,select")
      )
        return;
      event.preventDefault();
      void engineRef.current?.lock();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [phase]);

  const start = () => engineRef.current?.lock();
  const restart = () => {
    setResult(null);
    setPhase("ready");
    setRunKey((k) => k + 1);
  };
  const fullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else wrapRef.current?.requestFullscreen?.().catch(() => {});
  };

  return (
    <div ref={wrapRef} className="fixed inset-0 z-50 bg-background">
      <canvas
        ref={canvasRef}
        className="block h-full w-full cursor-crosshair"
        onClick={phase === "ready" || phase === "paused" ? start : undefined}
      />
      {vmEnabled && (
        <canvas
          ref={vmCanvasRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full"
        />
      )}
      {phase !== "ended" && (
        <div className="pointer-events-none absolute left-1/2 top-3 -translate-x-1/2 text-center">
          <div ref={hudRef} className="metric whitespace-pre text-sm text-foreground/80" />
        </div>
      )}
      {settings.showFps && phase !== "ended" && (
        <div
          ref={fpsRef}
          className="metric pointer-events-none absolute right-3 top-3 text-xs text-muted-foreground"
        />
      )}

      {(phase === "ready" || phase === "paused") && (
        <div className="game-overlay absolute inset-0 grid place-items-center p-6">
          <div className="w-full max-w-md p-6 text-center">
            {contextLabel && <div className="label-caps mb-2 text-primary">{contextLabel}</div>}
            <div className="label-caps">
              {scenario.category} · {benchmark ? "Benchmark" : difficulty}
            </div>
            <h2 className="mt-1 text-2xl font-bold uppercase">
              {phase === "paused" ? "Paused" : scenario.name}
            </h2>
            <p className="mt-2 text-sm text-muted-foreground">{scenario.description}</p>
            <ul className="mt-3 space-y-1 text-left text-xs text-muted-foreground">
              {scenario.tips.map((t) => (
                <li key={t}>• {t}</li>
              ))}
            </ul>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <Button variant="primary" onClick={start} autoFocus>
                {phase === "paused" ? "Resume" : "Click to start"}
              </Button>
              {phase === "paused" && <Button onClick={restart}>Restart</Button>}
              <Button onClick={fullscreen}>Fullscreen</Button>
              <Button onClick={onExit}>Quit</Button>
            </div>
            <p className="mt-4 text-xs text-muted-foreground">
              Locks your mouse to the game. Press Esc to pause and release it · R restarts · F
              inspects your weapon{scenario.movement ? " · WASD moves" : ""}.
            </p>
          </div>
        </div>
      )}

      {phase === "ended" && result && (
        <div className="game-overlay absolute inset-0 overflow-y-auto p-6">
          <div className="mx-auto max-w-3xl">
            {contextLabel && <div className="label-caps mb-2 text-primary">{contextLabel}</div>}
            <div className="label-caps">
              Session complete · {benchmark ? "Benchmark" : difficulty}
            </div>
            <h2 className="mb-4 text-3xl font-bold uppercase">{scenario.name}</h2>
            <ResultsView r={result} sc={scenario} history={history} />
            <div className="mt-6 flex flex-wrap gap-2">
              {resultActions ? (
                resultActions(restart)
              ) : (
                <>
                  <Button variant="primary" onClick={restart}>
                    Play again
                  </Button>
                  <Link to="/stats" className="btn btn-ghost">
                    Statistics
                  </Link>
                  <Button onClick={onExit}>Back</Button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
