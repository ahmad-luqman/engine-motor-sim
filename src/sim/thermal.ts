import { endGas } from "./knock";
import { type Machine, type Params, displacement } from "./catalog";
import {
  clamp,
  rad,
  result,
  type Sample,
  type Result,
  type Exhaust,
  type Reading,
} from "./common";
// Octane numbers drive the knock indicator only. Iso-octane is 100 by
// definition; ethanol and methane use typical research octane numbers,
// although the delay correlation was fitted to reference fuels. Hydrogen
// and the diesel surrogate have no octane here and show no indicator.
export const fuels: {
  name: string;
  formula: string;
  C: number;
  H: number;
  O: number;
  lhv: number;
  octane?: number;
}[] = [
  {
    name: "Iso-octane",
    formula: "C₈H₁₈",
    C: 8,
    H: 18,
    O: 0,
    lhv: 44.3,
    octane: 100,
  },
  {
    name: "Ethanol",
    formula: "C₂H₆O",
    C: 2,
    H: 6,
    O: 1,
    lhv: 26.8,
    octane: 108,
  },
  { name: "Methane", formula: "CH₄", C: 1, H: 4, O: 0, lhv: 50, octane: 120 },
  { name: "Hydrogen", formula: "H₂", C: 0, H: 2, O: 0, lhv: 120 },
  { name: "Diesel surrogate", formula: "C₁₂H₂₆", C: 12, H: 26, O: 0, lhv: 43 },
];
export function chemistry(m: Machine, p: Params) {
  const f = fuels[m.kind === "diesel" ? 4 : p.fuel];
  const oxygen = f.C + f.H / 4 - f.O / 2,
    molar = 12.011 * f.C + 1.008 * f.H + 15.999 * f.O;
  const stoich = (oxygen * (31.998 + 3.76 * 28.014)) / molar;
  const fraction = Math.min(1, p.lambda);
  return {
    ...f,
    oxygen,
    molar,
    stoich,
    fraction,
    afr: stoich * p.lambda,
    co2: (fraction * f.C * 44.009) / molar,
    water: (((fraction * f.H) / 2) * 18.015) / molar,
  };
}
// Mass rates in kg/s, with oxygen-limited complete oxidation of a fuel fraction.
export function products(
  mix: ReturnType<typeof chemistry>,
  air: number,
  fuel: number,
): Exhaust {
  const burned = Math.min(fuel, air / mix.stoich);
  const oxygenShare = 31.998 / (31.998 + 3.76 * 28.014);
  return {
    co2: (burned * mix.C * 44.009) / mix.molar,
    water: (burned * mix.H * 18.015) / (2 * mix.molar),
    oxygen: Math.max(0, (air - burned * mix.stoich) * oxygenShare),
    nitrogen: air * (1 - oxygenShare),
    unburned: fuel - burned,
  };
}
// All slider dimensions use the same unit as stroke. Zero is top dead center.
export function position(angle: number, stroke: number, rod: number) {
  const r = stroke / 2,
    t = angle * rad;
  return (
    r * (1 - Math.cos(t)) + rod - Math.sqrt(rod * rod - (r * Math.sin(t)) ** 2)
  );
}
export function burn(angle: number, start: number, duration: number) {
  const x = clamp((angle - start) / duration);
  return -Math.expm1(-5 * x ** 3) / -Math.expm1(-5);
}
export const enabled = (p: Params, i: number) => !(p.cut & (1 << i));
export function portTemperature(r: Result, index: number) {
  const cycle = r.cylinders?.[index] ?? r.cycle;
  return cycle[((cycle.length - 1) * 3) / 4 + 1].temp;
}
export function combustion(m: Machine, p: Params, rpm: number, step = 1) {
  const lit = singleZone(m, p, rpm, step, true);
  if (!p.cut) return lit;
  const off = singleZone(m, p, rpm, step, false);
  const cylinders = Array.from({ length: m.n }, (_, i) =>
    enabled(p, i) ? lit.cycle : off.cycle,
  );
  const active = cylinders.filter((c) => c === lit.cycle).length;
  const share = active / m.n;
  const torque = lit.torque * share + off.torque * (1 - share);
  const exhaust = { ...lit.exhaust! };
  for (const species of Object.keys(exhaust) as (keyof Exhaust)[]) {
    exhaust[species] =
      lit.exhaust![species] * share + off.exhaust![species] * (1 - share);
  }
  // The knock reading exists only while fuel burns, so an unfired cycle
  // has no matching row; it describes the firing cylinders. It is the last
  // row, so every earlier row still lines up with the unfired details.
  const knock = active ? lit.knock : undefined;
  const details = lit.details
    .filter(([name]) => knock || !name.startsWith("Knock"))
    .map(([name, value, unit], index): [string, number, string] => {
      if (name.startsWith("Knock")) return [name, value, unit];
      const cold = off.details[index][1];
      const total = ["Fuel flow", "Ideal CO₂", "Ideal H₂O"].includes(name);
      const perCylinder = [
        "Peak pressure",
        "Peak gas temperature",
        "Air / fuel",
      ].includes(name);
      return [
        name,
        total
          ? value * share
          : perCylinder
            ? active
              ? value
              : cold
            : share * value + (1 - share) * cold,
        unit,
      ];
    });
  details.push(["Fueled cylinders", active, "of " + m.n]);
  const stream = { ...lit.stream! };
  const hot = stream.out * share,
    cold = off.stream!.out * (1 - share);
  stream.out = hot + cold;
  if (stream.out)
    stream.outletT =
      (hot * stream.outletT + cold * off.stream!.outletT) / stream.out;
  return result(rpm, torque, lit.input * share, details, {
    stream,
    cylinders,
    exhaust,
    cycle: cylinders[0],
    knock,
    fuel: lit.fuel * share,
    heat: lit.heat * share,
    warning: active ? active + " / " + m.n + " enabled" : "Fuel cut",
  });
}
function singleZone(
  m: Machine,
  p: Params,
  rpm: number,
  step: number,
  firing: boolean,
) {
  const rotary = m.kind === "rotary",
    quarter = rotary ? 270 : 180;
  const d = m.kind === "diesel",
    mix = chemistry(m, p);
  const v = displacement(m, p) / 1000 / m.n,
    clearance = v / (p.cr - 1);
  const ambient = p.pressure * 1e5,
    command = p.throttle / 100,
    speed = rpm / m.limit;
  const boost = p.boost * 1e5 * command;
  const loss = p.restriction * 1000 * speed ** 2 * (d ? 1 : command ** 2);
  const inlet =
    Math.max(ambient * 0.04, ambient + boost - loss) *
    (d ? 1 : 0.2 + 0.8 * command);
  const incoming = p.ambient + 273.15;
  const compressorRise =
    (incoming * ((1 + boost / ambient) ** (2 / 7) - 1)) / 0.74;
  const t0 =
    incoming + p.intakeRise + compressorRise * (1 - p.intercooler / 100);
  const ve = clamp(
    0.94 - 0.85 * (speed - 0.47) ** 2 - 0.18 * speed ** 5,
    0.32,
    1,
  );
  const air = (inlet * v * ve) / (287 * t0);
  const fuel =
    Number(firing) *
    (air / mix.afr) *
    (d ? command : clamp(command * 14)) *
    clamp((1.04 - speed) * 25);
  const Q = fuel * mix.lhv * 1e6,
    gamma = d ? 1.34 : 1.32;
  const heat =
    Q *
    (fuel ? Math.min(1, air / (fuel * mix.stoich)) : 0) *
    (d ? 0.76 : rotary ? 0.65 : 0.73) *
    (d ? 1 : clamp(1 - 1.3 * Math.max(0, p.lambda - 1.1) ** 2));
  const start = 2 * quarter - p.advance,
    duration = p.duration * (0.87 + 0.3 * speed);
  const exhaust = ambient * 1.035 + p.back * 1000 * speed ** 2;
  let egt = t0;
  let pressure = inlet,
    volume = clearance,
    work = 0,
    peak = 0,
    tPeak = 0,
    xb = 0;
  const cycle: Sample[] = [];
  for (let angle = 0; angle <= 4 * quarter; angle += step) {
    const next =
      clearance +
      v *
        (rotary
          ? (1 - Math.cos((angle * rad * 2) / 3)) / 2
          : position(angle, p.stroke, p.rod) / p.stroke);
    let temp = t0;
    if (angle > quarter && angle <= 3 * quarter) {
      const fraction = fuel ? burn(angle, start, duration) : 0;
      // Split the adiabatic step around an isochoric heat pulse at mid-volume.
      const mid = (volume + next) / 2;
      const dq = heat * (fraction - xb);
      const final =
        pressure * (volume / next) ** gamma +
        (((gamma - 1) * dq) / mid) * (mid / next) ** gamma;
      work += dq + (pressure * volume - final * next) / (gamma - 1);
      pressure = final;
      xb = fraction;
      temp = (t0 * pressure * next) / (inlet * (clearance + v));
    } else {
      pressure = angle <= quarter ? inlet : exhaust;
      work += pressure * (next - volume);
      if (angle > 3 * quarter) temp = egt;
    }
    if (angle === 3 * quarter) {
      const expanded =
        temp * Math.min(1, exhaust / pressure) ** ((gamma - 1) / gamma);
      // Mix early and late blowdown and allow port heat rejection.
      egt = t0 + 0.9 * (0.4 * temp + 0.6 * expanded - t0);
    }
    volume = next;
    peak = Math.max(peak, pressure);
    tPeak = Math.max(tPeak, temp);
    cycle.push({ angle, pressure, volume, temp, burn: xb });
  }
  const friction = (0.68 + 0.58 * speed + 1.1 * speed ** 2) * 1e5 * v;
  const torque = ((work - friction) * m.n) / ((rotary ? 2 : 4) * Math.PI);
  const rate = (m.n * rpm) / (rotary ? 60 : 120);
  const exhaustFlow = products(mix, air * rate, fuel * rate);
  const octane = d ? undefined : fuels[p.fuel].octane;
  const knock =
    // A stopped shaft gives the end gas no time scale.
    octane && fuel && rpm > 0
      ? endGas(cycle, { T: t0, P: inlet }, rpm, octane, quarter)
      : undefined;
  return result(
    rpm,
    torque,
    Q * rate,
    [
      ["Peak pressure", peak / 1e5, "bar"],
      ["Peak gas temperature", tPeak, "K"],
      ["Indicated work", work, rotary ? "J/face" : "J/cyl"],
      ["Brake MEP", (work - friction) / v / 1e5, "bar"],
      ["Intake pressure", inlet / 1e5, "bar"],
      ["Air / fuel", fuel ? air / fuel : 0, "kg/kg"],
      ["Fuel flow", fuel * rate * 3600, "kg/h"],
      ["Ideal CO₂", exhaustFlow.co2 * 1000, "g/s"],
      ["Ideal H₂O", exhaustFlow.water * 1000, "g/s"],
      ["Heat to gas", heat, rotary ? "J/face" : "J/cyl"],
      rotary
        ? ["Rotor speed", rpm / 3, "rpm"]
        : ["Mean piston speed", (((2 * p.stroke) / 1000) * rpm) / 60, "m/s"],
      ...(knock
        ? [["Knock integral, uncalibrated", knock.integral, ""] as Reading]
        : []),
    ],
    {
      cycle,
      knock,
      stream: {
        ambient: incoming,
        intakeT: t0,
        outletT: egt,
        intakeP: inlet,
        outletP: exhaust,
        air: air * rate,
        out: (air + fuel) * rate,
      },
      exhaust: exhaustFlow,
      fuel: fuel * rate,
      heat: (Q - heat) * rate,
      warning: !fuel ? "Fuel cut" : torque <= 0 ? "Motoring" : "",
    },
  );
}
export function stirling(m: Machine, p: Params, rpm: number) {
  const v = displacement(m, p) / 2000,
    dead = p.dead * 1e-6;
  const tr = (p.hot - p.cold) / Math.log(p.hot / p.cold);
  const volumes = Array.from({ length: 361 }, (_, angle) => {
    const vol = (a: number) =>
      v * (0.08 + position(a, p.stroke, p.rod) / p.stroke);
    const h = vol(angle),
      c = vol(angle - 90);
    return { angle, h, c, inv: 1 / (h / p.hot + c / p.cold + dead / tr) };
  });
  const nR =
    (p.charge * 1e5 * 360) / volumes.slice(1).reduce((a, b) => a + b.inv, 0);
  let work = 0,
    hotWork = 0;
  const cycle = volumes.map(({ angle, h, c, inv }, i) => {
    const prev = volumes[i ? i - 1 : 0],
      pressure = nR * inv,
      avg = (nR * (inv + prev.inv)) / 2;
    hotWork += avg * (h - prev.h);
    work += avg * (h - prev.h + c - prev.c);
    return {
      angle,
      volume: h + c + dead,
      pressure,
      temp: (h + c + dead) * inv,
      burn: 0,
    };
  });
  const heat = hotWork + 1.5 * nR * (p.hot - p.cold) * (1 - p.regen / 100);
  const torque =
    work / (2 * Math.PI) - v * 1e5 * (0.025 + 0.24 * (rpm / m.limit) ** 2);
  return result(
    rpm,
    torque,
    (heat * rpm) / 60,
    [
      ["Cycle work", work, "J"],
      ["Expansion heat", hotWork, "J"],
      ["Heater input", heat, "J/cycle"],
      ["Carnot limit", 100 * (1 - p.cold / p.hot), "%"],
      ["Helium charge", (nR / 8.314) * 4, "g"],
      ["Regenerator temperature", tr, "K"],
    ],
    { cycle },
  );
}
