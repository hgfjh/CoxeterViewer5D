import { describe, expect, it } from "vitest";
import { bundledExampleById } from "../src/app/exampleRegistry";
import {
  boostToOrigin,
  chamberPolyhedron,
  kleinPoint,
} from "../src/geometry/chamberPolyhedron";
import { buildHyperbolicReflectionData } from "../src/geometry/geometricMode";
import { lorentzDot } from "../src/geometry/lorentz";

function polyhedronFor(id: string) {
  const result = buildHyperbolicReflectionData(bundledExampleById(id).system);
  expect(result.ok).toBe(true);
  return { data: result.data!, poly: chamberPolyhedron(result.data!)! };
}

describe("chamber polyhedron from Lorentzian facet normals", () => {
  it("recovers the regular ideal cube", () => {
    const { poly } = polyhedronFor("ideal_hyperbolic_3_cube_m3");
    expect(poly.vertices).toHaveLength(8);
    expect(poly.vertices.every((vertex) => vertex.ideal)).toBe(true);
    expect(poly.edges).toHaveLength(12);
    expect(poly.faces).toHaveLength(6);
    expect(poly.faces.every((face) => face.vertexIds.length === 4)).toBe(true);
    // Every vertex is on three facets whose transpositions pairwise share a
    // letter: four of triangle type {ij, ik, jk}, four of star type {ij, ik, il}.
    expect(poly.vertices.every((vertex) => vertex.facets.length === 3)).toBe(
      true,
    );
    // Ideal vertices lie on the sphere at infinity of the Klein model.
    for (const vertex of poly.vertices) {
      expect(Math.hypot(...kleinPoint(vertex.point))).toBeCloseTo(1, 6);
    }
  });

  it("recovers the compact C(4,4;2,2;3,3) tetrahedron", () => {
    const { poly } = polyhedronFor("compact_3_tetrahedron_c44_2233");
    expect(poly.vertices).toHaveLength(4);
    expect(poly.vertices.every((vertex) => !vertex.ideal)).toBe(true);
    expect(poly.edges).toHaveLength(6);
    expect(poly.faces).toHaveLength(4);
  });

  it("boosts the basepoint to the Klein origin", () => {
    const { data } = polyhedronFor("ideal_hyperbolic_3_cube_m3");
    const boost = boostToOrigin(data.basepoint);
    const moved = boost.map((row) =>
      row.reduce((sum, entry, j) => sum + entry * data.basepoint[j], 0),
    );
    expect(moved[0]).toBeCloseTo(1, 9);
    expect(Math.hypot(moved[1], moved[2], moved[3])).toBeLessThan(1e-9);
    expect(lorentzDot(moved, moved)).toBeCloseTo(-1, 9);
  });
});
