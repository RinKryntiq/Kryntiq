export type TapWeapon = "vandal" | "phantom";
// Deliberate training presets, not measured or official game-engine reset times.
export const TAP_PRESETS: Record<TapWeapon, number> = { vandal: 400, phantom: 350 };
export function tapRemainingMs(now: number, lastShot: number, resetMs: number) {
  return Math.max(0, resetMs - (now - lastShot) * 1000);
}
export function movementAccurate(speed: number, maxSpeed: number, fraction: number) {
  return maxSpeed > 0 && speed / maxSpeed < fraction;
}
export class StopTiming {
  releaseAt: number | null = null;
  accurateAt: number | null = null;
  lastStopMs: number | null = null;
  lastShotMs: number | null = null;
  stops: number[] = [];
  shots: number[] = [];
  release(now: number) { this.releaseAt = now; this.accurateAt = null; }
  update(now: number, accurate: boolean) {
    if (this.releaseAt === null || this.accurateAt !== null || !accurate) return;
    this.accurateAt = now;
    this.lastStopMs = Math.max(0, (now - this.releaseAt) * 1000);
    this.stops.push(this.lastStopMs);
  }
  shot(now: number, accurate: boolean) {
    if (this.releaseAt === null) return;
    this.lastShotMs = accurate ? Math.max(0, (now - this.releaseAt) * 1000) : null;
    if (this.lastShotMs !== null) this.shots.push(this.lastShotMs);
    this.clear();
  }
  clear() { this.releaseAt = null; this.accurateAt = null; }
}