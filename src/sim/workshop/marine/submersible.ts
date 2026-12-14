import type { Params } from "../types";
import { gravity, knot } from "./hull";

// A fictional rigid, fully submerged research vehicle. Trim water is
// carried inside the displacement envelope. The ocean is incompressible.
export const volume_m3 = 20;
export const lightMass_kg = 19800;
const verticalArea = 8; // effective vertical drag area, m²
const axialArea = 1.6; // effective horizontal drag area, m²
const diskArea = 0.72; // combined vertical thruster disk area, m²

export const neutralBallast = (density: number) =>
  density * volume_m3 - lightMass_kg;
export function researchDive(p: Params) {
  const neutral = neutralBallast(p.density);
  const mass = lightMass_kg + p.ballast;
  const buoyancy_N = p.density * volume_m3 * gravity;
  // Positive means that the unpowered vehicle will rise.
  const lift_N = (neutral - p.ballast) * gravity;
  const induced = Math.sqrt(Math.abs(lift_N) / (2 * p.density * diskArea));
  const hover_W = (Math.abs(lift_N) * induced) / 0.62;
  const speed = p.speed * knot;
  const drag_N = 0.5 * p.density * axialArea * speed ** 2;
  const cruise_W = (drag_N * speed) / 0.57;
  const load_W = p.science * 1000 + hover_W + cruise_W;
  const usable_kWh = p.battery * (1 - p.reserve / 100);
  const hours = (1000 * usable_kWh) / load_W;
  const dragFactor = 0.5 * p.density * verticalArea;
  const terminal = Math.sign(lift_N) * Math.sqrt(Math.abs(lift_N) / dragFactor);
  // Exact solution of m du/dt = lift − k u|u| from rest, upwards positive.
  function drift(t: number) {
    const x = (t * dragFactor * Math.abs(terminal)) / mass;
    const logCosh = x + Math.log1p(Math.exp(-2 * x)) - Math.LN2;
    return {
      metres: ((Math.sign(lift_N) * mass) / dragFactor) * logCosh,
      speed: terminal * Math.tanh(x),
    };
  }
  return {
    mass,
    buoyancy_N,
    neutral,
    lift_N,
    induced,
    hover_W,
    speed,
    drag_N,
    cruise_W,
    load_W,
    usable_kWh,
    hours,
    range_nm: hours * p.speed,
    terminal,
    drift,
  };
}
