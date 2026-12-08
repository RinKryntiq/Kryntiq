import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { selectLocalModel } from "@/lib/local-models";
import { Button, Field, PageHeader, Section, Seg } from "@/components/ui-bits";
import { DEFAULT_SETTINGS, useSettings, type Difficulty } from "@/lib/store";
import { CrosshairCanvas, CrosshairImporter } from "@/components/CrosshairImporter";
import { TAP_PRESETS, type TapWeapon } from "@/game/combat";
import { SoundPicker } from "@/components/SoundPicker";
import { ViewmodelPreview } from "@/components/ViewmodelPreview";
import { getSkin, SKINS } from "@/game/viewmodel/skins";

export const Route = createFileRoute("/settings")({
  head: () => ({
    meta: [
      { title: "Settings — Crosshair Lab" },
      { name: "description", content: "Crosshair, colours, FOV, difficulty and movement settings." },
      { property: "og:title", content: "Settings — Crosshair Lab" },
      { property: "og:description", content: "Crosshair, colours, FOV, difficulty and movement settings." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: SettingsPage,
});

function Num({ v, on, step = 1, min, max }: { v: number; on: (n: number) => void; step?: number; min?: number; max?: number }) {
  return <input className="field" type="number" step={step} min={min} max={max} value={v} onChange={(e) => {
    if (e.target.value.trim() === "") return;
    const n = Number(e.target.value);
    if (Number.isFinite(n)) on(Math.min(max ?? Infinity, Math.max(min ?? -Infinity, n)));
  }} />;
}

function SettingsPage() {
  const [tab, setTab] = useState("Crosshair");
  const [modelNames, setModelNames] = useState<{ weapon: string; arm: string }>({ weapon: "", arm: "" });
  const [modelError, setModelError] = useState("");
  const [modelStatus, setModelStatus] = useState("");
  useEffect(() => {
    const onStatus = (event: Event) => setModelStatus((event as CustomEvent<string>).detail);
    window.addEventListener("kryntiq:model-status", onStatus);
    return () => window.removeEventListener("kryntiq:model-status", onStatus);
  }, []);
  const chooseModel = (slot: "weapon" | "arm", file: File | null) => {
    try {
      selectLocalModel(slot, file);
      setModelNames((old) => ({ ...old, [slot]: file?.name ?? "" }));
      setModelError("");
    } catch (error) {
      setModelError(error instanceof Error ? error.message : "Could not open that GLB.");
    }
  };
  const [s, set] = useSettings();
  const c = s.crosshair;
  const ch = (p: Partial<typeof c>) => set({ ...s, crosshair: { ...c, ...p } });
  const fb = (p: Partial<typeof s.feedback>) => set({ ...s, feedback: { ...s.feedback, ...p } });
  const mv = (p: Partial<typeof s.movement>) => set({ ...s, movement: { ...s.movement, ...p } });

  return (
    <div>
      <PageHeader title="Settings" sub="Saved automatically on this device.">
        <Button onClick={() => { if (confirm("Reset all settings except your sensitivity profile?")) set({ ...DEFAULT_SETTINGS, profile: s.profile }); }}>Reset defaults</Button>
      </PageHeader>
      <div className="tabs" role="tablist" aria-label="Settings sections">{["Crosshair", "Display", "Feedback", "Gameplay"].map((name) => <Button key={name} role="tab" className="tab" aria-selected={tab === name} onClick={() => setTab(name)}>{name}</Button>)}</div>
      <div className="page-body space-y-8">
        <div hidden={tab !== "Crosshair"}><Section title="Crosshair">
          <div className="flex items-start gap-8">
            <div className="crosshair-scene w-[520px] shrink-0">
              <CrosshairCanvas crosshair={c} scene />
            </div>
            <div className="grid flex-1 gap-4 grid-cols-2">
              <Field label="Color"><input className="field h-9 p-1" type="color" value={c.color} onChange={(e) => ch({ color: e.target.value })} /></Field>
              <Field label="Line length"><Num v={c.size} min={0} max={20} on={(n) => ch({ size: n })} /></Field>
              <Field label="Gap"><Num v={c.gap} min={0} max={20} on={(n) => ch({ gap: n })} /></Field>
              <Field label="Thickness"><Num v={c.thickness} min={1} max={6} on={(n) => ch({ thickness: n })} /></Field>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={c.dot} onChange={(e) => ch({ dot: e.target.checked })} /> Center dot</label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={c.outline} onChange={(e) => ch({ outline: e.target.checked })} /> Outline</label>
              <Field label="Line opacity"><Num v={c.opacity ?? 1} min={0} max={1} step={0.05} on={(n) => ch({ opacity: Math.max(0, Math.min(1, n)) })} /></Field>
              <Field label="Dot size"><Num v={c.dotSize ?? c.thickness} min={0} max={10} on={(n) => ch({ dotSize: Math.max(0, Math.min(10, n)) })} /></Field>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={(c.outer?.size ?? 0) > 0} onChange={(e) => ch({ outer: { size: e.target.checked ? 2 : 0, gap: c.outer?.gap ?? 10, thickness: c.outer?.thickness ?? 2, opacity: c.outer?.opacity ?? 0.35 } })} /> Outer lines</label>
            </div>
          </div>
          <CrosshairImporter onApply={(crosshair) => set({ ...s, crosshair })} />
        </Section></div>

        <div hidden={tab !== "Display"}><Section title="Display">
          <div className="grid gap-4 grid-cols-2">
            <Field label="Target color"><input className="field h-9 p-1" type="color" value={s.targetColor} onChange={(e) => set({ ...s, targetColor: e.target.value })} /></Field>
            <Field label="Background"><input className="field h-9 p-1" type="color" value={s.bgColor} onChange={(e) => set({ ...s, bgColor: e.target.value })} /></Field>
            <Field label="Horizontal FOV (°)" hint="Valorant 103 · CS2 106.26 (at 16:9)"><Num v={s.hFov} step={0.01} min={60} max={130} on={(n) => set({ ...s, hFov: n })} /></Field>
            <Field label="FOV defined at aspect" hint="Wider screens get more FOV (Hor+).">
              <select className="field" value={s.fovAspect} onChange={(e) => set({ ...s, fovAspect: Number(e.target.value) })}>
                <option value={16 / 9}>16:9</option><option value={16 / 10}>16:10</option><option value={4 / 3}>4:3</option><option value={21 / 9}>21:9</option>
              </select>
            </Field>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={s.showFps} onChange={(e) => set({ ...s, showFps: e.target.checked })} /> Show FPS</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={s.headGuides} onChange={(e) => set({ ...s, headGuides: e.target.checked })} /> Head-height guides (tactical)</label>
          </div>
        </Section></div>

        <div hidden={tab !== "Display"}><Section title="Weapon viewmodel">
          <div className="grid gap-6 grid-cols-2">
            <div className="space-y-4">
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={s.viewmodel.enabled} onChange={(e) => set({ ...s, viewmodel: { ...s.viewmodel, enabled: e.target.checked } })} /> Show first-person hand and weapon</label>
              <div role="group" aria-label="Weapon hand" className="flex gap-2">
                {(["right", "left"] as const).map((h) => (
                  <button
                    key={h}
                    type="button"
                    aria-pressed={s.viewmodel.hand === h}
                    onClick={() => set({ ...s, viewmodel: { ...s.viewmodel, hand: h } })}
                    className="flex-1 rounded-md border border-border p-2 text-sm aria-pressed:border-primary aria-pressed:bg-surface"
                  >
                    {h === "right" ? "Right-handed" : "Left-handed"}
                  </button>
                ))}
              </div>
              <div role="group" aria-label="Weapon skin" className="grid gap-2">
                {SKINS.map((k) => (
                  <button key={k.id} type="button" aria-pressed={s.viewmodel.skin === k.id} onClick={() => set({ ...s, viewmodel: { ...s.viewmodel, skin: k.id } })}
                    className="flex items-center gap-3 rounded-md border border-border p-2 text-left text-sm aria-pressed:border-primary aria-pressed:bg-surface">
                    <span aria-hidden="true" className="h-6 w-10 shrink-0 rounded" style={{ background: `linear-gradient(135deg, ${k.body} 50%, ${k.accent} 50%)` }} />
                    <span><span className="font-medium">{k.name}</span><span className="block text-xs text-muted-foreground">{k.blurb}</span></span>
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-2">
              {tab === "Display" && <ViewmodelPreview skin={getSkin(s.viewmodel.skin).id} weapon={s.combat.weapon} hand={s.viewmodel.hand} />}
              <p className="text-xs text-muted-foreground">Model follows your Vandal/Phantom training preset (Gameplay tab). Press F in a drill to inspect it. Set Gunshot to “Match my skin” in the Feedback tab to give each skin its own sound. All built-in skins and sounds are original.</p>
              <div className="space-y-3 rounded-md border border-border p-3">
                <div className="label-caps">Optional local GLB models</div>
                {(["weapon", "arm"] as const).map((slot) => <div key={slot} className="flex items-center gap-2 text-xs">
                  <label className="min-w-0 flex-1 capitalize">{slot} <input className="mt-1 block w-full text-xs" type="file" accept=".glb,model/gltf-binary" onChange={(e) => chooseModel(slot, e.target.files?.[0] ?? null)} /></label>
                  {modelNames[slot] && <Button onClick={() => chooseModel(slot, null)}>Clear</Button>}
                </div>)}
                <p className="text-xs text-muted-foreground">Loads only in this browser session. Unposed arms (including Hush Arm) cannot grip a rifle; custom rifles display without arms until a compatible holding pose is available. Large files may slow down WebGL. Only use models you have permission to use; files are not uploaded.</p>
                {modelStatus && <p role="status" className="text-xs text-muted-foreground">{modelStatus}</p>}
                {modelError && <p role="alert" className="text-xs text-destructive">{modelError}</p>}
              </div>
            </div>
          </div>
        </Section></div>

        <div hidden={tab !== "Feedback"}><Section title="Hit feedback">
          <div className="grid gap-4 grid-cols-2">
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={s.feedback.sound} onChange={(e) => fb({ sound: e.target.checked })} /> Hit sounds</label>
            <Field label="Sound style">
              <select className="field" value={s.feedback.profile} onChange={(e) => fb({ profile: e.target.value as typeof s.feedback.profile })}>
                <option value="ping">Ping</option><option value="pop">Pop</option><option value="click">Click</option><option value="bell">Bell</option>
              </select>
            </Field>
            <Field label={`Volume ${Math.round(s.feedback.volume * 100)}%`}><input type="range" min={0} max={1} step={0.05} value={s.feedback.volume} onChange={(e) => fb({ volume: Number(e.target.value) })} /></Field>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={s.feedback.streakPitch} onChange={(e) => fb({ streakPitch: e.target.checked })} /> Rising pitch on hit streaks</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={s.feedback.missSound} onChange={(e) => fb({ missSound: e.target.checked })} /> Miss sound</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={s.feedback.hitmarkers} onChange={(e) => fb({ hitmarkers: e.target.checked })} /> Hitmarkers</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={s.feedback.particles} onChange={(e) => fb({ particles: e.target.checked })} /> Target break particles</label>
          </div>
        </Section>
        <Section title="Weapon and kill sounds">
          <div className="grid gap-6 grid-cols-2">
            <div className="space-y-4">
              <Field label="Gunshot">
                <select className="field" value={s.feedback.shotSound} onChange={(e) => fb({ shotSound: e.target.value as typeof s.feedback.shotSound })}>
                  <option value="off">Off</option><option value="skin">Match my skin</option><option value="rifle">Rifle</option><option value="crisp">Crisp</option><option value="deep">Deep</option><option value="plasma">Plasma</option><option value="snap">Snap</option><option value="custom">My file</option>
                </select>
              </Field>
              <SoundPicker slot="shot" label="Gunshot" feedback={s.feedback} onUse={() => fb({ shotSound: "custom" })} />
            </div>
            <div className="space-y-4">
              <Field label="Kill sound">
                <select className="field" value={s.feedback.killSound} onChange={(e) => fb({ killSound: e.target.value as typeof s.feedback.killSound })}>
                  <option value="off">Off</option><option value="stinger">Stinger</option><option value="custom">My file</option>
                </select>
              </Field>
              <SoundPicker slot="kill" label="Kill sound" feedback={s.feedback} onUse={() => fb({ killSound: "custom" })} />
            </div>
          </div>
        </Section></div>

        <div hidden={tab !== "Gameplay"}><Section title="Difficulty">
          <Seg<Difficulty> value={s.difficulty} onChange={(d) => set({ ...s, difficulty: d })} options={[{ v: "easy", l: "Easy" }, { v: "medium", l: "Medium" }, { v: "hard", l: "Hard" }, { v: "custom", l: "Custom" }]} />
          <div className="mt-4 grid gap-4 grid-cols-3">
            <Field label="Target size multiplier (×)"><Num v={s.custom.size} step={0.05} min={0.3} max={3} on={(n) => set({ ...s, custom: { ...s.custom, size: n } })} /></Field>
            <Field label="Target speed multiplier (×)"><Num v={s.custom.speed} step={0.05} min={0.3} max={3} on={(n) => set({ ...s, custom: { ...s.custom, speed: n } })} /></Field>
            <Field label="Spawn interval multiplier (×)" hint="Higher = slower spawns / longer lifetimes"><Num v={s.custom.interval} step={0.05} min={0.3} max={3} on={(n) => set({ ...s, custom: { ...s.custom, interval: n } })} /></Field>
          </div>
        </Section></div>

        <div hidden={tab !== "Gameplay"}><Section title="Valorant tap cadence">
          <p className="mb-4 text-xs text-muted-foreground">Training approximations, not official Vandal/Phantom recoil timings. Applied to First-Bullet Accuracy; early taps add simulated spread. No full-auto recoil pattern is simulated.</p>
          <div className="grid gap-4 grid-cols-2">
            <Field label="Weapon training preset">
              <select className="field" value={s.combat.weapon} onChange={(e) => { const weapon = e.target.value as TapWeapon; set({ ...s, combat: { ...s.combat, weapon, resetMs: TAP_PRESETS[weapon] } }); }}>
                <option value="vandal">Vandal · 400 ms</option><option value="phantom">Phantom · 350 ms</option>
              </select>
            </Field>
            <Field label="Tap reset (ms)"><Num v={s.combat.resetMs} min={100} max={1500} step={10} on={(n) => set({ ...s, combat: { ...s.combat, resetMs: Math.max(100, Math.min(1500, n)) } })} /></Field>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={s.combat.tapGuide} onChange={(e) => set({ ...s, combat: { ...s.combat, tapGuide: e.target.checked } })} /> Tap reset guide</label>
          </div>
        </Section></div>

        <div hidden={tab !== "Gameplay"}><Section title="Movement simulation">
          <p className="mb-4 text-xs text-muted-foreground">Used by "Move, Stop, Shoot". A simple acceleration/friction model — documented approximation, not Valorant's engine. Pressing the opposite key brakes with accel + friction.</p>
          <div className="grid gap-4 grid-cols-2">
            <label className="flex items-center gap-2 text-sm col-span-2"><input type="checkbox" checked={s.combat.movementGuide} onChange={(e) => set({ ...s, combat: { ...s.combat, movementGuide: e.target.checked } })} /> Movement keys and stop-timing guide</label>
            <Field label="Max speed (m/s)"><Num v={s.movement.maxSpeed} min={0.1} step={0.1} on={(n) => mv({ maxSpeed: Math.max(0.1, n) })} /></Field>
            <Field label="Acceleration (m/s²)"><Num v={s.movement.accel} min={1} on={(n) => mv({ accel: Math.max(1, n) })} /></Field>
            <Field label="Friction (m/s²)"><Num v={s.movement.friction} min={1} on={(n) => mv({ friction: Math.max(1, n) })} /></Field>
            <Field label="Accurate below (fraction of max)"><Num v={s.movement.accurateFraction} step={0.05} min={0} max={1} on={(n) => mv({ accurateFraction: n })} /></Field>
            <Field label="Spread at full speed (°)"><Num v={s.movement.moveSpread} step={0.5} on={(n) => mv({ moveSpread: n })} /></Field>
          </div>
        </Section></div>
      </div>
    </div>
  );
}
