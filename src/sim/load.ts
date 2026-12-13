import {
  combustionEngine,
  displacement,
  steamEngine,
  type Machine,
  type Params,
} from "./catalog";
import { rpmRad } from "./common";

// Everything is referred to the shaft. The opposed torque excludes
// acceleration of the reflected mass, which belongs on the inertia side.
export type ShaftLoad = {
  speed_rad_s: number;
  opposing_Nm: number;
  reflected_kg_m2: number;
  transferred_J: number;
};

export function brake(m: Machine, p: Params, rpm: number) {
  if (m.kind === "newcomen") return 0;
  const nominal = steamEngine(m)
    ? { locomotive: 7200, beam: 6500, marine: 8600, steamTurbine: 2250 }[m.kind]
    : combustionEngine(m)
      ? displacement(m, p) * (m.kind === "rotary" ? 150 : 90)
      : m.kind === "stirling"
        ? 25
        : m.kind === "induction"
          ? 40
          : m.kind === "pmsm"
            ? 110
            : 7;
  return ((nominal * p.load) / 100) * (0.16 + 4.7 * (rpm / m.limit) ** 2);
}

export function benchLoad(
  m: Machine,
  p: Params,
  rpm: number,
  energy = 0,
  holdTorque?: number,
): ShaftLoad {
  return {
    speed_rad_s: rpm * rpmRad,
    opposing_Nm: holdTorque ?? brake(m, p, rpm),
    reflected_kg_m2: 0,
    transferred_J: energy,
  };
}
