import { describe, expect, it } from "vitest";
import { fitImportedPreview, type FrameBounds } from "@/game/viewmodel/imported-framing";

// Bounding boxes measured from the user's three GLBs after their fixed
// preview rotation and normalization. Tests protect against a huge stock
// escaping the top/right edge when the GLBs are reimported.
const rifles: FrameBounds[] = [
  { min: [-0.3832, -0.1441, -0.3008], max: [0.415, 0.1662, 0.3008] },
  { min: [-0.3939, -0.1456, -0.3064], max: [0.4146, 0.1662, 0.312] },
  { min: [-0.3903, -0.1433, -0.3141], max: [0.4184, 0.1638, 0.303] },
];

function projectedBounds(bounds: FrameBounds, x: number, y: number, z: number, aspect: number) {
  const tv = Math.tan((58 * Math.PI) / 360);
  const th = tv * aspect;
  const projected: [number, number][] = [];
  let nearest = Infinity;
  for (const a of [bounds.min[0], bounds.max[0]])
    for (const b of [bounds.min[1], bounds.max[1]])
      for (const c of [bounds.min[2], bounds.max[2]]) {
        const depth = -(c + z);
        nearest = Math.min(nearest, depth);
        projected.push([(a + x) / (depth * th), (b + y) / (depth * tv)]);
      }
  const xs = projected.map((p) => p[0]);
  const ys = projected.map((p) => p[1]);
  return {
    left: Math.min(...xs), right: Math.max(...xs),
    bottom: Math.min(...ys), top: Math.max(...ys), nearest,
  };
}

describe("imported GLB preview framing", () => {
  for (const [index, bounds] of rifles.entries()) {
    it(`frames rifle ${index + 1} inside the canvas without a clipping stock`, () => {
      const offset = fitImportedPreview(bounds, 528 / 215);
      const image = projectedBounds(bounds, offset.x, offset.y, offset.z, 528 / 215);
      expect(image.nearest).toBeGreaterThan(0.26);
      expect(Math.max(Math.abs(image.left), Math.abs(image.right))).toBeLessThan(0.77);
      expect(Math.max(Math.abs(image.bottom), Math.abs(image.top))).toBeLessThan(0.73);
      expect(Math.abs(image.left + image.right)).toBeLessThan(0.04);
      expect(Math.abs(image.bottom + image.top)).toBeLessThan(0.04);
    });
  }

  it("adjusts to narrow previews and retains camera clearance", () => {
    const offset = fitImportedPreview(rifles[0]!, 1);
    const image = projectedBounds(rifles[0]!, offset.x, offset.y, offset.z, 1);
    expect(image.nearest).toBeGreaterThan(0.26);
    expect(Math.max(Math.abs(image.left), Math.abs(image.right))).toBeLessThan(0.78);
  });
});
