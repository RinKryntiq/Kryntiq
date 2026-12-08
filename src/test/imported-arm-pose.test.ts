import { describe, expect, it } from "vitest";
import { armFileHasHangingPose, hasHangingArmPose } from "@/game/viewmodel/arm-pose";

const rig = (handOffset: number) => ({
  scene: 0,
  scenes: [{ nodes: [0] }],
  nodes: [
    { name: "FP_TestArms", children: [1, 3] },
    { name: "L_Shoulder", translation: [0, 1.70, -0.2], children: [2] },
    { name: "L_Hand", translation: [0, handOffset, -0.2] },
    { name: "R_Shoulder", translation: [0, 1.70, 0.2], children: [4] },
    { name: "R_Hand", translation: [0, handOffset, 0.2] },
  ],
});

describe("imported arm pose guard", () => {
  it("rejects hanging arms and accepts a bent ready pose", () => {
    expect(hasHangingArmPose(rig(-0.55))).toBe(true);
    expect(hasHangingArmPose(rig(-0.22))).toBe(false);
  });

  it("checks the GLB JSON chunk without reading the model binary", async () => {
    const json = new TextEncoder().encode(JSON.stringify(rig(-0.55)));
    const buffer = new ArrayBuffer(20 + json.length);
    const header = new DataView(buffer);
    header.setUint32(0, 0x46546c67, true);
    header.setUint32(4, 2, true);
    header.setUint32(8, buffer.byteLength, true);
    header.setUint32(12, json.length, true);
    header.setUint32(16, 0x4e4f534a, true);
    new Uint8Array(buffer, 20).set(json);
    const file = new File([buffer], "arm.glb", { type: "model/gltf-binary" });
    await expect(armFileHasHangingPose(file)).resolves.toBe(true);
  });
});
