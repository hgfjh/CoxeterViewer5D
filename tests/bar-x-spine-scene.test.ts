import { describe, expect, it } from "vitest";
import {
  applyBarXSpineLayout,
  barXSpineAvailability,
  buildBarXSpineLayout,
} from "../src/app/barXSpineScene";
import { buildWallScene } from "../src/app/wallScene";
import { buildCoverCompression } from "../src/compression";
import {
  buildC44Psl27Cover,
  buildIdealHyperbolic3CubeS4Cover,
} from "../src/torsionFree";
import C44_SYSTEM from "../src/examples/compact_3_tetrahedron_c44_2233.json";
import { createWallCoorientation, findWallSystem } from "../src/walls";
import IDEAL_3_CUBE from "../src/examples/ideal_hyperbolic_3_cube_m3.json";
import type { CoxeterSystemInput } from "../src/types";

type Vec3 = readonly [number, number, number];

const system = IDEAL_3_CUBE as CoxeterSystemInput;
const cube = buildCoverCompression(buildIdealHyperbolic3CubeS4Cover(system));
const layout = buildBarXSpineLayout(cube);
const walls = findWallSystem(cube.barX);

const sub = (a: Vec3, b: Vec3) =>
  [a[0] - b[0], a[1] - b[1], a[2] - b[2]] as const;
const cross = (a: Vec3, b: Vec3) =>
  [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ] as const;
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: Vec3) => {
  const length = Math.hypot(a[0], a[1], a[2]);
  return [a[0] / length, a[1] / length, a[2] / length] as const;
};

/** Largest distance of the points from the plane through the first three. */
function planarityError(points: readonly Vec3[]): number {
  const normal = unit(
    cross(sub(points[1], points[0]), sub(points[2], points[0])),
  );
  return Math.max(
    ...points.map((point) => Math.abs(dot(sub(point, points[0]), normal))),
  );
}

describe("bar X as the spine of the ideal-cube S4 cover", () => {
  it("places the 24 vertices at the cube centres of the unit cell", () => {
    expect(layout.unavailableReason).toBeUndefined();
    for (const vertex of cube.barX.vertices) {
      const position = layout.positions.get(vertex.id);
      expect(position).toBeDefined();
      expect(Math.hypot(...position!)).toBeLessThan(8);
    }
    expect(cube.barX.vertices).toHaveLength(24);
  });

  it("splits every edge into one lift inside D or two glued stubs", () => {
    // 72 faces of M: 23 tree edges, the rest internal or glued pairs.
    for (const edge of cube.barX.geometricEdges) {
      const interior = layout.interiorEdgeIds.has(edge.id);
      const stubs = layout.gluedEdgeStubs.get(edge.id);
      expect(interior !== Boolean(stubs)).toBe(true);
      if (stubs) {
        expect([...stubs.keys()].sort()).toEqual(
          [edge.sourceVertexId, edge.targetVertexId].sort(),
        );
      }
      expect(layout.facesByEdgeId.get(edge.id)).toHaveLength(interior ? 1 : 2);
    }
  });

  it("puts each stub's face centre on the chamber's face, between the centre and its mirror image", () => {
    for (const ends of layout.gluedEdgeStubs.values()) {
      for (const [vertexId, end] of ends) {
        const from = layout.positions.get(vertexId)!;
        const ghost = layout.positions.get(end.stub.ghostChamberId)!;
        // Collinear with the geodesic (a straight segment in Klein).
        const offLine = Math.hypot(
          ...cross(sub(end.faceCentre, from), unit(sub(ghost, from))),
        );
        expect(offLine).toBeLessThan(1e-6);
        // And on the plane of the face it crosses.
        const face = layout.facesByEdgeId
          .get(end.stub.barEdgeId)!
          .find((f) => f.id === `${vertexId}:${end.stub.generator}`)!;
        const corners = face.vertexIds.map(
          (id) => layout.glued.positions.get(id)!,
        );
        expect(planarityError([...corners, end.faceCentre])).toBeLessThan(1e-6);
      }
    }
  });

  it("draws every hexagon flat, around its pierce point", () => {
    expect(layout.cellLifts.size).toBe(48);
    for (const lift of layout.cellLifts.values()) {
      expect(lift.boundaryChamberIds).toHaveLength(6);
      const points = lift.boundaryChamberIds.map(
        (id) => layout.positions.get(id)!,
      );
      expect(planarityError([...points, lift.centre])).toBeLessThan(1e-6);
    }
  });

  it("draws each of the 6 walls as 12 coplanar faces in Klein space per lift", () => {
    expect(walls.walls).toHaveLength(6);
    for (const wall of walls.walls) {
      const faces = wall.edgeIds.flatMap(
        (id) => layout.facesByEdgeId.get(id) ?? [],
      );
      // Each face of M is one interior face or two tagged boundary faces.
      const facesOfM = wall.edgeIds.length;
      expect(facesOfM).toBe(12);
      expect(faces.length).toBeGreaterThanOrEqual(12);
      for (const face of faces) {
        const corners = face.vertexIds.map(
          (id) => layout.glued.positions.get(id)!,
        );
        expect(planarityError(corners)).toBeLessThan(1e-6);
      }
    }
  });

  it("keeps exact ids and directions when it re-draws the wall scene", () => {
    const coorientation = createWallCoorientation(walls);
    const base = buildWallScene(cube.barX, walls, {
      coorientation,
      showWalls: false,
      selectedWallId: walls.walls[0].id,
    });
    const scene = applyBarXSpineLayout(base, layout, cube.barX, walls, {
      selectedWallId: walls.walls[0].id,
      showWalls: true,
      showChambers: true,
    });
    const exactEdges = scene.edges.filter((edge) => !edge.drawingOnly);
    expect(exactEdges.map((edge) => edge.id).sort()).toEqual(
      cube.barX.geometricEdges.map((edge) => edge.id).sort(),
    );
    const halves = scene.edges.filter((edge) =>
      edge.id.endsWith("~glued-half"),
    );
    expect(halves).toHaveLength(layout.gluedEdgeStubs.size);
    for (const half of halves) {
      const exact = exactEdges.find(
        (edge) => `${edge.id}~glued-half` === half.id,
      )!;
      expect(half.directed).toBe(exact.directed);
    }
    const wallFaces = scene.cells.filter((cell) =>
      cell.id.startsWith("spine:wall-face:"),
    );
    expect(wallFaces.length).toBeGreaterThanOrEqual(12);
    expect(scene.referenceBallRadius).toBe(8);
    const nodeIds = new Set(scene.nodes.map((node) => node.id));
    for (const cell of scene.cells) {
      for (const id of cell.boundaryNodeIds) expect(nodeIds.has(id)).toBe(true);
    }
    for (const edge of scene.edges) {
      expect(nodeIds.has(edge.source)).toBe(true);
      expect(nodeIds.has(edge.target)).toBe(true);
    }
  });

  it("also lays out the compact C(4,4;2,2;3,3) cover, with flat relation polygons", () => {
    const c44 = buildCoverCompression(
      buildC44Psl27Cover(C44_SYSTEM as CoxeterSystemInput),
    );
    const c44Layout = buildBarXSpineLayout(c44);
    expect(c44Layout.unavailableReason).toBeUndefined();
    expect(c44Layout.cellLifts.size).toBe(c44.barX.relationCells.length);
    for (const lift of c44Layout.cellLifts.values()) {
      const points = lift.boundaryChamberIds.map(
        (id) => c44Layout.positions.get(id)!,
      );
      expect(planarityError([...points, lift.centre])).toBeLessThan(1e-6);
    }
    for (const edge of c44.barX.geometricEdges) {
      expect(
        c44Layout.interiorEdgeIds.has(edge.id) ||
          c44Layout.gluedEdgeStubs.has(edge.id),
      ).toBe(true);
    }
  });

  it("is unavailable without H^3 reflection data", () => {
    expect(barXSpineAvailability(undefined).ok).toBe(false);
  });
});
