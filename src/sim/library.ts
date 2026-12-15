import { electric, machines, space, type Machine } from "./catalog";
import { has3DModel, labPrefix } from "./workshop/link";
import type { Bench } from "./workshop/types";

// Keep the picker independent of the Workshop solvers. The browser supplies
// just the generated catalog, while tests can use the full registry.
export type BenchEntry = Pick<Bench, "id" | "name" | "family">;
export type LibraryView = "All" | "3D" | "Diagram";

const searchTerms: Record<string, string> = {
  steam: "rail railway train engine historical",
  newcomen: "atmospheric early mine historical water pump",
  beam: "mill condenser historical",
  marine: "ship compound engine historical",
  "steam-turbine": "power plant engine historical",
  fan: "airliner jet bypass",
  jet: "jet",
  prop: "airplane aircraft",
  tp: "propeller aircraft",
  ts: "helicopter",
  ram: "jet",
  ion: "electric solar xenon",
  hall: "electric solar xenon",
  sail: "sunlight photon",
  resistojet: "water electric",
  pmsm: "permanent magnet",
  induction: "asynchronous",
  "ship-diesel": "cargo ship engine",
  "research-submersible": "submarine underwater battery ballast",
  "nuclear-electric-ship": "steam turbine generator",
  waterjet: "water jet",
};

// Compatibility normalization lets "CO2" and "CO₂" find the same cycle.
const words = (text: string) =>
  text
    .normalize("NFKD")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

function indexEntry(item: Machine | BenchEntry) {
  const diagram = "family" in item;
  const family = diagram ? item.family : item.group;
  const model = !diagram || has3DModel(item);
  const terms = diagram
    ? "workshop"
    : [
        item.kind,
        electric(item) ? "motor" : space(item) ? "spacecraft" : "engine",
        item.kind === "petrol" ? "gasoline" : "",
      ].join(" ");
  const tokens = words(
    [item.name, item.id, family, terms, searchTerms[item.id]].join(" "),
  );
  tokens.push(words(item.name).join(""), words(item.id).join(""));
  return { item, family, model, diagram, tokens };
}

export function simulationLibrary(benches: readonly BenchEntry[]) {
  const entries = [...machines, ...benches].map(indexEntry);
  const families = Array.from(new Set(entries.map((e) => e.family))).sort();
  function search(query: string, view: LibraryView) {
    const keys = words(query);
    return entries.filter(
      ({ model, diagram, tokens }) =>
        (view === "All" || (view === "3D" ? model : diagram)) &&
        keys.every((key) => tokens.some((token) => token.startsWith(key))),
    );
  }
  return { entries, families, search };
}

// All opens a vessel in 3D. An explicit Diagram choice always wins.
// Existing #lab links retain their original animated diagram defaults.
export function benchDestination(item: BenchEntry, view: LibraryView) {
  const model = has3DModel(item) && view !== "Diagram";
  return labPrefix + "/" + item.id + (model ? "?v=1&view=3d" : "");
}
