import { lorentzDot } from "./lorentz";
import type { HyperbolicReflectionData } from "./geometricMode";

type Vector = number[];

/**
 * A vertex of the Coxeter polyhedron in H^3, on the hyperboloid model.
 *
 * Each vertex is cut out by the facets in `facets` (three of them for a
 * simple vertex). `ideal` vertices lie on the light cone: they are points at
 * infinity, the cusps of any cover. Finite vertices are normalised to
 * <v, v> = -1; ideal ones to v_0 = 1.
 */
export interface PolyhedronVertex {
  id: string;
  facets: number[];
  ideal: boolean;
  point: Vector;
}

export interface PolyhedronEdge {
  id: string;
  /** The two facets whose intersection is this edge. */
  facets: [number, number];
  vertexIds: [string, string];
}

export interface PolyhedronFace {
  facet: number;
  /** Vertices in cyclic order around the face. */
  vertexIds: string[];
}

export interface ChamberPolyhedron {
  vertices: PolyhedronVertex[];
  edges: PolyhedronEdge[];
  faces: PolyhedronFace[];
}

const NULL_TOLERANCE = 1e-7;
const INCIDENCE_TOLERANCE = 1e-7;

/**
 * The fundamental chamber of a reflection group in H^3 as a polyhedron.
 *
 * Its vertices are the points (finite or ideal) orthogonal, in the Lorentz
 * form, to three facet normals and on the inner side of every other facet
 * (<v, n_l> <= 0, the repository's outward-normal convention). Faces and
 * edges follow from the incidences. This is exact up to the floating-point
 * normals; incidences are decided with a small tolerance, named here.
 */
export function chamberPolyhedron(
  data: HyperbolicReflectionData,
): ChamberPolyhedron | undefined {
  const normals = data.normals;
  if (normals.length === 0 || normals[0].length !== 4) return undefined;
  const count = normals.length;
  // <v, n>_J = v . (J n): v must be Euclidean-orthogonal to J n.
  const flipped = normals.map((normal) => [
    -normal[0],
    normal[1],
    normal[2],
    normal[3],
  ]);

  const byKey = new Map<string, PolyhedronVertex>();
  for (let a = 0; a < count; a += 1) {
    for (let b = a + 1; b < count; b += 1) {
      for (let c = b + 1; c < count; c += 1) {
        let v = cross4(flipped[a], flipped[b], flipped[c]);
        if (Math.hypot(...v) < 1e-12) continue;
        if (v[0] < 0) v = v.map((x) => -x);
        if (Math.abs(v[0]) < 1e-12) continue;
        const scale = Math.hypot(...v);
        v = v.map((x) => x / scale);
        const q = lorentzDot(v, v);
        if (q > NULL_TOLERANCE) continue; // the three planes meet outside H^3
        const ideal = Math.abs(q) <= NULL_TOLERANCE;
        const point = ideal
          ? v.map((x) => x / v[0])
          : v.map((x) => x / Math.sqrt(-q));
        const inside = normals.every(
          (normal) =>
            lorentzDot(point, normal) <= INCIDENCE_TOLERANCE * norm(point),
        );
        if (!inside) continue;
        const facets = normals
          .map((normal, index) => ({ index, value: lorentzDot(point, normal) }))
          .filter(
            ({ value }) =>
              Math.abs(value) <= INCIDENCE_TOLERANCE * norm(point) * 10,
          )
          .map(({ index }) => index);
        const key = facets.join(",");
        if (!byKey.has(key)) {
          byKey.set(key, { id: `pv${byKey.size}`, facets, ideal, point });
        }
      }
    }
  }
  const vertices = [...byKey.values()];
  if (vertices.length < 4) return undefined;

  const edges: PolyhedronEdge[] = [];
  for (let a = 0; a < count; a += 1) {
    for (let b = a + 1; b < count; b += 1) {
      const onBoth = vertices.filter(
        (vertex) => vertex.facets.includes(a) && vertex.facets.includes(b),
      );
      if (onBoth.length === 2) {
        edges.push({
          id: `pe${a}-${b}`,
          facets: [a, b],
          vertexIds: [onBoth[0].id, onBoth[1].id],
        });
      }
    }
  }

  const faces: PolyhedronFace[] = [];
  for (let facet = 0; facet < count; facet += 1) {
    const onFace = vertices.filter((vertex) => vertex.facets.includes(facet));
    if (onFace.length < 3) continue;
    faces.push({ facet, vertexIds: cyclicOrder(onFace) });
  }
  return { vertices, edges, faces };
}

/** Klein-model coordinates of a hyperboloid or light-cone point. */
export function kleinPoint(point: Vector): [number, number, number] {
  return [point[1] / point[0], point[2] / point[0], point[3] / point[0]];
}

/**
 * The proper orthochronous Lorentz boost taking the timelike unit vector x0
 * to e0 = (1, 0, 0, 0), so the basepoint chamber sits at the Klein origin.
 */
export function boostToOrigin(x0: Vector): number[][] {
  const t = x0[0];
  const s = [x0[1], x0[2], x0[3]];
  const k = 1 / (1 + t);
  return [
    [t, -s[0], -s[1], -s[2]],
    [-s[0], 1 + k * s[0] * s[0], k * s[0] * s[1], k * s[0] * s[2]],
    [-s[1], k * s[1] * s[0], 1 + k * s[1] * s[1], k * s[1] * s[2]],
    [-s[2], k * s[2] * s[0], k * s[2] * s[1], 1 + k * s[2] * s[2]],
  ];
}

function cyclicOrder(vertices: PolyhedronVertex[]): string[] {
  // A face is flat in the Klein model, so its vertices can be ordered by
  // angle about their centroid in the face plane.
  const points = vertices.map((vertex) => kleinPoint(vertex.point));
  const centroid = [0, 1, 2].map(
    (axis) =>
      points.reduce((sum, point) => sum + point[axis], 0) / points.length,
  );
  const u = normalize(sub(points[0], centroid));
  let normal: number[] = [0, 0, 0];
  for (
    let index = 1;
    index < points.length && norm(normal) < 1e-9;
    index += 1
  ) {
    normal = cross3(u, sub(points[index], centroid));
  }
  const w = normalize(cross3(normalize(normal), u));
  return vertices
    .map((vertex, index) => {
      const d = sub(points[index], centroid);
      return { id: vertex.id, angle: Math.atan2(dot(d, w), dot(d, u)) };
    })
    .sort((left, right) => left.angle - right.angle)
    .map(({ id }) => id);
}

/** Generalised cross product: a vector Euclidean-orthogonal to a, b, c in R^4. */
function cross4(a: Vector, b: Vector, c: Vector): Vector {
  const minor = (i: number, j: number, k: number) =>
    a[i] * (b[j] * c[k] - b[k] * c[j]) -
    a[j] * (b[i] * c[k] - b[k] * c[i]) +
    a[k] * (b[i] * c[j] - b[j] * c[i]);
  return [minor(1, 2, 3), -minor(0, 2, 3), minor(0, 1, 3), -minor(0, 1, 2)];
}

function sub(a: number[], b: number[]) {
  return a.map((x, i) => x - b[i]);
}
function dot(a: number[], b: number[]) {
  return a.reduce((sum, x, i) => sum + x * b[i], 0);
}
function norm(a: number[]) {
  return Math.hypot(...a);
}
function normalize(a: number[]) {
  const n = norm(a) || 1;
  return a.map((x) => x / n);
}
function cross3(a: number[], b: number[]) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}
