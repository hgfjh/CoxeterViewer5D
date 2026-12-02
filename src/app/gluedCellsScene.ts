import type { CoverCompressionResult } from "../compression";
import {
  computeCuspSections,
  cuspKey,
  type CuspSectionsResult,
} from "../davis/cuspSections";
import { stubTagLabel, type UnitCellStub } from "../davis/unitCell";
import {
  boostToOrigin,
  chamberPolyhedron,
  kleinPoint,
  type ChamberPolyhedron,
} from "../geometry/chamberPolyhedron";
import { buildHyperbolicReflectionData } from "../geometry/geometricMode";
import type {
  SceneCell,
  SceneEdge,
  SceneGenerator,
  SceneNode,
} from "../render/SceneView";
import { cuspColor } from "../render/cuspPalette";
import { GLUING_TAG_PALETTE, type UnitCellBase } from "./unitCellScene";

/**
 * The primal picture of a cover of an H^3 reflection group: the chambers of
 * the unit cell D drawn as the actual polyhedra they are (for the ideal cube,
 * 24 ideal cubes), in the Klein model, where geodesic faces are flat and
 * ideal vertices lie on the sphere at infinity. bar X and the Davis complex
 * are the dual of this picture: cube <-> vertex, face <-> generator edge,
 * cube edge <-> relation 2m-gon, ideal vertex <-> cusp.
 *
 * Positions are exact up to floating point (they are the Lorentzian
 * reflection data pushed to the Klein model after a boost that puts the
 * basepoint chamber at the origin). Gluings come from the unit cell.
 */
export const GLUED_CELLS_SCALE = 8;

export interface GluedCellsBase {
  unavailableReason?: string;
  polyhedron?: ChamberPolyhedron;
  /** Klein positions (scaled) for cube vertices and chamber centres. */
  positions: Map<string, [number, number, number]>;
  cubeVertexIdsByChamber: Map<string, string[]>;
  cubeVertexMeta: Map<
    string,
    { ideal: boolean; cuspId?: string; facets: number[] }
  >;
  cubeEdges: Array<{
    id: string;
    source: string;
    target: string;
    facets: [number, number];
  }>;
  boundaryFaces: Array<{
    id: string;
    chamberId: string;
    facet: number;
    vertexIds: string[];
    stub: UnitCellStub;
  }>;
  cusps?: CuspSectionsResult;
  warnings: string[];
}

const cache = new WeakMap<CoverCompressionResult, GluedCellsBase>();

export function cachedGluedCellsBase(
  cover: CoverCompressionResult,
  unitBase: UnitCellBase,
): GluedCellsBase {
  let base = cache.get(cover);
  if (!base) {
    base = buildGluedCellsBase(cover, unitBase);
    cache.set(cover, base);
  }
  return base;
}

export function gluedCellsAvailability(
  cover: CoverCompressionResult | undefined,
): { ok: boolean; reason?: string } {
  if (!cover) return { ok: false, reason: "Load a cover to see its cells." };
  const geometry = cover.barX.sourceSystem.geometry;
  if (!geometry || geometry.dimension !== 3) {
    return {
      ok: false,
      reason:
        "Glued cells need reflection data in H^3; this example has none or lives in another dimension.",
    };
  }
  return { ok: true };
}

export function buildGluedCellsBase(
  cover: CoverCompressionResult,
  unitBase: UnitCellBase,
): GluedCellsBase {
  const empty = (reason: string): GluedCellsBase => ({
    unavailableReason: reason,
    positions: new Map(),
    cubeVertexIdsByChamber: new Map(),
    cubeVertexMeta: new Map(),
    cubeEdges: [],
    boundaryFaces: [],
    warnings: [reason],
  });
  const availability = gluedCellsAvailability(cover);
  if (!availability.ok) return empty(availability.reason!);
  const unitCell = unitBase.unitCell;
  if (!unitCell) {
    return empty(unitBase.unavailableReason ?? "The unit cell is unavailable.");
  }
  const reflection = buildHyperbolicReflectionData(cover.barX.sourceSystem);
  if (!reflection.ok || !reflection.data) {
    return empty("The reflection data did not validate.");
  }
  const data = reflection.data;
  const polyhedron = chamberPolyhedron(data);
  if (!polyhedron) return empty("The chamber polyhedron could not be built.");

  const boost = boostToOrigin(data.basepoint);
  // rho(w) for each chamber word, memoised by prefix: chamber words share
  // long prefixes, so this is one matrix product per chamber.
  const matrixByWord = new Map<string, number[][]>([["", boost]]);
  const matrixFor = (word: readonly number[]): number[][] => {
    const key = word.join(".");
    const cached = matrixByWord.get(key);
    if (cached) return cached;
    const prefix = matrixFor(word.slice(0, -1));
    const next = mul(prefix, data.reflectionMatrices[word[word.length - 1]]);
    matrixByWord.set(key, next);
    return next;
  };
  const toScene = (point: number[]): [number, number, number] =>
    kleinPoint(point).map((x) => x * GLUED_CELLS_SCALE) as [
      number,
      number,
      number,
    ];

  const cusps = computeCuspSections(cover.barX, polyhedron.vertices);
  const positions = new Map<string, [number, number, number]>();
  const cubeVertexIdsByChamber = new Map<string, string[]>();
  const cubeVertexMeta = new Map<
    string,
    { ideal: boolean; cuspId?: string; facets: number[] }
  >();
  const vertexIdByKey = new Map<string, string>();
  const vertexKey = (p: [number, number, number]) =>
    p.map((x) => Math.round(x * 1e4)).join(",");

  for (const chamber of unitCell.chambers) {
    if (chamber.role === "copy") continue;
    const matrix = matrixFor(chamber.word);
    positions.set(chamber.id, toScene(apply(matrix, data.basepoint)));
    if (chamber.role !== "representative") continue;
    const ids: string[] = [];
    for (const vertex of polyhedron.vertices) {
      const moved = apply(matrix, vertex.point);
      const position = toScene(moved);
      const key = vertexKey(position);
      let id = vertexIdByKey.get(key);
      if (!id) {
        id = `gv:${vertexIdByKey.size}`;
        vertexIdByKey.set(key, id);
        positions.set(id, position);
        cubeVertexMeta.set(id, {
          ideal: vertex.ideal,
          facets: vertex.facets,
          cuspId: vertex.ideal
            ? cusps.cuspIdByVertexAndPoint.get(
                cuspKey(vertex.facets, chamber.pointId),
              )
            : undefined,
        });
      }
      ids.push(id);
    }
    cubeVertexIdsByChamber.set(chamber.id, ids);
  }

  const indexOfVertex = new Map(
    polyhedron.vertices.map((vertex, index) => [vertex.id, index]),
  );
  const edgeSeen = new Set<string>();
  const cubeEdges: GluedCellsBase["cubeEdges"] = [];
  for (const [chamberId, ids] of cubeVertexIdsByChamber) {
    for (const edge of polyhedron.edges) {
      const a = ids[indexOfVertex.get(edge.vertexIds[0])!];
      const b = ids[indexOfVertex.get(edge.vertexIds[1])!];
      const key = [a, b].sort().join("~");
      if (edgeSeen.has(key)) continue;
      edgeSeen.add(key);
      cubeEdges.push({
        id: `ge:${chamberId}:${edge.id}`,
        source: a,
        target: b,
        facets: edge.facets,
      });
    }
  }

  // A face of a chamber in D is on the boundary of D exactly when the
  // corresponding Davis edge is a gluing stub; interior faces are shared by
  // two chambers of D and are left undrawn (their edges remain).
  const stubByChamberFacet = new Map(
    unitCell.stubs.map((stub) => [
      `${stub.fromChamberId}|${stub.generator}`,
      stub,
    ]),
  );
  const boundaryFaces: GluedCellsBase["boundaryFaces"] = [];
  for (const [chamberId, ids] of cubeVertexIdsByChamber) {
    for (const face of polyhedron.faces) {
      const stub = stubByChamberFacet.get(`${chamberId}|${face.facet}`);
      if (!stub) continue;
      boundaryFaces.push({
        id: `gf:${chamberId}:${face.facet}`,
        chamberId,
        facet: face.facet,
        vertexIds: face.vertexIds.map((id) => ids[indexOfVertex.get(id)!]),
        stub,
      });
    }
  }

  return {
    polyhedron,
    positions,
    cubeVertexIdsByChamber,
    cubeVertexMeta,
    cubeEdges,
    boundaryFaces,
    cusps,
    warnings: [
      "Glued cells: the unit cell's chambers drawn as polyhedra in the Klein model; faces of the same colour and tag are glued.",
    ],
  };
}

export interface GluedCellsSceneOptions {
  showDual: boolean;
  selectedNodeId?: string;
  selectedCellId?: string;
  colorScheme?: "light" | "dark";
}

const CUBE_EDGE_COLOR = { light: "#475569", dark: "#94a3b8" } as const;

export function buildGluedCellsScene(
  base: GluedCellsBase,
  unitBase: UnitCellBase,
  options: GluedCellsSceneOptions,
): {
  nodes: SceneNode[];
  edges: SceneEdge[];
  cells: SceneCell[];
  generators: SceneGenerator[];
  warnings: string[];
  referenceBallRadius?: number;
} {
  const unitCell = unitBase.unitCell;
  if (base.unavailableReason || !unitCell) {
    return {
      nodes: [],
      edges: [],
      cells: [],
      generators: unitBase.generators,
      warnings: base.warnings,
    };
  }
  const scheme = options.colorScheme ?? "light";
  const tagPalette = GLUING_TAG_PALETTE[scheme];
  const dual = options.showDual;
  const selectedChamber = options.selectedNodeId
    ? unitBase.chamberById.get(options.selectedNodeId)
    : undefined;
  const selectedFace = base.boundaryFaces.find(
    (face) => face.id === options.selectedCellId,
  );
  // The selected face and its partner are emphasised; so are the boundary
  // faces of a selected cube and their partners.
  const focusStubIds = new Set<string>();
  if (selectedFace) {
    focusStubIds.add(selectedFace.stub.id);
    focusStubIds.add(selectedFace.stub.partnerStubId);
  }
  if (selectedChamber?.role === "representative") {
    for (const face of base.boundaryFaces) {
      if (face.chamberId !== selectedChamber.id) continue;
      focusStubIds.add(face.stub.id);
      focusStubIds.add(face.stub.partnerStubId);
    }
  }

  const nodes: SceneNode[] = [];
  for (const [id, meta] of base.cubeVertexMeta) {
    const cuspIndex = meta.cuspId ? Number(meta.cuspId.slice(4)) - 1 : 0;
    nodes.push({
      id,
      label: meta.cuspId ? `cusp ${meta.cuspId.slice(4)}` : undefined,
      // Under the dual overlay the cube layer steps back: cusp colours stay,
      // their labels go, so the bar X labels can be read.
      compactLabel: meta.cuspId && !dual ? `c${meta.cuspId.slice(4)}` : "",
      length: 0,
      position: base.positions.get(id),
      drawingOnly: true,
      colorHint: meta.ideal
        ? cuspColor(cuspIndex, scheme)
        : CUBE_EDGE_COLOR[scheme],
      nodeScale: meta.ideal ? (dual ? 0.5 : 0.7) : 0.35,
      labelTone: "muted",
      labelScale: 0.8,
      labelPriority: 100,
    });
  }
  // Chamber centres carry the cube's bar X vertex label; they are the
  // vertices of the dual complex.
  for (const chamber of unitCell.chambers) {
    if (chamber.role === "copy") continue;
    const representative = chamber.role === "representative";
    if (!representative && !options.showDual) continue;
    const label = unitBase.labelByPoint.get(chamber.pointId) ?? chamber.pointId;
    nodes.push({
      id: chamber.id,
      label: representative ? label : `≡ ${label}`,
      // Ghost chambers outside D repeat labels already shown on D; naming
      // them all buried the dual complex.
      compactLabel: representative ? label : "",
      length: chamber.word.length,
      position: base.positions.get(chamber.id),
      ghost: !representative,
      labelTone: representative ? undefined : "muted",
      nodeScale: representative ? 0.8 : 0.5,
      alwaysLabel: representative || undefined,
      labelPriority: representative ? 4_000 - chamber.word.length : 500,
    });
  }

  const edges: SceneEdge[] = base.cubeEdges.map((edge) => ({
    id: edge.id,
    source: edge.source,
    target: edge.target,
    generator: edge.facets[0],
    compactLabel: "",
    colorHint: CUBE_EDGE_COLOR[scheme],
    drawingOnly: true,
    faint: dual || undefined,
  }));

  const cells: SceneCell[] = [];
  for (const face of base.boundaryFaces) {
    const color = tagPalette[face.stub.pairIndex % tagPalette.length];
    const focus = focusStubIds.has(face.stub.id);
    cells.push({
      id: face.id,
      generatorPair: [face.facet, face.facet],
      boundaryNodeIds: face.vertexIds,
      colorHint: color,
      readabilityRole: focus ? "focus" : undefined,
      // Under the dual overlay, faces become outlines (filled on hover).
      outlineOnly: dual && !focus ? true : undefined,
    });
    // The tag sits at the face centre, so a and a' are read off the faces
    // that are glued.
    const centre = average(face.vertexIds.map((id) => base.positions.get(id)!));
    const tag = stubTagLabel(face.stub);
    nodes.push({
      id: `gt:${face.id}`,
      label: tag,
      compactLabel: tag,
      length: 0,
      position: centre,
      drawingOnly: true,
      labelTone: "accent",
      colorHint: color,
      nodeScale: focus ? 0.8 : 0.45,
      hidden: dual && !focus ? true : undefined,
      alwaysLabel: focus || undefined,
      labelScale: focus ? 1.2 : 0.95,
      labelPriority: focus ? 5_000 : 2_000 - face.stub.pairIndex,
    });
  }

  if (options.showDual) {
    for (const edge of unitCell.edges) {
      if (edge.role === "copy") continue;
      const label =
        unitBase.generators[edge.generator]?.label ?? `s${edge.generator}`;
      edges.push({
        id: `gd:${edge.id}`,
        source: edge.source,
        target: edge.target,
        generator: edge.generator,
        compactLabel:
          edge.role === "tree" || edge.role === "internal" ? label : "",
        lineStyle: edge.role === "stub" ? "dashed" : undefined,
        faint: edge.role === "outside" || undefined,
      });
    }
    for (const cell of unitCell.cells) {
      cells.push({
        id: `gd:${cell.id}`,
        generatorPair: cell.generatorPair,
        boundaryNodeIds: cell.boundaryChamberIds,
        sourceCellId: cell.id,
        // The dual's relation polygons are what this overlay is for, so they
        // are filled; the cube faces behind them are outlines.
        readabilityRole:
          cell.id === options.selectedCellId ? "focus" : "context",
      });
    }
  }

  return {
    nodes,
    edges,
    cells,
    generators: unitBase.generators,
    warnings: base.warnings,
    referenceBallRadius: GLUED_CELLS_SCALE,
  };
}

export function gluedCellsBadge(base: GluedCellsBase): string | undefined {
  if (base.unavailableReason) return undefined;
  const cubes = base.cubeVertexIdsByChamber.size;
  const cusps = base.cusps?.cusps.length ?? 0;
  const pairs = new Set(base.boundaryFaces.map((face) => face.stub.pairIndex))
    .size;
  return cusps > 0
    ? `${cubes} cells, ${pairs} face pairings, ${cusps} cusps (Klein model)`
    : `${cubes} cells, ${pairs} face pairings (Klein model)`;
}

function mul(a: number[][], b: number[][]): number[][] {
  return a.map((row) =>
    b[0].map((_, j) => row.reduce((sum, entry, k) => sum + entry * b[k][j], 0)),
  );
}

function apply(matrix: number[][], vector: number[]): number[] {
  return matrix.map((row) =>
    row.reduce((sum, entry, k) => sum + entry * vector[k], 0),
  );
}

function average(
  points: Array<[number, number, number]>,
): [number, number, number] {
  const sum = points.reduce(
    (acc, point) => [acc[0] + point[0], acc[1] + point[1], acc[2] + point[2]],
    [0, 0, 0],
  );
  return [
    sum[0] / points.length,
    sum[1] / points.length,
    sum[2] / points.length,
  ];
}
