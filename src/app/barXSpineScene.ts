import type { CoverCompressionResult } from "../compression";
import type { BarXCompressedComplex } from "../compression/types";
import { stubTagLabel, type UnitCellStub } from "../davis/unitCell";
import type { SceneCell, SceneNode } from "../render/SceneView";
import type { WallSystem } from "../walls/types";
import type { StyledSceneEdge } from "./compressedComplexScene";
import {
  buildGluedCellsBase,
  gluedCellsAvailability,
  GLUED_CELLS_SCALE,
  type GluedCellsBase,
} from "./gluedCellsScene";
import { cachedUnitCellBase, GLUING_TAG_PALETTE } from "./unitCellScene";
import { wallStyle, type WallScene } from "./wallScene";

/**
 * The geometric layout of bar X for a cover M of an H^3 reflection group:
 * bar X drawn as the spine of M, dual to the Glued cells picture.
 *
 * - A vertex of bar X sits at the centre of its chamber of the unit cell D,
 *   in the Klein model (the same positions as Glued cells).
 * - An edge is the geodesic between two chamber centres. It crosses their
 *   common face at the face's centre: the two centres are mirror images in
 *   that face, so the geodesic meets it perpendicularly there.
 * - An edge whose lift leaves D is drawn as two tagged half-edges, one from
 *   each end to the centre of its boundary face; H glues the two faces.
 * - A relation 2m-gon is the polygon through the 2m chamber centres around a
 *   chamber edge. They are one orbit of the dihedral group fixing that edge,
 *   so they lie in the hyperbolic plane through them perpendicular to it,
 *   which the Klein model draws flat; the edge pierces it at the centre.
 * - A wall is the union of the chamber faces its dual edges cross: a piece
 *   of one reflection hyperplane per face, so a totally geodesic surface.
 *
 * Everything here is exact up to floating point. What is not drawn: the
 * gluing itself (faces of D with the same tag are identified, as in Glued
 * cells), so polygons through the boundary of D reach into neighbouring
 * copies of D.
 */
export interface BarXSpineLayout {
  unavailableReason?: string;
  /** The bar X vertex whose chamber is at the centre of the ball. */
  basepointId?: string;
  /** Klein position (scaled) of each bar X vertex and ghost chamber. */
  positions: Map<string, Vec3>;
  /** For a bar X edge whose lift leaves D: its stub at each end vertex. */
  gluedEdgeStubs: Map<string, Map<string, SpineStub>>;
  /** Bar X edges whose lift stays inside D. */
  interiorEdgeIds: Set<string>;
  /** Faces crossed by each bar X edge (one inside D, two on its boundary). */
  facesByEdgeId: Map<string, SpineFace[]>;
  /** Each relation cell's lift: boundary chambers and the pierce point. */
  cellLifts: Map<string, { boundaryChamberIds: string[]; centre: Vec3 }>;
  /** Ghost chamber ids (outside D) used by some cell lift. */
  ghostChamberIds: Set<string>;
  glued: GluedCellsBase;
}

type Vec3 = [number, number, number];

export interface SpineStub {
  stub: UnitCellStub;
  /** Centre of the boundary face the stub crosses. */
  faceCentre: Vec3;
}

export interface SpineFace {
  id: string;
  vertexIds: string[];
}

const layoutCache = new WeakMap<CoverCompressionResult, BarXSpineLayout>();

export function barXSpineAvailability(
  cover: CoverCompressionResult | undefined,
): { ok: boolean; reason?: string } {
  return gluedCellsAvailability(cover);
}

export function cachedBarXSpineLayout(
  cover: CoverCompressionResult,
): BarXSpineLayout {
  let layout = layoutCache.get(cover);
  if (!layout) {
    layout = buildBarXSpineLayout(cover);
    layoutCache.set(cover, layout);
  }
  return layout;
}

/** Klein scene position -> point on the hyperboloid (finite points only). */
function hyperboloid(position: Vec3): number[] {
  const k = position.map((x) => x / GLUED_CELLS_SCALE);
  const scale =
    1 / Math.sqrt(Math.max(1e-12, 1 - k[0] ** 2 - k[1] ** 2 - k[2] ** 2));
  return [scale, k[0] * scale, k[1] * scale, k[2] * scale];
}

/**
 * Klein position of the normalised sum of points on the hyperboloid. For two
 * points this is their hyperbolic midpoint; for an orbit of a finite group it
 * is the orbit's centre, fixed by the group.
 */
function kleinCentre(positions: readonly Vec3[]): Vec3 {
  const sum = [0, 0, 0, 0];
  for (const position of positions) {
    const x = hyperboloid(position);
    for (let i = 0; i < 4; i += 1) sum[i] += x[i];
  }
  return [
    (sum[1] / sum[0]) * GLUED_CELLS_SCALE,
    (sum[2] / sum[0]) * GLUED_CELLS_SCALE,
    (sum[3] / sum[0]) * GLUED_CELLS_SCALE,
  ];
}

export function buildBarXSpineLayout(
  cover: CoverCompressionResult,
): BarXSpineLayout {
  const unitBase = cachedUnitCellBase(cover, { withCopies: false });
  // Built here, not taken from the Glued cells cache: ghost chamber ids must
  // come from the same unit cell as the stubs and cell lifts below.
  const glued = buildGluedCellsBase(cover, unitBase);
  const empty: BarXSpineLayout = {
    unavailableReason: glued.unavailableReason,
    positions: new Map(),
    gluedEdgeStubs: new Map(),
    interiorEdgeIds: new Set(),
    facesByEdgeId: new Map(),
    cellLifts: new Map(),
    ghostChamberIds: new Set(),
    glued,
  };
  const unitCell = unitBase.unitCell;
  if (glued.unavailableReason || !unitCell || !glued.polyhedron) return empty;

  const positions = new Map<string, Vec3>();
  for (const chamber of unitCell.chambers) {
    const position = glued.positions.get(chamber.id);
    if (position) positions.set(chamber.id, position);
  }
  const faceOf = (chamberId: string, facet: number): SpineFace | undefined => {
    const ids = glued.cubeVertexIdsByChamber.get(chamberId);
    const face = glued.polyhedron!.faces.find((f) => f.facet === facet);
    if (!ids || !face) return undefined;
    const indexOf = new Map(
      glued.polyhedron!.vertices.map((vertex, index) => [vertex.id, index]),
    );
    return {
      id: `${chamberId}:${facet}`,
      vertexIds: face.vertexIds.map((id) => ids[indexOf.get(id)!]),
    };
  };

  const interiorEdgeIds = new Set<string>();
  const facesByEdgeId = new Map<string, SpineFace[]>();
  for (const edge of unitCell.edges) {
    if (!edge.barEdgeId) continue;
    if (edge.role !== "tree" && edge.role !== "internal") continue;
    interiorEdgeIds.add(edge.barEdgeId);
    const face = faceOf(edge.source, edge.generator);
    if (face) facesByEdgeId.set(edge.barEdgeId, [face]);
  }
  const gluedEdgeStubs = new Map<string, Map<string, SpineStub>>();
  for (const stub of unitCell.stubs) {
    const from = positions.get(stub.fromChamberId);
    const ghost = positions.get(stub.ghostChamberId);
    if (!from || !ghost) continue;
    const ends = gluedEdgeStubs.get(stub.barEdgeId) ?? new Map();
    ends.set(stub.fromChamberId, {
      stub,
      faceCentre: kleinCentre([from, ghost]),
    });
    gluedEdgeStubs.set(stub.barEdgeId, ends);
    const face = faceOf(stub.fromChamberId, stub.generator);
    if (face) {
      facesByEdgeId.set(stub.barEdgeId, [
        ...(facesByEdgeId.get(stub.barEdgeId) ?? []),
        face,
      ]);
    }
  }

  const cellLifts = new Map<
    string,
    { boundaryChamberIds: string[]; centre: Vec3 }
  >();
  const ghostChamberIds = new Set<string>();
  for (const cell of unitCell.cells) {
    const points = cell.boundaryChamberIds.map((id) => positions.get(id));
    if (points.some((point) => !point)) continue;
    cellLifts.set(cell.id, {
      boundaryChamberIds: cell.boundaryChamberIds,
      centre: kleinCentre(points as Vec3[]),
    });
    for (const id of cell.outsideChamberIds) ghostChamberIds.add(id);
  }

  return {
    basepointId: unitCell.basepointId,
    positions,
    gluedEdgeStubs,
    interiorEdgeIds,
    facesByEdgeId,
    cellLifts,
    ghostChamberIds,
    glued,
  };
}

export interface BarXSpineOptions {
  selectedWallId?: string;
  showWalls: boolean;
  showChambers: boolean;
  colorScheme?: "light" | "dark";
}

const CHAMBER_EDGE_COLOR = { light: "#94a3b8", dark: "#64748b" } as const;

export const SPINE_GHOST_PREFIX = "spine:ghost:";
export const SPINE_FACE_PREFIX = "spine:face:";

/**
 * Re-draws a finished bar X wall scene (built without wall arcs) in the
 * geometric layout. Ids, directions, colours and roles of the exact edges
 * and cells are kept, so selection, wall flips and the link lens behave as
 * in the other layouts; only positions and drawing aids change.
 */
export function applyBarXSpineLayout(
  scene: WallScene,
  layout: BarXSpineLayout,
  barX: BarXCompressedComplex,
  wallSystem: WallSystem | undefined,
  options: BarXSpineOptions,
): WallScene & { referenceBallRadius?: number } {
  if (layout.unavailableReason) {
    return {
      ...scene,
      warnings: [
        ...scene.warnings,
        `Geometric layout unavailable: ${layout.unavailableReason}`,
      ],
    };
  }
  const scheme = options.colorScheme ?? "light";
  const tagPalette = GLUING_TAG_PALETTE[scheme];
  const vertexIds = new Set(barX.vertices.map((vertex) => vertex.id));
  const nodes: SceneNode[] = scene.nodes
    .filter((node) => !node.drawingOnly)
    .map((node) =>
      vertexIds.has(node.id)
        ? { ...node, position: layout.positions.get(node.id) ?? node.position }
        : node,
    );

  const edges: StyledSceneEdge[] = [];
  const faceNodeIds = new Set<string>();
  const addFaceNode = (end: SpineStub, emphasised: boolean) => {
    const id = `${SPINE_FACE_PREFIX}${end.stub.id}`;
    if (faceNodeIds.has(id)) return id;
    faceNodeIds.add(id);
    const tag = stubTagLabel(end.stub);
    nodes.push({
      id,
      label: tag,
      // 49 tag pairs would bury the vertex labels; only the tags of the
      // selected wall's edges and of labelled edges are written out.
      compactLabel: emphasised ? tag : "",
      length: 0,
      position: end.faceCentre,
      drawingOnly: true,
      labelTone: "accent",
      colorHint: tagPalette[end.stub.pairIndex % tagPalette.length],
      nodeScale: emphasised ? 0.8 : 0.5,
      alwaysLabel: emphasised || undefined,
      labelPriority: 2_000 - end.stub.pairIndex,
    });
    return id;
  };
  const selectedWall = wallSystem?.walls.find(
    (wall) => wall.id === options.selectedWallId,
  );
  const selectedWallEdges = new Set(selectedWall?.edgeIds ?? []);
  for (const edge of scene.edges) {
    const ends = layout.gluedEdgeStubs.get(edge.id);
    if (!ends || edge.drawingOnly) {
      if (!edge.drawingOnly) {
        edges.push({ ...edge, drawingControlPoint: undefined });
      }
      continue;
    }
    const atSource = ends.get(edge.source);
    const atTarget = ends.get(edge.target);
    if (!atSource || !atTarget) {
      edges.push({ ...edge, drawingControlPoint: undefined });
      continue;
    }
    const emphasised = selectedWallEdges.has(edge.id) || edge.alwaysLabel;
    // The exact edge keeps its id on the half at its source; the half at its
    // target is a drawing copy with the same direction and style.
    edges.push({
      ...edge,
      target: addFaceNode(atSource, Boolean(emphasised)),
      drawingControlPoint: undefined,
      lineStyle: edge.lineStyle ?? "solid",
    });
    edges.push({
      ...edge,
      id: `${edge.id}~glued-half`,
      source: addFaceNode(atTarget, Boolean(emphasised)),
      drawingControlPoint: undefined,
      drawingOnly: true,
      alwaysLabel: false,
      suppressSemanticLabel: true,
      compactLabel: "",
    });
  }

  const ghostNodeId = (id: string) =>
    vertexIds.has(id) ? id : `${SPINE_GHOST_PREFIX}${id}`;
  for (const id of layout.ghostChamberIds) {
    nodes.push({
      id: ghostNodeId(id),
      length: 0,
      position: layout.positions.get(id),
      drawingOnly: true,
      hidden: true,
    });
  }
  const cells: SceneCell[] = scene.cells.map((cell) => {
    const lift = layout.cellLifts.get(cell.sourceCellId ?? cell.id);
    if (!lift) return cell;
    return {
      ...cell,
      boundaryNodeIds: lift.boundaryChamberIds.map(ghostNodeId),
      drawingInteriorPoint: lift.centre,
      drawingInteriorRing: undefined,
      coincidentWithCellId: undefined,
    };
  });

  const glued = layout.glued;
  const chamberVertexIds = new Set<string>();
  const addChamberVertex = (id: string) => {
    if (chamberVertexIds.has(id)) return;
    chamberVertexIds.add(id);
    const meta = glued.cubeVertexMeta.get(id);
    nodes.push({
      id: `spine:cv:${id}`,
      length: 0,
      position: glued.positions.get(id),
      drawingOnly: true,
      hidden: !options.showChambers,
      ghost: true,
      colorHint: CHAMBER_EDGE_COLOR[scheme],
      nodeScale: meta?.ideal ? 0.3 : 0.2,
    });
  };
  if (options.showChambers) {
    for (const edge of glued.cubeEdges) {
      addChamberVertex(edge.source);
      addChamberVertex(edge.target);
      edges.push({
        id: `spine:${edge.id}`,
        source: `spine:cv:${edge.source}`,
        target: `spine:cv:${edge.target}`,
        generator: edge.facets[0],
        compactLabel: "",
        colorHint: CHAMBER_EDGE_COLOR[scheme],
        drawingOnly: true,
        faint: true,
        suppressSemanticLabel: true,
      });
    }
  }

  let wallFaceCount = 0;
  if (options.showWalls && selectedWall && wallSystem) {
    const index = wallSystem.walls.indexOf(selectedWall);
    const color = wallStyle(index).color;
    for (const edgeId of selectedWall.edgeIds) {
      for (const face of layout.facesByEdgeId.get(edgeId) ?? []) {
        face.vertexIds.forEach(addChamberVertex);
        wallFaceCount += 1;
        cells.push({
          id: `spine:wall-face:${face.id}`,
          generatorPair: [0, 0],
          boundaryNodeIds: face.vertexIds.map((id) => `spine:cv:${id}`),
          colorHint: color,
          drawingOnly: true,
          // Faces of an ideal chamber reach the sphere at infinity, so a
          // wall is large; a light fill keeps the spine readable through it.
          readabilityRole: "context",
        });
      }
    }
  }

  const gluedCount = layout.gluedEdgeStubs.size;
  return {
    ...scene,
    nodes,
    edges,
    cells,
    wallSegmentCount: 0,
    referenceBallRadius: GLUED_CELLS_SCALE,
    warnings: [
      ...scene.warnings.filter(
        (warning) =>
          !warning.startsWith("The compression, attaching cycles") &&
          !warning.startsWith("Vertices are placed as one chamber orbit"),
      ),
      "Geometric layout: bar X drawn as the spine of the manifold M, in the Klein model. Each vertex is the centre of its chamber in the unit cell D (as in Glued cells); each edge is the geodesic through the centre of the face it crosses.",
      `${gluedCount} edge${gluedCount === 1 ? " leaves" : "s leave"} D; each is drawn as two half-edges ending on faces with the same tag (a and a′), which H glues.`,
      "Each relation 2m-gon is flat: its 2m chamber centres lie in the hyperbolic plane perpendicular to a chamber edge, which pierces it at the drawn centre. Polygons through the boundary of D reach into neighbouring copies of D.",
      ...(options.showWalls && selectedWall && wallSystem
        ? [
            `The selected wall is drawn as the ${wallFaceCount} chamber face${wallFaceCount === 1 ? "" : "s"} its dual edges cross: pieces of reflection planes, so a totally geodesic surface. Faces of D's boundary with the same tag are one face of M.`,
          ]
        : []),
    ],
  };
}
