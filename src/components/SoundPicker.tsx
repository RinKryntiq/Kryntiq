import { useEffect, useRef, useState } from "react";
import { Button } from "./ui-bits";
import { Sfx, type FeedbackSettings } from "@/game/feedback";
import {
  loadSound,
  removeSound,
  saveSound,
  MAX_SOUND_BYTES,
  type SoundSlot,
} from "@/lib/custom-sounds";

/** Choose, preview and remove one custom sound. The file stays in this browser (IndexedDB). */
export function SoundPicker({
  slot,
  label,
  feedback,
  onUse,
}: {
  slot: SoundSlot;
  label: string;
  feedback: FeedbackSettings;
  /** Called after a file is stored so the setting can switch to "custom". */
  onUse: () => void;
}) {
  const [name, setName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let live = true;
    void loadSound(slot).then((s) => {
      if (live) setName(s?.name ?? null);
    });
    return () => {
      live = false;
    };
  }, [slot]);

  const choose = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    try {
      await saveSound(slot, file);
      setName(file.name);
      onUse();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save that file.");
    } finally {
      if (input.current) input.current.value = "";
    }
  };

  const remove = async () => {
    await removeSound(slot);
    setName(null);
    setError(null);
    // The saved audio mode may still be custom; the built-in fallback will play.
  };

  const test = async () => {
    const sfx = new Sfx({
      ...feedback,
      [slot === "kill" ? "killSound" : "shotSound"]: name
        ? "custom"
        : slot === "kill"
          ? "stinger"
          : "rifle",
    });
    sfx.unlock();
    await sfx.loadCustom();
    if (slot === "kill") sfx.kill();
    else sfx.shot();
    setTimeout(() => sfx.destroy(), 5000);
  };

  return (
    <div className="space-y-2">
      <div className="label-caps">{label} file</div>
      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={input}
          type="file"
          accept="audio/*"
          className="hidden"
          onChange={(e) => void choose(e.target.files?.[0])}
        />
        <Button onClick={() => input.current?.click()}>
          {name ? "Replace file…" : "Choose file…"}
        </Button>
        <Button onClick={() => void test()}>Test</Button>
        {name && <Button onClick={() => void remove()}>Remove</Button>}
      </div>
      <p className="text-xs text-muted-foreground">
        {name ? `Using: ${name}` : "No file chosen — the built-in sound plays."} Max{" "}
        {MAX_SOUND_BYTES / 1024 / 1024} MB. Stays in this browser only; never uploaded.
      </p>
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
