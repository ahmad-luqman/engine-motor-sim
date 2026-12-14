import type { Machine, Params } from "./catalog";
import { clamp, result, rpmRad, type Reading } from "./common";
import { combustion } from "./thermal";
const airR = 287.05;
export const airCp = 3.5 * airR; // γ = 1.4 for dry air throughout this cycle
export function atmosphere(h: number, mach: number) {
  const T = 288.15 - 0.0065 * Math.min(11000, h);
  const P =
    101325 *
    (T / 288.15) ** 5.25588 *
    Math.exp((-Math.max(0, h - 11000) * 9.80665) / (airR * T));
  const rho = P / (airR * T),
    speed = mach * Math.sqrt(1.4 * airR * T);
  return { T, P, rho, speed };
}
export function disk(
  power: number,
  rho: number,
  speed: number,
  diameter: number,
) {
  if (power <= 0) return 0;
  const k = 2 * rho * Math.PI * (diameter / 2) ** 2;
  let low = 0,
    high = Math.cbrt(power / k);
  for (let i = 0; i < 45; i++) {
    const vi = (high + low) * 0.5;
    if (k * vi * (speed + vi) ** 2 < power) low = vi;
    else high = vi;
  }
  return power / (speed + high);
}

const cp = airCp,
  lhv = 43e6;
// An illustrative lit-idle schedule for the turbofan. Fuel off is a
// distinct state. The low setting joins the linear branch with equal slope.
export const fanHeatFraction = (drive: number) =>
  drive > 0 && drive < 0.5 ? 0.25 + drive ** 2 : drive;

export function flight(m: Machine, p: Params) {
  const { T, P, rho, speed } = atmosphere(p.alt, p.mach);
  const k = m.kind,
    ram = k === "ramjet",
    fan = k === "turbofan",
    prop = k === "turboprop",
    shaft = k === "turboshaft";
  const details: Reading[] = [
    ["Airspeed", speed, "m/s"],
    ["Ambient pressure", P / 1000, "kPa"],
    ["Air temperature", T, "K"],
  ];
  if (k === "prop") {
    const engine = combustion(
      m,
      { ...p, pressure: P / 1e5, ambient: T - 273.15 },
      p.propRPM,
    );
    const thrust = disk(
      (engine.power * p.propEff) / 100,
      rho,
      speed,
      p.diameter,
    );
    return {
      ...engine,
      thrust,
      efficiency: engine.input ? (thrust * speed) / engine.input : 0,
      details: [
        ...details,
        ["Shaft power", engine.power / 1000, "kW"] as Reading,
        ...engine.details,
      ],
    };
  }
  const drive = p.throttle / 100,
    spool = 0.32 + 0.68 * Math.sqrt(drive),
    rpm = spool * m.limit;
  const b = fan ? p.bypass : 0;
  const t2 = T * (1 + 0.2 * p.mach ** 2),
    p2 = (P * (t2 / T) ** 3.5 * p.recovery) / 100;
  const core = ram
    ? rho * speed * p.area
    : ((fan ? 58 : prop || shaft ? 5 : 32) * spool * (p2 / 101325)) /
      Math.sqrt(t2 / 288.15);
  const scheduled = fan ? 1 + (p.fpr - 1) * spool ** 2 : 1;
  const pr = ram ? 1 : 1 + (p.pr - 1) * spool ** 2;
  const p3 = p2 * pr,
    p4 = 0.95 * p3;
  const eta = ram ? 1 : p.etaT / 100;
  const heat = fan ? fanHeatFraction(drive) : drive;

  // Recompute the entire gas path for each fan loading. Overall pressure
  // ratio stays on the spool schedule, so core compressor work changes too.
  function cycle(fpr: number) {
    const tf = t2 * (1 + (fpr ** (2 / 7) - 1) / 0.9);
    const t3 = ram
      ? t2
      : tf * (1 + ((pr / fpr) ** (2 / 7) - 1) / (p.etaC / 100));
    const t4 = t3 + heat * Math.max(0, p.tit - t3);
    // Refer both sensible enthalpies to the same zero in the burner.
    const cpGas = cp + (1150 - cp) * clamp((t4 - t3) / 900);
    const ratio = (cpGas * t4 - cp * t3) / (0.99 * lhv - cpGas * t4);
    const compressor = cp * (t3 - t2 + b * (tf - t2));
    const t5 = t4 - compressor / (0.99 * (1 + ratio) * cpGas);
    const p5 = p4 * Math.max(0, 1 - (t4 - t5) / (eta * t4)) ** (cpGas / airR);
    const available =
      p5 > P ? cpGas * t5 * (1 - (P / p5) ** (airR / cpGas)) : 0;
    const bypassDrop = cp * tf * Math.max(0, 1 - (P / (p2 * fpr)) ** (2 / 7));
    return {
      fpr,
      tf,
      t3,
      t4,
      cpGas,
      ratio,
      compressor,
      t5,
      p5,
      available,
      bypassDrop,
    };
  }

  // Variable fan loading: take the scheduled pressure rise as a ceiling.
  // If the bypass jet would outrun the core, unload the fan until both
  // jets have the same exit speed or there is no fan work left to shed.
  // Never manufacture pressure by clipping the turbine exit to ambient.
  let point = cycle(scheduled);
  const minimum = Math.max(1, P / p2);
  if (
    fan &&
    drive > 0 &&
    scheduled > minimum &&
    0.96 * point.available < 0.97 * point.bypassDrop
  ) {
    let high = scheduled;
    point = cycle(minimum);
    if (0.96 * point.available > 0.97 * point.bypassDrop) {
      for (let i = 0; i < 36; i++) {
        const mid = cycle((point.fpr + high) / 2);
        if (0.96 * mid.available >= 0.97 * mid.bypassDrop) point = mid;
        else high = mid.fpr;
      }
    }
  }
  const {
    fpr,
    tf,
    t3,
    t4,
    cpGas,
    ratio,
    compressor,
    t5,
    p5,
    available,
    bypassDrop,
  } = point;
  const extracted = prop || shaft ? ((available * p.extract) / 100) * eta : 0;
  const shaftPower = core * (1 + ratio) * extracted * 0.98;
  // Free turbine expansion precedes the remaining nozzle expansion.
  const t6 = t5 - extracted / cpGas;
  const p6 =
    p5 * Math.max(0, 1 - extracted / (eta * cpGas * t5)) ** (cpGas / airR);
  const remaining = p6 > P ? cpGas * t6 * (1 - (P / p6) ** (airR / cpGas)) : 0;
  const ve = Math.sqrt(2 * 0.96 * remaining),
    vf = Math.sqrt(2 * 0.97 * bypassDrop);
  const valid =
    p5 > P && core > 0 && drive > 0 && ratio > 0 && (!fan || p2 * fpr > P);
  const fuel = valid ? core * ratio : 0;
  const propT = prop
    ? disk((shaftPower * p.propEff) / 100, rho, speed, p.diameter)
    : 0;
  const thrust = valid
    ? core * ((1 + ratio) * ve - speed + b * (vf - speed)) + propT
    : 0;
  const input = fuel * lhv,
    power = valid ? shaftPower : 0;
  details.push(
    ["Core air flow", core, "kg/s"],
    ["Inlet total temperature", t2, "K"],
    ["Compressor exit", t3, "K"],
    ["Burner exit", t4, "K"],
    ["Gas heat capacity", cpGas, "J/kg·K"],
    ["Nozzle supply pressure", p6 / 1000, "kPa"],
    ["Core jet speed", valid ? ve : 0, "m/s"],
    ["Fuel / air", valid ? ratio : 0, "kg/kg"],
  );
  if (!ram)
    details.push(
      ["Compressor + fan", valid ? (compressor * core) / 1000 : 0, "kW"],
      [
        "Core turbine",
        valid ? (core * (1 + ratio) * cpGas * (t4 - t5)) / 1000 : 0,
        "kW",
      ],
    );
  if (fan)
    details.push(
      ["Scheduled fan pressure ratio", scheduled, ""],
      ["Fan pressure ratio", fpr, ""],
      ["Bypass thrust", valid ? core * b * (vf - speed) : 0, "N"],
      ["Fan stream speed", valid ? vf : 0, "m/s"],
      ["Bypass flow", core * b, "kg/s"],
    );
  if (prop || shaft) details.push(["Shaft power", power / 1000, "kW"]);
  if (prop) details.push(["Propeller thrust", valid ? propT : 0, "N"]);
  if (!shaft)
    details.push(
      ["Useful power", (thrust * speed) / 1000, "kW"],
      ["TSFC", thrust > 0 ? (fuel * 3.6e6) / thrust : 0, "g/N·h"],
    );
  else details.push(["Fuel flow", fuel * 3600, "kg/h"]);
  const stations = [
    { label: "Ambient", pressure: P, temp: T },
    { label: "Diffuser", pressure: p2, temp: t2 },
  ];
  if (fan) stations.push({ label: "Fan", pressure: p2 * fpr, temp: tf });
  if (!ram) stations.push({ label: "Compressor", pressure: p3, temp: t3 });
  stations.push({ label: "Burner", pressure: p4, temp: t4 });
  if (valid) {
    if (!ram) stations.push({ label: "Core turbine", pressure: p5, temp: t5 });
    if (prop || shaft)
      stations.push({ label: "Free turbine", pressure: p6, temp: t6 });
    stations.push({
      label: "Core exit",
      pressure: P,
      temp: t6 - ve ** 2 / (2 * cpGas),
    });
  }
  return result(
    valid ? rpm : 0,
    rpm ? power / (rpmRad * rpm) : 0,
    input,
    details,
    {
      stream: {
        ambient: T,
        intakeT: t2,
        intakeP: p2,
        outletP: P,
        outletT: valid ? t6 - ve ** 2 / (2 * cpGas) : T,
        air: valid ? core : 0,
        out: valid ? core + fuel : 0,
        bypass: valid ? core * b : 0,
        bypassT: fan ? (valid ? tf - vf ** 2 / (2 * cp) : T) : undefined,
        bypassVelocity: fan ? (valid ? vf : 0) : undefined,
        velocity: valid ? ve : 0,
        gasCp: cpGas,
      },
      stations,
      fuel,
      thrust,
      power: shaft || prop ? power : thrust * speed,
      efficiency: input
        ? Math.max(0, (shaft ? power : thrust * speed) / input)
        : 0,
      warning: valid
        ? thrust < 0
          ? "Net drag"
          : ""
        : !drive
          ? "Fuel off"
          : ram
            ? "Insufficient ram pressure"
            : fan && p2 * fpr <= P
              ? "Insufficient bypass pressure"
              : "Insufficient turbine work",
    },
  );
}
