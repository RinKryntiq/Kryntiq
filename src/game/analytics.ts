// Post-session shot analytics. Coordinates are crosshair position relative to the
// nearest target's centre, in target radii (+x right, +y up), so maps compare across sizes.
export type ShotPoint = [x: number, y: number, hit: 0 | 1];
export type PathPoint = [x: number, y: number];

export const MAX_SHOTS = 150;
export const MAX_PATHS = 12;
export const PATH_POINTS = 24;
export const NEAR_RADII = 6;
/** Only the newest sessions keep detailed maps, to stay inside browser storage limits. */
export const DETAIL_SESSIONS = 50;

const r2 = (v: number) => Math.round(v * 100) / 100;

export function downsample(path: PathPoint[], n = PATH_POINTS): PathPoint[] {
  if (path.length <= n) return path.map(([x, y]) => [r2(x), r2(y)]);
  const out: PathPoint[] = [];
  for (let i = 0; i < n; i++) {
    const p = path[Math.round((i * (path.length - 1)) / (n - 1))]!;
    out.push([r2(p[0]), r2(p[1])]);
  }
  return out;
}

export function shotPoint(x: number, y: number, hit: boolean): ShotPoint | null {
  if (!Number.isFinite(x) || !Number.isFinite(y) || Math.hypot(x, y) > NEAR_RADII) return null;
  return [r2(x), r2(y), hit ? 1 : 0];
}

export interface Dispersion { n: number; meanX: number; meanY: number; spread: number; bias: string }

/** Average landing offset of all mapped shots; bias text only when it exceeds 0.15 radii. */
export function dispersion(shots: ShotPoint[]): Dispersion | null {
  if (!shots.length) return null;
  const n = shots.length;
  const meanX = shots.reduce((a, s) => a + s[0], 0) / n;
  const meanY = shots.reduce((a, s) => a + s[1], 0) / n;
  const spread = Math.sqrt(shots.reduce((a, s) => a + (s[0] - meanX) ** 2 + (s[1] - meanY) ** 2, 0) / n);
  const parts: string[] = [];
  if (Math.abs(meanY) >= 0.15) parts.push(meanY > 0 ? "high" : "low");
  if (Math.abs(meanX) >= 0.15) parts.push(meanX > 0 ? "right" : "left");
  return { n, meanX, meanY, spread, bias: parts.length ? `Shots land ${parts.join(" and ")} of centre` : "No consistent bias" };
}
