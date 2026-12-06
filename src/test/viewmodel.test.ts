import * as THREE from "three";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { bobOffset, INSPECT_SECONDS, inspectPose, RecoilSpring, Sway } from "@/game/viewmodel/anim";
import { applyHand, buildViewmodel } from "@/game/viewmodel/model";
import {
  DEFAULT_SKIN_ID,
  getSkin,
  handSign,
  resolveShotSound,
  SKINS,
  weaponShape,
} from "@/game/viewmodel/skins";
import { Viewmodel } from "@/game/viewmodel/viewmodel";
import { DEFAULT_SETTINGS } from "@/lib/store";

describe("RecoilSpring", () => {
  const run = (spring: RecoilSpring, seconds: number, dt = 1 / 120) => {
    let peak = 0;
    for (let t = 0; t < seconds; t += dt) {
      spring.step(dt);
      peak = Math.max(peak, spring.x);
    }
    return peak;
  };

  it("kicks back on a shot and settles to rest", () => {
    const s = new RecoilSpring();
    s.kick();
    const peak = run(s, 0.05);
    expect(peak).toBeGreaterThan(0.1);
    run(s, 1);
    expect(Math.abs(s.x)).toBeLessThan(0.01);
    expect(s.pose.back).toBeCloseTo(0, 2);
  });

  it("builds up under rapid fire but stays capped", () => {
    const single = new RecoilSpring();
    single.kick();
    const p1 = run(single, 0.15);
    const burst = new RecoilSpring();
    for (let i = 0; i < 4; i++) {
      burst.kick();
      run(burst, 0.06);
    }
    expect(run(burst, 0.1) + burst.x).toBeGreaterThan(p1 * 0.9);
    const spray = new RecoilSpring();
    for (let i = 0; i < 100; i++) {
      spray.kick();
      run(spray, 0.02);
    }
    expect(spray.x).toBeLessThanOrEqual(1.6);
    expect(Number.isFinite(spray.x)).toBe(true);
  });

  it("stays stable on a very long frame", () => {
    const s = new RecoilSpring();
    s.kick();
    s.step(2);
    expect(Number.isFinite(s.x)).toBe(true);
    expect(Math.abs(s.x)).toBeLessThan(2);
  });
});

describe("Sway and bob", () => {
  it("lags behind a turn and returns to centre", () => {
    const sway = new Sway();
    for (let i = 0; i < 20; i++) sway.step(4, 0, 1 / 60); // turning right
    expect(sway.x).toBeLessThan(-0.005); // weapon trails to the left
    for (let i = 0; i < 120; i++) sway.step(0, 0, 1 / 60);
    expect(Math.abs(sway.x)).toBeLessThan(0.001);
  });

  it("limits the swing", () => {
    const sway = new Sway();
    for (let i = 0; i < 200; i++) sway.step(500, -500, 1 / 60);
    expect(Math.abs(sway.x)).toBeLessThanOrEqual(0.045 + 1e-9);
    expect(Math.abs(sway.y)).toBeLessThanOrEqual(0.045 + 1e-9);
  });

  it("only bobs side to side while moving", () => {
    let still = 0,
      moving = 0;
    for (let t = 0; t < 2; t += 0.01) {
      still = Math.max(still, Math.abs(bobOffset(t, 0).x));
      moving = Math.max(moving, Math.abs(bobOffset(t, 1).x));
    }
    expect(still).toBe(0);
    expect(moving).toBeGreaterThan(0.004);
  });
});

describe("inspectPose", () => {
  it("starts and ends at rest, and rolls a full turn in between", () => {
    const start = inspectPose(0)!;
    expect(Math.abs(start.rz) + Math.abs(start.x)).toBeLessThan(1e-9);
    const mid = inspectPose(INSPECT_SECONDS * 0.5)!;
    expect(Math.abs(mid.x)).toBeGreaterThan(0.01);
    const rolled = inspectPose(INSPECT_SECONDS * 0.75)!;
    expect(rolled.rz).toBeCloseTo(Math.PI * 2);
    const end = inspectPose(INSPECT_SECONDS - 0.001)!;
    expect(Math.abs(end.x)).toBeLessThan(0.01);
    expect(inspectPose(INSPECT_SECONDS)).toBeNull();
    expect(inspectPose(-1)).toBeNull();
  });
});

describe("skins", () => {
  it("have unique ids, valid colours, valid sounds and a default", () => {
    const ids = SKINS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain(DEFAULT_SKIN_ID);
    for (const s of SKINS) {
      expect(s.body).toMatch(/^#[0-9a-f]{6}$/i);
      expect(s.accent).toMatch(/^#[0-9a-f]{6}$/i);
      if (s.glow) expect(s.glow).toMatch(/^#[0-9a-f]{6}$/i);
      expect(["rifle", "crisp", "deep", "plasma", "snap"]).toContain(s.sound);
      expect(s.glowStrength).toBeGreaterThanOrEqual(0);
      expect(s.glowStrength).toBeLessThanOrEqual(1);
    }
    expect(new Set(SKINS.map((s) => s.sound)).size).toBeGreaterThanOrEqual(4); // skins sound different
  });

  it("falls back to the default for unknown ids", () => {
    expect(getSkin("does-not-exist").id).toBe(DEFAULT_SKIN_ID);
    expect(getSkin(undefined).id).toBe(DEFAULT_SKIN_ID);
    expect(getSkin("ember").name).toBe("Ember Hex");
  });

  it("maps the training presets to rifle shapes and resolves 'Match my skin'", () => {
    expect(weaponShape("vandal")).toBe("long");
    expect(weaponShape("phantom")).toBe("compact");
    const base = DEFAULT_SETTINGS;
    const withSkin = (skin: string, enabled = true, shotSound: "skin" | "deep" = "skin") =>
      resolveShotSound({ feedback: { ...base.feedback, shotSound }, viewmodel: { enabled, skin } });
    expect(withSkin("aurora")).toBe("plasma");
    expect(withSkin("ember")).toBe("deep");
    expect(withSkin("aurora", false)).toBe("rifle"); // no viewmodel: neutral default
    expect(withSkin("aurora", true, "deep")).toBe("deep"); // explicit choice wins
  });

  it("is on by default and matches the gunshot to the skin", () => {
    expect(DEFAULT_SETTINGS.viewmodel).toEqual({
      enabled: true,
      skin: DEFAULT_SKIN_ID,
      hand: "right",
    });
    expect(DEFAULT_SETTINGS.feedback.shotSound).toBe("skin");
  });
});

describe("buildViewmodel", () => {
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null); // jsdom has no 2D canvas
  });

  const triangles = (root: THREE.Object3D) => {
    let n = 0;
    root.traverse((o) => {
      if (o instanceof THREE.Mesh)
        n += (o.geometry.index?.count ?? o.geometry.attributes.position!.count) / 3;
    });
    return n;
  };

  it("builds a hand-and-rifle for every skin and weapon, and disposes cleanly", () => {
    for (const skin of SKINS) {
      for (const weapon of ["long", "compact"] as const) {
        const parts = buildViewmodel(skin, weapon);
        let meshes = 0;
        parts.root.traverse((o) => {
          if (o instanceof THREE.Mesh) meshes++;
        });
        expect(meshes).toBeGreaterThan(30); // receiver, rails, hands, forearms…
        expect(triangles(parts.root)).toBeLessThan(20000); // cheap enough for a second canvas
        expect(parts.glow.length).toBe(skin.glow ? 1 : 0);
        expect(() => parts.dispose()).not.toThrow();
      }
    }
  });

  it("points the muzzle forward and gives the long rifle more reach", () => {
    const long = buildViewmodel(getSkin("graphite"), "long");
    const compact = buildViewmodel(getSkin("graphite"), "compact");
    expect(long.muzzle.position.z).toBeLessThan(compact.muzzle.position.z);
    expect(compact.muzzle.position.z).toBeLessThan(-0.6);
    const box = new THREE.Box3().setFromObject(long.root);
    expect(box.max.z - box.min.z).toBeGreaterThan(1);
    expect(box.max.z - box.min.z).toBeLessThan(2);
  });
});

describe("Viewmodel renderer", () => {
  it("is skipped quietly when WebGL is unavailable (jsdom), so the game still runs", () => {
    expect(Viewmodel.supported()).toBe(false);
    expect(
      Viewmodel.create(document.createElement("canvas"), { skin: "aurora", weapon: "long" }),
    ).toBeNull();
  });
});

describe("left-handed viewmodel", () => {
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    localStorage.clear();
  });

  const centreX = (hand: "right" | "left") => {
    const parts = buildViewmodel(getSkin("graphite"), "long");
    applyHand(parts.root, hand, 0.8);
    parts.root.position.set(0.25 * handSign(hand), -0.24, -0.52);
    parts.root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(parts.root);
    return { box, centre: (box.min.x + box.max.x) / 2, parts };
  };

  it("maps the setting to a mirror sign, defaulting to right-handed", () => {
    expect(handSign("right")).toBe(1);
    expect(handSign("left")).toBe(-1);
    expect(handSign(undefined)).toBe(1);
  });

  it("puts the weapon on the left of the screen, mirrored, with the same size", () => {
    const right = centreX("right");
    const left = centreX("left");
    expect(right.centre).toBeGreaterThan(0);
    expect(left.centre).toBeLessThan(0);
    expect(left.centre).toBeCloseTo(-right.centre, 5);
    const size = (b: THREE.Box3) => b.max.x - b.min.x;
    expect(size(left.box)).toBeCloseTo(size(right.box), 5);
    // mirrored, not rotated: still points away from the camera
    expect(left.parts.muzzle.getWorldPosition(new THREE.Vector3()).z).toBeLessThan(-0.6);
  });

  // the settings reader caches per module instance, so load a fresh copy for each saved-settings case
  const freshSnapshot = async () => {
    vi.resetModules();
    return (await import("@/lib/store")).getSettingsSnapshot();
  };

  it("falls back to right-handed for settings saved before the option existed", async () => {
    const old = { ...DEFAULT_SETTINGS, viewmodel: { enabled: true, skin: "ember" } };
    localStorage.setItem("aimlab.settings.v1", JSON.stringify(old));
    const s = await freshSnapshot();
    expect(s.viewmodel.hand).toBe("right");
    expect(s.viewmodel.skin).toBe("ember");
  });

  it("keeps a saved left-handed choice", async () => {
    localStorage.setItem(
      "aimlab.settings.v1",
      JSON.stringify({
        ...DEFAULT_SETTINGS,
        viewmodel: { enabled: true, skin: "frost", hand: "left" },
      }),
    );
    expect((await freshSnapshot()).viewmodel.hand).toBe("left");
  });
});
