import type { Machine, Params } from "./catalog";
import { motor } from "./electric";
import { sweepAxis } from "./registry";

// The two current controllers see exactly the same magnet, winding
// resistance, shaft speed and requested torque-producing current.
export function driveSweep(
  m: Machine,
  p: Params,
  temp = p.ambient,
  selected?: number,
) {
  if (m.kind !== "pmsm")
    throw Error("Field weakening requires a PM synchronous motor.");
  const speeds = sweepAxis(m);
  if (selected !== undefined && !speeds.includes(selected)) {
    speeds.push(selected);
    speeds.sort((a, b) => a - b);
  }
  const on = { ...p, weakening: 1 },
    off = { ...p, weakening: 0 };
  return speeds.map((rpm) => {
    const r = motor(m, on, rpm, temp),
      q = motor(m, off, rpm, temp);
    const dq = r.field!.drive!,
      reference = q.field!.drive!;
    return {
      rpm,
      winding_C: temp,
      base_rpm: dq.base_rpm,
      command_A: dq.command_A,
      id_A: dq.id_A,
      iq_A: dq.iq_A,
      current_A: r.current,
      limit_A: dq.limit_A,
      phase_V: dq.phase_V,
      limit_V: dq.limit_V,
      torque_Nm: r.torque,
      power_kW: r.power / 1000,
      winding_W: r.heat,
      controlled: Number(!dq.unavailable && !dq.off),
      qOnly_A: reference.iq_A,
      qOnly_phase_V: reference.phase_V,
      qOnly_torque_Nm: q.torque,
      qOnly_power_kW: q.power / 1000,
      qOnly_winding_W: q.heat,
      qOnly_controlled: Number(!reference.unavailable && !reference.off),
    };
  });
}
