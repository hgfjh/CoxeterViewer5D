import { stubTagLabel } from "../davis/unitCell";
import type { InsideViewData } from "../render/insideView";
import type { GluedCellsBase } from "./gluedCellsScene";
import type { InspectorSummary } from "./ResearchInspector";

/**
 * Inspector text for the Davis views that show the cover as a hyperbolic
 * manifold M = H \ H^3: Glued cells, Cusps and Inside. Undefined means the
 * selection is one the unit-cell summary already explains (a chamber).
 */
export function manifoldViewInspectorSummary(args: {
  view: "glued" | "cusps" | "inside";
  glued?: GluedCellsBase;
  inside?: InsideViewData;
  labelByPoint: Map<string, string>;
  generatorLabels: string[];
  selectedNodeId?: string;
  selectedCellId?: string;
}): InspectorSummary | undefined {
  const label = (pointId: string | undefined) =>
    pointId ? (args.labelByPoint.get(pointId) ?? pointId) : undefined;

  if (args.view === "inside") {
    const data = args.inside;
    const current = label(args.selectedNodeId);
    return {
      selected: current
        ? `The view from inside M, in cell ${current}.`
        : "The view from inside M.",
      reason:
        "Each pixel follows a hyperbolic geodesic. When it crosses a face it carries on into the cell glued there, so the picture is the tiling of H^3 by chambers, each labelled by the cell of M it covers. Coloured balls are horoballs at the cusps.",
      status:
        "The tiling and the cell of each chamber are exact up to floating point. Horoball size, edge width, face tint, fog and the cutoff at distance 7 are drawing choices.",
      details: data
        ? [
            { label: "Cells of M", value: data.pointCount },
            { label: "Cusps", value: data.cuspCount },
            {
              label: "Horoball size h",
              value: data.horoball > 0 ? data.horoball.toFixed(3) : "none",
            },
          ]
        : undefined,
    };
  }

  const glued = args.glued;
  if (!glued || glued.unavailableReason) return undefined;
  const cusps = glued.cusps?.cusps ?? [];
  const pairs = new Set(glued.boundaryFaces.map((face) => face.stub.pairIndex))
    .size;
  const cells = glued.cubeVertexIdsByChamber.size;

  if (args.view === "cusps") {
    const triangles = cusps.reduce(
      (sum, cusp) => sum + cusp.triangles.length,
      0,
    );
    const selected = label(args.selectedNodeId);
    const containing = args.selectedNodeId
      ? cusps
          .filter((cusp) =>
            cusp.triangles.some(
              (triangle) => triangle.pointId === args.selectedNodeId,
            ),
          )
          .map((cusp) => cusp.id.slice(4))
      : [];
    return {
      selected: selected
        ? `Cell ${selected}, which meets cusps ${containing.join(", ")}.`
        : `${cusps.length} cusps of M, ${triangles} triangles.`,
      reason:
        "Near an ideal vertex a horosphere cuts the cells around it in Euclidean triangles. The cells around one cusp are one orbit of the vertex's subgroup, and their triangles close up into a flat torus or Klein bottle.",
      status:
        "Which triangles form each cusp, the side pairings and orientability are exact. The triangle shape is exact up to scale; the outline of each card depends on the order in which triangles were placed.",
      details: [
        { label: "Cusps", value: cusps.length },
        { label: "Triangles", value: triangles },
        {
          label: "Tori",
          value: cusps.filter((cusp) => cusp.orientable).length,
        },
      ],
    };
  }

  const face = glued.boundaryFaces.find(
    (candidate) => candidate.id === args.selectedCellId,
  );
  if (face) {
    const partner = glued.boundaryFaces.find(
      (candidate) => candidate.stub.id === face.stub.partnerStubId,
    );
    const generator = args.generatorLabels[face.facet] ?? `s${face.facet}`;
    return {
      selected: `Face ${stubTagLabel(face.stub)}, on the ${generator} facet of a cell of the fundamental domain.`,
      reason: partner
        ? `It is glued to face ${stubTagLabel(partner.stub)}: the subgroup H identifies the two, so in M they are one face.`
        : "Its partner face is not on the drawn boundary.",
      status:
        "The gluing is exact. Both faces are drawn where their cells sit in the Klein model.",
      details: [{ label: "Face pairings", value: pairs }],
    };
  }
  if (args.selectedNodeId || args.selectedCellId) return undefined;
  return {
    selected: `Glued cells: ${cells} cells of M as hyperbolic polyhedra, with ${pairs} face pairings${cusps.length ? ` and ${cusps.length} cusps` : ""}.`,
    reason:
      "This is the primal picture of M = H\\H^3. Faces with the same tag (a and a′) are glued; ideal vertices are coloured by cusp. bar X is the dual picture: turn on Show the dual complex.",
    status:
      "The polyhedra and their Klein-model positions are exact up to floating point. Which cells form the fundamental domain is a choice.",
    details: [
      { label: "Cells", value: cells },
      { label: "Face pairings", value: pairs },
      { label: "Cusps", value: cusps.length },
    ],
  };
}
