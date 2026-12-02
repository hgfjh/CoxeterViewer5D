import { describe, expect, it } from "vitest";
import { buildCoverCompression } from "../src/compression";
import { unitCellBasepointId } from "../src/davis/unitCell";
import { buildHyperbolicReflectionData } from "../src/geometry/geometricMode";
import {
  HOROBALL_FRACTION,
  buildInsideViewData,
  horoballSize,
  initialCamera,
  lorentz,
  moveCamera,
  turnCamera,
  type InsideCamera,
} from "../src/render/insideView";
import { unitCellRepresentativeWords } from "../src/app/unitCellScene";
import { cuspColor, cuspColorRgb } from "../src/render/cuspPalette";
import { buildIdealHyperbolic3CubeS4Cover } from "../src/torsionFree";
import IDEAL_3_CUBE from "../src/examples/ideal_hyperbolic_3_cube_m3.json";
import type { CoxeterSystemInput } from "../src/types";

const system = IDEAL_3_CUBE as CoxeterSystemInput;
const cover = buildCoverCompression(buildIdealHyperbolic3CubeS4Cover(system));
const reflection = buildHyperbolicReflectionData(system).data!;
const data = buildInsideViewData(
  cover.barX,
  reflection,
  unitCellBasepointId(cover.barX, unitCellRepresentativeWords(cover)),
)!;

function expectOnHyperboloidInsideChamber(camera: InsideCamera) {
  const [p, right, up, forward] = camera.frame;
  expect(lorentz(p, p)).toBeCloseTo(-1, 8);
  for (const v of [right, up, forward]) {
    expect(lorentz(v, v)).toBeCloseTo(1, 8);
    expect(lorentz(v, p)).toBeCloseTo(0, 8);
  }
  for (const normal of data.normals) {
    expect(lorentz(p, normal)).toBeLessThanOrEqual(1e-8);
  }
}

describe("first-person inside view of the ideal-cube cover", () => {
  it("builds a complete action table and cusp table", () => {
    expect(data.pointCount).toBe(24);
    expect(data.facetCount).toBe(6);
    expect(data.idealVertices).toHaveLength(8);
    expect([...data.act].every((value) => value >= 0)).toBe(true);
    expect(data.cuspCount).toBe(20);
    // The basepoint chamber's centre is the origin of the boosted frame.
    for (const normal of data.normals) {
      expect(lorentz([1, 0, 0, 0], normal)).toBeLessThan(0);
    }
  });

  it("keeps the camera on the hyperboloid, inside the chamber, while flying", () => {
    let camera = initialCamera(data);
    const visited = new Set<number>([camera.point]);
    for (let step = 0; step < 400; step += 1) {
      camera = moveCamera(camera, 3, 0.05, data);
      if (step % 7 === 0) camera = turnCamera(camera, 0.11, 0.03);
      visited.add(camera.point);
      expectOnHyperboloidInsideChamber(camera);
    }
    // Twenty units of travel cross many cells of M.
    expect(visited.size).toBeGreaterThan(3);
  });

  it("returns to the starting cell after flying out and straight back", () => {
    const start = initialCamera(data);
    let camera = start;
    for (let step = 0; step < 60; step += 1) {
      camera = moveCamera(camera, 3, 0.05, data);
    }
    expect(camera.point).not.toBe(start.point);
    for (let step = 0; step < 60; step += 1) {
      camera = moveCamera(camera, 3, -0.05, data);
    }
    expect(camera.point).toBe(start.point);
    expect(lorentz(camera.frame[0], [1, 0, 0, 0])).toBeCloseTo(-1, 6);
  });
});

describe("horoball size", () => {
  it("is 60% of the tangency size for the regular ideal cube", () => {
    // Adjacent ideal corners u, v of the cube satisfy -<u, v> = 2/3 when
    // u_0 = v_0 = 1, so the horoballs touch at h = sqrt(1/3) (they meet at
    // the midpoint of the shared edge).
    expect(data.horoball).toBeCloseTo(HOROBALL_FRACTION * Math.sqrt(1 / 3), 8);
  });

  it("is zero for a polyhedron without ideal vertices", () => {
    expect(horoballSize([], data.normals)).toBe(0);
  });
});

describe("cusp palette", () => {
  it("gives every cusp of the ideal-cube cover its own colour", () => {
    for (const scheme of ["light", "dark"] as const) {
      const colours = Array.from({ length: 20 }, (_, index) =>
        cuspColor(index, scheme),
      );
      expect(new Set(colours).size).toBe(20);
      for (const colour of colours) expect(colour).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it("matches the hex form and the shader's RGB form", () => {
    const [r, g, b] = cuspColorRgb(7, "dark");
    const hex = cuspColor(7, "dark");
    expect(parseInt(hex.slice(1, 3), 16)).toBe(Math.round(r * 255));
    expect(parseInt(hex.slice(3, 5), 16)).toBe(Math.round(g * 255));
    expect(parseInt(hex.slice(5, 7), 16)).toBe(Math.round(b * 255));
  });
});
