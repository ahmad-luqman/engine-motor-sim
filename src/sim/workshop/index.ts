import { numeric } from "../setup";
import { centrifugalPump } from "./benches/centrifugal-pump";
import { isLabLink, labPrefix } from "./link";
import { benchDefaults, type Bench, type Params, type Plot } from "./types";

export const benches: Bench[] = [centrifugalPump];

export const benchById = (id: string) => benches.find((b) => b.id === id);

// Every control is written into a link, so a later change to a default
// cannot alter a shared experiment.
export { labPrefix, isLabLink };

export function validateBench(b: Bench, p: Params): Params {
  const valid: Params = {};
  for (const c of b.controls.flatMap((s) => s.items)) {
    const v = p[c.key];
    if (
      !Number.isFinite(v) ||
      v < c.min ||
      v > c.max ||
      Math.abs((v - c.min) / c.step - Math.round((v - c.min) / c.step)) > 1e-7
    )
      throw Error(
        `${c.key}=${v} is invalid. Use ${c.min}–${c.max}${c.unit ? " " + c.unit : ""} in steps of ${c.step}.`,
      );
    valid[c.key] = v;
  }
  for (const key of Object.keys(p))
    if (!Object.hasOwn(valid, key))
      throw Error("Unknown parameter " + key + " for " + b.id);
  return valid;
}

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

// One row per x sample. Lines of a plot share their x grid.
export function plotTable(plot: Plot) {
  return plot.lines[0].points.map(({ x }, i) => ({
    [plot.axis]: x,
    ...Object.fromEntries(
      plot.lines.map((l) => [`${l.label} (${plot.unit})`, l.points[i].y]),
    ),
  }));
}

export function benchReport(b: Bench, p: Params) {
  const { readings, warning } = b.solve(p);
  return {
    id: b.id,
    name: b.name,
    parameters: p,
    readings: Object.fromEntries(
      readings.map((r) => [`${r.label} (${r.unit})`, r.value]),
    ),
    warning: warning ?? "",
    checks: b.checks(p),
    limits: b.limits,
    source: b.source.url,
  };
}
