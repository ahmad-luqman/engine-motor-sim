import type { Machine, Params } from "./catalog";
import { solverRevision } from "./experiment";
import { mapDefinition, quantities, type Metric } from "./mapSpec";
import { mapPoint } from "./maps";
import { numeric } from "./setup";

export const maxMeasurementBytes = 1024 * 1024;
const maxRows = 5000;

export function measurementColumns(m: Machine, metric: Metric) {
  const { x, y, metrics } = mapDefinition(m);
  if (!metrics.includes(metric))
    throw Error("Choose one of " + metrics.join(", ") + ".");
  return [
    "machine",
    x.key,
    y.column,
    ...(m.kind === "pmsm" ? ["winding_C"] : []),
    metric,
    "conditions",
    "source",
    "split",
  ];
}

// One record per line. In a quoted field, "" represents one literal quote.
function fields(line: string) {
  const out: string[] = [];
  let i = 0;
  for (;;) {
    let field = "";
    if (line[i] === '"') {
      i++;
      for (;;) {
        if (i === line.length) throw Error("Unclosed quoted field.");
        if (line[i++] !== '"') {
          field += line[i - 1];
          continue;
        }
        if (line[i] !== '"') break;
        i++;
        field += '"';
      }
      if (i < line.length && line[i] !== ",")
        throw Error("Unexpected text after closing quote.");
    } else {
      const end = line.indexOf(",", i);
      field = line.slice(i, end < 0 ? line.length : end);
      i += field.length;
      if (field.includes('"')) throw Error("Quote the entire field.");
    }
    out.push(field.trim());
    if (i === line.length) return out;
    i++;
  }
}

function checkedNumber(key: string, value: string, min: number, max: number) {
  const n = numeric(key, value);
  if (n < min || n > max) throw Error(`${key} must be ${min}–${max}.`);
  return n;
}

export function compareMeasurements(
  m: Machine,
  p: Params,
  metric: Metric,
  csv: string,
  winding = p.ambient,
) {
  if (new TextEncoder().encode(csv).length > maxMeasurementBytes)
    throw Error("Use a CSV up to 1 MiB.");
  const def = mapDefinition(m),
    columns = measurementColumns(m, metric);
  const [first, ...lines] = csv
    .replace(/^\uFEFF/, "")
    .trimEnd()
    .split(/\r\n?|\n/);
  const header = fields(first);
  if (
    header.length !== columns.length ||
    columns.some((k) => !header.includes(k))
  )
    throw Error("Expected columns with these units: " + columns.join(", "));
  if (!lines.length || lines.length > maxRows)
    throw Error("Include 1–5,000 measurement rows.");
  const speeds = new Map<number, boolean>(),
    points = new Set<string>();
  const samples = lines.map((line, i) => {
    try {
      const values = fields(line);
      if (values.length !== header.length || values.some((v) => v === ""))
        throw Error(
          "Include every field, including test conditions and source.",
        );
      const value = (key: string) => values[header.indexOf(key)];
      if (value("machine") !== m.id)
        throw Error("Expected machine " + m.id + ".");
      const split = value("split");
      if (split !== "fit" && split !== "test")
        throw Error("Use fit or test in the split column.");
      const heldOut = split === "test";
      const x = checkedNumber(
        def.x.key,
        value(def.x.key),
        def.x.min,
        def.x.max,
      );
      const y = checkedNumber(
        def.y.column,
        value(def.y.column),
        def.y.min,
        def.y.max,
      );
      if (
        m.kind === "pmsm" &&
        numeric("winding_C", value("winding_C")) !== winding
      )
        throw Error(
          "Match the selected winding temperature (" + winding + " °C).",
        );
      if (speeds.has(x) && speeds.get(x) !== heldOut)
        throw Error("Keep each speed entirely in fit or test.");
      speeds.set(x, heldOut);
      const key = x + "," + y;
      if (points.has(key))
        throw Error(
          "Duplicate operating point. Average repeats before importing.",
        );
      points.add(key);
      const conditions = value("conditions"),
        source = value("source");
      if (conditions.length > 500 || source.length > 500)
        throw Error("Limit source and conditions to 500 characters each.");
      const measured = checkedNumber(
        metric,
        value(metric),
        ["bsfc_g_kWh", "steam_kg_s", "efficiency_pct", "pump_kW"].includes(
          metric,
        )
          ? 0
          : -1e12,
        metric === "efficiency_pct" ? 100 : 1e12,
      );
      // Use the actual coordinates, including speeds between grid samples.
      const cell = mapPoint(m, p, x, y, winding, def);
      const prediction = cell.values[metric] ?? null;
      return {
        x,
        y,
        measured,
        conditions,
        source,
        heldOut,
        prediction,
        reason: prediction === null ? cell.reason : "",
      };
    } catch (e) {
      throw Error(
        "Line " + (i + 2) + ": " + (e instanceof Error ? e.message : String(e)),
      );
    }
  });
  // A single scale is estimated through the origin from fit speeds only.
  // The reference solver, map cells and machine controls are never retuned.
  let numerator = 0,
    denominator = 0,
    fit = 0,
    test = 0;
  for (const r of samples) {
    if (r.prediction === null) continue;
    if (r.heldOut) {
      test++;
      continue;
    }
    numerator += r.prediction * r.measured;
    denominator += r.prediction ** 2;
    fit++;
  }
  if (!denominator || !test)
    throw Error(
      "Include a nonzero prediction for fit and an available test point at a different speed.",
    );
  const gain = Math.max(0, numerator / denominator);
  let error = 0,
    scaledError = 0;
  const rows = samples.map((r) => {
    const scaled = r.prediction === null ? null : gain * r.prediction;
    const residual = scaled === null ? null : scaled - r.measured;
    if (r.heldOut && r.prediction !== null) {
      error += (r.prediction - r.measured) ** 2;
      scaledError += residual! ** 2;
    }
    return { ...r, scaled, residual };
  });
  return {
    machine: m.id,
    parameters: p,
    solver: solverRevision,
    ...(m.kind === "pmsm" ? { winding_C: winding } : {}),
    x: def.x.key,
    y: def.y.column,
    metric,
    unit: quantities[metric].unit,
    fit,
    test,
    skipped: rows.length - fit - test,
    gain,
    rmse: Math.sqrt(error / test),
    scaledRMSE: Math.sqrt(scaledError / test),
    rows,
  };
}
export type MeasurementReport = ReturnType<typeof compareMeasurements>;
