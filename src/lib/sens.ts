// Sensitivity math. Yaw values are the publicly documented degrees-per-count
// multipliers used by each engine (count = one raw mouse report unit).
export type GameId = "valorant" | "cs2" | "overwatch2" | "custom";

export interface GameDef {
  name: string;
  yaw: number; // degrees per count at sensitivity 1
  hFov: number; // default horizontal FOV at 16:9
  fovNote: string;
}

export const GAMES: Record<Exclude<GameId, "custom">, GameDef> = {
  valorant: { name: "Valorant", yaw: 0.07, hFov: 103, fovNote: "Fixed 103° horizontal FOV at 16:9 (not adjustable in-game)." },
  cs2: { name: "CS2", yaw: 0.022, hFov: 106.26, fovNote: "CS2 uses 90° at 4:3, which equals 106.26° horizontal at 16:9." },
  overwatch2: { name: "Overwatch 2", yaw: 0.0066, hFov: 103, fovNote: "Adjustable 80–103°; 103° is the common competitive choice." },
};

export interface SensProfile {
  game: GameId;
  sens: number;
  dpi: number;
  customCm360: number; // used only for custom profile
}

export function degPerCount(p: SensProfile): number {
  if (p.game === "custom") {
    const inches = p.customCm360 / 2.54;
    return 360 / (inches * p.dpi);
  }
  return GAMES[p.game].yaw * p.sens;
}

export function cm360(p: SensProfile): number {
  return (360 / degPerCount(p) / p.dpi) * 2.54;
}

export function edpi(p: SensProfile): number | null {
  return p.game === "custom" ? null : p.sens * p.dpi;
}

/** Convert a sensitivity so that cm/360 stays identical between games. */
export function convertSens(
  from: Exclude<GameId, "custom">,
  fromSens: number,
  fromDpi: number,
  to: Exclude<GameId, "custom">,
  toDpi: number,
): number {
  return (fromSens * GAMES[from].yaw * fromDpi) / (GAMES[to].yaw * toDpi);
}

export function profileLabel(p: SensProfile) {
  return p.game === "custom" ? "Custom" : GAMES[p.game].name;
}
