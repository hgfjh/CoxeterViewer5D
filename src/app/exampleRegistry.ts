import { parseCoxeterSystemInput } from "../coxeter";
import type { CoxeterSystemInput } from "../types";

import A2 from "../examples/A2.json";
import A3 from "../examples/A3.json";
import compact3TetrahedronC44 from "../examples/compact_3_tetrahedron_c44_2233.json";
import compact5CubeGamma1 from "../examples/compact_5_cube_gamma1.json";
import compact5PrismH5P722 from "../examples/compact_5_prism_h5_p7_22.json";
import compact5PolytopeP1DoubleMakarov from "../examples/compact_5_polytope_p1_double_makarov.json";
import compact5PrismMakarov from "../examples/compact_5_prism_makarov.json";
import compact5PrismMakarovP2 from "../examples/compact_5_prism_makarov_p2.json";
import hyperbolicToyRank2 from "../examples/hyperbolic_toy_rank2.json";
import I2_5 from "../examples/I2_5.json";
import idealHyperbolic3CubeM3 from "../examples/ideal_hyperbolic_3_cube_m3.json";
import universalRank3 from "../examples/universal_rank3.json";
import q35G12221H3Unfolding from "../examples/q35_g12221_h3_unfolding.json";
import q55IcosahedralTruncation from "../examples/q55_icosahedral_truncation.json";

export interface ExampleRecord {
  id: string;
  label: string;
  system: CoxeterSystemInput;
  role:
    | "teaching"
    | "finite"
    | "compact"
    | "catalogue"
    | "nine-facet-catalogue"
    | "stress";
}

const primaryExamples: ExampleRecord[] = [
  {
    id: "I2_5",
    label: "I2(5) wall demo",
    system: parseCoxeterSystemInput(I2_5),
    role: "teaching",
  },
  {
    id: "A2",
    label: "A2",
    system: parseCoxeterSystemInput(A2),
    role: "finite",
  },
  {
    id: "A3",
    label: "A3",
    system: parseCoxeterSystemInput(A3),
    role: "finite",
  },
  {
    id: "hyperbolic_toy_rank2",
    label: "Hyperbolic toy rank 2",
    system: parseCoxeterSystemInput(hyperbolicToyRank2),
    role: "teaching",
  },
  {
    id: "ideal_hyperbolic_3_cube_m3",
    label: "Ideal 3-cube, all m=3 (S4 cover)",
    system: parseCoxeterSystemInput(idealHyperbolic3CubeM3),
    role: "teaching",
  },
  {
    id: "compact_3_tetrahedron_c44_2233",
    label: "Compact tetrahedron C(4,4;2,2;3,3) (PSL(2,7) cover)",
    system: parseCoxeterSystemInput(compact3TetrahedronC44),
    role: "teaching",
  },
  {
    id: "universal_rank3",
    label: "Universal rank 3",
    system: parseCoxeterSystemInput(universalRank3),
    role: "stress",
  },
  {
    id: "compact_5_prism_makarov",
    label: "Compact 5-prism P0 — paired primary",
    system: parseCoxeterSystemInput(compact5PrismMakarov),
    role: "compact",
  },
  {
    id: "compact_5_polytope_p1_double_makarov",
    label: "Compact 5-polytope P1 — paired primary",
    system: parseCoxeterSystemInput(compact5PolytopeP1DoubleMakarov),
    role: "compact",
  },
  {
    id: "compact_5_prism_makarov_p2",
    label: "Compact 5-prism P2 — coarse experiment",
    system: parseCoxeterSystemInput(compact5PrismMakarovP2),
    role: "compact",
  },
  {
    id: "compact_5_prism_h5_p7_22",
    label: "Compact 5-prism H5-P7-22 — cover studied",
    system: parseCoxeterSystemInput(compact5PrismH5P722),
    role: "compact",
  },
  {
    id: "compact_5_cube_gamma1",
    label: "Compact 5-cube Gamma1",
    system: parseCoxeterSystemInput(compact5CubeGamma1),
    role: "compact",
  },
  // The H3 x A1 and H3 unfoldings of Tumarkin's G12221: nearly right-angled,
  // with the smallest vertex-group LCM (1920) of any bundled compact 5-polytope.
  {
    id: "q55_icosahedral_truncation",
    label: "Q55 (G12221 H3xA1 unfolding)",
    system: parseCoxeterSystemInput(q55IcosahedralTruncation),
    role: "compact",
  },
  {
    id: "q35_g12221_h3_unfolding",
    label: "Q35 (G12221 H3 unfolding)",
    system: parseCoxeterSystemInput(q35G12221H3Unfolding),
    role: "compact",
  },
];

// The certified 5D catalogues (16 eight-facet and 51 nine-facet polytopes)
// are about 1.1 MB of JSON. They load on demand: the picker lists them from
// their filenames, and a catalogue system is fetched and validated the first
// time it is chosen. Generating the entries from filenames keeps the
// certified families from drifting out of the picker as cases are added.
const eightFacetLoaders = import.meta.glob(
  "../examples/tumarkin_5d_8facet_*.json",
  { import: "default" },
) as Record<string, () => Promise<unknown>>;
const nineFacetLoaders = import.meta.glob(
  "../examples/mazheng_5d_9facet_*.json",
  { import: "default" },
) as Record<string, () => Promise<unknown>>;

export interface ExampleEntry {
  id: string;
  label: string;
  role: ExampleRecord["role"];
}

interface LazyEntry extends ExampleEntry {
  load: () => Promise<unknown>;
}

function idFromPath(path: string) {
  return (
    path
      .split("/")
      .at(-1)
      ?.replace(/\.json$/u, "") ?? path
  );
}

const eightFacetEntries: LazyEntry[] = Object.entries(eightFacetLoaders)
  .map(([path, load]) => {
    const id = idFromPath(path);
    const catalogueNumber = /g11411_(\d+)$/u.exec(id)?.[1];
    const label = catalogueNumber
      ? `Eight-facet G11411 #${catalogueNumber}${
          catalogueNumber === "06" || catalogueNumber === "15"
            ? " — bounded comparison pair"
            : ""
        }`
      : "Eight-facet G12221 — catalogued/deferred";
    return { id, label, role: "catalogue" as const, load };
  })
  .sort((left, right) => left.id.localeCompare(right.id));

// mazheng_5d_9facet_p319_10.json is P_{319,10}.
const nineFacetEntries: LazyEntry[] = Object.entries(nineFacetLoaders)
  .map(([path, load]) => {
    const id = idFromPath(path);
    const [, type, index] = /_p(\d+)(?:_(\d+))?$/u.exec(id) ?? [];
    return {
      id,
      label: `Nine-facet P${type}${index ? ` #${Number(index)}` : ""}`,
      role: "nine-facet-catalogue" as const,
      load,
    };
  })
  .sort((left, right) => left.id.localeCompare(right.id));

const lazyEntries = new Map<string, LazyEntry>(
  [...eightFacetEntries, ...nineFacetEntries].map((entry) => [entry.id, entry]),
);
const loadedRecords = new Map<string, ExampleRecord>(
  primaryExamples.map((example) => [example.id, example]),
);

/** Every example the picker offers, in picker order; no JSON is loaded. */
export const exampleEntries: ExampleEntry[] = [
  ...primaryExamples.map(({ id, label, role }) => ({ id, label, role })),
  ...eightFacetEntries.map(({ id, label, role }) => ({ id, label, role })),
  ...nineFacetEntries.map(({ id, label, role }) => ({ id, label, role })),
];

/** The examples whose systems are loaded at startup. */
export const bundledExamples: ExampleRecord[] = primaryExamples;

export function isExampleLoaded(id: string): boolean {
  return loadedRecords.has(id);
}

/** Load (once) and validate an example's Coxeter system. */
export async function loadExample(id: string): Promise<ExampleRecord> {
  const loaded = loadedRecords.get(id);
  if (loaded) return loaded;
  const entry = lazyEntries.get(id);
  if (!entry) return bundledExamples[0];
  const system = parseCoxeterSystemInput(await entry.load());
  const record: ExampleRecord = {
    id: entry.id,
    label: entry.label,
    role: entry.role,
    system,
  };
  loadedRecords.set(id, record);
  return record;
}

/** Every example with its system, loading the catalogues (for tests and tools). */
export async function loadAllExamples(): Promise<ExampleRecord[]> {
  return Promise.all(exampleEntries.map((entry) => loadExample(entry.id)));
}

/**
 * A loaded example by id. Catalogue entries must be loaded first with
 * `loadExample`; an unknown or unloaded id falls back to the first example.
 */
export function bundledExampleById(id: string): ExampleRecord {
  return loadedRecords.get(id) ?? bundledExamples[0];
}
