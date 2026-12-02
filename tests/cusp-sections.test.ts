import { describe, expect, it } from "vitest";
import { buildCoverCompression } from "../src/compression";
import { computeCuspSections } from "../src/davis/cuspSections";
import { chamberPolyhedron } from "../src/geometry/chamberPolyhedron";
import { buildHyperbolicReflectionData } from "../src/geometry/geometricMode";
import { buildIdealHyperbolic3CubeS4Cover } from "../src/torsionFree";
import IDEAL_3_CUBE from "../src/examples/ideal_hyperbolic_3_cube_m3.json";
import type { CoxeterSystemInput } from "../src/types";

const system = IDEAL_3_CUBE as CoxeterSystemInput;
const cube = buildCoverCompression(buildIdealHyperbolic3CubeS4Cover(system));
const poly = chamberPolyhedron(buildHyperbolicReflectionData(system).data!)!;
const result = computeCuspSections(cube.barX, poly.vertices);

describe("cusp cross-sections of the ideal-cube S4 cover", () => {
  it("has 20 torus cusps: 16 of 6 triangles and 4 of 24", () => {
    // Triangle-type vertices {ij, ik, jk} have image S3 in S4: 24/6 = 4
    // cusps each. Star-type vertices {ij, ik, il} generate S4: one cusp each.
    expect(result.cusps).toHaveLength(20);
    const sizes = result.cusps.map((cusp) => cusp.triangles.length).sort();
    expect(sizes.filter((size) => size === 6)).toHaveLength(16);
    expect(sizes.filter((size) => size === 24)).toHaveLength(4);
    // 24 cubes x 8 ideal vertices.
    expect(sizes.reduce((sum, size) => sum + size, 0)).toBe(192);
    // H preserves orientation, so every cusp is a torus.
    expect(result.cusps.every((cusp) => cusp.orientable)).toBe(true);
  });

  it("develops each cusp without overlap and pairs every outline side", () => {
    for (const cusp of result.cusps) {
      const centroids = cusp.triangles.map((triangle) => {
        const corners = Object.values(triangle.corners);
        return corners
          .reduce(
            (sum, corner) => [sum[0] + corner[0], sum[1] + corner[1]],
            [0, 0],
          )
          .map((value) => value / 3);
      });
      for (let i = 0; i < centroids.length; i += 1) {
        for (let j = i + 1; j < centroids.length; j += 1) {
          expect(
            Math.hypot(
              centroids[i][0] - centroids[j][0],
              centroids[i][1] - centroids[j][1],
            ),
          ).toBeGreaterThan(1e-6);
        }
      }
      const tagCounts = new Map<string, number>();
      for (const side of cusp.sides) {
        if (side.tag)
          tagCounts.set(side.tag, (tagCounts.get(side.tag) ?? 0) + 1);
      }
      expect([...tagCounts.values()].every((count) => count === 2)).toBe(true);
      // Every triangle contributes its three sides; on a torus they glue in
      // pairs into 3n/2 edges, with n/2 vertices (Euler characteristic 0).
      expect(cusp.sides).toHaveLength(3 * cusp.triangles.length);
    }
  });

  it("assigns every (ideal vertex, point) pair to exactly one cusp", () => {
    expect(result.cuspIdByVertexAndPoint.size).toBe(8 * 24);
  });
});
