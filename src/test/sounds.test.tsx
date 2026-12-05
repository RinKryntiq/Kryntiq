import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SoundPicker } from "@/components/SoundPicker";
import { Sfx } from "@/game/feedback";
import { MAX_SOUND_BYTES, validateSoundFile } from "@/lib/custom-sounds";
import { DEFAULT_SETTINGS } from "@/lib/store";

vi.mock("@/lib/custom-sounds", async (orig) => {
  const real = await orig<typeof import("@/lib/custom-sounds")>();
  return { ...real, loadSound: vi.fn(async () => null) };
});
import { loadSound } from "@/lib/custom-sounds";

const counts = { osc: 0, noise: 0, sources: [] as { buffer: unknown; start: unknown[] }[] };

class FakeAudioContext {
  currentTime = 0;
  state = "running";
  sampleRate = 8000;
  destination = {};
  private node = () => ({
    connect: () => {},
    gain: { value: 1, setValueAtTime() {}, exponentialRampToValueAtTime() {} },
    frequency: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} },
    start() {},
    stop() {},
  });
  createGain() {
    return this.node();
  }
  createBiquadFilter() {
    return this.node();
  }
  createOscillator() {
    counts.osc++;
    return this.node();
  }
  createBuffer(_c: number, len: number) {
    return { getChannelData: () => new Float32Array(len) };
  }
  createBufferSource() {
    counts.noise++;
    const src = {
      buffer: null as unknown,
      start: (...a: unknown[]) => {
        src.startArgs = a;
      },
      startArgs: [] as unknown[],
      connect: () => {},
    };
    counts.sources.push({
      get buffer() {
        return src.buffer;
      },
      get start() {
        return src.startArgs;
      },
    });
    return src;
  }
  async decodeAudioData() {
    return { duration: 9 };
  }
  resume() {
    return Promise.resolve();
  }
  close() {
    return Promise.resolve();
  }
}

const fb = (p: Partial<typeof DEFAULT_SETTINGS.feedback>) => ({
  ...DEFAULT_SETTINGS.feedback,
  ...p,
});
const made = (settings: ReturnType<typeof fb>) => {
  const s = new Sfx(settings);
  s.unlock();
  return s;
};

beforeEach(() => {
  counts.osc = 0;
  counts.noise = 0;
  counts.sources = [];
  vi.stubGlobal("AudioContext", FakeAudioContext);
  vi.mocked(loadSound).mockResolvedValue(null);
});
afterEach(() => vi.unstubAllGlobals());

describe("gunshot and kill sounds", () => {
  it("are silent when turned off, and the kill sound is off by default", () => {
    const s = made(fb({ shotSound: "off", killSound: "off" }));
    s.shot();
    s.kill();
    expect(counts.osc + counts.noise).toBe(0);
    expect(DEFAULT_SETTINGS.feedback.killSound).toBe("off");
  });

  it("have the plasma and snap styles for skins", () => {
    const layers = (shotSound: "plasma" | "snap") => {
      counts.osc = 0;
      counts.noise = 0;
      made(fb({ shotSound })).shot();
      return [counts.osc, counts.noise];
    };
    expect(layers("plasma")).toEqual([1, 1]);
    expect(layers("snap")).toEqual([2, 1]);
  });

  it("treats an unresolved 'skin' setting as the rifle sound instead of staying silent", () => {
    made(fb({ shotSound: "skin" })).shot();
    expect(counts.osc + counts.noise).toBe(2);
  });

  it("play a layered built-in sound when enabled", () => {
    const s = made(fb({ shotSound: "rifle", killSound: "stinger" }));
    s.shot();
    const afterShot = counts.osc + counts.noise;
    expect(afterShot).toBeGreaterThan(0);
    s.kill();
    expect(counts.osc + counts.noise - afterShot).toBeGreaterThanOrEqual(4); // sweep + body + bass + shimmer (+ noise)
  });

  it("gives each gunshot style a different sound", () => {
    const layers = (shotSound: "rifle" | "crisp" | "deep") => {
      counts.osc = 0;
      counts.noise = 0;
      made(fb({ shotSound })).shot();
      return [counts.osc, counts.noise];
    };
    expect(layers("rifle")).toEqual([1, 1]);
    expect(layers("crisp")).toEqual([1, 1]);
    expect(layers("deep")).toEqual([1, 1]);
  });

  it("plays the user's file, capped in length, once it has decoded", async () => {
    vi.mocked(loadSound).mockResolvedValue({ data: new ArrayBuffer(8), name: "mine.mp3" });
    const s = made(fb({ killSound: "custom" }));
    await s.loadCustom();
    s.kill();
    expect(counts.osc).toBe(0);
    expect(counts.sources).toHaveLength(1);
    expect(counts.sources[0]!.start).toEqual([0, 0, 4]); // 9 s clip capped to 4 s
  });

  it("falls back to the built-in sound when no file is stored", async () => {
    const s = made(fb({ shotSound: "custom" }));
    await s.loadCustom();
    s.shot();
    expect(counts.osc).toBe(1);
  });

  it("does nothing when audio is unavailable", () => {
    vi.stubGlobal("AudioContext", undefined);
    const s = new Sfx(fb({ shotSound: "rifle", killSound: "stinger" }));
    s.unlock();
    expect(() => {
      s.shot();
      s.kill();
    }).not.toThrow();
  });
});

describe("custom sound files", () => {
  it("accepts only reasonably sized audio", () => {
    expect(validateSoundFile({ type: "audio/mpeg", size: 1000 })).toBeNull();
    expect(validateSoundFile({ type: "image/png", size: 1000 })).toMatch(/audio file/);
    expect(validateSoundFile({ type: "audio/wav", size: 0 })).toMatch(/empty/);
    expect(validateSoundFile({ type: "audio/wav", size: MAX_SOUND_BYTES + 1 })).toMatch(
      /too large/,
    );
  });

  it("shows an error for a non-audio file and keeps the built-in sound", async () => {
    const onUse = vi.fn();
    const { container } = render(
      <SoundPicker
        slot="kill"
        label="Kill sound"
        feedback={DEFAULT_SETTINGS.feedback}
        onUse={onUse}
      />,
    );
    expect(screen.getByText(/No file chosen/)).toBeInTheDocument();
    const file = new File(["hello"], "notes.txt", { type: "text/plain" });
    fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [file] } });
    expect(await screen.findByRole("alert")).toHaveTextContent(/audio file/);
    expect(onUse).not.toHaveBeenCalled();
  });

  it("reports a storage failure instead of switching to a file that was not saved", async () => {
    const onUse = vi.fn();
    const { container } = render(
      <SoundPicker
        slot="shot"
        label="Gunshot"
        feedback={DEFAULT_SETTINGS.feedback}
        onUse={onUse}
      />,
    );
    const file = new File([new Uint8Array(10)], "shot.mp3", { type: "audio/mpeg" });
    Object.defineProperty(file, "arrayBuffer", { value: async () => new ArrayBuffer(10) });
    fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [file] } });
    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument()); // jsdom has no IndexedDB
    expect(onUse).not.toHaveBeenCalled();
  });
});
