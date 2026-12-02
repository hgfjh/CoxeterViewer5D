import type { BarXCompressedComplex } from "../compression";
import { computeCuspSections, cuspKey } from "../davis/cuspSections";
import {
  boostToOrigin,
  chamberPolyhedron,
} from "../geometry/chamberPolyhedron";
import type { HyperbolicReflectionData } from "../geometry/geometricMode";

/**
 * First-person view from inside the manifold M = H \ H^3.
 *
 * Every ray is a hyperbolic geodesic x(t) = cosh(t) p + sinh(t) v. It is
 * traced through the fundamental chamber only: when it leaves through
 * facet k, the ray is reflected back across that facet (the next chamber of
 * the tiling is the mirror image of this one) and the cell of M it is in
 * changes from point p to p . s_k, read from the cover's action table. So
 * the picture is the exact tiling of H^3 by chambers, with each chamber
 * labelled by the cell of M it covers; repeated colours are the gluing.
 * This is the approach of Weeks's Curved Spaces and SnapPy's inside view.
 *
 * Coordinates: the hyperboloid model with <x, y> = -x0 y0 + x1 y1 + x2 y2 +
 * x3 y3, boosted so the basepoint chamber's centre is e0 = (1, 0, 0, 0).
 */
export const MAX_FACETS = 8;
export const MAX_IDEAL_VERTICES = 8;
/** Cusp colours are a uniform array; larger indices wrap around. */
export const MAX_CUSP_COLORS = 64;
/** Horoballs are drawn at this fraction of the size at which they touch. */
export const HOROBALL_FRACTION = 0.6;

export interface InsideViewData {
  facetCount: number;
  /** Unit spacelike facet normals, outward (<x, n> <= 0 inside). */
  normals: number[][];
  /** Ideal vertices as null vectors with x0 = 1. */
  idealVertices: number[][];
  pointCount: number;
  /** act[p * facetCount + k] = index of p . s_k. */
  act: Int32Array;
  /** cusp[p * MAX_IDEAL_VERTICES + v] = cusp index of ideal vertex v at p. */
  cusp: Int32Array;
  cuspCount: number;
  /**
   * Horoball size h: the ball at ideal vertex u is {x : -<x, u> <= h}.
   * A drawing choice, see `horoballSize`.
   */
  horoball: number;
  pointIds: string[];
  basePoint: number;
}

export function buildInsideViewData(
  barX: BarXCompressedComplex,
  data: HyperbolicReflectionData,
  basepointId: string,
): InsideViewData | undefined {
  const polyhedron = chamberPolyhedron(data);
  if (!polyhedron) return undefined;
  const facetCount = data.normals.length;
  if (facetCount > MAX_FACETS) return undefined;
  const boost = boostToOrigin(data.basepoint);
  const apply = (vector: number[]) =>
    boost.map((row) =>
      row.reduce((sum, entry, k) => sum + entry * vector[k], 0),
    );
  const normals = data.normals.map(apply);
  const ideal = polyhedron.vertices.filter((vertex) => vertex.ideal);
  if (ideal.length > MAX_IDEAL_VERTICES) return undefined;
  const idealVertices = ideal.map((vertex) => {
    const moved = apply(vertex.point);
    return moved.map((x) => x / moved[0]);
  });

  const pointIds = barX.vertices.map((vertex) => vertex.id);
  const indexOf = new Map(pointIds.map((id, index) => [id, index]));
  const act = new Int32Array(pointIds.length * facetCount).fill(-1);
  for (const edge of barX.geometricEdges) {
    const a = indexOf.get(edge.sourceVertexId)!;
    const b = indexOf.get(edge.targetVertexId)!;
    act[a * facetCount + edge.generator] = b;
    act[b * facetCount + edge.generator] = a;
  }
  const cusps = computeCuspSections(barX, polyhedron.vertices);
  const cuspIndex = new Map(cusps.cusps.map((cusp, index) => [cusp.id, index]));
  const cusp = new Int32Array(pointIds.length * MAX_IDEAL_VERTICES).fill(-1);
  pointIds.forEach((pointId, p) => {
    ideal.forEach((vertex, v) => {
      const id = cusps.cuspIdByVertexAndPoint.get(
        cuspKey(vertex.facets, pointId),
      );
      if (id) cusp[p * MAX_IDEAL_VERTICES + v] = cuspIndex.get(id) ?? -1;
    });
  });
  return {
    facetCount,
    normals,
    idealVertices,
    pointCount: pointIds.length,
    act,
    cusp,
    cuspCount: cusps.cusps.length,
    horoball: horoballSize(idealVertices, normals),
    pointIds,
    basePoint: indexOf.get(basepointId) ?? 0,
  };
}

/**
 * Horoball size for the inside view, a drawing choice.
 *
 * The horoballs {-<x, u> <= h} and {-<x, v> <= h} at distinct ideal points
 * u, v are tangent when h^2 = -<u, v> / 2. The nearest pairs of cusp points
 * in the tiling are among the ideal vertices of the chamber and their
 * mirror images across one facet, so the largest h for which no two
 * horoballs overlap is bounded by the minimum over those pairs. We draw
 * HOROBALL_FRACTION of it: large enough that the cusps hide the region
 * where infinitely many edges converge, small enough that they stay apart.
 */
export function horoballSize(
  idealVertices: number[][],
  normals: number[][],
): number {
  if (idealVertices.length === 0) return 0;
  const reflect = (u: number[], n: number[]) => {
    const c = 2 * lorentz(u, n);
    return u.map((x, i) => x - c * n[i]);
  };
  const images = [
    ...idealVertices,
    ...normals.flatMap((n) =>
      idealVertices
        // A vertex on the mirror is fixed: its image is the same cusp point.
        .filter((u) => Math.abs(lorentz(u, n)) > 1e-9)
        .map((u) => reflect(u, n)),
    ),
  ];
  let smallest = Infinity;
  for (const u of idealVertices) {
    for (const v of images) {
      const product = -lorentz(u, v);
      if (product > 1e-9) smallest = Math.min(smallest, product);
    }
  }
  if (!Number.isFinite(smallest)) return 0.12;
  return HOROBALL_FRACTION * Math.sqrt(smallest / 2);
}

export function lorentz(a: number[], b: number[]) {
  return -a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
}

/**
 * The camera is a Lorentz-orthonormal frame [position, right, up, forward]
 * (columns), plus the cell of M the position is in. Moving keeps the
 * position inside the fundamental chamber by reflecting the whole frame
 * across any facet it crosses and updating the cell.
 */
export interface InsideCamera {
  frame: number[][]; // 4 vectors: position, right, up, forward
  point: number;
}

export function initialCamera(data: InsideViewData): InsideCamera {
  return {
    frame: [
      [1, 0, 0, 0],
      [0, 1, 0, 0],
      [0, 0, 1, 0],
      [0, 0, 0, 1],
    ],
    point: data.basePoint,
  };
}

/** Move `distance` along the frame's axis 1 (right), 2 (up) or 3 (forward). */
export function moveCamera(
  camera: InsideCamera,
  axis: 1 | 2 | 3,
  distance: number,
  data: InsideViewData,
): InsideCamera {
  const [p, ...dirs] = camera.frame;
  const d = dirs[axis - 1];
  const c = Math.cosh(distance);
  const s = Math.sinh(distance);
  // A boost along d: p -> cosh p + sinh d, d -> sinh p + cosh d; the other
  // directions are parallel-transported unchanged.
  const nextP = p.map((x, i) => c * x + s * d[i]);
  const nextD = p.map((x, i) => s * x + c * d[i]);
  const frame = [
    nextP,
    ...dirs.map((dir, i) => (i === axis - 1 ? nextD : dir)),
  ];
  return settleInChamber({ frame, point: camera.point }, data);
}

/** Rotate the view: yaw about up, pitch about right (radians). */
export function turnCamera(
  camera: InsideCamera,
  yaw: number,
  pitch: number,
): InsideCamera {
  const [p, right, up, forward] = camera.frame;
  const rot = (a: number[], b: number[], angle: number) => {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    return [
      a.map((x, i) => c * x + s * b[i]),
      b.map((x, i) => -s * x + c * b[i]),
    ];
  };
  const [r1, f1] = rot(right, forward, yaw);
  const [u2, f2] = rot(up, f1, pitch);
  return { ...camera, frame: orthonormalize([p, r1, u2, f2]) };
}

function settleInChamber(
  camera: InsideCamera,
  data: InsideViewData,
): InsideCamera {
  let { frame, point } = camera;
  for (let guard = 0; guard < 16; guard += 1) {
    let crossed = -1;
    let worst = 1e-9;
    data.normals.forEach((normal, k) => {
      const value = lorentz(frame[0], normal);
      if (value > worst) {
        worst = value;
        crossed = k;
      }
    });
    if (crossed < 0) break;
    const n = data.normals[crossed];
    frame = frame.map((vector) => {
      const t = 2 * lorentz(vector, n);
      return vector.map((x, i) => x - t * n[i]);
    });
    const next = data.act[point * data.facetCount + crossed];
    if (next >= 0) point = next;
    // The whole frame is reflected, so every view ray is reflected with it
    // and the picture is unchanged; only the bookkeeping of the cell moves.
  }
  return { frame: orthonormalize(frame), point };
}

/** Lorentz Gram-Schmidt, so rounding drift never leaves the hyperboloid. */
function orthonormalize(frame: number[][]): number[][] {
  const p = frame[0];
  const pn = Math.sqrt(Math.max(1e-12, -lorentz(p, p)));
  const position = p.map((x) => x / pn);
  const result = [position];
  for (let i = 1; i < 4; i += 1) {
    let v = frame[i].slice();
    const toP = lorentz(v, position);
    v = v.map((x, j) => x + toP * position[j]);
    for (let j = 1; j < result.length; j += 1) {
      const proj = lorentz(v, result[j]);
      v = v.map((x, k) => x - proj * result[j][k]);
    }
    const n = Math.sqrt(Math.max(1e-12, lorentz(v, v)));
    result.push(v.map((x) => x / n));
  }
  return result;
}

export const INSIDE_VERTEX_SHADER = /* glsl */ `
out vec2 vUv;
void main() {
  vUv = position.xy;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

export const INSIDE_FRAGMENT_SHADER = /* glsl */ `
precision highp float;
precision highp int;
precision highp isampler2D;
in vec2 vUv;
out vec4 outColor;

uniform vec4 uNormals[${MAX_FACETS}];
uniform int uFacetCount;
uniform vec4 uIdeal[${MAX_IDEAL_VERTICES}];
uniform int uIdealCount;
uniform mat4 uFrame;          // columns: position, right, up, forward
uniform int uPoint;
uniform float uAspect;
uniform float uFov;           // tan(half vertical field of view)
uniform isampler2D uAct;      // width = facetCount, height = pointCount
uniform isampler2D uCusp;     // width = ${MAX_IDEAL_VERTICES}, height = pointCount
uniform vec3 uFacetColors[${MAX_FACETS}];
uniform vec3 uBackground;
uniform vec3 uEdgeColor;
uniform float uEdgeWidth;
uniform float uHoroball;
uniform int uMaxCrossings;
uniform float uMaxDistance;

float ldot(vec4 a, vec4 b) { return -a.x * b.x + dot(a.yzw, b.yzw); }

uniform vec3 uCuspColors[${MAX_CUSP_COLORS}];

vec3 cuspColor(int index) {
  return uCuspColors[index % ${MAX_CUSP_COLORS}];
}

void main() {
  vec4 p = uFrame[0];
  vec3 dir = normalize(vec3(vUv.x * uAspect * uFov, vUv.y * uFov, 1.0));
  vec4 v = normalize(dir.x * uFrame[1] + dir.y * uFrame[2] + dir.z * uFrame[3]);
  v = v / sqrt(max(1e-12, ldot(v, v)));
  int point = uPoint;
  float travelled = 0.0;
  vec3 tint = vec3(0.0);
  float tintAlpha = 0.0;
  vec3 hitColor = uBackground;
  bool hit = false;

  for (int step = 0; step < 96; step++) {
    if (step >= uMaxCrossings) break;
    // Nearest horoball in this chamber (cusps of M).
    float tHoro = 1e9;
    int horoVertex = -1;
    for (int i = 0; i < ${MAX_IDEAL_VERTICES}; i++) {
      if (i >= uIdealCount) break;
      float a = -ldot(p, uIdeal[i]);
      float b = -ldot(v, uIdeal[i]);
      // -<x(t), u> = a cosh t + b sinh t = h; solve for the entry time.
      float h = uHoroball;
      if (a <= h) { tHoro = 0.0; horoVertex = i; break; }
      float A = a + b;
      float B = a - b;
      // A e^t + B e^-t = 2h  ->  A y^2 - 2h y + B = 0, y = e^t.
      float disc = h * h - A * B;
      if (disc >= 0.0 && A != 0.0) {
        float y = (h - sqrt(disc)) / A;
        if (y > 1.0) {
          float t = log(y);
          if (t < tHoro) { tHoro = t; horoVertex = i; }
        }
      }
    }
    // Exit facet: <x(t), n> = a cosh t + b sinh t = 0 with a < 0 inside.
    float tExit = 1e9;
    int exitFacet = -1;
    for (int k = 0; k < ${MAX_FACETS}; k++) {
      if (k >= uFacetCount) break;
      float a = ldot(p, uNormals[k]);
      float b = ldot(v, uNormals[k]);
      if (b > 1e-7) {
        float r = -a / b;
        if (r < 1.0) {
          float t = 0.5 * log((1.0 + r) / max(1e-12, 1.0 - r));
          if (t > 1e-5 && t < tExit) { tExit = t; exitFacet = k; }
        }
      }
    }
    if (horoVertex >= 0 && tHoro <= tExit) {
      int c = texelFetch(uCusp, ivec2(horoVertex, point), 0).r;
      travelled += tHoro;
      // Shade by the angle between the ray and the horosphere's normal. At
      // the hit x with tangent w, the normal is -u - <u, x> x, of length
      // |<u, x>|, and <w, normal> = -<w, u>; so cos = |<w, u>| / |<x, u>|.
      vec4 xh = cosh(tHoro) * p + sinh(tHoro) * v;
      vec4 wh = sinh(tHoro) * p + cosh(tHoro) * v;
      vec4 u = uIdeal[horoVertex];
      float facing = clamp(abs(ldot(wh, u)) / max(1e-6, abs(ldot(xh, u))), 0.0, 1.0);
      vec3 base = c >= 0 ? cuspColor(c) : vec3(0.6);
      hitColor = base * (0.5 + 0.5 * facing);
      hit = true;
      break;
    }
    if (exitFacet < 0 || travelled + tExit > uMaxDistance) break;
    vec4 x = cosh(tExit) * p + sinh(tExit) * v;
    vec4 w = sinh(tExit) * p + cosh(tExit) * v;
    travelled += tExit;
    // An edge of the chamber: the crossing point is also close to another
    // facet. sinh(distance) = |<x, n_j>| for a unit normal.
    float nearest = 1e9;
    for (int j = 0; j < ${MAX_FACETS}; j++) {
      if (j >= uFacetCount || j == exitFacet) continue;
      nearest = min(nearest, abs(ldot(x, uNormals[j])));
    }
    if (nearest < sinh(uEdgeWidth)) {
      hitColor = uEdgeColor;
      hit = true;
      break;
    }
    // Faces are faint coloured veils, one colour per generator. Far tiles
    // shrink below a pixel, where their veils would only add noise, so the
    // veil fades with hyperbolic distance.
    float veil = 0.06 * (1.0 - tintAlpha) * exp(-0.45 * travelled);
    tint += veil * uFacetColors[exitFacet];
    tintAlpha += veil;
    // Reflect back into the fundamental chamber and move to the next cell.
    vec4 n = uNormals[exitFacet];
    p = x - 2.0 * ldot(x, n) * n;
    v = w - 2.0 * ldot(w, n) * n;
    int next = texelFetch(uAct, ivec2(exitFacet, point), 0).r;
    if (next >= 0) point = next;
  }
  // Fog by hyperbolic distance: far tiles fade into the background.
  float fog = hit ? exp(-0.3 * travelled) : 0.0;
  vec3 color = mix(uBackground, hitColor, fog);
  color = mix(color, tint / max(tintAlpha, 1e-4), tintAlpha * 0.6);
  outColor = vec4(color, 1.0);
}
`;
