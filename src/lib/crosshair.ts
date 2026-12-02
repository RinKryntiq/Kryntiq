export interface CrosshairLayer { size: number; gap: number; thickness: number; opacity: number }
export interface CrosshairSettings {
  color: string; size: number; gap: number; thickness: number; dot: boolean; outline: boolean;
  opacity?: number; dotSize?: number; dotOpacity?: number; outlineSize?: number; outlineOpacity?: number;
  outer?: CrosshairLayer;
}

// Valorant primary static crosshair fields. ADS/sniper and dynamic errors are not simulated.
const COLORS = ["#ffffff", "#00ff00", "#7fff00", "#dfff00", "#ffff00", "#00ffff", "#ff00ff", "#ff0000"];
export function importValorantCrosshair(code: string): { crosshair: CrosshairSettings; warnings: string[] } {
  const tokens = code.trim().split(";");
  if (tokens[0] !== "0" || !tokens.includes("P") || code.length > 4096) throw new Error("Paste a valid Valorant crosshair code starting with 0;P (or containing ;P;).");
  const fields = new Map<string, string>();
  const start = tokens.indexOf("P") + 1;
  let end = start;
  for (; end < tokens.length; end += 2) {
    const key = tokens[end], value = tokens[end + 1];
    if (key === "A" || key === "S") break;
    if (!key || value === undefined || !/^(?:[a-z]|[01][a-z])$/.test(key)) throw new Error("This crosshair code has an incomplete or invalid primary field.");
    fields.set(key, value);
  }
  if (!fields.size) throw new Error("This code has no primary crosshair settings.");
  const num = (key: string, fallback: number, min: number, max: number) => {
    const raw = fields.get(key);
    const value = raw === undefined ? fallback : Number(raw);
    if (raw?.trim() === "" || !Number.isFinite(value) || value < min || value > max) throw new Error(`Invalid crosshair value for ${key}.`);
    return value;
  };
  const flag = (key: string, fallback: boolean) => {
    const value = num(key, Number(fallback), 0, 1);
    if (!Number.isInteger(value)) throw new Error(`Invalid crosshair toggle for ${key}.`);
    return value === 1;
  };
  const colorIndex = num("c", 0, 0, 8);
  if (!Number.isInteger(colorIndex)) throw new Error("Invalid crosshair color.");
  const custom = fields.get("u");
  if (custom !== undefined && !/^[\da-f]{8}$/i.test(custom)) throw new Error("Custom color must contain eight hexadecimal digits.");
  if (colorIndex === 8 && !custom) throw new Error("The custom color is missing from this code.");
  const crosshair: CrosshairSettings = {
    color: colorIndex === 8 && custom ? `#${custom.slice(0, 6)}` : COLORS[colorIndex] ?? COLORS[0] ?? "#ffffff",
    size: flag("0b", true) ? num("0l", 6, 0, 20) : 0,
    gap: num("0o", 3, 0, 20), thickness: num("0t", 2, 0, 10), opacity: num("0a", 0.8, 0, 1),
    dot: flag("d", false), dotSize: num("z", 2, 0, 10), dotOpacity: num("a", 1, 0, 1),
    outline: flag("h", true), outlineSize: num("t", 1, 0, 6), outlineOpacity: num("o", 0.5, 0, 1),
    outer: { size: flag("1b", true) ? num("1l", 2, 0, 20) : 0, gap: num("1o", 10, 0, 40), thickness: num("1t", 2, 0, 10), opacity: num("1a", 0.35, 0, 1) },
  };
  const warnings = ["Static primary crosshair only; browser pixels may differ from Valorant. ADS, sniper and dynamic movement/firing error are not reproduced."];
  const supported = new Set(["c", "u", "h", "t", "o", "d", "z", "a", "0b", "0l", "0o", "0t", "0a", "1b", "1l", "1o", "1t", "1a"]);
  if ([...fields.keys()].some((key) => !supported.has(key))) warnings.push("Other primary fields were ignored; review the preview before applying.");
  return { crosshair, warnings };
}

export function drawCrosshair(g: CanvasRenderingContext2D, c: CrosshairSettings, cx: number, cy: number) {
  const rect = (x: number, y: number, w: number, h: number, opacity: number) => {
    if (w <= 0 || h <= 0) return;
    if (c.outline) {
      const pad = c.outlineSize ?? 1;
      g.globalAlpha = c.outlineOpacity ?? 0.85; g.fillStyle = "#000000";
      g.fillRect(cx + x - pad, cy + y - pad, w + pad * 2, h + pad * 2);
    }
    g.globalAlpha = opacity; g.fillStyle = c.color;
    g.fillRect(cx + x, cy + y, w, h);
  };
  const layer = (l: CrosshairLayer) => {
    rect(-l.gap - l.size, -l.thickness / 2, l.size, l.thickness, l.opacity);
    rect(l.gap, -l.thickness / 2, l.size, l.thickness, l.opacity);
    rect(-l.thickness / 2, -l.gap - l.size, l.thickness, l.size, l.opacity);
    rect(-l.thickness / 2, l.gap, l.thickness, l.size, l.opacity);
  };
  g.save();
  if (c.outer) layer(c.outer);
  layer({ size: c.size, gap: c.gap, thickness: c.thickness, opacity: c.opacity ?? 1 });
  if (c.dot) { const size = c.dotSize ?? c.thickness; rect(-size / 2, -size / 2, size, size, c.dotOpacity ?? 1); }
  g.restore();
}