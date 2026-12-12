import type { Frame } from "./bench";
import type { Params } from "./catalog";
export function sample(f: Frame, p: Params) {
  const { r } = f;
  return {
    time_s: f.time,
    rpm: r.rpm,
    torque_Nm: r.torque,
    power_kW: r.power / 1000,
    input_kW: r.input / 1000,
    efficiency_pct: r.efficiency * 100,
    current_A: r.current,
    temperature_C: f.temp,
    fuel_kg_h: r.fuel * 3600,
    thrust_N: r.thrust,
    brake_Nm: f.load,
    command_pct: p.throttle ?? 0,
    load_pct: p.load ?? 0,
    mach: p.mach ?? 0,
    altitude_m: p.alt ?? 0,
    cut_mask: p.cut ?? 0,
  };
}
export type RecordPoint = ReturnType<typeof sample>;
export class Recorder {
  rows: RecordPoint[] = [];
  add(f: Frame, p: Params) {
    const last = this.rows.at(-1);
    if (last && f.time - last.time_s < 0.05 - 1e-8) return;
    this.rows.push(sample(f, p));
    while (this.rows.length && this.rows[0].time_s < f.time - 60)
      this.rows.shift();
  }
  reset(f: Frame, p: Params) {
    this.rows = [];
    this.add(f, p);
  }
}
