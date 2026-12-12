import type { Machine, Params } from "./catalog";
import {
  clamp,
  mod,
  rad,
  result,
  rpmRad,
  type Sample,
  type Reading,
} from "./common";
import {
  atPressure,
  saturation,
  singlePhase,
  wet,
  type Water,
  type Saturation,
} from "./water";
import { atmospheric, type MinePump } from "./newcomen";
import { flywheel } from "./flywheel";
import { steamTravel } from "./steamMotion";

export type SteamStage = {
  inlet: Water;
  release: Water;
  ideal: Water;
  outlet: Water;
  swept: number;
  work: number;
  available: number;
  head: Sample[];
  rear: Sample[];
  effort: number[];
};
export type SteamState = {
  mine?: MinePump;
  feed: Water;
  pump: Water;
  inlet: Water;
  outlet: Water;
  stages: SteamStage[];
  boiling: number;
  closed: boolean;
  mass: number;
  boiler: number;
  pumpPower: number;
  rejected: number;
  loss: number;
  net: number;
  indicated: number;
  workPerKg: number;
};
function endState(inlet: Water, back: Saturation, cut: number) {
  const ideal = atPressure(back, "s", inlet.s);
  const limit = inlet.v / cut;
  const path = [inlet];
  // Tabulate a real-water isentrope, then interpolate in specific volume.
  // Beyond the back pressure limit the cylinder communicates with exhaust.
  const steps = 112;
  for (let i = 1; i <= steps; i++) {
    const P = inlet.P * (back.P / inlet.P) ** (i / steps);
    const point = i === steps ? ideal : atPressure(saturation(P), "s", inlet.s);
    path.push(point);
    if (point.v >= limit) break;
  }
  function expand(v: number): Water {
    if (v <= inlet.v) return inlet;
    if (v >= ideal.v) return ideal;
    let a = 0,
      b = path.length - 1;
    while (b - a > 1) {
      const mid = (a + b) >> 1;
      if (path[mid].v < v) a = mid;
      else b = mid;
    }
    const l = path[a],
      r = path[b];
    const u = clamp((v - l.v) / (r.v - l.v));
    return {
      P: l.P + u * (r.P - l.P),
      T: l.T + u * (r.T - l.T),
      v,
      h: l.h + u * (r.h - l.h),
      s: inlet.s,
    };
  }
  return { ideal, release: expand(limit), expand };
}
function pistonStage(
  m: Machine,
  p: Params,
  inlet: Water,
  back: Saturation,
  massPerStroke: number,
): SteamStage {
  const cut = p.cutoff / 100;
  const { ideal, release, expand } = endState(inlet, back, cut);
  // Zero clearance. Work over a stroke equals admission flow work plus
  // closed expansion work minus displacement against the exhaust pressure.
  const available = inlet.h - release.h + (release.P - back.P) * release.v;
  const work = (available * p.expansion) / 100;
  const outlet = atPressure(back, "h", inlet.h - work);
  const swept = (massPerStroke * inlet.v) / cut;
  const head: Sample[] = [],
    rear: Sample[] = [],
    effort: number[] = [];
  for (let angle = 0; angle <= 360; angle++) {
    const { travel, opening } = steamTravel(m, angle);
    function sample(q: number, active: boolean) {
      const u = clamp(q);
      const w = active ? expand((u * inlet.v) / cut) : outlet;
      return { angle, volume: u * swept, pressure: w.P, temp: w.T, burn: 0 };
    }
    head.push(sample(travel, opening));
    rear.push(sample(1 - travel, !opening));
  }
  for (let i = 0; i < 360; i++) {
    const slope =
      (head[(i + 1) % 360].volume - head[(i + 359) % 360].volume) / (2 * rad);
    effort.push((head[i].pressure - rear[i].pressure) * slope);
  }
  return {
    inlet,
    ideal,
    release,
    outlet,
    swept,
    work,
    available,
    head,
    rear,
    effort,
  };
}
function prepare(m: Machine, p: Params) {
  const closed = m.kind !== "locomotive";
  const high = saturation(p.boiler * 1e5),
    low = saturation(closed ? p.backP * 1000 : 101325);
  const feed: Water = closed
    ? wet(low, 0)
    : singlePhase(1, low.P, p.ambient + 273.15);
  const pumpWork = (feed.v * (high.P - low.P)) / 0.78;
  const pump = atPressure(high, "h", feed.h + pumpWork);
  const inlet: Water =
    p.superheat > 0
      ? singlePhase(2, high.P, high.T + p.superheat)
      : wet(high, 1);
  const stages: SteamStage[] = [];
  const ideal = atPressure(low, "s", inlet.s);
  let massPerStroke = 0;
  if (m.kind !== "steamTurbine") {
    massPerStroke = (p.litres * 0.001 * (p.cutoff / 100)) / inlet.v;
    let state = inlet;
    for (let i = 0; i < m.n; i++) {
      // Equal pressure ratios between receivers. The later swept volumes
      // are implied by continuity, not additional independent inputs.
      const back =
        i === m.n - 1
          ? low
          : saturation(high.P * (low.P / high.P) ** ((i + 1) / m.n));
      const stage = pistonStage(m, p, state, back, massPerStroke);
      stages.push(stage);
      state = stage.outlet;
    }
  }
  const effort = Array.from({ length: 360 }, (_, i) =>
    stages.reduce((a, s, j) => a + s.effort[mod(i + j * 120, 360)], 0),
  );
  const mean = effort.reduce((a, b) => a + b, 0) / effort.length;
  return {
    closed,
    high,
    low,
    inlet,
    feed,
    pump,
    pumpWork,
    stages,
    massPerStroke,
    ideal,
    effort,
    mean,
  };
}
// Reuse the speed-independent pressure paths across integration substeps.
// Keep a value key so mutating a caller's parameter object also invalidates it.
const cache = new WeakMap<
  Params,
  { key: string; value: ReturnType<typeof prepare> }
>();
function reference(m: Machine, p: Params) {
  const key = [
    m.id,
    p.boiler,
    p.backP,
    p.cutoff,
    p.superheat,
    p.litres,
    p.expansion,
    p.ambient,
  ].join("/");
  let memo = cache.get(p);
  if (!memo || memo.key !== key) {
    memo = { key, value: prepare(m, p) };
    cache.set(p, memo);
  }
  return memo.value;
}
export function steam(m: Machine, p: Params, rpm: number) {
  if (m.kind === "newcomen") return atmospheric(m, p, rpm);
  const {
    closed,
    high,
    low,
    feed,
    pump,
    inlet,
    pumpWork,
    stages,
    ideal,
    massPerStroke,
  } = reference(m, p);
  const turbine = m.kind === "steamTurbine";
  const ratio = rpm / m.limit;
  const mechanical = turbine ? 0.97 : 0.94 - 0.14 * ratio ** 2;
  const mass = turbine ? p.steamFlow : (2 * massPerStroke * rpm) / 60;
  let outlet: Water, torque: number;
  if (turbine) {
    // Constant flow and a simple parabolic speed factor with peak at
    // rated speed. The analytic torque limit is finite at standstill.
    const rated = m.limit * 0.6;
    const x = rpm / rated;
    const peak = ((inlet.h - ideal.h) * p.expansion) / 100;
    const work = peak * x * Math.max(0, 2 - x);
    outlet = atPressure(low, "h", inlet.h - work);
    torque = (mechanical * mass * peak * Math.max(0, 2 - x)) / (rated * rpmRad);
  } else {
    outlet = stages.at(-1)!.outlet;
    torque = (mechanical * massPerStroke * (inlet.h - outlet.h)) / Math.PI;
  }
  const boiler = mass * (inlet.h - pump.h),
    pumpPower = mass * pumpWork;
  const indicated = mass * (inlet.h - outlet.h);
  const shaft = rpm * rpmRad * torque;
  const loss = indicated - shaft;
  const rejected = mass * (outlet.h - feed.h);
  const net = shaft - pumpPower;
  const state: SteamState = {
    feed,
    pump,
    inlet,
    outlet,
    stages,
    closed,
    mass,
    boiler,
    pumpPower,
    indicated,
    rejected,
    loss,
    net,
    boiling: high.T,
    workPerKg: inlet.h - outlet.h,
  };
  const details: Reading[] = [
    ["Steam flow", mass, "kg/s"],
    ["Boiling point", high.T - 273.15, "°C"],
    ["Inlet temperature", inlet.T - 273.15, "°C"],
    ["Exhaust temperature", outlet.T - 273.15, "°C"],
    ["Exhaust pressure", low.P / 1000, "kPa"],
    ["Inlet enthalpy", inlet.h / 1000, "kJ/kg"],
    ["Outlet enthalpy", outlet.h / 1000, "kJ/kg"],
    ["Boiler heat", boiler / 1000, "kW"],
    ["Feed pump", pumpPower / 1000, "kW"],
    ["Indicated power", indicated / 1000, "kW"],
    ["Mechanical loss", loss / 1000, "kW"],
    ["Gross shaft", shaft / 1000, "kW"],
    ["Net of pump", net / 1000, "kW"],
    [closed ? "Condenser duty" : "Exhaust heat", rejected / 1000, "kW"],
    ["Net thermal efficiency", boiler > 0 ? (100 * net) / boiler : 0, "%"],
  ];
  if (outlet.quality !== undefined)
    details.push(["Outlet vapor fraction", 100 * outlet.quality, "%"]);
  if (!turbine) details.push(["Steam per stroke", massPerStroke * 1000, "g"]);
  return result(rpm, torque, boiler + pumpPower, details, {
    steam: state,
    heat: loss + rejected,
    cycle: stages[0]?.head ?? [],
    warning:
      outlet.quality !== undefined && outlet.quality < 0.83
        ? "Wet exhaust"
        : "",
  });
}

export function steamWheel(m: Machine, p: Params, rpm: number, torque: number) {
  const { effort, mean } = reference(m, p);
  return flywheel(
    effort.map((t) => (torque * t) / mean),
    rpm,
    p.inertia,
  );
}
export function steamTrace(
  m: Machine,
  p: Params,
  rpm: number,
  torque: number,
  stage = 0,
) {
  const { stages } = reference(m, p);
  if (!stages.length) return [];
  const s = stages[stage];
  const wheel = steamWheel(m, p, rpm, torque);
  return wheel.torque.map((moment, i) => {
    const j = mod(i + stage * 120, 360),
      head = s.head[j],
      rear = s.rear[j];
    return {
      x: i,
      rpm: wheel.speed[i],
      torque: moment,
      power: (moment * wheel.speed[i] * rpmRad) / 1000,
      pressure: head.pressure / 1e5,
      temp: head.temp,
      volume: head.volume * 1e6,
      rear_bar: rear.pressure / 1e5,
      rear_K: rear.temp,
      rear_cm3: rear.volume * 1e6,
      net_work_J: wheel.work[i],
      continuous_turn: Number(wheel.continuous),
    };
  });
}
export function steamTable(s: SteamState) {
  const states: [string, Water, number?][] = s.mine
    ? [
        ["Makeup water", s.feed],
        ["Boiler outlet", s.inlet],
        ["Injection water", s.feed, (s.mine.injection * s.mine.rate) / 60],
        [
          "Mixed drain",
          s.outlet,
          s.mass + (s.mine.injection * s.mine.rate) / 60,
        ],
      ]
    : [
        [s.closed ? "Condensate" : "Makeup water", s.feed],
        ["Pump outlet", s.pump],
        ["Boiler outlet", s.inlet],
        ...s.stages
          .slice(0, -1)
          .map((stage, i): [string, Water] => [
            "Receiver " + (i + 1),
            stage.outlet,
          ]),
        ["Exhaust", s.outlet],
      ];
  return states.map(([state, w, flow]) => ({
    state,
    pressure_kPa: w.P / 1000,
    temperature_C: w.T - 273.15,
    enthalpy_kJ_kg: w.h / 1000,
    entropy_kJ_kgK: w.s / 1000,
    specific_m3_kg: w.v,
    quality: w.quality ?? "",
    flow_kg_s: flow ?? s.mass,
  }));
}

// Ideal equilibrium heating experiment at the boiler pressure. Energy is
// per kilogram from pump outlet to inlet steam. A vapor mass fraction is
// well-defined along this entire teaching curve as 0 (liquid), x, or 1.
export function heatingTable(s: SteamState) {
  const sat = saturation(s.inlet.P);
  const sensible = sat.liquid.h - s.pump.h;
  const latent = sat.vapor.h - sat.liquid.h;
  const superheat = s.inlet.h - sat.vapor.h;
  const total = s.inlet.h - s.pump.h;
  const state = (energy: number) => {
    const offset = energy - sensible;
    const x = clamp(offset / latent);
    const w =
      energy === total
        ? s.inlet
        : energy === 0
          ? s.pump
          : atPressure(sat, "h", s.pump.h + energy);
    const volume = x === 0 ? 0 : x === 1 ? 1 : (x * sat.vapor.v) / w.v;
    return {
      energy_kJ_kg: energy / 1000,
      temperature_C: w.T - 273.15,
      vapor_mass_pct: x * 100,
      vapor_volume_pct: volume * 100,
      specific_m3_kg: w.v,
      entropy_kJ_kgK: w.s / 1000,
    };
  };
  const rows = Array.from({ length: 201 }, (_, i) => state(total * (i / 200)));
  return { sensible, latent, superheat, total, rows };
}
