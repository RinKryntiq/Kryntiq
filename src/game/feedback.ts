// Synthesised hit/miss audio + visual effect state. No audio files; Web Audio only.
import { loadSound, type SoundSlot } from "@/lib/custom-sounds";

export type SoundProfile = "ping" | "pop" | "bell" | "click";
export type ShotSound = "off" | "skin" | "rifle" | "crisp" | "deep" | "plasma" | "snap" | "custom";
export type KillSound = "off" | "stinger" | "custom";
/** Longest a custom file is allowed to play, so a long clip can't mask the next shot. */
export const CUSTOM_MAX_SECONDS: Record<SoundSlot, number> = { shot: 1.5, kill: 4 };

export interface FeedbackSettings {
  sound: boolean;
  volume: number; // 0-1
  profile: SoundProfile;
  missSound: boolean;
  streakPitch: boolean;
  hitmarkers: boolean;
  particles: boolean;
  shotSound: ShotSound;
  killSound: KillSound;
}

/** Pitch multiplier for a hit streak: +1 semitone per hit, capped at one octave. */
export function streakPitch(streak: number): number {
  return Math.pow(2, Math.min(Math.max(streak - 1, 0), 12) / 12);
}

export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private custom: Partial<Record<SoundSlot, AudioBuffer>> = {};
  constructor(private s: FeedbackSettings) {}

  /** Must be called from a user gesture (click) to unlock audio. */
  unlock() {
    if (!this.s.sound || typeof window === "undefined") return;
    try {
      if (!this.ctx) {
        const AC = window.AudioContext || (window as any).webkitAudioContext;
        if (!AC) return;
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = Math.max(0, Math.min(1, this.s.volume));
        this.master.connect(this.ctx.destination);
      }
      if (this.ctx.state === "suspended") void this.ctx.resume();
      void this.loadCustom();
    } catch { /* audio unavailable */ }
  }

  /** Decodes the user's stored files for any slot set to "custom". Safe to call repeatedly. */
  async loadCustom() {
    const ctx = this.ctx;
    if (!ctx) return;
    const wanted: [SoundSlot, string][] = [["shot", this.s.shotSound], ["kill", this.s.killSound]];
    for (const [slot, mode] of wanted) {
      delete this.custom[slot];
      if (mode !== "custom") continue;
      try {
        const stored = await loadSound(slot);
        if (stored) this.custom[slot] = await ctx.decodeAudioData(stored.data.slice(0));
      } catch { /* unreadable file: fall back to the built-in sound */ }
    }
  }

  private playCustom(slot: SoundSlot): boolean {
    const buf = this.custom[slot], c = this.ctx, m = this.master;
    if (!buf || !c || !m) return false;
    const src = c.createBufferSource();
    src.buffer = buf;
    src.connect(m);
    src.start(0, 0, Math.min(buf.duration, CUSTOM_MAX_SECONDS[slot]));
    return true;
  }

  private tone(freq: number, dur: number, type: OscillatorType, gain: number, endFreq?: number, delay = 0) {
    const c = this.ctx, m = this.master;
    if (!c || !m) return;
    const t0 = c.currentTime + delay;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    if (endFreq) o.frequency.exponentialRampToValueAtTime(endFreq, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(m);
    o.start(t0); o.stop(t0 + dur + 0.02);
  }

  private noise(dur: number, gain: number, hp: number) {
    const c = this.ctx, m = this.master;
    if (!c || !m) return;
    const len = Math.floor(c.sampleRate * dur);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    src.buffer = buf; f.type = "highpass"; f.frequency.value = hp; g.gain.value = gain;
    src.connect(f); f.connect(g); g.connect(m); src.start();
  }

  hit(streak: number, head: boolean) {
    if (!this.s.sound || !this.ctx) return;
    const p = this.s.streakPitch ? streakPitch(streak) : 1;
    switch (this.s.profile) {
      case "ping": this.tone(1320 * p, 0.09, "sine", 0.5); break;
      case "pop": this.tone(620 * p, 0.07, "triangle", 0.6, 220 * p); this.noise(0.03, 0.15, 2000); break;
      case "click": this.noise(0.025, 0.5, 3500); this.tone(2400 * p, 0.02, "square", 0.08); break;
      case "bell": this.tone(1760 * p, 0.35, "sine", 0.35); this.tone(2640 * p, 0.22, "sine", 0.12); break;
    }
    if (head) this.tone(2900 * p, 0.12, "sine", 0.25, undefined, 0.015);
  }

  /** Gunshot, played for every shot fired. */
  shot() {
    const mode = this.s.shotSound;
    if (mode === "off" || !this.ctx) return;
    if (mode === "custom" && this.playCustom("shot")) return;
    switch (mode === "custom" || mode === "skin" ? "rifle" : mode) {
      case "plasma": this.tone(1200, 0.16, "sawtooth", 0.28, 200); this.noise(0.08, 0.3, 2000); break;
      case "snap": this.noise(0.035, 0.5, 4500); this.tone(3000, 0.045, "square", 0.14, 900); this.tone(110, 0.1, "sine", 0.5, 50); break;
      case "crisp": this.noise(0.07, 0.45, 3000); this.tone(1800, 0.05, "square", 0.12, 400); break;
      case "deep": this.noise(0.2, 0.5, 300); this.tone(90, 0.22, "sine", 0.8, 40); break;
      default: this.noise(0.12, 0.5, 800); this.tone(140, 0.12, "sine", 0.7, 50); break;
    }
  }

  /** Kill banner stinger: rising sweep, bass hit and a bright tail. */
  kill() {
    const mode = this.s.killSound;
    if (mode === "off" || !this.ctx) return;
    if (mode === "custom" && this.playCustom("kill")) return;
    this.tone(440, 0.18, "sawtooth", 0.22, 880);
    this.tone(880, 0.3, "sine", 0.3, undefined, 0.16);
    this.tone(70, 0.32, "sine", 0.7, 35);
    this.tone(2640, 0.4, "sine", 0.1, undefined, 0.2);
    this.noise(0.25, 0.1, 5000);
  }

  miss() {
    if (!this.s.sound || !this.s.missSound || !this.ctx) return;
    this.tone(180, 0.06, "triangle", 0.18, 120);
  }

  destroy() { void this.ctx?.close().catch(() => {}); this.ctx = null; }
}
