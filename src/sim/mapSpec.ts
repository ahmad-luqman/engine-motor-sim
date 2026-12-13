import { clamp } from "./common";
import type { Machine, Params } from "./catalog";
import { experiments, operatingAxis, sweepAxis, sweepPoints } from "./registry";
export const quantities = {
  bsfc_g_kWh: { label: "Specific fuel consumption", unit: "g/kWh" },
  efficiency_pct: { label: "Efficiency", unit: "%" },
  power_kW: { label: "Shaft power", unit: "kW" },
  thrust_N: { label: "Net thrust", unit: "N" },
  steam_kg_s: { label: "Steam flow", unit: "kg/s" },
  net_kW: { label: "Net power", unit: "kW" },
  pump_kW: { label: "Feed pump", unit: "kW" },
};
export type Metric = keyof typeof quantities;
export const mapWidth = sweepPoints,
  mapHeight = 21;
export function mapDefinition(m: Machine) {
  if (!experiments(m).map)
    throw Error("Operating maps are unavailable for " + m.name + ".");
  const x = operatingAxis(m);
  const motor = m.kind === "pmsm",
    fan = m.kind === "turbofan",
    marine = m.kind === "marine";
  const y = fan
    ? {
        key: "alt",
        label: "Altitude",
        column: "altitude_m",
        unit: "m",
        min: 0,
        step: 800,
      }
    : marine
      ? {
          key: "cutoff",
          label: "Cut-off",
          column: "cutoff_pct",
          unit: "%",
          min: 20,
          step: 3,
        }
      : {
          key: "throttle",
          label: motor ? "Drive command" : "Throttle",
          column: motor ? "command_pct" : "throttle_pct",
          unit: "%",
          min: 0,
          step: 5,
        };
  const metrics: Metric[] = fan
    ? ["thrust_N"]
    : marine
      ? ["steam_kg_s", "net_kW", "power_kW", "pump_kW"]
      : motor
        ? ["efficiency_pct", "power_kW"]
        : ["bsfc_g_kWh", "efficiency_pct", "power_kW"];
  return {
    x,
    y: { ...y, max: y.min + y.step * (mapHeight - 1) },
    metrics,
    projection: !fan && !marine,
  };
}

// Default views use the nearest sample even when an axis (e.g. cut-off)
// sits between rows. An explicit cursor always wins over a default.
export function nearestMapCell(m: Machine, p: Params, rpm = m.limit / 2) {
  const { x, y } = mapDefinition(m);
  const speed = x.key === "rpm" ? rpm : p[x.key];
  const col = Math.round(
    clamp((speed - x.min) / (x.max - x.min)) * (mapWidth - 1),
  );
  const row = clamp(Math.round((p[y.key] - y.min) / y.step), 0, mapHeight - 1);
  return row * mapWidth + col;
}
export function mapSetup(m: Machine, p: Params, cell = nearestMapCell(m, p)) {
  if (!Number.isInteger(cell) || cell < 0 || cell >= mapWidth * mapHeight)
    throw Error("Invalid map cell.");
  const { x, y } = mapDefinition(m);
  const q: Params = {
    ...p,
    [y.key]: y.min + y.step * Math.floor(cell / mapWidth),
  };
  const speed = sweepAxis(m)[cell % mapWidth];
  if (x.key !== "rpm") q[x.key] = speed;
  return { p: q, rpm: x.key === "rpm" ? speed : undefined };
}
export function checkWinding(m: Machine, value: number) {
  if (m.kind !== "pmsm" || !(value >= -30 && value <= 220))
    throw Error("A PM synchronous winding temperature must be −30 to 220 °C.");
  return value;
}
