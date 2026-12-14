import type { Bench, Params, Plot } from "./types";

// Helpers that need no registry, so a single bench can be verified alone.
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
    source: (b.sourceFor?.(p) ?? b.source).url,
  };
}
