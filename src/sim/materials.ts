import type { Machine, Params } from "./catalog";
import {
  combustionEngine,
  electric,
  turbine,
  space,
  steamEngine,
} from "./catalog";
import { clamp, type Result } from "./common";

// Rounded reference properties near room temperature. k in W/m K,
// cp in J/kg K, rho in kg/m³ and alpha in µm/m K.
export const alloys = {
  a4032: {
    name: "Al 4032",
    rho: 2680,
    k: 154,
    cp: 900,
    alpha: 19.4,
    color: 0xd3d5d8,
  },
  a2618: {
    name: "Al 2618",
    rho: 2770,
    k: 146,
    cp: 875,
    alpha: 22.3,
    color: 0xdacbb9,
  },
  iron: {
    name: "Grey iron",
    rho: 7150,
    k: 46,
    cp: 490,
    alpha: 11,
    color: 0x717881,
  },
  steel: {
    name: "Stainless 304",
    rho: 8000,
    k: 16.2,
    cp: 500,
    alpha: 17.3,
    color: 0xabbac6,
  },
  nickel: {
    name: "Alloy 718",
    rho: 8190,
    k: 11.4,
    cp: 435,
    alpha: 13,
    color: 0xc0aea1,
  },
  cu: {
    name: "Copper",
    rho: 8960,
    k: 398,
    cp: 385,
    alpha: 16.5,
    color: 0xe47d43,
  },
  al: {
    name: "Aluminium",
    rho: 2700,
    k: 237,
    cp: 900,
    alpha: 23.1,
    color: 0xd9e3ed,
  },
};
export type Material = (typeof alloys)[keyof typeof alloys];
export type Boundary = {
  thickness: number;
  area: number;
  hot: number;
  cold: number;
  h: number;
  g: number;
};
export const candidates = (m: Machine) =>
  steamEngine(m)
    ? [alloys.iron, alloys.steel, alloys.cu]
    : space(m)
      ? [alloys.al, alloys.steel, alloys.cu]
      : electric(m)
        ? [alloys.cu, alloys.al]
        : turbine(m) || m.kind === "stirling"
          ? [alloys.nickel, alloys.steel]
          : [alloys.a4032, alloys.a2618, alloys.iron];
export const stock = (m: Machine, p: Params) => candidates(m)[p.material ?? 0];
export const windingCapacity = (m: Machine, p: Params) => {
  const metal = stock(m, p);
  return (
    ((m.kind === "induction" || m.kind === "pmsm" ? 15000 : 1800) *
      metal.rho *
      metal.cp) /
    (alloys.cu.rho * alloys.cu.cp)
  );
};
export function warm(T: number, target: number, dt: number, tau: number) {
  return T + (target - T) * -Math.expm1(-dt / tau);
}
export type BodyState = {
  name: string;
  temp: number;
  reference: number;
  mass: number;
  capacity: number;
  growth: number;
  length: number;
  gradient: number;
  wall?: Boundary;
  heatIn: number;
  heatOut: number;
  biot?: number;
  clearance?: number;
  equilibrium: number;
  tau: number;
};
// Free-standing witness panel with insulated back, normal to sunlight.
// Exact nonlinear radiation, no convection or heating by the engine.
// Integrate in kelvins. The time constant is the secant to equilibrium
// at this temperature, reducing to the small-signal limit at equilibrium.
export function radiation(
  p: Params,
  flux: number,
  metal: Material,
  previous: number,
  dt: number,
): BodyState {
  const area = 0.1,
    length = 100,
    mass = area * 0.001 * metal.rho,
    capacity = mass * metal.cp;
  const k = area * 5.670374419e-8 * (p.emissivity / 100);
  const heatIn = (flux * area * p.absorb) / 100;
  const eq = (heatIn / k + 3 ** 4) ** 0.25;
  const loss = (t: number) => k * (t ** 4 - 3 ** 4);
  const rate = (t: number) => (heatIn - loss(t)) / capacity;
  const steps = Math.max(1, Math.ceil(dt)),
    h = dt / steps;
  let T = previous + 273.15;
  for (let i = 0; i < steps && dt > 0; i++) {
    const a = rate(T),
      b = rate(T + (h * a) / 2),
      c = rate(T + (h * b) / 2),
      d = rate(T + h * c);
    T += (h * (a + 2 * b + 2 * c + d)) / 6;
  }
  const temp = T - 273.15;
  return {
    name: "Sun panel",
    temp,
    reference: 3 - 273.15,
    mass,
    capacity,
    growth: (length * metal.alpha * (temp - 20)) / 1000,
    length,
    gradient: 0,
    heatIn,
    heatOut: loss(T),
    equilibrium: eq - 273.15,
    tau: capacity / (k * (T + eq) * (T * T + eq * eq)),
  };
}
// A first order solid with two convective boundaries and half-thickness
// conduction on each side. Temperatures here are °C, gas stations are K.
export function body(
  m: Machine,
  p: Params,
  r: Result,
  previous: number,
  dt: number,
  winding: number,
): BodyState {
  const metal = stock(m, p),
    stream = r.stream;
  if (r.space) return radiation(p, r.space.flux, metal, previous, dt);
  const air = stream ? stream.ambient - 273.15 : p.ambient;
  let length = 100,
    thickness = 0.005,
    area = 0.011,
    name = "Hot wall";
  let hot = air,
    cold = air,
    h = 0,
    g = 0;
  if (r.steam) {
    const axial = m.kind === "steamTurbine";
    name = axial ? "Casing" : "Cylinder wall";
    length = 200;
    thickness = 0.012;
    area = 0.24;
    // Representative wall in the first stage sees alternating inlet
    // and exhaust steam. A turbine casing uses the stage mean.
    const st = r.steam,
      first = st.stages[0];
    hot =
      (first
        ? first.head.slice(0, 360).reduce((a, x) => a + x.temp, 0) / 360
        : (st.inlet.T + st.outlet.T) / 2) - 273.15;
    h = 380;
    g = p.cooling;
    cold = p.ambient;
  } else if (combustionEngine(m)) {
    const rotor = m.kind === "rotary";
    length = rotor ? p.radius * 2 : p.bore;
    name = rotor ? "Rotor flank" : "Piston crown";
    thickness = rotor ? 0.012 : 0.007;
    area = rotor ? p.radius * p.width * 1e-6 : Math.PI * (length * 0.0005) ** 2;
    // A cycle-averaged gas boundary, plus an oil-cooled underside.
    const mean = (c: Result["cycle"]) =>
      c.reduce((a, v) => a + v.temp, 0) / c.length;
    hot =
      (r.cylinders
        ? r.cylinders.reduce((a, c) => a + mean(c), 0) / m.n
        : mean(r.cycle)) - 273.15;
    cold = p.coolant;
    h =
      15 +
      (310 * Math.sqrt(r.rpm / m.limit) * (stream?.intakeP ?? 101325)) / 1e5;
    g = p.cooling;
  } else if (turbine(m)) {
    name = m.kind === "ramjet" ? "Burner liner" : "Turbine vane";
    hot = r.fuel
      ? r.stations!.find((v) => v.label === "Burner")!.temp - 273.15
      : air;
    const bleed =
      r.stations!.find((v) => v.label === "Compressor")?.temp ??
      stream!.intakeT;
    cold = r.fuel ? bleed - 273.15 : air;
    length = 85;
    thickness = 0.0022;
    h = r.fuel ? 550 : 18;
    g = p.cooling;
  } else if (m.kind === "stirling") {
    hot = p.hot - 273.15;
    cold = p.cold - 273.15;
    h = 520;
    g = 90;
    length = p.bore;
  } else {
    name = "Winding";
    length = 120;
  }
  const coil = electric(m);
  const capacity = coil
    ? windingCapacity(m, p)
    : area * thickness * metal.rho * metal.cp;
  const ua = (coef: number) => area / (1 / coef + thickness / (2 * metal.k));
  const G = coil ? p.cool : ua(h) + ua(g);
  const equilibrium = coil
    ? p.ambient + r.heat / G
    : (hot * ua(h) + cold * ua(g)) / G;
  const tau = capacity / G,
    temp = coil ? winding : warm(previous, equilibrium, dt, tau);
  const gradient = coil
    ? 0
    : ((hot - temp) * ua(h) * thickness) / (2 * area * metal.k);
  const growth = (length * metal.alpha * (temp - 20)) / 1000;
  const clearance =
    combustionEngine(m) && m.kind !== "rotary"
      ? 1000 * p.clearance +
        (length * alloys.iron.alpha * (p.coolant - 20)) / 1000 -
        growth
      : undefined;
  return {
    name,
    temp,
    reference: cold,
    mass: capacity / metal.cp,
    capacity,
    growth,
    length,
    gradient,
    wall: coil ? undefined : { thickness, area, hot, cold, h, g },
    heatIn: coil ? r.heat : ua(h) * (hot - temp),
    heatOut: coil ? G * (temp - air) : ua(g) * (temp - cold),
    biot: coil ? undefined : (Math.max(h, g) * thickness) / (2 * metal.k),
    clearance,
    equilibrium,
    tau,
  };
}
export const reciprocatingMass = (m: Machine, p: Params) =>
  stock(m, p).rho * Math.PI * (p.bore * 0.0005) ** 2 * p.bore * 0.00024;
export function materialInertia(m: Machine, p: Params) {
  if (!combustionEngine(m) || m.kind === "prop") return 0;
  const density = stock(m, p).rho;
  if (m.kind === "rotary")
    return (
      m.n *
      density *
      p.width *
      1e-3 *
      (p.radius * 0.001) ** 2 *
      0.84 *
      ((p.ecc * 0.001) ** 2 + (0.4 * (p.radius * 0.001) ** 2) / 9)
    );
  // Equivalent mean inertia of reciprocating mass, first harmonic.
  const mass = reciprocatingMass(m, p);
  return 0.5 * m.n * mass * (p.stroke * 0.0005) ** 2;
}
export const currentMultiplier = (p: Params) =>
  p.material === 1 ? 2.65 / 1.68 : 1;
export const magnetScale = (p: Params, T: number) =>
  clamp(1 - (p.magnet === 1 ? 0.002 : 0.0012) * (T - 20), 0, 1.12);
