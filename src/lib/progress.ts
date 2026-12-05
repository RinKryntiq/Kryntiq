import { median, type SessionResult } from "./store";

export const DESKTOP_MIN_WIDTH = 1280;
export function desktopSupported(width: number) { return width >= DESKTOP_MIN_WIDTH; }

export function progressSummary(rows: SessionResult[]) {
  const shots = rows.reduce((n, r) => n + r.shots, 0);
  const hits = rows.reduce((n, r) => n + r.hits, 0);
  return {
    sessions: rows.length,
    accuracy: shots ? hits / shots : null,
    reaction: median(rows.flatMap((r) => r.medianReaction === null ? [] : [r.medianReaction])),
    acquisition: median(rows.flatMap((r) => r.medianAcq === null ? [] : [r.medianAcq])),
    overshoots: rows.reduce((n, r) => n + r.overshoots, 0),
  };
}

export function drillRecord(history: SessionResult[], drillId: string) {
  const rows = history.filter((r) => r.drillId === drillId);
  return { best: rows.length ? Math.max(...rows.map((r) => r.score)) : null, last: rows.at(-1) };
}

export function accuracyTrend(rows: SessionResult[]) {
  const measured = rows.filter((r) => r.shots > 0);
  if (measured.length < 4) return null;
  const size = Math.min(5, Math.floor(measured.length / 2));
  const previous = progressSummary(measured.slice(-size * 2, -size)).accuracy;
  const current = progressSummary(measured.slice(-size)).accuracy;
  return previous === null || current === null ? null : (current - previous) * 100;
}

export function weekStart(date: Date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - (d.getDay() + 6) % 7);
  return d;
}