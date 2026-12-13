import { evaluate } from "./bench";
import { type Machine, type Params } from "./catalog";
import { sweepAxis } from "./registry";
import { type Result } from "./common";

import { mapDefinition, mapWidth, mapHeight, type Metric } from "./mapSpec";
export type MapCell = {
  x: number;
  y: number;
  values: Partial<Record<Metric, number | null>>;
  torque: number | null;
  reason: string;
  unique: boolean;
};
export function mapPoint(
  m: Machine,
  p: Params,
  x: number,
  y: number,
  winding = p.ambient,
  definition = mapDefinition(m),
): MapCell {
  const q = p[definition.y.key] === y ? p : { ...p, [definition.y.key]: y };
  const r = evaluate(m, q, x, winding);
  return prediction(m, r, x, y);
}
function prediction(m: Machine, r: Result, x: number, y: number): MapCell {
  const values: MapCell["values"] = {};
  let reason = "";
  if (m.kind === "turbofan") {
    // Static net thrust can be positive at zero flight power.
    values.thrust_N = r.fuel > 0 ? r.thrust : null;
    if (!r.fuel)
      reason =
        r.warning || "No operating core flow at these flight conditions.";
  } else if (r.field?.drive?.unavailable) {
    values.efficiency_pct = null;
    values.power_kW = null;
    reason =
      "This controller cannot meet the voltage and current limits. The drive opens and only shaft drag remains.";
  } else if (r.steam) {
    values.steam_kg_s = r.steam.mass;
    values.net_kW = r.steam.net / 1000;
    values.power_kW = r.power / 1000;
    values.pump_kW = r.steam.pumpPower / 1000;
  } else {
    const producing = r.power > 0 && r.input > 0;
    if (!producing)
      reason =
        r.power <= 0 ? "No positive shaft output." : "No positive input power.";
    if (m.kind !== "pmsm")
      values.bsfc_g_kWh = producing ? (r.fuel * 3.6e9) / r.power : null;
    values.efficiency_pct = producing ? r.efficiency * 100 : null;
    values.power_kW = r.power / 1000;
  }
  return {
    x,
    y,
    values,
    reason,
    torque: m.kind === "turbofan" ? null : r.torque,
    unique: false,
  };
}

// A torque belongs on the projected plot only when there is one command
// that produces it on the sampled piecewise-linear characteristic. Exclude
// plateaus and crossings on other branches, including unsampled crossings.
function uniqueTorque(column: MapCell[], index: number) {
  const t = column[index].torque!;
  for (let j = 0; j < column.length; j++) {
    const a = column[j].torque!;
    if (j !== index && Math.abs(a - t) < 1e-8) return false;
    if (j && (a - t) * (column[j - 1].torque! - t) < 0) return false;
  }
  return true;
}
export function operatingMap(m: Machine, p: Params, winding = p.ambient) {
  const def = mapDefinition(m);
  const xs = sweepAxis(m);
  const cells: MapCell[] = [];
  for (let j = 0; j < mapHeight; j++) {
    const y = def.y.min + j * def.y.step;
    const q = { ...p, [def.y.key]: y };
    for (const x of xs) cells.push(mapPoint(m, q, x, y, winding, def));
  }
  if (def.projection)
    for (let i = 0; i < xs.length; i++) {
      const column = Array.from(
        { length: mapHeight },
        (_, j) => cells[j * mapWidth + i],
      );
      column.forEach((cell, index) => {
        cell.unique = uniqueTorque(column, index);
      });
    }
  return {
    id: m.id,
    def,
    cells,
    winding: m.kind === "pmsm" ? winding : undefined,
  };
}
export type OperatingMap = ReturnType<typeof operatingMap>;

export function mapTable(grid: OperatingMap) {
  const { def, cells, winding } = grid;
  return cells.map((c) => ({
    [def.x.key]: c.x,
    [def.y.column]: c.y,
    ...(winding !== undefined ? { winding_C: winding } : {}),
    ...(c.torque !== null ? { torque_Nm: c.torque } : {}),
    ...c.values,
    ...(def.projection ? { unique_torque: Number(c.unique) } : {}),
    unavailable: c.reason,
  }));
}

// A local one-control perturbation, with no claim of optimality.
export function sensitivity(
  m: Machine,
  p: Params,
  c: MapCell,
  metric: Metric,
  winding = p.ambient,
) {
  const [key, label, unit, delta, min, max] =
    m.kind === "pmsm"
      ? (["winding", "Winding temperature", "°C", 10, -30, 220] as const)
      : m.kind === "marine"
        ? (["boiler", "Boiler pressure", "bar", 0.5, 6, 22] as const)
        : m.kind === "turbofan"
          ? (["throttle", "Throttle", "%", 5, 0, 100] as const)
          : (["boost", "Boost", "bar", 0.05, 0, 1.5] as const);
  const base = key === "winding" ? winding : p[key];
  const samples = [base - delta, base, base + delta]
    .map((v) => +v.toFixed(6))
    .filter((v) => v >= min && v <= max)
    .map((value) => {
      const point = mapPoint(
        m,
        key === "winding" ? p : { ...p, [key]: value },
        c.x,
        c.y,
        key === "winding" ? value : winding,
      );
      return { value, output: point.values[metric] ?? null };
    });
  return { label, unit, samples };
}
