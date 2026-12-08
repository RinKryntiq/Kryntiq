/**
 * Fit an imported weapon in the Settings preview without letting the stock
 * approach/clip the camera. Bounds must be in camera coordinates with the
 * viewmodel root at (0,0,0) and the preview gun rotation already applied.
 *
 * This operates only when a model or canvas size changes (not each frame).
 * It is independent of Three.js so it can be regression-tested with fixtures.
 */
export interface FrameBounds {
  min: [number, number, number];
  max: [number, number, number];
}

export interface FrameOffset {
  x: number;
  y: number;
  z: number;
}

export function fitImportedPreview(
  bounds: FrameBounds,
  aspect: number,
  verticalFovDegrees = 58,
): FrameOffset {
  if (!Number.isFinite(aspect) || aspect <= 0) return { x: 0, y: 0, z: -1.5 };
  const { min, max } = bounds;
  const tanV = Math.tan((verticalFovDegrees * Math.PI) / 360);
  const tanH = tanV * aspect;
  if (!(tanV > 0) || !(tanH > 0)) return { x: 0, y: 0, z: -1.5 };

  const corners: [number, number, number][] = [];
  for (const xx of [min[0], max[0]])
    for (const yy of [min[1], max[1]])
      for (const zz of [min[2], max[2]])
        corners.push([xx, yy, zz]);

  const limits = (x: number, y: number, z: number) => {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    let closest = Infinity;
    for (const [px, py, pz] of corners) {
      const depth = -(pz + z);
      if (depth < closest) closest = depth;
      const projectedX = (px + x) / (Math.max(depth, 0.0001) * tanH);
      const projectedY = (py + y) / (Math.max(depth, 0.0001) * tanV);
      minX = Math.min(minX, projectedX);
      maxX = Math.max(maxX, projectedX);
      minY = Math.min(minY, projectedY);
      maxY = Math.max(maxY, projectedY);
    }
    return { minX, maxX, minY, maxY, closest };
  };

  let x = 0, y = 0, z = -1.5;
  const safeX = 0.74, safeY = 0.70;
  // Recenter around the projected extents, not the world-space centre:
  // a near stock and distant muzzle have very different perspective weights.
  for (let iteration = 0; iteration < 8; iteration++) {
    let far = -Math.max(20, Math.abs(min[2]) + Math.abs(max[2]) + 10);
    let near = -max[2] - 0.27; // maintain >= 27cm from closest gun vertex
    for (let i = 0; i < 44; i++) {
      const candidate = (far + near) / 2;
      const frame = limits(x, y, candidate);
      const fits = frame.closest > 0.26 &&
        Math.max(Math.abs(frame.minX), Math.abs(frame.maxX)) <= safeX &&
        Math.max(Math.abs(frame.minY), Math.abs(frame.maxY)) <= safeY;
      if (fits) far = candidate;
      else near = candidate;
    }
    z = far;
    const frame = limits(x, y, z);
    const centerDepth = -(z + (min[2] + max[2]) / 2);
    x -= ((frame.minX + frame.maxX) / 2) * tanH * centerDepth * 0.6;
    y -= ((frame.minY + frame.maxY) / 2) * tanV * centerDepth * 0.6;
  }
  return { x, y, z };
}
