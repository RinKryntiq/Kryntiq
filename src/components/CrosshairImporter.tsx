import { useEffect, useRef, useState } from "react";
import { Check, ClipboardPaste } from "lucide-react";
import { Button, Field } from "./ui-bits";
import { drawCrosshair, importValorantCrosshair, type CrosshairSettings } from "@/lib/crosshair";

export function CrosshairCanvas({ crosshair }: { crosshair: CrosshairSettings }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const g = ref.current?.getContext("2d");
    if (!g) return;
    g.clearRect(0, 0, 128, 128);
    drawCrosshair(g, crosshair, 64, 64);
  }, [crosshair]);
  return <canvas ref={ref} width={128} height={128} className="h-32 w-32" aria-label="Static primary crosshair preview" />;
}

export function CrosshairImporter({ onApply }: { onApply: (crosshair: CrosshairSettings) => void }) {
  const [code, setCode] = useState("");
  const [parsed, setParsed] = useState<ReturnType<typeof importValorantCrosshair> | null>(null);
  const [error, setError] = useState("");
  const [applied, setApplied] = useState(false);
  const preview = () => {
    setApplied(false); setError("");
    try { setParsed(importValorantCrosshair(code)); }
    catch (e) { setParsed(null); setError(e instanceof Error ? e.message : "Invalid crosshair code."); }
  };
  return (
    <div className="mt-5 border-t border-border pt-5">
      <Field label="Valorant crosshair code">
        <textarea className="field min-h-20 resize-y" value={code} maxLength={4096} placeholder="0;P;c;5;h;0;0l;4;0o;2;0a;1;1b;0" onChange={(e) => { setCode(e.target.value); setParsed(null); setError(""); setApplied(false); }} />
      </Field>
      <Button className="mt-3" disabled={!code.trim()} onClick={preview}><ClipboardPaste size={16} /> Preview code</Button>
      {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
      {parsed && <div className="mt-4 flex flex-wrap items-center gap-4">
        <div className="border border-border bg-background"><CrosshairCanvas crosshair={parsed.crosshair} /></div>
        <div className="min-w-0 flex-1 basis-48">
          {parsed.warnings.map((w) => <p key={w} className="mb-2 text-xs text-muted-foreground">{w}</p>)}
          <Button variant="primary" disabled={applied} onClick={() => { onApply(parsed.crosshair); setApplied(true); }}><Check size={16} />{applied ? "Applied" : "Apply crosshair"}</Button>
          {applied && <p role="status" className="mt-2 text-xs text-success">Crosshair saved on this device. Sensitivity unchanged.</p>}
        </div>
      </div>}
    </div>
  );
}