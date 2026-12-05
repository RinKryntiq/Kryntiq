import { useCallback, useEffect, useMemo, useState, type RefObject } from "react";
import { Button } from "./ui-bits";
import { GameView } from "./GameView";
import { RoutinePerformanceCard } from "./RoutinePerformanceCard";
import { getScenario } from "@/game/scenarios";
import { useSettings, type SessionResult } from "@/lib/store";
import type { Routine } from "@/lib/routines";

const AUTO_ADVANCE_SECONDS = 5;

export function RoutineRunner({ routine, onExit, startRef }: { routine: Routine; onExit: () => void; startRef?: RefObject<(() => void) | null> }) {
  const [settings] = useSettings();
  const [index, setIndex] = useState(0);
  const [results, setResults] = useState<SessionResult[]>([]);
  const [runId, setRunId] = useState(() => crypto.randomUUID());
  const [finished, setFinished] = useState(false);
  const [autoAdvance, setAutoAdvance] = useState(true);
  const [countdown, setCountdown] = useState<number | null>(null);
  const step = routine.steps[index];
  const scenario = step ? getScenario(step.drillId) : undefined;
  const currentResult = results.find((result) => result.routineIndex === index);

  const sessionMeta = useMemo<Partial<SessionResult>>(() => ({
    routineRunId: runId,
    routineId: routine.id,
    routineName: routine.name,
    routineIndex: index,
    routineTotal: routine.steps.length,
  }), [index, routine.id, routine.name, routine.steps.length, runId]);

  const onSessionSaved = useCallback((saved: SessionResult) => {
    setResults((previous) => [...previous.filter((result) => result.routineIndex !== index), saved]);
  }, [index]);

  const advance = useCallback(() => {
    setCountdown(null);
    if (index + 1 >= routine.steps.length) setFinished(true);
    else {
      setIndex((value) => value + 1);
      setAutoAdvance(true);
    }
  }, [index, routine.steps.length]);

  useEffect(() => {
    if (!currentResult || !autoAdvance || finished) return;
    let remaining = AUTO_ADVANCE_SECONDS;
    setCountdown(remaining);
    const timer = window.setInterval(() => {
      remaining -= 1;
      setCountdown(remaining);
      if (remaining <= 0) {
        window.clearInterval(timer);
        advance();
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [advance, autoAdvance, currentResult, finished]);

  const restartRoutine = () => {
    setResults([]);
    setIndex(0);
    setRunId(crypto.randomUUID());
    setFinished(false);
    setAutoAdvance(true);
  };

  if (finished) {
    return (
      <div className="fixed inset-0 z-50 overflow-y-auto bg-background">
        <RoutinePerformanceCard routine={routine} results={results} onRestart={restartRoutine} onExit={onExit} />
      </div>
    );
  }

  if (!step || !scenario) return null;
  return (
    <GameView
      {...(startRef ? { startRef } : {})}
      key={`${runId}-${index}`}
      scenario={scenario}
      settings={settings}
      difficulty={step.difficulty}
      duration={step.duration}
      benchmark={false}
      onExit={onExit}
      onSessionSaved={onSessionSaved}
      sessionMeta={sessionMeta}
      contextLabel={`${routine.name} · Drill ${index + 1} of ${routine.steps.length}`}
      resultActions={() => <>
        <Button variant="primary" onClick={advance}>
          {index + 1 >= routine.steps.length ? "View aggregate scorecard" : "Next drill"}
          {autoAdvance && countdown !== null ? ` · ${countdown}s` : ""}
        </Button>
        <Button onClick={() => setAutoAdvance((value) => !value)}>
          {autoAdvance ? "Pause auto-advance" : "Resume auto-advance"}
        </Button>
        <Button onClick={onExit}>Save & exit routine</Button>
      </>}
    />
  );
}
