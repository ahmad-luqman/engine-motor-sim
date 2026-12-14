import { numeric } from "../setup";
import { isLabLink, labPrefix } from "./link";
import { validateBench } from "./report";
import { pumps } from "./slices/pumps";
import { turbines } from "./slices/turbines";
import { linkages } from "./slices/linkages";
import { pistons } from "./slices/pistons";
import { motors } from "./slices/motors";
import { drives } from "./slices/drives";
import { propulsion } from "./slices/propulsion";
import { physics } from "./slices/physics";
import { steam } from "./slices/steam";
import { systems } from "./slices/systems";
import { cycles } from "./slices/cycles";
import { marine } from "./slices/marine";
import { loads } from "./slices/loads";
import { benchDefaults, type Bench, type Params } from "./types";
export { validateBench, plotTable, benchReport } from "./report";

// One slice per commit in docs/IMPLEMENTATION.md. Order sets the index.
export const benches: Bench[] = [
  ...pumps,
  ...turbines,
  ...linkages,
  ...pistons,
  ...motors,
  ...drives,
  ...propulsion,
  ...physics,
  ...steam,
  ...systems,
  ...cycles,
  ...loads,
  ...marine,
];

export const benchById = (id: string) => benches.find((b) => b.id === id);

// Every control is written into a link, so a later change to a default
// cannot alter a shared experiment.
export { labPrefix, isLabLink };

export type LabLink = { bench?: Bench; p: Params; embed: boolean };

export function decodeLab(fragment: string): LabLink {
  if (fragment.length > 4096) throw Error("Workshop link is too long.");
  if (!isLabLink(fragment)) throw Error("Not a workshop link.");
  const rest = fragment.slice(labPrefix.length + 1);
  if (!rest) return { p: {}, embed: false };
  const at = rest.indexOf("?");
  const id = at < 0 ? rest : rest.slice(0, at);
  const bench = benchById(id);
  if (!bench) throw Error("Unknown workshop bench: " + id);
  const p = benchDefaults(bench);
  let embed = false;
  if (at >= 0) {
    const query = new URLSearchParams(rest.slice(at + 1));
    const keys = new Set<string>();
    if (query.get("v") !== "1")
      throw Error("Unsupported or missing workshop link version.");
    for (const [key, value] of query) {
      if (keys.has(key)) throw Error("Duplicate key " + key);
      keys.add(key);
      if (key === "v") continue;
      if (key === "embed") {
        if (value !== "1") throw Error("Use embed=1.");
        embed = true;
      } else if (Object.hasOwn(p, key)) p[key] = numeric(key, value);
      else throw Error("Unknown parameter " + key);
    }
  }
  return { bench, p: validateBench(bench, p), embed };
}

export function encodeLab(b: Bench, p: Params, embed = false) {
  const query = new URLSearchParams({ v: "1" });
  for (const [key, value] of Object.entries(validateBench(b, p)))
    query.set(key, String(value));
  if (embed) query.set("embed", "1");
  return `${labPrefix}/${b.id}?${query}`;
}
