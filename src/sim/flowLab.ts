import { type Machine, type Params, offset, turbine } from "./catalog";
import { mod, type Result } from "./common";
import { portTemperature } from "./thermal";
import { helium, port } from "./transport";
import { steamTable } from "./steam";
import { atmosphere, airCp } from "./flight";

// One sample per shaft degree plus a periodic closing sample. Wankels
// share ports across the three faces. The chamber state follows one face.
export function chamberFlow(m: Machine, p: Params, r: Result, index: number) {
  const rotary = m.kind === "rotary",
    cycle = rotary ? 1080 : 720;
  const cylinder = rotary ? Math.floor(index / 3) : index;
  const shift = rotary ? 180 * cylinder + (index % 3) * 360 : -offset(m, index);
  const samples = r.cylinders?.[cylinder] ?? r.cycle;
  const localExhaust = portTemperature(r, cylinder);
  return Array.from({ length: cycle + 1 }, (_, angle) => {
    const phase = mod(angle + shift, cycle),
      state = samples[Math.floor(phase)];
    let intake = 0,
      exhaust = 0,
      totalIn = 0,
      totalOut = 0;
    for (let i = 0; i < m.n; i++) {
      const air = port(m, p, r, angle, i, true).flow * 1000;
      const gas = port(m, p, r, angle, i, false).flow * 1000;
      if (i === cylinder) {
        intake = air;
        exhaust = gas;
      }
      totalIn += air;
      totalOut += gas;
    }
    return {
      shaft_deg: angle,
      chamber: index + 1,
      local_deg: phase,
      intake_g_s: intake,
      exhaust_g_s: exhaust,
      totalIntake_g_s: totalIn,
      totalExhaust_g_s: totalOut,
      chamber_C: state.temp - 273.15,
      pressure_bar: state.pressure / 1e5,
      volume_cm3: state.volume * 1e6,
      intake_C: r.stream!.intakeT - 273.15,
      exhaust_C: localExhaust - 273.15,
      collector_C: r.stream!.outletT - 273.15,
    };
  });
}

export function sealedFlow(m: Machine, p: Params, r: Result) {
  return Array.from({ length: 361 }, (_, shaft_deg) => {
    const g = helium(m, p, r, shaft_deg);
    return {
      shaft_deg,
      hotOut_g_s: g.hotOut * 1000,
      coldIn_g_s: g.coldIn * 1000,
      transfer_g_s: g.transfer * 1000,
      hot_g: g.hot * 1000,
      regenerator_g: g.regen * 1000,
      cold_g: g.cold * 1000,
      pressure_bar: g.pressure / 1e5,
      volume_cm3: r.cycle[shaft_deg].volume * 1e6,
    };
  });
}

// Treat each stream as its own control volume from free stream to nozzle.
// Internal states already include kinetic energy in total temperature.
// At the boundaries add V²/2 per unit mass to the static enthalpy.
export function stationFlow(p: Params, r: Result, bypass = false) {
  const s = r.stream!;
  const stations = r.stations!.filter(
    (z) => !bypass || ["Ambient", "Diffuser", "Fan"].includes(z.label),
  );
  if (bypass && s.bypass)
    stations.push({
      label: "Bypass exit",
      temp: s.bypassT!,
      pressure: s.outletP,
    });
  const speed = atmosphere(p.alt, p.mach).speed;
  let burned = false;
  let priorPower = 0;
  return stations.map(({ label, pressure, temp }, i) => {
    if (label === "Burner") burned = true;
    const velocity =
      label === "Ambient"
        ? speed
        : label === "Core exit"
          ? s.velocity
          : label === "Bypass exit"
            ? s.bypassVelocity
            : undefined;
    const mass = bypass ? s.bypass! : burned ? s.out : s.air;
    const h = ((burned ? s.gasCp! : airCp) * temp) / 1000;
    const kinetic = (velocity ?? 0) ** 2 / 2000;
    const power = mass * (h + kinetic);
    const delta = i ? power - priorPower : 0;
    priorPower = power;
    return {
      stream: bypass ? "Bypass" : "Core",
      station: label,
      state: velocity === undefined ? "Total" : "Static",
      temp_C: temp - 273.15,
      pressure_kPa: pressure / 1000,
      mass_kg_s: mass,
      velocity_m_s: velocity,
      enthalpy_kJ_kg: h,
      totalEnergy_kJ_kg: h + kinetic,
      energyRate_kW: power,
      change_kW: delta,
    };
  });
}

export function flowTable(m: Machine, p: Params, r: Result, index = 0) {
  if (r.steam) return steamTable(r.steam);
  if (m.kind === "stirling") return sealedFlow(m, p, r);
  if (turbine(m))
    return [
      ...stationFlow(p, r),
      ...(m.kind === "turbofan" ? stationFlow(p, r, true) : []),
    ];
  return chamberFlow(m, p, r, index);
}
