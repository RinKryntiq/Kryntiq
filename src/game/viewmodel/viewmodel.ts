// Renders the first-person hand + weapon on its own transparent WebGL canvas, layered over the
// 2D game canvas. three.js is only loaded (dynamic import) when the viewmodel is enabled.
import * as THREE from "three";
import { bobOffset, inspectPose, INSPECT_SECONDS, RecoilSpring, Sway } from "./anim";
import { applyHand, buildViewmodel, type ViewmodelParts } from "./model";
import { getSkin, handSign, type Hand, type ViewmodelWeapon } from "./skins";
import { selectedLocalModel, subscribeLocalModels, type LocalModelSlot } from "@/lib/local-models";
import { compactGlb } from "./compact-glb";
import { armFileHasHangingPose } from "./arm-pose";
import { fitImportedPreview } from "./imported-framing";

export interface ViewmodelState {
  yaw: number; // camera yaw/pitch in degrees
  pitch: number;
  speed: number; // 0..1 fraction of max move speed
  visible: boolean;
}

export interface ViewmodelOptions {
  skin: string;
  weapon: ViewmodelWeapon;
  hand?: Hand;
  getState?: () => ViewmodelState;
  /** Settings preview: slowly turns the weapon and ignores camera input. */
  preview?: boolean;
}

const BASE = { x: 0.25, y: -0.24, z: -0.52 };
const SCALE = 0.8; // keeps the weapon out of the way of the targets

export class Viewmodel {
  static supported(): boolean {
    if (typeof document === "undefined") return false;
    try {
      const c = document.createElement("canvas");
      return !!(c.getContext("webgl2") || c.getContext("webgl"));
    } catch {
      return false;
    }
  }

  /** Returns null (instead of throwing) when WebGL is unavailable, so the game still works. */
  static create(canvas: HTMLCanvasElement, opts: ViewmodelOptions): Viewmodel | null {
    if (!Viewmodel.supported()) return null;
    try {
      return new Viewmodel(canvas, opts);
    } catch {
      return null;
    }
  }

  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(58, 1, 0.01, 10);
  private parts!: ViewmodelParts;
  private flash: THREE.Group;
  private flashLight = new THREE.PointLight(0xffc46b, 0, 3);
  private flashTex: THREE.CanvasTexture | null = null;
  private spring = new RecoilSpring();
  private sway = new Sway();
  private raf = 0;
  private last = 0;
  private time = 0;
  private flashT = 0;
  private inspectT = -1;
  private lastYaw: number | null = null;
  private lastPitch = 0;
  private w = 0;
  private h = 0;
  private localRoot: THREE.Group | null = null;
  private localGeneration = 0;
  private unsubscribeLocal: (() => void) | null = null;
  private disposed = false;
  private lastRendered = 0;
  private importedWeapon = false;
  private importedArm = false;
  private previewFrame = new THREE.Vector3(0, 0, -1.5);
  private previewFrameDirty = true;

  constructor(
    private canvas: HTMLCanvasElement,
    private o: ViewmodelOptions,
  ) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      powerPreference: "low-power",
    });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.scene.add(this.camera);
    this.camera.add(new THREE.HemisphereLight(0xdfe9ff, 0x445066, 1.5));
    const key = new THREE.DirectionalLight(0xffffff, 3);
    key.position.set(1.5, 2.5, 1);
    const rim = new THREE.DirectionalLight(0x8fb8ff, 1.6);
    rim.position.set(-2, 0.5, -1);
    this.camera.add(key, rim);

    this.flash = this.makeFlash();
    this.build();
    this.unsubscribeLocal = subscribeLocalModels(() => { void this.loadLocalModels(); });
    this.raf = requestAnimationFrame(this.tick);
  }

  private makeFlash() {
    const group = new THREE.Group();
    let map: THREE.CanvasTexture | null = null;
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d");
    if (g) {
      const grad = g.createRadialGradient(32, 32, 2, 32, 32, 32);
      grad.addColorStop(0, "rgba(255,255,230,1)");
      grad.addColorStop(0.4, "rgba(255,190,90,0.85)");
      grad.addColorStop(1, "rgba(255,120,30,0)");
      g.fillStyle = grad;
      g.fillRect(0, 0, 64, 64);
      map = new THREE.CanvasTexture(c);
      this.flashTex = map;
    }
    const mat = new THREE.MeshBasicMaterial({
      map,
      color: map ? 0xffffff : 0xffc46b,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    for (const rot of [0, Math.PI / 2]) {
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.22), mat);
      plane.rotation.z = rot;
      group.add(plane);
    }
    group.visible = false;
    return group;
  }

  private build() {
    // Skin/hand changes must not re-decode a 100 MB GLB already in memory.
    const imported = this.localRoot;
    if (this.parts) {
      if (imported) this.parts.gun.remove(imported);
      this.camera.remove(this.parts.root);
      this.parts.dispose();
    }
    this.localRoot = imported;
    this.parts = buildViewmodel(getSkin(this.o.skin), this.o.weapon);
    this.previewFrameDirty = true;
    this.parts.root.position.set(BASE.x * handSign(this.o.hand), BASE.y, BASE.z);
    this.parts.muzzle.add(this.flash, this.flashLight);
    applyHand(this.parts.root, this.o.hand, this.o.preview ? 1 : SCALE);
    this.camera.add(this.parts.root);
    if (imported) {
      this.parts.gun.add(imported);
      this.applyLocalVisibility();
    } else if (selectedLocalModel("weapon") || selectedLocalModel("arm")) {
      void this.loadLocalModels();
    }
  }

  private applyLocalVisibility() {
    const [body, right, left, muzzle] = this.parts.gun.children;
    // These box/cylinder hands belong to the primitive gun rig, not to the
    // glTF rifle. Leaving them visible produces the two detached tubes shown
    // in the screenshot. Don't show an unrigged hand as if it were attached.
    if (body) body.visible = !this.importedWeapon;
    if (right) {
      right.visible = !this.importedWeapon && !this.importedArm;
      right.position.set(0, 0, 0);
    }
    if (left) {
      left.visible = !this.importedWeapon && !this.importedArm;
      left.position.set(0, 0, 0);
    }
    if (muzzle) {
      // Keep the fire animation on the imported rifle's actual barrel tip,
      // not at the original low-poly weapon's muzzle position.
      muzzle.visible = true;
      const model = this.localRoot?.children.find((child) => child.userData.muzzleLocal);
      if (this.importedWeapon && model) {
        muzzle.position.copy(model.userData.muzzleLocal as THREE.Vector3);
      } else {
        muzzle.position.set(0, 0.012, this.o.weapon === "long" ? -0.90 : -0.76);
      }
    }
  }

  /** Reduce file size before decoding; position imported parts below/right of the reticle. */
  private async readLocalModel(file: File, slot: LocalModelSlot): Promise<THREE.Object3D> {
    // Check just the tiny JSON header first. The supplied Hush arm is a
    // character rest pose, not a hand-on-weapon animation; never decode its
    // huge texture buffers only to show an unusable floating forearm.
    if (slot === "arm" && await armFileHasHangingPose(file))
      throw new Error("This arm GLB is in a hanging rest pose, not a weapon-holding pose. The rifle will display without those unposed arms.");
    const { GLTFLoader } = await import("three/addons/loaders/GLTFLoader.js");
    const source = await file.arrayBuffer();
    const data = compactGlb(source, slot, file.name);
    const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
      new GLTFLoader().parse(data, "", resolve, reject);
    });
    const chosen = gltf.scene.children[0];
    if (!chosen) throw new Error("The GLB has no visible model.");
    chosen.removeFromParent();
    chosen.updateMatrixWorld(true);
    if (slot === "arm") {
      // Hush Arm and similar exported character rigs are in a hanging rest pose.
      // They cannot grip a gun until skeletal posing is supplied: a static transform
      // produces the long disconnected tube seen in the preview. Keep posed hands instead.
      const shoulders = ["L_Shoulder", "R_Shoulder"].map((name) => chosen.getObjectByName(name));
      const hands = ["L_Hand", "R_Hand"].map((name) => chosen.getObjectByName(name));
      const restPose = shoulders.every((shoulder, i) => {
        const hand = hands[i];
        return shoulder && hand &&
          shoulder.getWorldPosition(new THREE.Vector3()).y -
          hand.getWorldPosition(new THREE.Vector3()).y > 0.40;
      });
      if (restPose) throw new Error("The arm is in a hanging rest pose and needs a rigged holding animation. It was hidden rather than shown disconnected.");
    }
    this.reduceTextureDetail(chosen);
    // Use a pivot rather than modifying imported skinned mesh/root transforms.
    const normalized = new THREE.Group();
    normalized.add(chosen);
    normalized.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(normalized);
    if (bounds.isEmpty()) throw new Error("The GLB contains no visible geometry.");
    const size = bounds.getSize(new THREE.Vector3());
    const center = bounds.getCenter(new THREE.Vector3());
    const maxSize = Math.max(size.x, size.y, size.z, 0.0001);
    // Separate profile for the 224px settings preview and fullscreen play:
    // one set of transforms cannot correctly frame both.
    // Values were checked against the actual 3 supplied rifle meshes.
    const factor = (slot === "weapon"
      ? (this.o.preview ? 1 : 1.33)
      : 0.37) / maxSize;
    normalized.scale.setScalar(factor);
    normalized.position.copy(center).multiplyScalar(-factor);

    const placed = new THREE.Group();
    placed.add(normalized);
    if (slot === "arm") {
      placed.position.set(0.20, -0.28, -0.85);
      placed.rotation.z = -0.18;
    } else {
      // GLB axes: stock is at -X, barrel/muzzle at +X. Positive yaw puts
      // the stock near the player's right and the barrel toward the reticle.
      const longRifle = size.x > size.z * 1.25;
      if (this.o.preview) {
        // Never hardcode the preview distance: imported rifle stocks have
        // different shapes and protrusions. fitImportedPreview() will frame
        // the transformed mesh by its real bounding box.
        placed.position.set(0, 0, 0);
        placed.rotation.set(0.04, longRifle ? 2.42 : 0, -0.09);
      } else {
        placed.position.set(-0.04, 0.045, -0.46);
        placed.rotation.set(0.04, longRifle ? 1.90 : 0, -0.09);
      }
      // Meshes were authored along +X. Compute barrel tip in the same local
      // coordinate system as the recoil group, so muzzle flash follows it.
      const tip = new THREE.Vector3(bounds.max.x, center.y, center.z)
        .sub(center).multiplyScalar(factor)
        .applyEuler(placed.rotation)
        .add(placed.position);
      placed.userData.muzzleLocal = tip;
    }
    return placed;
  }

  /** 2K import textures are costly on integrated GPUs. Limit to 1K without
   * modifying the original files or changing their materials/skin design. */
  private reduceTextureDetail(root: THREE.Object3D) {
    const seen = new Set<THREE.Texture>();
    const canvasCache = new Map<object, HTMLCanvasElement>();
    root.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of materials) {
        if (!material) continue;
        for (const value of Object.values(material)) {
          if (!(value instanceof THREE.Texture) || seen.has(value)) continue;
          seen.add(value);
          const image = value.image as (CanvasImageSource & { width?: number; height?: number }) | undefined;
          if (!image?.width || !image?.height || Math.max(image.width, image.height) <= 1024) continue;
          let canvas = canvasCache.get(image);
          if (!canvas) {
            const ratio = 1024 / Math.max(image.width, image.height);
            canvas = document.createElement("canvas");
            canvas.width = Math.max(1, Math.round(image.width * ratio));
            canvas.height = Math.max(1, Math.round(image.height * ratio));
            const ctx = canvas.getContext("2d");
            if (!ctx) continue;
            ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
            canvasCache.set(image, canvas);
          }
          value.image = canvas;
          value.needsUpdate = true;
        }
      }
    });
  }

  private disposeImported(root: THREE.Object3D) {
    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      obj.geometry?.dispose();
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        if (!mat) continue;
        const map = (mat as THREE.MeshStandardMaterial).map;
        map?.dispose();
        mat.dispose();
      }
    });
  }

  private clearLocalModels() {
    if (!this.localRoot) return;
    this.parts.gun.remove(this.localRoot);
    this.disposeImported(this.localRoot);
    this.localRoot = null;
    this.previewFrameDirty = true;
    this.importedWeapon = false;
    this.importedArm = false;
    this.w = 0;
  }

  private async loadLocalModels() {
    const generation = ++this.localGeneration;
    const weapon = selectedLocalModel("weapon");
    const arm = selectedLocalModel("arm");
    if (!weapon && !arm) {
      this.clearLocalModels();
      this.applyLocalVisibility();
      return;
    }
    window.dispatchEvent(new CustomEvent("kryntiq:model-status", { detail: "Loading local GLB models…" }));
    try {
      // Fail independently: a non-posed arm must not hide or reject a working gun.
      const loaded = await Promise.allSettled([
        weapon ? this.readLocalModel(weapon, "weapon") : Promise.resolve(null),
        arm ? this.readLocalModel(arm, "arm") : Promise.resolve(null),
      ]);
      const successful = loaded.map((result) => result.status === "fulfilled" ? result.value : null);
      if (this.disposed || generation !== this.localGeneration) {
        for (const object of successful) if (object) this.disposeImported(object);
        return;
      }
      this.clearLocalModels();
      this.importedWeapon = !!successful[0];
      this.importedArm = !!successful[1];
      const root = new THREE.Group();
      for (const object of successful) if (object) root.add(object);
      this.parts.gun.add(root);
      this.localRoot = root.children.length ? root : null;
      this.previewFrameDirty = true;
      this.applyLocalVisibility();
      this.w = 0; // Recalculate pixel density when changing imported models.
      const errors = loaded.flatMap((result) => result.status === "rejected"
        ? [result.reason instanceof Error ? result.reason.message : "Unable to load model."] : []);
      if (errors.length) console.warn("Optional model import:", ...errors);
      const message = errors.length
        ? errors.join(" ") + (this.importedWeapon ? " Weapon model loaded." : "")
        : "Local GLB models loaded in first-person view.";
      window.dispatchEvent(new CustomEvent("kryntiq:model-status", { detail: message }));
    } catch (error) {
      console.warn("Local GLB could not be loaded; keeping the original weapon.", error);
      window.dispatchEvent(new CustomEvent("kryntiq:model-status", { detail: "GLB could not be loaded; using the original model." }));
      if (generation === this.localGeneration && !this.disposed) {
        this.clearLocalModels();
        this.applyLocalVisibility();
      }
    }
  }

  setSkin(id: string) {
    this.o = { ...this.o, skin: id };
    this.build();
  }
  setHand(hand: Hand) {
    this.o = { ...this.o, hand };
    this.build();
  }
  setWeapon(weapon: ViewmodelWeapon) {
    this.o = { ...this.o, weapon };
    this.build();
  }

  fire() {
    this.spring.kick(1);
    this.flashT = 0.055;
  }

  inspect() {
    if (this.inspectT < 0) this.inspectT = 0;
  }

  private resize() {
    const w = this.canvas.clientWidth,
      h = this.canvas.clientHeight;
    if (!w || !h || (w === this.w && h === this.h)) return;
    this.w = w;
    this.h = h;
    // Large GLB textures are GPU-heavy; render them at native-ish resolution.
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.localRoot ? 1 : 2));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.previewFrameDirty = true;
  }

  private tick = (now: number) => {
    this.raf = requestAnimationFrame(this.tick);
    // GLB rendering has a separate budget; the 2D aim engine stays responsive.
    if (this.localRoot && this.lastRendered && now - this.lastRendered < 1000 / 50) return;
    this.lastRendered = now;
    const dt = Math.min(0.05, this.last ? (now - this.last) / 1000 : 0.016);
    this.last = now;
    this.time += dt;
    this.resize();

    const state = this.o.getState?.();
    const visible = this.o.preview ? true : (state?.visible ?? true);
    this.canvas.style.visibility = visible ? "visible" : "hidden";
    if (!visible) return;

    this.spring.step(dt);
    if (state && !this.o.preview) {
      if (this.lastYaw !== null) {
        let dy = state.yaw - this.lastYaw;
        dy = ((dy + 540) % 360) - 180; // wrap
        this.sway.step(dy, state.pitch - this.lastPitch, dt);
      }
      this.lastYaw = state.yaw;
      this.lastPitch = state.pitch;
    }
    const bob = bobOffset(this.time, state?.speed ?? 0);
    const rp = this.spring.pose;
    const gun = this.parts.gun,
      root = this.parts.root;

    let insp = null;
    if (this.inspectT >= 0) {
      this.inspectT += dt;
      insp = inspectPose(this.inspectT);
      if (!insp) this.inspectT = -1;
    }
    gun.position.set(insp?.x ?? 0, rp.rise + (insp?.y ?? 0), rp.back + (insp?.z ?? 0));
    gun.rotation.set(rp.pitch + (insp?.rx ?? 0), 0.07 + (insp?.ry ?? 0), insp?.rz ?? 0);
    if (this.o.preview) {
      if (this.importedWeapon) {
        // Preview: measure the real 3D gun extents after its yaw/handedness
        // transform, then center and fit it within the visible canvas.
        // We only recalculate after loading, resizing or rebuilding.
        gun.rotation.y = 0.07;
        gun.rotation.x = 0.11;
        if (this.previewFrameDirty && this.localRoot?.children[0]) {
          root.position.set(0, 0, 0);
          root.updateMatrixWorld(true);
          const bounds = new THREE.Box3().setFromObject(this.localRoot.children[0]);
          if (!bounds.isEmpty()) {
            const fitted = fitImportedPreview(
              { min: bounds.min.toArray() as [number, number, number],
                max: bounds.max.toArray() as [number, number, number] },
              this.camera.aspect,
              this.camera.fov,
            );
            this.previewFrame.set(fitted.x, fitted.y, fitted.z);
          }
          this.previewFrameDirty = false;
        }
        root.position.copy(this.previewFrame);
      } else {
        gun.rotation.y = Math.sin(this.time * 0.7) * 0.35;
        gun.rotation.x += 0.12;
        root.position.set(0.02, 0.02, -0.72);
      }
    } else {
      root.position.set(
        BASE.x * handSign(this.o.hand) + this.sway.x + bob.x,
        BASE.y + this.sway.y + bob.y,
        BASE.z,
      );
    }

    // muzzle flash + skin glow pulse
    this.flashT = Math.max(0, this.flashT - dt);
    const on = this.flashT > 0;
    this.flash.visible = on;
    this.flashLight.intensity = on ? 2.5 : 0;
    if (on) this.flash.rotation.z = Math.random() * Math.PI;
    const skin = getSkin(this.o.skin);
    for (const m of this.parts.glow)
      m.emissiveIntensity =
        skin.glowStrength * (0.8 + 0.2 * Math.sin(this.time * 2.2)) + (on ? 0.8 : 0);

    this.renderer.render(this.scene, this.camera);
  };

  /** Seconds the inspect animation lasts (for UI hints and tests). */
  static readonly INSPECT_SECONDS = INSPECT_SECONDS;

  destroy() {
    this.disposed = true;
    this.localGeneration++;
    this.unsubscribeLocal?.();
    this.clearLocalModels();
    cancelAnimationFrame(this.raf);
    this.parts.dispose();
    this.flashTex?.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
