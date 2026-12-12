import type { Machine, Params } from "./catalog";
import { mod, result, type Reading } from "./common";
import { stock } from "./materials";
import { boiling, saturation, singlePhase, wet } from "./water";
import type { SteamState } from "./steam";

// Prescribed stroke rate, equal beam arms, open-top cylinder. The two
// pressures are ideal plateaus. There is no continuously rotating shaft.
export const pumpStroke = 1.5; // m
const gravity = 9.80665;
export type MinePump = {
  rate: number;
  lift: number;
  area: number;
  volume: number;
  air: number;
  cold: number;
  injection: number; // kg of cooling water per cycle
  force: number;
  delivery: number; // m³ of raised water per cycle
  charge: number;
  extra: number;
  reheating: number;
  work: number;
  hydraulic: number;
};
export function atmospheric(m: Machine, p: Params, rate: number) {
  const air = p.airKPa * 1000,
    cold = p.backP * 1000;
  const high = saturation(air),
    low = saturation(cold);
  const feed = singlePhase(1, air, p.ambient + 273.15);
  const inlet = wet(high, 1),
    outlet = wet(low, 0);
  const d = p.bore / 1000,
    area = (Math.PI * d * d) / 4,
    volume = area * pumpStroke;
  const force = (air - cold) * area;
  const work = force * pumpStroke;
  const hydraulic = (work * p.linkEfficiency) / 100;
  const delivery = (hydraulic * feed.v) / (gravity * p.lift);
  // Effective cyclic skin is separate from the slow bulk-wall thermometer.
  // Steam condensed while reheating the metal does not fill swept volume.
  const metal = stock(m, p);
  const skin = Math.PI * d * pumpStroke * (p.skin / 1000) * metal.rho;
  const reheating = skin * metal.cp * (inlet.T - outlet.T);
  const charge = volume / inlet.v;
  const extra = reheating / (inlet.h - high.liquid.h);
  const total = charge + extra;
  // Balance the incoming steam and spray against indicated work and
  // a single mixed drain at the cold saturation temperature.
  const injection = (total * (inlet.h - outlet.h) - work) / (outlet.h - feed.h);
  const hz = rate / 60,
    mass = hz * total;
  const boiler = mass * (inlet.h - feed.h);
  const indicated = hz * work,
    power = hz * hydraulic;
  const rejected = hz * (total + injection) * (outlet.h - feed.h);
  const loss = indicated - power;
  const mine: MinePump = {
    rate,
    lift: p.lift,
    area,
    volume,
    air,
    cold,
    injection,
    force,
    delivery,
    charge,
    extra,
    reheating,
    work,
    hydraulic,
  };
  const steam: SteamState = {
    mine,
    feed,
    pump: feed,
    inlet,
    outlet,
    stages: [],
    closed: false,
    mass,
    boiler,
    pumpPower: 0,
    loss,
    rejected,
    indicated,
    net: power,
    boiling: inlet.T,
    workPerKg: work / total,
  };
  const details: Reading[] = [
    ["Stroke rate", rate, "cycles/min"],
    ["Steam charge", charge, "kg/cycle"],
    ["Extra steam for wall", extra, "kg/cycle"],
    ["Wall reheating", reheating / 1000, "kJ/cycle"],
    ["Injection water", injection, "kg/cycle"],
    ["Boiling point", high.T - 273.15, "°C"],
    ["Drain temperature", low.T - 273.15, "°C"],
    ["Atmosphere", air / 1000, "kPa"],
    ["Cold cylinder", cold / 1000, "kPa"],
    ["Downward force", force / 1000, "kN"],
    ["Indicated work", work / 1000, "kJ/cycle"],
    ["Water per lift", delivery * 1000, "L"],
    ["Water raised", delivery * 1000 * hz, "L/s"],
    ["Steam flow", mass, "kg/s"],
    ["Boiler heat", boiler / 1000, "kW"],
    ["Indicated power", indicated / 1000, "kW"],
    ["Hydraulic output", power / 1000, "kW"],
    ["Mechanical loss", loss / 1000, "kW"],
    ["Drain heat", rejected / 1000, "kW"],
    ["Thermal efficiency", boiler ? (100 * power) / boiler : 0, "%"],
  ];
  return result(0, 0, boiler, details, {
    steam,
    power,
    heat: loss + rejected,
    efficiency: boiler ? power / boiler : 0,
  });
}

// Cycle phase in degrees of elapsed time. Valve intervals and sinusoidal
// travel are prescribed. Phase is not a crank angle.
export function pumpMotion(a: MinePump, angle: number) {
  const x = mod(angle, 360);
  const rise = x < 145,
    spray = !rise && x < 180,
    lift = x >= 180 && x < 330;
  const t = rise
    ? x / 145
    : spray
      ? (x - 145) / 35
      : lift
        ? (x - 180) / 150
        : (x - 330) / 30;
  const eased = (1 - Math.cos(Math.PI * t)) * 0.5;
  const height = rise ? eased : spray ? 1 : lift ? 1 - eased : 0;
  const pressure = rise
    ? a.air
    : spray
      ? a.air - (a.air - a.cold) * eased
      : lift
        ? a.cold
        : a.cold + (a.air - a.cold) * eased;
  const velocity = lift
    ? (0.5 * Math.PI * Math.sin(Math.PI * t) * a.rate * 6) / 150
    : 0;
  return {
    phase: rise
      ? "Steam admission"
      : spray
        ? "Water injection"
        : lift
          ? "Pump lift"
          : "Drain",
    rise,
    spray,
    lift,
    height,
    pressure,
    part: t,
    force: (a.air - pressure) * a.area,
    flow: velocity * a.delivery,
    power: velocity * a.hydraulic,
  };
}
export function pumpTrace(a: MinePump) {
  return Array.from({ length: 360 }, (_, angle) => {
    const s = pumpMotion(a, angle);
    return {
      phase_deg: angle,
      time_s: angle / (6 * a.rate),
      event: s.phase,
      piston_m: s.height * pumpStroke,
      pump_m: (1 - s.height) * pumpStroke,
      volume_L: 1000 * s.height * a.volume,
      pressure_kPa: s.pressure / 1000,
      saturation_C: boiling(s.pressure) - 273.15,
      force_kN: s.force / 1000,
      delivery_L_s: s.flow * 1000,
      hydraulic_kW: s.power / 1000,
    };
  });
}
export function pumpColumns(s: SteamState) {
  const a = s.mine!;
  return {
    cycles_min: a.rate,
    delivery_L_s: (1000 * a.delivery * a.rate) / 60,
    force_kN: a.force / 1000,
    steam_kg_s: s.mass,
    spray_kg_s: (a.injection * a.rate) / 60,
    boiler_kW: s.boiler / 1000,
    hydraulic_kW: s.net / 1000,
    efficiency_pct: s.boiler ? (100 * s.net) / s.boiler : 0,
  };
}
export function pumpTable<T extends object>(rows: T[], history = false) {
  const columns = [
    ...(history
      ? ["time_s", "phase_deg", "cylinder_kPa", "piston_m", "instant_L_s"]
      : []),
    "cycles_min",
    "delivery_L_s",
    "force_kN",
    "steam_kg_s",
    "spray_kg_s",
    "boiler_kW",
    "hydraulic_kW",
    "efficiency_pct",
    ...(history
      ? ["material_index", "solid_C", "growth_um", "heatIn_W", "heatOut_W"]
      : []),
  ];
  return rows.map((row) =>
    Object.fromEntries(columns.map((key) => [key, row[key as keyof T]])),
  );
}
