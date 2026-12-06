// Original weapon skin definitions. Every name, colour and pattern here is invented for this
// project; nothing is copied from any commercial game.
import type { ShotSound } from "@/game/feedback";

export type SkinPattern = "solid" | "gradient" | "stripes" | "hex" | "circuit";

export interface SkinDef {
  id: string;
  name: string;
  blurb: string;
  body: string; // main metal/polymer colour
  accent: string; // secondary pattern colour
  glow: string | null; // emissive strips; null = no glow
  glowStrength: number; // 0..1
  pattern: SkinPattern;
  metalness: number;
  roughness: number;
  /** Gunshot used when the gunshot setting is "Match skin". */
  sound: Exclude<ShotSound, "off" | "skin" | "custom">;
}

export const SKINS: readonly SkinDef[] = [
  {
    id: "graphite",
    name: "Standard Issue",
    blurb: "Matte graphite, no frills.",
    body: "#2b3036",
    accent: "#4a525b",
    glow: null,
    glowStrength: 0,
    pattern: "solid",
    metalness: 0.55,
    roughness: 0.55,
    sound: "rifle",
  },
  {
    id: "aurora",
    name: "Aurora",
    blurb: "Teal-to-violet gradient with a soft glow.",
    body: "#1c2b4d",
    accent: "#7ee8c7",
    glow: "#7ee8c7",
    glowStrength: 0.8,
    pattern: "gradient",
    metalness: 0.7,
    roughness: 0.3,
    sound: "plasma",
  },
  {
    id: "ember",
    name: "Ember Hex",
    blurb: "Black hex plating with molten orange seams.",
    body: "#171211",
    accent: "#ff7a1a",
    glow: "#ff6a00",
    glowStrength: 0.9,
    pattern: "hex",
    metalness: 0.6,
    roughness: 0.4,
    sound: "deep",
  },
  {
    id: "frost",
    name: "Frostbite",
    blurb: "Pale steel with icy blue stripes.",
    body: "#dbe7f1",
    accent: "#3f9bff",
    glow: "#7cc4ff",
    glowStrength: 0.45,
    pattern: "stripes",
    metalness: 0.45,
    roughness: 0.35,
    sound: "crisp",
  },
  {
    id: "circuit",
    name: "Neon Circuit",
    blurb: "Dark board with violet circuit traces.",
    body: "#0c0f1a",
    accent: "#b46cff",
    glow: "#b46cff",
    glowStrength: 1,
    pattern: "circuit",
    metalness: 0.5,
    roughness: 0.35,
    sound: "snap",
  },
] as const;

export const DEFAULT_SKIN_ID = "graphite";

/** Unknown or removed ids fall back to the default skin. */
export function getSkin(id: string | undefined): SkinDef {
  return SKINS.find((s) => s.id === id) ?? SKINS[0]!;
}

export type Hand = "right" | "left";
/** +1 puts the weapon on the right of the screen, -1 mirrors it to the left (left-handed). */
export const handSign = (hand: Hand | undefined): 1 | -1 => (hand === "left" ? -1 : 1);

export type ViewmodelWeapon = "long" | "compact";

/** The two existing training presets map to two original rifle silhouettes. */
export function weaponShape(preset: "vandal" | "phantom"): ViewmodelWeapon {
  return preset === "phantom" ? "compact" : "long";
}

/** Resolves the "Match skin" gunshot setting to a concrete built-in sound. */
export function resolveShotSound(settings: {
  feedback: { shotSound: ShotSound };
  viewmodel: { enabled: boolean; skin: string };
}): ShotSound {
  const mode = settings.feedback.shotSound;
  if (mode !== "skin") return mode;
  return settings.viewmodel.enabled ? getSkin(settings.viewmodel.skin).sound : "rifle";
}
