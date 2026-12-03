import { describe, expect, it } from "vitest";
import { dispersion, downsample, shotPoint, PATH_POINTS } from "@/game/analytics";

describe("shot analytics", () => {
  it("reports consistent low-left bias and none when centred", () => {
    expect(dispersion([[-0.5, -0.4, 0], [-0.3, -0.6, 1]])?.bias).toBe("Shots land low and left of centre");
    expect(dispersion([[0.1, 0, 1], [-0.1, 0, 1]])?.bias).toBe("No consistent bias");
    expect(dispersion([])).toBeNull();
  });
  it("ignores shots far from any target", () => {
    expect(shotPoint(10, 0, false)).toBeNull();
    expect(shotPoint(0.5, 0.25, true)).toEqual([0.5, 0.25, 1]);
  });
  it("downsamples paths keeping start and end", () => {
    const p = Array.from({ length: 100 }, (_, i) => [i, 0] as [number, number]);
    const d = downsample(p);
    expect(d).toHaveLength(PATH_POINTS);
    expect(d[0]).toEqual([0, 0]); expect(d[PATH_POINTS - 1]).toEqual([99, 0]);
  });
});

import { render, screen } from "@testing-library/react";
import { createElement } from "react";
import { ShotAnalytics } from "@/components/ShotAnalytics";
import type { SessionResult } from "@/lib/store";

describe("ShotAnalytics panel", () => {
  it("shows maps and bias only when the session has mapped shots", () => {
    const r = { shotMap: [[0.6, 0.5, 0], [0.4, 0.3, 1]], flickPaths: [[[5, 2], [0, 0]]] } as unknown as SessionResult;
    render(createElement(ShotAnalytics, { r }));
    expect(screen.getByText(/Shots land high and right of centre/)).toBeTruthy();
    expect(screen.getByRole("img", { name: "Flick path review" })).toBeTruthy();
  });
});
