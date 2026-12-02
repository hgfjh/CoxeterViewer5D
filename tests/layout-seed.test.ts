import { describe, expect, it } from "vitest";
import { buildCoverCompression } from "../src/compression";
import {
  buildBarXScene,
  computeBarXLayoutSeed,
  prewarmCoverLayouts,
  primeBarXLayouts,
} from "../src/app/compressedComplexScene";
import {
  buildC44Psl27Cover,
  buildIdealHyperbolic3CubeS4Cover,
} from "../src/torsionFree";
import IDEAL_3_CUBE from "../src/examples/ideal_hyperbolic_3_cube_m3.json";
import C44 from "../src/examples/compact_3_tetrahedron_c44_2233.json";
import type { CoxeterSystemInput } from "../src/types";

const covers = {
  "ideal cube": () =>
    buildCoverCompression(
      buildIdealHyperbolic3CubeS4Cover(IDEAL_3_CUBE as CoxeterSystemInput),
    ),
  C44: () =>
    buildCoverCompression(buildC44Psl27Cover(C44 as CoxeterSystemInput)),
};

function positionsOf(scene: ReturnType<typeof buildBarXScene>) {
  return Object.fromEntries(
    scene.nodes.map((node) => [node.id, node.position]),
  );
}

describe("bar X layouts prepared off the main thread", () => {
  for (const [name, build] of Object.entries(covers)) {
    it(`${name}: a worker-computed seed draws the same picture`, () => {
      const direct = build();
      const seeded = build();
      // The seed crosses a worker boundary by structured clone.
      primeBarXLayouts(
        seeded.barX,
        structuredClone(computeBarXLayoutSeed(direct.barX)),
      );
      for (const spreadRelationCells of [true, false]) {
        expect(
          positionsOf(buildBarXScene(seeded.barX, { spreadRelationCells })),
        ).toEqual(
          positionsOf(buildBarXScene(direct.barX, { spreadRelationCells })),
        );
      }
    });
  }

  it("prewarming leaves the drawn layout unchanged", () => {
    const direct = covers["ideal cube"]();
    const warmed = covers["ideal cube"]();
    prewarmCoverLayouts(warmed);
    expect(
      positionsOf(buildBarXScene(warmed.barX, { spreadRelationCells: true })),
    ).toEqual(
      positionsOf(buildBarXScene(direct.barX, { spreadRelationCells: true })),
    );
  });
});
