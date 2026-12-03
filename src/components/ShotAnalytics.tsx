import { useEffect, useRef } from "react";
import type { SessionResult } from "@/lib/store";
import { dispersion, type PathPoint, type ShotPoint } from "@/game/analytics";

const css = (name: string, fb: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fb;

function Plot({ label, draw }: { label: string; draw: (g: CanvasRenderingContext2D, size: number) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current; if (!c) return;
    const dpr = window.devicePixelRatio || 1, size = 260;
    c.width = size * dpr; c.height = size * dpr;
    const g = c.getContext("2d"); if (!g) return;
    g.scale(dpr, dpr); g.clearRect(0, 0, size, size); draw(g, size);
  }, [draw]);
  return <canvas ref={ref} aria-label={label} role="img" className="aspect-square w-full max-w-[260px] rounded-md border border-border bg-surface-2" />;
}

function targetRing(g: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
  g.strokeStyle = css("--color-border", "#333"); g.lineWidth = 1;
  g.beginPath(); g.moveTo(0, cy); g.lineTo(cx * 2, cy); g.moveTo(cx, 0); g.lineTo(cx, cy * 2); g.stroke();
  g.strokeStyle = css("--color-muted-foreground", "#888"); g.lineWidth = 1.5;
  g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.stroke();
}

function drawShots(shots: ShotPoint[]) {
  return (g: CanvasRenderingContext2D, size: number) => {
    const c = size / 2, unit = size / 2 / 3.2; // ±3.2 target radii
    targetRing(g, c, c, unit);
    const hit = css("--color-success", "#38f2a1"), miss = css("--color-primary", "#ff4655");
    for (const [x, y, h] of shots) {
      g.fillStyle = h ? hit : miss; g.globalAlpha = 0.55;
      g.beginPath(); g.arc(c + Math.max(-3.2, Math.min(3.2, x)) * unit, c - Math.max(-3.2, Math.min(3.2, y)) * unit, 3, 0, Math.PI * 2); g.fill();
    }
    g.globalAlpha = 1;
    const d = dispersion(shots);
    if (d) { g.strokeStyle = css("--color-foreground", "#fff"); g.lineWidth = 2; const mx = c + d.meanX * unit, my = c - d.meanY * unit; g.beginPath(); g.moveTo(mx - 6, my); g.lineTo(mx + 6, my); g.moveTo(mx, my - 6); g.lineTo(mx, my + 6); g.stroke(); }
  };
}

function drawPaths(paths: PathPoint[][]) {
  return (g: CanvasRenderingContext2D, size: number) => {
    let ext = 1.5;
    for (const p of paths) for (const [x, y] of p) ext = Math.max(ext, Math.abs(x), Math.abs(y));
    const c = size / 2, unit = (size / 2 - 10) / ext;
    targetRing(g, c, c, Math.max(unit, 2));
    const col = css("--color-chart-2", "#4ea8ff");
    paths.forEach((p) => {
      g.strokeStyle = col; g.globalAlpha = 0.6; g.lineWidth = 1.5; g.beginPath();
      p.forEach(([x, y], i) => { const px = c + x * unit, py = c - y * unit; if (i) g.lineTo(px, py); else g.moveTo(px, py); });
      g.stroke(); g.globalAlpha = 1;
      const s = p[0]; if (s) { g.fillStyle = col; g.beginPath(); g.arc(c + s[0] * unit, c - s[1] * unit, 2.5, 0, Math.PI * 2); g.fill(); }
    });
  };
}

export function ShotAnalytics({ r }: { r: SessionResult }) {
  const shots = r.shotMap ?? [], paths = r.flickPaths ?? [];
  if (!shots.length && !paths.length) return null;
  const d = dispersion(shots);
  return (
    <div className="mt-4 grid gap-4 md:grid-cols-2">
      {shots.length > 0 && (
        <div className="panel p-4">
          <div className="label-caps mb-2">Shot dispersion</div>
          <Plot label="Shot dispersion map" draw={drawShots(shots)} />
          <p className="mt-2 text-xs text-muted-foreground">Where your crosshair was on each shot, relative to the nearest target (circle = target edge). Green hit, red miss, cross = average.</p>
          {d && <p className="metric mt-1 text-sm">{d.bias} · spread {d.spread.toFixed(2)} radii · {d.n} shots</p>}
        </div>
      )}
      {paths.length > 0 && (
        <div className="panel p-4">
          <div className="label-caps mb-2">Flick paths</div>
          <Plot label="Flick path review" draw={drawPaths(paths)} />
          <p className="mt-2 text-xs text-muted-foreground">Crosshair route from each target's spawn (dot) to the kill, for up to {paths.length} static targets. Loops past the circle show overshoot and correction.</p>
        </div>
      )}
    </div>
  );
}
