// Builds the first-person hand + rifle from primitives. The design is original (generic rifle
// silhouettes, simple gloved hands) and is tinted/patterned by a SkinDef.
import * as THREE from "three";
import { handSign, type Hand, type SkinDef, type ViewmodelWeapon } from "./skins";

export interface ViewmodelParts {
  root: THREE.Group; // positioned in front of the camera
  gun: THREE.Group; // weapon + both hands; animated as one unit
  muzzle: THREE.Object3D;
  glow: THREE.MeshStandardMaterial[]; // emissive materials pulsed by the renderer
  dispose(): void;
}

/** Paints the skin pattern. Returns null where no 2D canvas exists (e.g. unit tests). */
export function makeSkinTexture(skin: SkinDef, size = 256): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const g = canvas.getContext("2d");
  if (!g) return null;
  g.fillStyle = skin.body;
  g.fillRect(0, 0, size, size);
  g.strokeStyle = skin.accent;
  g.fillStyle = skin.accent;
  switch (skin.pattern) {
    case "gradient": {
      const grad = g.createLinearGradient(0, 0, size, size);
      grad.addColorStop(0, skin.body);
      grad.addColorStop(0.55, skin.accent);
      grad.addColorStop(1, "#7a5cff");
      g.fillStyle = grad;
      g.fillRect(0, 0, size, size);
      break;
    }
    case "stripes":
      g.lineWidth = 14;
      for (let x = -size; x < size * 2; x += 52) {
        g.beginPath();
        g.moveTo(x, size);
        g.lineTo(x + size, 0);
        g.stroke();
      }
      break;
    case "hex": {
      g.lineWidth = 3;
      const r = 22,
        h = Math.sqrt(3) * r;
      for (let row = -1; row < size / h + 1; row++) {
        for (let col = -1; col < size / (r * 1.5) + 1; col++) {
          const cx = col * r * 1.5,
            cy = row * h + (col % 2 ? h / 2 : 0);
          g.beginPath();
          for (let i = 0; i < 6; i++) {
            const a = (Math.PI / 3) * i;
            g.lineTo(cx + r * Math.cos(a), cy + r * Math.sin(a));
          }
          g.closePath();
          g.stroke();
        }
      }
      break;
    }
    case "circuit": {
      g.lineWidth = 4;
      let seed = 7;
      const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      for (let i = 0; i < 26; i++) {
        let x = Math.floor(rnd() * 16) * 16,
          y = Math.floor(rnd() * 16) * 16;
        g.beginPath();
        g.moveTo(x, y);
        for (let k = 0; k < 4; k++) {
          if (rnd() < 0.5) x += (rnd() < 0.5 ? -1 : 1) * 16 * (1 + Math.floor(rnd() * 3));
          else y += (rnd() < 0.5 ? -1 : 1) * 16 * (1 + Math.floor(rnd() * 3));
          g.lineTo(x, y);
        }
        g.stroke();
        g.beginPath();
        g.arc(x, y, 5, 0, Math.PI * 2);
        g.fill();
      }
      break;
    }
    default:
      break;
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildViewmodel(skin: SkinDef, weapon: ViewmodelWeapon): ViewmodelParts {
  const disposables: { dispose(): void }[] = [];
  const own = <T extends { dispose(): void }>(x: T): T => {
    disposables.push(x);
    return x;
  };

  const map = makeSkinTexture(skin);
  if (map) own(map);
  const metal = own(
    new THREE.MeshStandardMaterial({
      color: map ? 0xffffff : new THREE.Color(skin.body),
      map,
      metalness: skin.metalness,
      roughness: skin.roughness,
    }),
  );
  const dark = own(
    new THREE.MeshStandardMaterial({ color: 0x14171b, metalness: 0.4, roughness: 0.6 }),
  );
  const trim = own(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(skin.accent),
      metalness: 0.6,
      roughness: 0.35,
    }),
  );
  const glove = own(
    new THREE.MeshStandardMaterial({ color: 0x1d2228, metalness: 0.05, roughness: 0.85 }),
  );
  const sleeve = own(
    new THREE.MeshStandardMaterial({ color: 0x2a313a, metalness: 0.05, roughness: 0.9 }),
  );
  const glow: THREE.MeshStandardMaterial[] = [];
  if (skin.glow) {
    const g = own(
      new THREE.MeshStandardMaterial({
        color: 0x111111,
        emissive: new THREE.Color(skin.glow),
        emissiveIntensity: skin.glowStrength,
        metalness: 0,
        roughness: 0.4,
      }),
    );
    glow.push(g);
  }
  const glowMat = glow[0] ?? trim;

  const box = (
    m: THREE.Material,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    rx = 0,
  ) => {
    const geo = own(new THREE.BoxGeometry(w, h, d));
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.rotation.x = rx;
    return mesh;
  };
  const cyl = (m: THREE.Material, r: number, len: number, x: number, y: number, z: number) => {
    const geo = own(new THREE.CylinderGeometry(r, r, len, 20));
    const mesh = new THREE.Mesh(geo, m);
    mesh.rotation.x = Math.PI / 2; // along -z
    mesh.position.set(x, y, z);
    return mesh;
  };
  const capsule = (
    m: THREE.Material,
    r: number,
    len: number,
    x: number,
    y: number,
    z: number,
    rx: number,
    ry = 0,
    rz = 0,
  ) => {
    const geo = own(new THREE.CapsuleGeometry(r, len, 4, 10));
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    return mesh;
  };

  const long = weapon === "long";
  const gun = new THREE.Group();
  const body = new THREE.Group();
  gun.add(body);

  // receiver, rails and sights
  body.add(box(metal, 0.07, 0.09, 0.4, 0, 0, -0.05));
  body.add(box(dark, 0.034, 0.022, long ? 0.26 : 0.2, 0, 0.056, -0.04));
  body.add(box(dark, 0.012, 0.03, 0.012, 0, 0.082, -0.15));
  body.add(box(dark, 0.012, 0.026, 0.012, 0, 0.078, long ? -0.52 : -0.44));
  // handguard, barrel, muzzle
  const guardLen = long ? 0.3 : 0.24;
  body.add(box(metal, 0.06, 0.07, guardLen, 0, 0.004, -0.2 - guardLen / 2));
  body.add(box(trim, 0.064, 0.012, guardLen * 0.7, 0, 0.004, -0.2 - guardLen / 2));
  const muzzleZ = long ? -0.86 : -0.72;
  body.add(cyl(dark, 0.011, long ? 0.34 : 0.22, 0, 0.012, long ? -0.69 : -0.62));
  body.add(cyl(dark, long ? 0.019 : 0.024, long ? 0.07 : 0.16, 0, 0.012, muzzleZ + 0.02));
  // glowing seams
  body.add(box(glowMat, 0.074, 0.008, 0.18, 0, 0.02, -0.05));
  body.add(box(glowMat, 0.064, 0.006, guardLen * 0.55, 0, -0.026, -0.2 - guardLen / 2));
  // stock, grip, magazine
  body.add(box(metal, 0.05, 0.1, 0.22, 0, -0.02, 0.27, 0.12));
  body.add(box(trim, 0.054, 0.02, 0.1, 0, 0.02, 0.28, 0.12));
  body.add(box(dark, 0.045, 0.11, 0.05, 0, -0.095, 0.1, -0.3));
  body.add(box(metal, 0.046, 0.15, 0.07, 0, -0.12, -0.1, 0.14));
  body.add(box(glowMat, 0.048, 0.01, 0.05, 0, -0.07, -0.098, 0.14));

  // a forearm: sleeve + accent cuff, starting at the wrist and running along `dir` (away from the hand)
  const limb = (parent: THREE.Group, from: THREE.Vector3, dir: THREE.Vector3, len: number) => {
    const d = dir.clone().normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d);
    const arm = new THREE.Mesh(own(new THREE.CylinderGeometry(0.036, 0.042, len, 16)), sleeve);
    arm.position.copy(from).addScaledVector(d, len / 2 + 0.02);
    arm.quaternion.copy(q);
    const cuff = new THREE.Mesh(own(new THREE.CylinderGeometry(0.043, 0.043, 0.022, 16)), trim);
    cuff.position.copy(from).addScaledVector(d, 0.02);
    cuff.quaternion.copy(q);
    parent.add(arm, cuff);
  };

  // right hand wrapped round the grip; forearm drops away toward the bottom-right of the screen
  const right = new THREE.Group();
  right.add(box(glove, 0.06, 0.075, 0.075, 0.008, -0.09, 0.105));
  for (let i = 0; i < 4; i++)
    right.add(capsule(glove, 0.0125, 0.03, -0.026, -0.072 - i * 0.021, 0.085, 0, 0, Math.PI / 2));
  right.add(capsule(glove, 0.014, 0.045, 0.04, -0.075, 0.09, 0.4, 0, 0.5)); // thumb
  limb(right, new THREE.Vector3(0.03, -0.12, 0.14), new THREE.Vector3(0.45, -0.55, 0.7), 0.4);
  gun.add(right);

  // left hand cupping the handguard from below; forearm drops toward the bottom-centre
  const left = new THREE.Group();
  const gz = -0.2 - guardLen * 0.55;
  left.add(box(glove, 0.075, 0.045, 0.075, -0.004, -0.058, gz));
  for (let i = 0; i < 4; i++)
    left.add(
      capsule(glove, 0.0125, 0.036, -0.04, -0.03, gz - 0.027 + i * 0.019, Math.PI / 2, 0, 0.2),
    );
  left.add(capsule(glove, 0.014, 0.045, 0.04, -0.03, gz + 0.01, 0.2, 0, -0.5)); // thumb
  limb(
    left,
    new THREE.Vector3(-0.02, -0.075, gz + 0.045),
    new THREE.Vector3(-0.25, -0.75, 0.6),
    0.45,
  );
  gun.add(left);

  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0.012, muzzleZ - 0.04);
  gun.add(muzzle);

  const root = new THREE.Group();
  root.add(gun);
  return {
    root,
    gun,
    muzzle,
    glow,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}

/** Scales the model and mirrors it for left-handed play (three.js flips the face winding itself). */
export function applyHand(root: THREE.Object3D, hand: Hand | undefined, scale: number) {
  root.scale.set(handSign(hand) * scale, scale, scale);
}
