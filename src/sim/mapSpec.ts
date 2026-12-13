import type { Machine } from "./catalog";
import { experiments, operatingAxis } from "./registry";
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
export const mapWidth = 121,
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

export function checkWinding(m: Machine, value: number) {
  if (m.kind !== "pmsm" || !(value >= -30 && value <= 220))
    throw Error("A PM synchronous winding temperature must be −30 to 220 °C.");
  return value;
}
