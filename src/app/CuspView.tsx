import { memo, useMemo, type CSSProperties } from "react";
import type { CuspSection } from "../davis/cuspSections";
import { cuspColor } from "../render/cuspPalette";
import { generatorColor, type SceneGenerator } from "../render/SceneView";

/**
 * Cusp cross-sections, one card per cusp. Each card is the development of
 * the horosphere section: one Euclidean triangle per chamber around the
 * cusp, laid out by reflecting across shared sides. Sides on the outline
 * carry paired tags (A and A' are glued); the result is the fundamental
 * domain of a torus (or Klein bottle) with side pairings.
 */
export interface CuspViewProps {
  cusps: CuspSection[];
  generators: readonly SceneGenerator[];
  labelByPoint: Map<string, string>;
  colorScheme: "light" | "dark";
  selectedPointId?: string;
  onSelectPoint: (pointId: string) => void;
}

export function CuspView(props: CuspViewProps) {
  const { cusps, generators, colorScheme } = props;
  const colors = useMemo(
    () =>
      generators.map((_, index) =>
        generatorColor([...generators], index, colorScheme),
      ),
    [colorScheme, generators],
  );
  const triangleTotal = cusps.reduce(
    (sum, cusp) => sum + cusp.triangles.length,
    0,
  );
  return (
    <section className="cell-atlas cusp-view" aria-label="Cusp cross-sections">
      <header className="cell-atlas-header">
        <p className="cell-atlas-caption">
          Each cusp's horosphere section, developed from one triangle per
          chamber around it. Sides with the same letter are glued (A to A′).
          {` ${cusps.length} cusps, ${triangleTotal} triangles.`}
        </p>
      </header>
      <div className="cell-atlas-scroll">
        <div className="cell-atlas-grid cusp-view-grid">
          {cusps.map((cusp, index) => (
            <CuspCard
              key={cusp.id}
              cusp={cusp}
              accent={cuspColor(index, colorScheme)}
              colors={colors}
              labelByPoint={props.labelByPoint}
              selectedPointId={props.selectedPointId}
              onSelectPoint={props.onSelectPoint}
            />
          ))}
        </div>
      </div>
    </section>
  );
}

const CuspCard = memo(function CuspCard(props: {
  cusp: CuspSection;
  /** The cusp's colour, shared with the Glued cells and Inside views. */
  accent: string;
  colors: string[];
  labelByPoint: Map<string, string>;
  selectedPointId?: string;
  onSelectPoint: (pointId: string) => void;
}) {
  const { cusp, colors } = props;
  const geometry = useMemo(() => {
    const points = cusp.triangles.flatMap((triangle) =>
      Object.values(triangle.corners),
    );
    const xs = points.map((point) => point[0]);
    const ys = points.map((point) => point[1]);
    const minX = Math.min(...xs);
    const minY = Math.min(...ys);
    const span = Math.max(Math.max(...xs) - minX, Math.max(...ys) - minY) || 1;
    const size = 220;
    const pad = 14;
    const scale = (size - 2 * pad) / span;
    const map = (point: [number, number]): [number, number] => [
      pad + (point[0] - minX) * scale,
      // SVG y runs downward.
      size - pad - (point[1] - minY) * scale,
    ];
    return { map, size, labelSize: cusp.triangles.length > 12 ? 6 : 8 };
  }, [cusp]);
  const { map, size } = geometry;
  return (
    <figure
      className="cell-atlas-card cusp-view-card"
      style={{ "--cusp-color": props.accent } as CSSProperties}
    >
      <svg
        className="cell-atlas-svg"
        viewBox={`0 0 ${size} ${size}`}
        role="img"
        aria-label={`Cusp ${cusp.id.slice(4)}: ${cusp.triangles.length} triangles at the ideal vertex ${cusp.vertexType}`}
      >
        {cusp.triangles.map((triangle) => {
          const corners = Object.values(triangle.corners).map(map);
          const selected = triangle.pointId === props.selectedPointId;
          const centre = [
            (corners[0][0] + corners[1][0] + corners[2][0]) / 3,
            (corners[0][1] + corners[1][1] + corners[2][1]) / 3,
          ];
          return (
            <g
              key={triangle.pointId}
              className="cusp-view-triangle"
              data-selected={selected || undefined}
              onClick={() => props.onSelectPoint(triangle.pointId)}
            >
              <polygon
                className="cell-atlas-fill"
                points={corners.map((corner) => corner.join(",")).join(" ")}
              />
              <text
                className="cell-atlas-vertex-label"
                x={centre[0]}
                y={centre[1]}
                fontSize={geometry.labelSize}
                textAnchor="middle"
                dominantBaseline="middle"
              >
                {props.labelByPoint.get(triangle.pointId) ?? triangle.pointId}
              </text>
            </g>
          );
        })}
        {cusp.sides.map((side, index) => {
          const from = map(side.from);
          const to = map(side.to);
          const glued = side.tag !== undefined;
          return (
            <g key={index}>
              <line
                x1={from[0]}
                y1={from[1]}
                x2={to[0]}
                y2={to[1]}
                stroke={colors[side.generator]}
                strokeWidth={glued ? 2.6 : 0.9}
                strokeOpacity={glued ? 1 : 0.55}
              />
              {glued ? (
                <text
                  className="cusp-view-tag"
                  x={(from[0] + to[0]) / 2}
                  y={(from[1] + to[1]) / 2}
                  textAnchor="middle"
                  dominantBaseline="middle"
                >
                  {side.primed ? `${side.tag}′` : side.tag}
                </text>
              ) : null}
            </g>
          );
        })}
      </svg>
      <figcaption className="cell-atlas-card-caption">
        <span className="cusp-view-swatch" aria-hidden="true" />
        Cusp {cusp.id.slice(4)} · {cusp.vertexType} · {cusp.triangles.length}{" "}
        triangles · {cusp.orientable ? "torus" : "Klein bottle"}
      </figcaption>
    </figure>
  );
});
