import { pumpColumns, pumpMotion, pumpStroke } from "./newcomen";
import { mod } from "./common";
import { spaceColumns } from "./space";
import { portTemperature } from "./thermal";
import type { Frame } from "./bench";
import type { Params } from "./catalog";
export function sample(f: Frame, p: Params) {
  const { r, body } = f;
  const { stream: s, field: b } = r;
  const stroke = r.steam?.mine && pumpMotion(r.steam.mine, f.angle);
  return {
    time_s: f.time,
    ...(r.space ? spaceColumns(r.space) : undefined),
    ...(r.steam
      ? {
          steam_kg_s: r.steam.mass,
          boiler_kW: r.steam.boiler / 1000,
          net_kW: r.steam.net / 1000,
          pump_kW: r.steam.pumpPower / 1000,
          rejected_kW: r.steam.rejected / 1000,
          condensate_pct: (1 - (r.steam.outlet.quality ?? 1)) * 100,
          supply_C: r.steam.inlet.T - 273.15,
          outlet_C: r.steam.outlet.T - 273.15,
          supply_kPa: r.steam.inlet.P / 1000,
          outlet_kPa: r.steam.outlet.P / 1000,
        }
      : {}),
    ...(stroke
      ? {
          ...pumpColumns(r.steam!),
          phase_deg: mod(f.angle, 360),
          cylinder_kPa: stroke.pressure / 1000,
          piston_m: stroke.height * pumpStroke,
          instant_L_s: stroke.flow * 1000,
        }
      : {}),
    rpm: r.rpm,
    torque_Nm: r.torque,
    power_kW: r.power / 1000,
    input_kW: r.input / 1000,
    efficiency_pct: r.efficiency * 100,
    current_A: r.current,
    ...(b?.drive
      ? {
          id_A: b.drive.id_A,
          iq_A: b.drive.iq_A,
          phase_V: b.drive.phase_V,
          limit_V: b.drive.limit_V,
          weakening: Number(b.drive.weakening),
          controlled: Number(!b.drive.unavailable && !b.drive.off),
        }
      : {}),
    temperature_C: body.temp,
    fuel_kg_h: r.fuel * 3600,
    thrust_N: r.thrust,
    brake_Nm: f.heldRpm === undefined ? f.load : 0,
    dyno_Nm: f.heldRpm === undefined ? 0 : f.load,
    imposed: Number(f.heldRpm !== undefined),
    transferred_J: f.shaft?.transferred_J ?? 0,
    command_pct: p.throttle ?? 0,
    load_pct: p.load ?? 0,
    mach: p.mach ?? 0,
    altitude_m: p.alt ?? 0,
    cut_mask: p.cut ?? 0,
    material_index: p.material,
    solid_C: body.temp,
    surface_C: body.temp + body.gradient,
    equilibrium_C: body.equilibrium,
    heatIn_W: body.heatIn,
    heatOut_W: body.heatOut,
    growth_um: body.growth,
    ...(body.clearance === undefined ? {} : { clearance_um: body.clearance }),
    ...Object.fromEntries(
      (f.pistons ?? []).flatMap((b, i) => [
        ["crown" + (i + 1) + "_C", b.temp],
        ["port" + (i + 1) + "_C", portTemperature(r, i) - 273.15],
        ["clearance" + (i + 1) + "_um", b.clearance!],
      ]),
    ),
    ...(s
      ? {
          ambient_C: s.ambient - 273.15,
          intake_C: s.intakeT - 273.15,
          exhaust_C: s.outletT - 273.15,
          intake_kPa: s.intakeP / 1000,
          exhaust_kPa: s.outletP / 1000,
          air_kg_s: s.air,
          out_kg_s: s.out,
          ...(s.velocity === undefined ? {} : { jet_m_s: s.velocity }),
          ...(s.bypassT === undefined
            ? {}
            : {
                bypass_kg_s: s.bypass,
                bypass_C: s.bypassT - 273.15,
                bypass_m_s: s.bypassVelocity,
              }),
        }
      : {}),
    ...(b
      ? {
          flux_T: b.flux,
          emf_V: b.emf,
          resistance_ohm: b.resistance,
          electrical_Hz: b.frequency,
          field_rpm: b.fieldRPM,
          slip_pct: b.slip * 100,
          windingLoss_W: r.heat,
        }
      : {}),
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
