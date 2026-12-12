import type { Frame } from "./bench";
import type { Machine, Params } from "./catalog";
import { rad } from "./common";

export const mu0 = 4e-7 * Math.PI;
export type Annulus = {
  rotor: number;
  stator: number;
  pairs: number;
  peak: number;
  phase: number;
  outerSource: boolean;
};

// Smooth, source-free air gap, single spatial harmonic and high-permeability
// passive boundary. A_z is proportional to cosh(p log(r/r_passive)) sin(pθ).
// Taking curl(A) gives both components. Radius in metres, angle in radians.
// Normalise to the radial fundamental at mid-gap, including source polarity.
export function fieldVector(field: Annulus, radius: number, angle: number) {
  const { rotor, stator, pairs, phase, outerSource } = field;
  const middle = (rotor + stator) / 2,
    passive = outerSource ? rotor : stator;
  const scale =
    ((outerSource ? -1 : 1) * field.peak * middle) /
    (radius * Math.cosh(pairs * Math.log(middle / passive)));
  const u = pairs * Math.log(radius / passive),
    v = pairs * (angle - phase);
  const radial = scale * Math.cosh(u) * Math.cos(v);
  const tangential = -scale * Math.sinh(u) * Math.sin(v);
  const magnitude = Math.hypot(radial, tangential);
  return {
    radial,
    tangential,
    magnitude,
    density: magnitude ** 2 / (2 * mu0),
    normalStress: (radial ** 2 - tangential ** 2) / (2 * mu0),
    shearStress: (radial * tangential) / mu0,
  };
}
export function annulus(
  m: Machine,
  p: Params,
  f: Pick<Frame, "r" | "fieldAngle">,
): Annulus {
  const rotor = 0.05;
  return {
    rotor,
    stator: rotor + (p.gap ?? 0.8) * 0.001,
    pairs: p.pairs ?? 1,
    peak: f.r.field!.flux,
    phase: f.fieldAngle * rad,
    outerSource: m.kind === "dc" || m.kind === "induction",
  };
}

export function fieldTable(field: Annulus, r: number) {
  return Array.from({ length: 360 }, (_, angle) => {
    const v = fieldVector(field, r, angle * rad);
    return {
      angle_deg: angle,
      radius_mm: r * 1000,
      radial_T: v.radial,
      tangential_T: v.tangential,
      flux_T: v.magnitude,
      energy_J_m3: v.density,
      normal_Pa: v.normalStress,
      shear_Pa: v.shearStress,
    };
  });
}
