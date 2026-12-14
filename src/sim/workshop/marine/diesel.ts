import { rpmRad } from "../../common";
import type { Params } from "../types";
import { governed } from "./hull";

// Assumed six-cylinder, direct-drive, two-stroke crosshead engine.
// One power stroke per cylinder and crank revolution.
export const displacement_m3 = ((6 * Math.PI) / 4) * 0.55 ** 2 * 2.1;
export const dieselLHV = 42.7e6; // J/kg
export const dieselSupply = (p: Params) => (rpm: number) => {
  const effectivePa = 18e5 * (p.rack / 100) * (0.66 + (0.34 * rpm) / 120);
  return (effectivePa * displacement_m3 * rpm) / 60;
};

export function shipDieselPoint(p: Params) {
  const run = governed(p, dieselSupply(p));
  const rps = run.rpm / 60;
  const brakePa = rps > 0 ? run.shaft_W / (rps * displacement_m3) : 0;
  const frictionPa = (0.9 + 0.6 * (run.rpm / 120) ** 2) * 1e5;
  const friction_W = frictionPa * displacement_m3 * rps;
  const indicated_W = run.shaft_W + friction_W;
  const fuel_W = indicated_W / 0.51; // assumed indicated thermal efficiency
  const fuel_kg_h = (3600 * fuel_W) / dieselLHV;
  return {
    ...run,
    brakePa,
    friction_W,
    fuel_W,
    fuel_kg_h,
    indicated_W,
    engine_Nm: rps > 0 ? run.shaft_W / (run.rpm * rpmRad) : 0,
    thermalLoss_W: fuel_W - indicated_W,
    brakeEfficiency: fuel_W ? run.shaft_W / fuel_W : 0,
    fuelPerMile: run.knots > 0 ? fuel_kg_h / run.knots : null,
  };
}
