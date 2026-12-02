import type { BarXCompressedComplex } from "../compression";
import type { PolyhedronVertex } from "../geometry/chamberPolyhedron";

/**
 * Cusp cross-sections of a cover M = H \ H^3 of an ideal Coxeter polyhedron.
 *
 * An ideal vertex v of the chamber with facets T = {a, b, c} is a cusp of the
 * orbifold. A horosphere at v meets the chambers around v in a tiling by
 * Euclidean triangles with angles pi/m_ab, pi/m_bc, pi/m_ca (they sum to pi
 * because v is ideal). In the cover, the chambers around one cusp are the
 * points of one orbit of the subgroup <T> acting on H \ W, so each cusp
 * cross-section is that orbit's triangles glued along their sides. The
 * development below places one triangle per point by reflecting across
 * sides along a spanning tree; the remaining adjacencies are side pairings.
 *
 * Everything here is exact combinatorics from the finite action; the
 * triangle shapes are the exact Euclidean similarity class.
 */
export interface CuspTriangle {
  pointId: string;
  /** Corner positions keyed by the pair of facets meeting there ("a,b"). */
  corners: Record<string, [number, number]>;
}

export interface CuspSide {
  /** The facet (generator) whose horosphere trace this side is. */
  generator: number;
  pointId: string;
  neighborPointId: string;
  /** Gluing tag when the side is on the outline of the development. */
  tag?: string;
  primed?: boolean;
  from: [number, number];
  to: [number, number];
}

export interface CuspSection {
  id: string;
  /** Facets meeting at the ideal vertex. */
  facets: [number, number, number];
  vertexType: string;
  triangles: CuspTriangle[];
  sides: CuspSide[];
  /** Orientable cross-section (a torus) versus a Klein bottle. */
  orientable: boolean;
}

export interface CuspSectionsResult {
  cusps: CuspSection[];
  /** Map from `${idealVertexFacets}|${pointId}` to the cusp id. */
  cuspIdByVertexAndPoint: Map<string, string>;
}

export function cuspKey(facets: readonly number[], pointId: string) {
  return `${[...facets].sort((a, b) => a - b).join(",")}|${pointId}`;
}

export function computeCuspSections(
  barX: BarXCompressedComplex,
  idealVertices: readonly PolyhedronVertex[],
): CuspSectionsResult {
  const coxeter = barX.sourceSystem.coxeterMatrix;
  // p . s as a lookup table from the bar X edges (each generator acts as a
  // fixed-point-free involution on the points of a torsion-free cover).
  const act = new Map<string, string>();
  for (const edge of barX.geometricEdges) {
    act.set(`${edge.sourceVertexId}|${edge.generator}`, edge.targetVertexId);
    act.set(`${edge.targetVertexId}|${edge.generator}`, edge.sourceVertexId);
  }
  const pointIds = barX.vertices.map((vertex) => vertex.id);
  const cusps: CuspSection[] = [];
  const cuspIdByVertexAndPoint = new Map<string, string>();

  const types = idealVertices
    .filter((vertex) => vertex.ideal && vertex.facets.length === 3)
    .map((vertex) => [...vertex.facets].sort((a, b) => a - b))
    .sort((left, right) => left.join(",").localeCompare(right.join(",")));

  for (const facets of types) {
    const [a, b, c] = facets as [number, number, number];
    const angle = (i: number, j: number) => {
      const m = coxeter[i][j];
      return Math.PI / (typeof m === "number" ? m : Infinity);
    };
    // Base triangle with corners V_ab, V_bc, V_ca; side t joins the two
    // corners whose pairs contain t. Side lengths by the law of sines.
    const sideA = Math.sin(angle(b, c));
    const vab: [number, number] = [0, 0];
    const vca: [number, number] = [sideA, 0];
    const sideB = Math.sin(angle(c, a));
    const theta = angle(a, b);
    const vbc: [number, number] = [
      sideB * Math.cos(theta),
      sideB * Math.sin(theta),
    ];
    const pairKey = (i: number, j: number) =>
      [i, j].sort((x, y) => x - y).join(",");
    const base: Record<string, [number, number]> = {
      [pairKey(a, b)]: vab,
      [pairKey(b, c)]: vbc,
      [pairKey(c, a)]: vca,
    };
    const typeLabel = facets
      .map((facet) => barX.sourceSystem.generators[facet].label)
      .join(", ");

    const seen = new Set<string>();
    for (const start of pointIds) {
      if (seen.has(start)) continue;
      const id = `cusp${cusps.length + 1}`;
      const corners = new Map<string, Record<string, [number, number]>>();
      const parity = new Map<string, number>();
      corners.set(start, base);
      parity.set(start, 0);
      const treeSides = new Set<string>();
      // Best-first development: always place the unplaced triangle whose
      // centroid is nearest the first one. Breadth-first order made thin,
      // hourglass-shaped domains; this grows a compact, roughly round one
      // (for six triangles, the hexagon around a corner).
      const frontier: Array<{
        from: string;
        next: string;
        t: number;
        corners: Record<string, [number, number]>;
        distance: number;
      }> = [];
      const pushFrontier = (point: string) => {
        for (const t of facets) {
          const next = act.get(`${point}|${t}`);
          if (!next || corners.has(next)) continue;
          const reflected = reflectAcross(corners.get(point)!, t, facets);
          frontier.push({
            from: point,
            next,
            t,
            corners: reflected,
            distance: Math.hypot(...centroid(reflected)),
          });
        }
      };
      const place = (point: string) => {
        seen.add(point);
        cuspIdByVertexAndPoint.set(cuspKey(facets, point), id);
        pushFrontier(point);
      };
      place(start);
      while (frontier.length > 0) {
        let best = 0;
        for (let i = 1; i < frontier.length; i += 1) {
          if (frontier[i].distance < frontier[best].distance - 1e-12) best = i;
        }
        const candidate = frontier.splice(best, 1)[0];
        if (corners.has(candidate.next)) continue;
        corners.set(candidate.next, candidate.corners);
        parity.set(candidate.next, 1 - parity.get(candidate.from)!);
        treeSides.add(sideKey(candidate.from, candidate.next, candidate.t));
        place(candidate.next);
      }
      // Each reflection reverses orientation; an adjacency between two
      // triangles of the same parity is an odd cycle of reflections, so the
      // cross-section is one-sided (a Klein bottle).
      let orientable = true;
      for (const point of corners.keys()) {
        for (const t of facets) {
          const next = act.get(`${point}|${t}`);
          if (next && parity.get(next) === parity.get(point))
            orientable = false;
        }
      }

      const triangles: CuspTriangle[] = [...corners].map(
        ([pointId, cornerMap]) => ({ pointId, corners: cornerMap }),
      );
      const sides: CuspSide[] = [];
      const tagByPair = new Map<string, string>();
      let tagIndex = 0;
      for (const triangle of triangles) {
        for (const t of facets) {
          const neighbor = act.get(`${triangle.pointId}|${t}`);
          if (!neighbor) continue;
          const [from, to] = sideEndpoints(triangle.corners, t, facets);
          const key = sideKey(triangle.pointId, neighbor, t);
          const glued =
            !treeSides.has(key) &&
            !sameSegment(
              [from, to],
              sideEndpoints(corners.get(neighbor)!, t, facets),
            );
          let tag: string | undefined;
          let primed: boolean | undefined;
          if (glued) {
            const existing = tagByPair.get(key);
            if (existing) {
              tag = existing;
              primed = true;
            } else {
              tag = cuspTag(tagIndex);
              tagIndex += 1;
              tagByPair.set(key, tag);
              primed = false;
            }
          }
          sides.push({
            generator: t,
            pointId: triangle.pointId,
            neighborPointId: neighbor,
            tag,
            primed,
            from,
            to,
          });
        }
      }
      cusps.push({
        id,
        facets: [a, b, c],
        vertexType: typeLabel,
        triangles,
        sides,
        orientable,
      });
    }
  }
  return { cusps, cuspIdByVertexAndPoint };
}

function cuspTag(index: number) {
  const letters = "ABCDFGHJKLMNPQRSTUVWXYZ";
  return index < letters.length
    ? letters[index]
    : `${letters[index % letters.length]}${Math.floor(index / letters.length)}`;
}

function sideKey(p: string, q: string, generator: number) {
  return `${[p, q].sort().join("~")}#${generator}`;
}

function sideEndpoints(
  corners: Record<string, [number, number]>,
  t: number,
  facets: readonly number[],
): [[number, number], [number, number]] {
  const others = facets.filter((facet) => facet !== t);
  const key = (i: number, j: number) => [i, j].sort((x, y) => x - y).join(",");
  return [corners[key(t, others[0])], corners[key(t, others[1])]];
}

/** Reflect a triangle across its side t (the trace of facet t). */
function reflectAcross(
  corners: Record<string, [number, number]>,
  t: number,
  facets: readonly number[],
): Record<string, [number, number]> {
  const [p, q] = sideEndpoints(corners, t, facets);
  const dx = q[0] - p[0];
  const dy = q[1] - p[1];
  const length2 = dx * dx + dy * dy;
  const result: Record<string, [number, number]> = {};
  for (const [key, point] of Object.entries(corners)) {
    const s = ((point[0] - p[0]) * dx + (point[1] - p[1]) * dy) / length2;
    const foot: [number, number] = [p[0] + s * dx, p[1] + s * dy];
    result[key] = [2 * foot[0] - point[0], 2 * foot[1] - point[1]];
  }
  return result;
}

function sameSegment(
  left: [[number, number], [number, number]],
  right: [[number, number], [number, number]],
) {
  const close = (u: [number, number], v: [number, number]) =>
    Math.hypot(u[0] - v[0], u[1] - v[1]) < 1e-9;
  return (
    (close(left[0], right[0]) && close(left[1], right[1])) ||
    (close(left[0], right[1]) && close(left[1], right[0]))
  );
}

function centroid(corners: Record<string, [number, number]>): [number, number] {
  const points = Object.values(corners);
  return [
    points.reduce((sum, point) => sum + point[0], 0) / points.length,
    points.reduce((sum, point) => sum + point[1], 0) / points.length,
  ];
}
