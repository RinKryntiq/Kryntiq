import { useCallback, useSyncExternalStore } from "react";
import type { SensProfile } from "./sens";
import type { FeedbackSettings } from "@/game/feedback";
import type { CrosshairSettings } from "./crosshair";
import type { TapWeapon } from "@/game/combat";
import { DETAIL_SESSIONS, type PathPoint, type ShotPoint } from "@/game/analytics";

export type Difficulty = "easy" | "medium" | "hard" | "custom";

export interface Settings {
  profile: SensProfile;
  hFov: number;
  fovAspect: number; // aspect ratio the hFOV is defined at (Hor+ scaling)
  crosshair: CrosshairSettings;
  targetColor: string;
  bgColor: string;
  difficulty: Difficulty;
  custom: { size: number; speed: number; interval: number };
  showFps: boolean;
  headGuides: boolean;
  movement: { maxSpeed: number; accel: number; friction: number; accurateFraction: number; moveSpread: number };
  feedback: FeedbackSettings;
  /** First-person weapon: shown over the game, skin picked in Settings → Display. */
  viewmodel: { enabled: boolean; skin: string; hand: "right" | "left" };
  combat: { weapon: TapWeapon; resetMs: number; tapGuide: boolean; movementGuide: boolean };
}

export const DEFAULT_SETTINGS: Settings = {
  profile: { game: "valorant", sens: 0.15, dpi: 1600, customCm360: 34.4 },
  hFov: 103,
  fovAspect: 16 / 9,
  crosshair: { color: "#38f2a1", size: 5, gap: 3, thickness: 2, dot: false, outline: true },
  targetColor: "#ff4655",
  bgColor: "#1b2129",
  difficulty: "medium",
  custom: { size: 1, speed: 1, interval: 1 },
  showFps: true,
  headGuides: true,
  movement: { maxSpeed: 5.4, accel: 45, friction: 30, accurateFraction: 0.25, moveSpread: 4 },
  feedback: { sound: true, volume: 0.5, profile: "ping", missSound: false, streakPitch: true, hitmarkers: true, particles: true, shotSound: "skin", killSound: "off" },
  viewmodel: { enabled: true, skin: "graphite", hand: "right" },
  combat: { weapon: "vandal", resetMs: 400, tapGuide: true, movementGuide: true },
};

export interface SessionResult {
  id: string;
  drillId: string;
  date: number;
  difficulty: Difficulty;
  benchmark: boolean;
  duration: number;
  score: number;
  shots: number;
  hits: number;
  accuracy: number; // 0-1
  medianAcq: number | null; // ms
  avgAcq: number | null;
  medianReaction: number | null; // ms
  overshoots: number;
  undershoots: number;
  corrections: number;
  trackingAcc: number | null; // 0-1
  trackLosses: number;
  medianSwitch: number | null;
  medianReacq: number | null;
  placementErr: number | null; // degrees, median
  placementV: number | null;
  adjustment: number | null; // degrees, median
  headshotRate: number | null;
  earlyClicks: number;
  expired: number;
  wrongTarget: number;
  vAcc: number | null;
  hAcc: number | null;
  stillAcc: number | null;
  movingShots: number;
  rushedShots: number;
  exposed: number;
  skipped: number;
  travelCm: number;
  avgFps: number;
  droppedFrames: number;
  cm360: number;
  review: string[];
  medianStopMs?: number | null;
  medianReleaseShotMs?: number | null;
  tapResetMs?: number;
  tapWeapon?: TapWeapon;
  shotMap?: ShotPoint[];
  flickPaths?: PathPoint[][];
  // Burst & Reset: per-bullet hit rates (bullet 1, 2, 3+), falloff = bullet 1 minus the later average
  burstHit1?: number | null;
  burstHit2?: number | null;
  burstHit3?: number | null;
  burstFalloff?: number | null;
  burstSprays?: number;
  burstFullHits?: number;
  // Counter-Strafe Duel
  stopShotRate?: number | null;
  stopToShotMs?: number | null;
  stopHits?: number;
  strafeMovingHits?: number;
  // Peek Duel
  quickPeekHits?: number;
  commitPeekHits?: number;
  hiddenShots?: number;
  // Hold drift while holding an angle (tactical drills)
  holdCount?: number;
  holdJitter?: number | null; // deg/s of crosshair movement while holding
  holdErr?: number | null; // deg from the ideal head spot
  holdBiasV?: number | null; // deg, positive = held low
  // Movement feel calibration
  calibTrials?: number;
  calibFraction?: number | null;
  calibStopMs?: number | null;
  routineRunId?: string;
  routineId?: string;
  routineName?: string;
  routineIndex?: number;
  routineTotal?: number;
}

// ---- tiny localStorage-backed store (hydration safe via server snapshot) ----
const cache = new Map<string, unknown>();
const listeners = new Set<() => void>();

function read<T>(key: string, def: T): T {
  if (cache.has(key)) return cache.get(key) as T;
  let v: T = def;
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      v = def && typeof def === "object" && !Array.isArray(def) ? deepMerge(def, parsed) : parsed;
    }
  } catch {
    /* ignore */
  }
  cache.set(key, v);
  return v;
}

function deepMerge<T>(base: T, over: unknown): T {
  if (!over || typeof over !== "object") return base;
  const out: Record<string, unknown> = { ...(base as Record<string, unknown>) };
  for (const [k, v] of Object.entries(over as Record<string, unknown>)) {
    const b = out[k];
    out[k] = b && typeof b === "object" && !Array.isArray(b) && v && typeof v === "object" ? deepMerge(b, v) : v;
  }
  return out as T;
}

function write<T>(key: string, v: T) {
  cache.set(key, v);
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch (error) {
    // A failed write must not masquerade as a saved session after refresh.
    console.error("Could not save local data", key, error);
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("kryntiq:storage-error", { detail: { key } }));
    }
  }
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  const onStorage = (e: StorageEvent) => {
    if (e.key) cache.delete(e.key);
    l();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(l);
    window.removeEventListener("storage", onStorage);
  };
}

const SETTINGS_KEY = "aimlab.settings.v1";
const HISTORY_KEY = "aimlab.history.v1";
const EMPTY: SessionResult[] = [];

export function useSettings(): [Settings, (s: Settings) => void] {
  const s = useSyncExternalStore(subscribe, () => read(SETTINGS_KEY, DEFAULT_SETTINGS), () => DEFAULT_SETTINGS);
  const set = useCallback((v: Settings) => write(SETTINGS_KEY, v), []);
  return [s, set];
}

export function useHistory(): SessionResult[] {
  return useSyncExternalStore(subscribe, () => read(HISTORY_KEY, EMPTY), () => EMPTY);
}

const EMPTY_CHECKS: Record<string, boolean> = {};
export function usePlanChecks(): [Record<string, boolean>, (key: string, checked: boolean) => void] {
  const checks = useSyncExternalStore(subscribe, () => read("aimlab.plan-checks.v1", EMPTY_CHECKS), () => EMPTY_CHECKS);
  const set = useCallback((key: string, checked: boolean) => {
    const current = read("aimlab.plan-checks.v1", EMPTY_CHECKS);
    write("aimlab.plan-checks.v1", { ...current, [key]: checked });
  }, []);
  return [checks, set];
}

export function saveSession(r: SessionResult) {
  const h = read(HISTORY_KEY, EMPTY);
  const all = [...h, r].slice(-2000);
  const cut = all.length - DETAIL_SESSIONS;
  write(HISTORY_KEY, all.map((s, i) => {
    if (i >= cut || (!s.shotMap && !s.flickPaths)) return s;
    const { shotMap: _a, flickPaths: _b, ...rest } = s;
    return rest;
  }));
}

export function clearHistory() {
  write(HISTORY_KEY, EMPTY);
}

export function getSettingsSnapshot(): Settings {
  return read(SETTINGS_KEY, DEFAULT_SETTINGS);
}

export const DIFFICULTY: Record<Exclude<Difficulty, "custom">, { size: number; speed: number; interval: number }> = {
  easy: { size: 1.35, speed: 0.75, interval: 1.3 },
  medium: { size: 1, speed: 1, interval: 1 },
  hard: { size: 0.72, speed: 1.3, interval: 0.8 },
};

export function diffParams(s: Settings, d: Difficulty) {
  return d === "custom" ? s.custom : DIFFICULTY[d];
}

export function median(a: number[]): number | null {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}
export function mean(a: number[]): number | null {
  return a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
}
