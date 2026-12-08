import * as THREE from "three";

type JointNode = {
  name?: string;
  children?: number[];
  matrix?: number[];
  translation?: number[];
  rotation?: number[];
  scale?: number[];
};
type JointGltf = {
  nodes?: JointNode[];
  scenes?: { nodes?: number[] }[];
  scene?: number;
};

const JOINTS = new Set(["L_Shoulder", "R_Shoulder", "L_Hand", "R_Hand"]);

/** Checks glTF joint locations without decoding textures or even reading the GLB binary. */
export function hasHangingArmPose(gltf: JointGltf): boolean {
  const nodes = gltf.nodes ?? [];
  const roots = gltf.scenes?.[gltf.scene ?? 0]?.nodes ?? [];
  const arm = roots.find((id) => nodes[id]?.name?.startsWith("FP_"));
  if (arm === undefined) return false;
  const anchors = new Map<string, number>();

  function visit(id: number, parent: THREE.Matrix4): void {
    const node = nodes[id];
    if (!node) return;
    const local = node.matrix
      ? new THREE.Matrix4().fromArray(node.matrix)
      : new THREE.Matrix4().compose(
          new THREE.Vector3().fromArray(node.translation ?? [0, 0, 0]),
          new THREE.Quaternion().fromArray(node.rotation ?? [0, 0, 0, 1]),
          new THREE.Vector3().fromArray(node.scale ?? [1, 1, 1]),
        );
    const world = new THREE.Matrix4().multiplyMatrices(parent, local);
    if (node.name && JOINTS.has(node.name))
      anchors.set(node.name, new THREE.Vector3().setFromMatrixPosition(world).y);
    for (const child of node.children ?? []) visit(child, world);
  }
  visit(arm, new THREE.Matrix4());
  return (["L", "R"] as const).every((side) => {
    const shoulder = anchors.get(`${side}_Shoulder`);
    const hand = anchors.get(`${side}_Hand`);
    return shoulder !== undefined && hand !== undefined && shoulder - hand > 0.40;
  });
}

/** Only reads the JSON header, so a 100 MB unposed arm never needs full decoding. */
export async function armFileHasHangingPose(file: File): Promise<boolean> {
  const header = await file.slice(0, 20).arrayBuffer();
  if (header.byteLength < 20) return false;
  const view = new DataView(header);
  if (view.getUint32(0, true) !== 0x46546c67 || view.getUint32(4, true) !== 2 ||
      view.getUint32(16, true) !== 0x4e4f534a) return false;
  const jsonLength = view.getUint32(12, true);
  if (jsonLength < 2 || jsonLength > 16 * 1024 * 1024 || jsonLength + 20 > file.size) return false;
  try {
    const json = await file.slice(20, 20 + jsonLength).arrayBuffer();
    const gltf = JSON.parse(new TextDecoder().decode(json)) as JointGltf;
    return hasHangingArmPose(gltf);
  } catch {
    // Let the GLTF loader report malformed files normally.
    return false;
  }
}
