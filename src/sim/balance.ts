import { rotatingMasses, type Weights } from "./counterweight";
import { bank, offset, type Machine, type Params } from "./catalog";
import { evaluate } from "./bench";
import { rad, rpmRad } from "./common";
import { checkSpeed } from "./experiment";
import { reciprocatingMass } from "./materials";
import { experiments } from "./registry";
import { position } from "./thermal";
import { cycleWheel } from "./traces";

// Project slider displacement onto the first two cosine terms. Two angular
// derivatives multiply coefficient k by -k². Integrate a full revolution
// with no duplicated endpoint, in metres. Higher orders are omitted.
export function harmonics(p: Params) {
  let primary = 0,
    secondary = 0;
  for (let a = 0; a < 360; a++) {
    const x = position(a, p.stroke, p.rod) / 1000;
    primary -= (x * Math.cos(rad * a)) / 180;
    secondary -= (4 * x * Math.cos(2 * rad * a)) / 180;
  }
  return { primary, secondary };
}

export function balance(m: Machine, p: Params, rpm: number, weights?: Weights) {
  if (!experiments(m).balance)
    throw Error("Balance requires a four-stroke bench engine.");
  const r = evaluate(m, p, checkSpeed(m, rpm));
  const { unbalance_kgm, added_kgm2 } = rotatingMasses(m, p, weights);
  const wheel = cycleWheel(m, { ...p, inertia: p.inertia + added_kgm2 }, r);
  const radial = unbalance_kgm * (rpm * rpmRad) ** 2;
  const mass_kg = reciprocatingMass(m, p);
  const split = m.layout !== "inline";
  // The rig is built at 86 mm per scene unit. X follows the crank. Y is
  // up and the cylinder axes are tilted toward Z by the bank angles.
  const pitch_mm = p.bore + 0.205 * 86;
  const stagger_mm = split ? 0.37 * pitch_mm : 0;
  const count = split ? m.n / 2 : m.n;
  const cylinders = Array.from({ length: m.n }, (_, i) => {
    const tilt = bank(m, i) * rad;
    const rank = split ? Math.floor(i / 2) : i;
    const x =
      ((rank - (count - 1) / 2) * pitch_mm + ((i % 2) - 0.5) * stagger_mm) /
      1000;
    return {
      x,
      tilt,
      y: Math.cos(tilt),
      z: Math.sin(tilt),
      phase: offset(m, i) * rad,
    };
  });
  const coeff = harmonics(p);
  const scale = mass_kg * (rpm * rpmRad) ** 2;
  function reaction(order: number, angle: number, amplitude: number) {
    let fy = 0,
      fz = 0,
      my = 0,
      mz = 0;
    for (const { x, y, z, phase } of cylinders) {
      const f = scale * amplitude * Math.cos(order * (angle - phase));
      fy += y * f;
      fz += z * f;
      // r × F at the crank midpoint. These transverse moments have
      // no component along the crank and do not add to shaft torque.
      my -= x * z * f;
      mz += x * y * f;
    }
    return { fy, fz, my, mz };
  }
  function rotating(angle: number) {
    let fy = 0,
      fz = 0,
      my = 0,
      mz = 0;
    if (radial)
      for (const { x, tilt, phase } of cylinders) {
        // The throw follows the same angle about X as the crank in pistonRig.
        const a = angle + tilt - phase;
        const y = radial * Math.cos(a),
          z = radial * Math.sin(a);
        fy += y;
        fz += z;
        my -= x * z;
        mz += x * y;
      }
    return { fy, fz, my, mz };
  }
  const peak = {
    primaryForce: 0,
    secondaryForce: 0,
    primaryMoment: 0,
    secondaryMoment: 0,
  };
  const rows = wheel.torque.map((torque_Nm, angle_deg) => {
    const a = reaction(1, angle_deg * rad, coeff.primary);
    const spin = rotating(angle_deg * rad);
    a.fy += spin.fy;
    a.fz += spin.fz;
    a.my += spin.my;
    a.mz += spin.mz;
    const b = reaction(2, angle_deg * rad, coeff.secondary);
    peak.primaryForce = Math.max(peak.primaryForce, Math.hypot(a.fy, a.fz));
    peak.secondaryForce = Math.max(peak.secondaryForce, Math.hypot(b.fy, b.fz));
    peak.primaryMoment = Math.max(peak.primaryMoment, Math.hypot(a.my, a.mz));
    peak.secondaryMoment = Math.max(
      peak.secondaryMoment,
      Math.hypot(b.my, b.mz),
    );
    return {
      angle_deg,
      primary_Fy_N: a.fy,
      primary_Fz_N: a.fz,
      secondary_Fy_N: b.fy,
      secondary_Fz_N: b.fz,
      primary_My_Nm: a.my,
      primary_Mz_Nm: a.mz,
      secondary_My_Nm: b.my,
      secondary_Mz_Nm: b.mz,
      Fy_N: a.fy + b.fy,
      Fz_N: a.fz + b.fz,
      My_Nm: a.my + b.my,
      Mz_Nm: a.mz + b.mz,
      torque_Nm,
      rpm: wheel.speed[angle_deg],
      rotating_Fy_N: spin.fy,
      rotating_Fz_N: spin.fz,
      rotating_My_Nm: spin.my,
      rotating_Mz_Nm: spin.mz,
    };
  });
  return {
    mass_kg,
    unbalance_kgm,
    added_kgm2,
    pitch_mm,
    stagger_mm,
    peak,
    rows,
    continuous: wheel.continuous,
  };
}
export type Balance = ReturnType<typeof balance>;
