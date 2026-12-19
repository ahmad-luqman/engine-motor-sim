import {
  atPressure,
  boiling,
  saturation,
  singlePhase,
  type Saturation,
} from "../../water";
import { arrow, circle, line, polar, rect, text, tracers } from "../shapes";
import {
  check,
  control,
  near,
  reading,
  type Bench,
  type Params,
  type Shape,
  type Vec,
} from "../types";

// Water is the refrigerant (R718). Every property comes from the IAPWS-IF97
// functions in water.ts: Region 4 for saturation, Region 1 for liquid and
// Region 2 for vapour. Region 4 reaches down to 611.213 Pa (0 °C), which
// covers evaporation at a few kilopascals, and the lab's saturation()
// stops at 16.529 MPa. The vapour isobar search stops at 1073.15 K.
const lowest_Pa = 611.213,
  highest_Pa = 16.529e6;

// water.ts gives the boiling temperature at a pressure. Invert it by
// bisection in ln P rather than adding coefficients of our own.
export function saturationPressure(T_K: number) {
  if (!(T_K >= boiling(lowest_Pa) && T_K <= boiling(highest_Pa)))
    throw new RangeError("Outside the saturation range of the water model");
  let low = Math.log(lowest_Pa),
    high = Math.log(highest_Pa);
  for (let i = 0; i < 60; i++) {
    const mid = (low + high) / 2;
    if (boiling(Math.exp(mid)) < T_K) low = mid;
    else high = mid;
  }
  return Math.exp((low + high) / 2);
}

type Point = { P: number; T: number; v: number; h: number; s: number };

export type HeatPumpSetup = {
  evaporating_K: number;
  condensing_K: number;
  stages: number; // equal pressure ratios, intercooled to the condensing temperature
  compressor: number; // isentropic efficiency of each stage
  heating_W: number; // heat delivered at or above the condensing temperature
};

export function heatPump(s: HeatPumpSetup) {
  if (!(s.compressor > 0 && s.compressor <= 1))
    throw new RangeError("Isentropic efficiency must lie in (0, 1]");
  const low = saturation(saturationPressure(s.evaporating_K));
  const high: Saturation =
    s.condensing_K > s.evaporating_K
      ? saturation(saturationPressure(s.condensing_K))
      : low;
  const count = Math.max(1, Math.round(s.stages));
  const ratio = high.P / low.P;
  // Saturated vapour leaves the evaporator. Each stage compresses with the
  // same isentropic efficiency, and between stages the vapour gives its
  // superheat to the heat sink, down to the condensing temperature.
  let inlet: Point = low.vapor;
  let work = 0,
    intercooling = 0,
    compressorEntropy = 0,
    intercoolerEntropy = 0,
    isentropicDrift = 0;
  const path: Point[] = [inlet];
  for (let k = 1; k <= count; k++) {
    const sat = k === count ? high : saturation(low.P * ratio ** (k / count));
    const ideal = atPressure(sat, "s", inlet.s);
    const outlet: Point = atPressure(
      sat,
      "h",
      inlet.h + (ideal.h - inlet.h) / s.compressor,
    );
    work += outlet.h - inlet.h;
    compressorEntropy += outlet.s - inlet.s;
    // Entropy re-evaluated forward from the outlet temperature, for the
    // isentropic check. atPressure itself echoes the entropy it was given.
    if (ideal.T > sat.T)
      isentropicDrift = Math.max(
        isentropicDrift,
        Math.abs(singlePhase(2, sat.P, ideal.T).s - inlet.s),
      );
    path.push(outlet);
    if (k < count) {
      const cooled: Point =
        outlet.T > high.T ? singlePhase(2, sat.P, high.T) : outlet;
      intercooling += outlet.h - cooled.h;
      intercoolerEntropy +=
        (outlet.h - cooled.h) / high.T - (outlet.s - cooled.s);
      path.push(cooled);
      inlet = cooled;
    }
  }
  const discharge = path.at(-1)!;
  const desuperheat = discharge.h - high.vapor.h;
  const condensing = high.vapor.h - high.liquid.h;
  const heat = intercooling + desuperheat + condensing;
  // The valve does no work and passes no heat, so enthalpy is unchanged.
  const flash = atPressure(low, "h", high.liquid.h);
  const quality = flash.quality ?? 0;
  const cooling = (1 - quality) * (low.vapor.h - low.liquid.h);
  const lift_K = high.T - low.T;
  const flow = heat > 0 ? s.heating_W / heat : 0;
  // Entropy generated per kilogram, with the sink at the condensing
  // temperature and the source at the evaporating temperature.
  const entropy = {
    compressor: compressorEntropy,
    intercoolers: intercoolerEntropy,
    condenser:
      (discharge.h - high.liquid.h) / high.T - (discharge.s - high.liquid.s),
    valve: flash.s - high.liquid.s,
    evaporator: low.vapor.s - flash.s - cooling / low.T,
  };
  return {
    low,
    high,
    path,
    discharge,
    flash,
    quality,
    ratio,
    stageRatio: ratio ** (1 / count),
    work, // J/kg
    heat, // J/kg, intercoolers and condenser together
    cooling, // J/kg
    intercooling,
    desuperheat,
    condensing,
    flow, // kg/s
    power_W: flow * work,
    cooling_W: flow * cooling,
    suction: flow * low.vapor.v, // m³/s
    // No lift needs no work. The ratios are then reported as zero.
    copHeating: work > 0 ? heat / work : 0,
    copCooling: work > 0 ? cooling / work : 0,
    carnotHeating: lift_K > 0 ? high.T / lift_K : 0,
    carnotCooling: lift_K > 0 ? low.T / lift_K : 0,
    entropy,
    minimumWork: heat * (1 - low.T / high.T), // J/kg, reversible
    isentropicDrift,
  };
}

const setupOf = (p: Params): HeatPumpSetup => ({
  evaporating_K: p.evap + 273.15,
  condensing_K: p.evap + p.lift + 273.15,
  stages: p.stages,
  compressor: p.eta / 100,
  heating_W: p.duty * 1000,
});

// Plots and checks revisit the same cycles. Property inversions are the
// expensive part, so keep recent results by their inputs.
const cache = new Map<string, ReturnType<typeof heatPump>>();
function solved(s: HeatPumpSetup) {
  const key = [
    s.evaporating_K,
    s.condensing_K,
    s.stages,
    s.compressor,
    s.heating_W,
  ].join();
  let r = cache.get(key);
  if (!r) {
    if (cache.size > 4000) cache.clear();
    cache.set(key, (r = heatPump(s)));
  }
  return r;
}

const celsius = (k: number) => k - 273.15;
const stageLimit = 2; // DOE Steam Tip Sheet 11: less than two per stage

export const heatPumpBench: Bench = {
  id: "heat-pump",
  name: "Water-vapour heat pump",
  family: "Heat engines and cycles",
  question:
    "How close can a vapour-compression heat pump come to the Carnot coefficient of performance, and where does the rest go?",
  summary:
    "Raise the temperature lift and watch both coefficients of performance fall. Then add compression stages to cool the vapour between them and bring the discharge temperature down.",
  source: {
    label:
      "US DOE · Use Vapor Recompression to Recover Low-Pressure Waste Steam",
    url: "https://www.energy.gov/sites/prod/files/2014/05/f16/steam11_waste_steam.pdf",
  },
  related: "steam-turbine",
  limits: [
    "Water is the only refrigerant, because it is the only fluid with validated properties in this repository. Its vapour is so thin near room temperature that the suction volume flow is enormous. Common refrigerants need their own property model.",
    "The source tip sheet limits vapour recompression to inlet pressures above atmospheric and less than 2:1 per stage. Vacuum water chillers exist, but this bench does not size their compressors.",
    "Saturated vapour enters the compressor and saturated liquid leaves the condenser. Pressure drops, heat leaks, motor losses and the temperature differences needed to drive heat through the exchangers are left out.",
    "Intercoolers cool only to the condensing temperature and deliver that heat to the same sink. Liquid injection, flash economisers and part-load behaviour are not modelled.",
    "Supported range: evaporation from 5 °C, condensation up to 150 °C and vapour below 800 °C, inside IAPWS-IF97 Regions 1, 2 and 4.",
  ],
  controls: [
    {
      title: "Temperatures",
      items: [
        control("evap", "Evaporating temperature", 10, 5, 90, "°C"),
        control("lift", "Temperature lift", 30, 10, 60, "K"),
      ],
    },
    {
      title: "Compressor",
      items: [
        control("stages", "Compression stages", 3, 1, 3),
        control("eta", "Stage isentropic efficiency", 75, 50, 100, "%"),
      ],
    },
    {
      title: "Load",
      items: [control("duty", "Heat delivered", 100, 10, 500, "kW", 10)],
    },
  ],
  solve(p) {
    const r = solved(setupOf(p));
    return {
      readings: [
        { label: "Heating COP", value: r.copHeating, unit: "W/W", digits: 2 },
        { label: "Cooling COP", value: r.copCooling, unit: "W/W", digits: 2 },
        {
          label: "Carnot heating COP",
          value: r.carnotHeating,
          unit: "W/W",
          digits: 2,
        },
        {
          label: "Share of the Carnot COP",
          value: (100 * r.copHeating) / r.carnotHeating,
          unit: "%",
        },
        {
          label: "Compressor power",
          value: r.power_W / 1000,
          unit: "kW",
          digits: 2,
        },
        { label: "Heat absorbed", value: r.cooling_W / 1000, unit: "kW" },
        { label: "Vapour flow", value: 1000 * r.flow, unit: "g/s" },
        {
          label: "Suction volume flow",
          value: r.suction,
          unit: "m³/s",
          digits: 3,
        },
        { label: "Pressure ratio", value: r.ratio, unit: ":1", digits: 2 },
        {
          label: "Pressure ratio per stage",
          value: r.stageRatio,
          unit: ":1",
          digits: 2,
        },
        {
          label: "Evaporating pressure",
          value: r.low.P / 1000,
          unit: "kPa",
          digits: 3,
        },
        {
          label: "Condensing pressure",
          value: r.high.P / 1000,
          unit: "kPa",
          digits: 2,
        },
        {
          label: "Discharge temperature",
          value: celsius(r.discharge.T),
          unit: "°C",
          digits: 0,
        },
        {
          label: "Vapour flashed in the valve",
          value: 100 * r.quality,
          unit: "%",
          digits: 2,
        },
      ],
      warning:
        r.stageRatio > stageLimit
          ? `Each stage compresses ${r.stageRatio.toFixed(2)}:1. The source puts the practical limit near 2:1 per stage, so add stages or reduce the lift.`
          : undefined,
    };
  },
  plots(p) {
    const setup = setupOf(p);
    const lifts = Array.from({ length: 51 }, (_, i) => 10 + i);
    const byLift = lifts.map((x) => ({
      x,
      r: solved({ ...setup, condensing_K: setup.evaporating_K + x }),
    }));
    // Work per kilowatt of heat, split into the reversible minimum and
    // the work lost to each source of entropy.
    const share = (r: ReturnType<typeof heatPump>, part: number) =>
      (1000 * r.low.T * part) / r.heat;
    const sources = Array.from({ length: 41 }, (_, i) => 5 + (i * 85) / 40);
    const bySource = sources.map((x) => ({
      x,
      r: solved({
        ...setup,
        evaporating_K: x + 273.15,
        condensing_K: x + p.lift + 273.15,
      }),
    }));
    return [
      {
        title: "Coefficient of performance against temperature lift",
        axis: "Lift (K)",
        unit: "W/W",
        lines: [
          {
            label: "Heating",
            points: byLift.map(({ x, r }) => ({ x, y: r.copHeating })),
          },
          {
            label: "Cooling",
            points: byLift.map(({ x, r }) => ({ x, y: r.copCooling })),
          },
          {
            label: "Carnot",
            points: byLift.map(({ x, r }) => ({ x, y: r.carnotHeating })),
          },
        ],
        marker: { x: p.lift, label: "Now" },
      },
      {
        title: "Work per kilowatt of heat, minimum and losses",
        axis: "Lift (K)",
        unit: "W/kW",
        lines: [
          {
            label: "Reversible",
            points: byLift.map(({ x, r }) => ({
              x,
              y: (1000 * r.minimumWork) / r.heat,
            })),
          },
          {
            label: "Compressor",
            points: byLift.map(({ x, r }) => ({
              x,
              y: share(r, r.entropy.compressor),
            })),
          },
          {
            label: "Superheat",
            points: byLift.map(({ x, r }) => ({
              x,
              y: share(r, r.entropy.condenser + r.entropy.intercoolers),
            })),
          },
          {
            label: "Valve",
            points: byLift.map(({ x, r }) => ({
              x,
              y: share(r, r.entropy.valve),
            })),
          },
        ],
        marker: { x: p.lift, label: "Now" },
      },
      {
        title: "Suction volume flow against evaporating temperature",
        axis: "Evaporating temperature (°C)",
        unit: "m³/s",
        lines: [
          {
            label: "Water vapour at the compressor inlet",
            points: bySource.map(({ x, r }) => ({
              x,
              y: r.suction,
            })),
          },
        ],
        marker: { x: p.evap, label: "Now" },
      },
    ];
  },
  draw(p, phase) {
    const r = solved(setupOf(p));
    const count = Math.round(p.stages);
    const top = 34,
      bottom = -44;
    // Pipe width follows the logarithm of specific volume, so the thin
    // suction vapour visibly needs the widest duct.
    const bore = (v: number) =>
      Math.max(1.2, Math.min(7, 1.6 + 1.3 * Math.log10(Math.max(1, v * 10))));
    const centres = Array.from(
      { length: count },
      (_, i) => (i - (count - 1) / 2) * 34,
    );
    const suction: Vec[] = [
      [-76, 14],
      [-76, top],
      [centres[0] - 8, top],
    ];
    const delivery: Vec[] = [
      [centres[count - 1] + 8, top],
      [76, top],
      [76, 14],
    ];
    const liquid: Vec[] = [
      [76, -26],
      [76, bottom],
      [6, bottom],
    ];
    const mixture: Vec[] = [
      [-6, bottom],
      [-76, bottom],
      [-76, -26],
    ];
    const speed = Math.max(1, Math.round(p.duty / 100));
    const shapes: Shape[] = [
      line(suction, {
        stroke: "gas",
        width: bore(r.low.vapor.v),
        opacity: 0.55,
      }),
      line(delivery, {
        stroke: "hot",
        width: bore(r.discharge.v),
        opacity: 0.55,
      }),
      line(liquid, { stroke: "fluid", width: 1.4, opacity: 0.7 }),
      line(mixture, { stroke: "cool", width: 1.8, opacity: 0.7 }),
      // Evaporator: a pool boiling at low pressure.
      rect(-92, -26, 32, 40, { fill: "dark", stroke: "metal", width: 1.2 }),
      rect(-91, -25, 30, 14, { fill: "fluid", opacity: 0.45 }),
      ...Array.from({ length: 4 }, (_, i) => {
        const rise = (phase * 2 + i / 4) % 1;
        return circle([-86 + i * 7, -22 + 30 * rise], 1.2, {
          stroke: "cool",
          opacity: 1 - rise,
        });
      }),
      // Condenser: vapour condensing to a pool.
      rect(60, -26, 32, 40, { fill: "dark", stroke: "metal", width: 1.2 }),
      rect(61, -25, 30, 8, { fill: "fluid", opacity: 0.45 }),
      ...Array.from({ length: 4 }, (_, i) => {
        const fall = (phase * 2 + i / 4) % 1;
        return circle([66 + i * 7, 10 - 26 * fall], 1, { fill: "fluid" });
      }),
      // Expansion valve.
      line(
        [
          [-6, bottom + 4],
          [6, bottom - 4],
          [6, bottom + 4],
          [-6, bottom - 4],
          [-6, bottom + 4],
        ],
        { stroke: "metal", width: 1.2 },
      ),
      arrow([-98, -18], [-80, -18], "cool"),
      arrow([80, -18], [98, -18], "hot"),
      text(
        [-72, -36],
        (r.cooling_W / 1000).toFixed(0) + " kW in",
        "cool",
        4.5,
        "start",
      ),
      text([72, -36], p.duty.toFixed(0) + " kW out", "hot", 4.5, "end"),
      text(
        [-56, 0],
        celsius(r.low.T).toFixed(0) +
          " °C, " +
          (r.low.P / 1000).toFixed(2) +
          " kPa",
        "cool",
        4.5,
        "start",
      ),
      text(
        [56, 0],
        celsius(r.high.T).toFixed(0) +
          " °C, " +
          (r.high.P / 1000).toFixed(1) +
          " kPa",
        "hot",
        4.5,
        "end",
      ),
      text(
        [0, bottom + 8],
        "valve flashes " + (100 * r.quality).toFixed(1) + " %",
        "muted",
        4.5,
      ),
      text(
        [0, 14],
        (r.power_W / 1000).toFixed(1) +
          " kW shaft, discharge " +
          celsius(r.discharge.T).toFixed(0) +
          " °C",
        "accent",
        4.5,
      ),
      text(
        [0, 51],
        "COP " +
          r.copHeating.toFixed(2) +
          " heating, Carnot " +
          r.carnotHeating.toFixed(2),
        "accent",
        6,
      ),
    ];
    // Turbo-compressor stages with an intercooler between neighbours.
    centres.forEach((x, i) => {
      const hub: Vec = [x, top];
      shapes.push(
        circle(hub, 8, { fill: "dark", stroke: "metal", width: 1.2 }),
      );
      for (let b = 0; b < 6; b++) {
        const a = -2 * Math.PI * phase * 2 + (b * Math.PI) / 3;
        shapes.push(
          line([polar(2, a, hub), polar(7, a - 0.6, hub)], {
            stroke: "accent",
            width: 1.3,
          }),
        );
      }
      if (i < count - 1) {
        const mid = x + 17;
        shapes.push(
          line(
            [
              [x + 8, top],
              [mid - 4, top],
              [mid - 2, top + 3],
              [mid, top - 3],
              [mid + 2, top + 3],
              [mid + 4, top],
              [x + 26, top],
            ],
            { stroke: "hot", width: 1.4 },
          ),
          arrow([mid, top - 5], [mid, top - 12], "hot"),
        );
      }
    });
    shapes.push(
      ...tracers(suction, 3, phase * speed, "gas", 1.6),
      ...tracers(delivery, 3, phase * speed, "hot", 1.2),
      ...tracers(liquid, 4, phase * speed, "fluid", 1),
      ...tracers(mixture, 4, phase * speed, "cool", 1.2),
    );
    return shapes;
  },
  checks(p) {
    const setup = setupOf(p),
      r = solved(setup);
    const T0 = r.low.T;
    const generated =
      r.entropy.compressor +
      r.entropy.intercoolers +
      r.entropy.condenser +
      r.entropy.valve +
      r.entropy.evaporator;
    const lost = T0 * generated,
      excess = r.work - r.minimumWork;
    const floor = -1e-5 * (r.cooling / T0); // IF97 regions meet to about 1e-6
    const rounding = -1e-6; // J/(kg·K), from the isobar inversions
    const ideal = solved({ ...setup, compressor: 1 });
    // Clausius–Clapeyron slope from the bisected saturation curve against
    // the latent heat and volume change of the two single-phase regions.
    const slope = (at: Saturation) => {
      const dT = 0.01;
      return {
        curve:
          (saturationPressure(at.T + dT) - saturationPressure(at.T - dT)) /
          (2 * dT),
        latent:
          (at.vapor.h - at.liquid.h) / (at.T * (at.vapor.v - at.liquid.v)),
      };
    };
    const cold = slope(r.low),
      warm = slope(r.high);
    const latent = (at: Saturation) => ({
      heat: at.vapor.h - at.liquid.h,
      entropy: at.T * (at.vapor.s - at.liquid.s),
    });
    const boil = latent(r.low),
      condense = latent(r.high);
    const kJ = (j: number) => (j / 1000).toFixed(2);
    return [
      check(
        "Heating COP equals cooling COP plus one, from the energy balance",
        near(r.copHeating, r.copCooling + 1, 1e-9) &&
          near(r.heat, r.cooling + r.work, 1e-9),
        `Heat rejected ${kJ(r.heat)} kJ/kg from the intercoolers and condenser, heat absorbed ${kJ(r.cooling)} kJ/kg from the evaporating fraction and work ${kJ(r.work)} kJ/kg from the stages. COP ${r.copHeating.toFixed(4)} against ${r.copCooling.toFixed(4)} + 1.`,
      ),
      check(
        "The COP never exceeds the Carnot value, and the shortfall is the evaporating temperature times the entropy generated",
        r.copHeating <= r.carnotHeating &&
          r.copCooling <= r.carnotCooling &&
          near(lost, excess, 1e-9, 1e-6) &&
          r.entropy.compressor >= rounding &&
          r.entropy.intercoolers >= rounding &&
          r.entropy.condenser >= rounding &&
          r.entropy.valve >= rounding &&
          r.entropy.evaporator >= floor,
        `Heating ${r.copHeating.toFixed(3)} ≤ ${r.carnotHeating.toFixed(3)}, cooling ${r.copCooling.toFixed(3)} ≤ ${r.carnotCooling.toFixed(3)}. Work above the reversible minimum ${kJ(excess)} kJ/kg against ${kJ(lost)} kJ/kg of lost work: compressor ${kJ(T0 * r.entropy.compressor)}, superheat removal ${kJ(T0 * (r.entropy.condenser + r.entropy.intercoolers))}, valve ${kJ(T0 * r.entropy.valve)}.`,
      ),
      check(
        "With an isentropic efficiency of one, the entropy at each compressor outlet equals the inlet entropy",
        ideal.isentropicDrift <= 1e-5 &&
          Math.abs(ideal.entropy.compressor) <= 1e-6 &&
          ideal.work <= r.work,
        `Outlet entropy recomputed from pressure and temperature differs by ${ideal.isentropicDrift.toExponential(1)} J/(kg·K). Ideal work ${kJ(ideal.work)} kJ/kg against ${kJ(r.work)} kJ/kg now.`,
      ),
      check(
        "Latent heat equals temperature times the entropy of vaporisation at both pressures",
        near(boil.heat, boil.entropy, 1e-4) &&
          near(condense.heat, condense.entropy, 1e-4),
        `Evaporator ${kJ(boil.heat)} against ${kJ(boil.entropy)} kJ/kg. Condenser ${kJ(condense.heat)} against ${kJ(condense.entropy)} kJ/kg.`,
      ),
      check(
        "The saturation curve obeys the Clausius–Clapeyron relation at both temperatures",
        near(cold.curve, cold.latent, 1e-3) &&
          near(warm.curve, warm.latent, 1e-3),
        `dP/dT ${cold.curve.toFixed(2)} against ${cold.latent.toFixed(2)} Pa/K when evaporating, ${warm.curve.toFixed(1)} against ${warm.latent.toFixed(1)} Pa/K when condensing.`,
      ),
      check(
        "The valve keeps enthalpy and raises entropy, and the flow delivers the requested heat",
        near(r.flash.h, r.high.liquid.h, 1e-12) &&
          r.entropy.valve >= rounding &&
          near(r.flow * r.heat, setup.heating_W, 1e-9) &&
          near(r.power_W + r.cooling_W, setup.heating_W, 1e-9),
        `Flash quality ${(100 * r.quality).toFixed(2)} %, entropy rise ${r.entropy.valve.toFixed(2)} J/(kg·K). ${(r.power_W / 1000).toFixed(2)} kW of work + ${(r.cooling_W / 1000).toFixed(2)} kW absorbed = ${(setup.heating_W / 1000).toFixed(2)} kW delivered.`,
      ),
    ];
  },
  predict: {
    question:
      "Halve the temperature lift at the same evaporating temperature. What happens to the heating COP?",
    choices: [
      { id: "little", label: "It rises a little" },
      { id: "double", label: "It roughly doubles" },
      { id: "more", label: "It rises far more than double" },
    ],
    test: {
      label: "Halve the lift",
      apply: (p) => ({ ...p, lift: Math.round(p.lift / 2) }),
    },
    unready: (p) =>
      p.lift < 20
        ? "Halving this lift would go below the 10 K minimum. Raise the lift to try a prediction."
        : undefined,
    answer(before, after) {
      const read = (q: Params) => {
        const out = heatPumpBench.solve(q);
        return {
          cop: reading(out, "Heating COP"),
          carnot: reading(out, "Carnot heating COP"),
          share: reading(out, "Share of the Carnot COP"),
          work: reading(out, "Compressor power"),
        };
      };
      const a = read(before),
        b = read(after),
        ratio = b.cop / a.cop;
      const id = ratio < 1.45 ? "little" : ratio < 2.6 ? "double" : "more";
      const hot = (q: Params) => (q.evap + q.lift + 273.15).toFixed(0);
      return {
        id,
        explain: [
          `The heating COP goes from ${a.cop.toFixed(2)} to ${b.cop.toFixed(2)}, ${ratio.toFixed(2)} times as much.`,
          `The Carnot limit is the delivery temperature over the lift: ${hot(before)} K / ${before.lift} K = ${a.carnot.toFixed(2)} before and ${hot(after)} K / ${after.lift} K = ${b.carnot.toFixed(2)} after, ${(b.carnot / a.carnot).toFixed(2)} times as much.`,
          `The real cycle keeps a similar share of it, ${a.share.toFixed(1)}% then ${b.share.toFixed(1)}%, and the compressor power for the same heat falls from ${a.work.toFixed(1)} to ${b.work.toFixed(1)} kW.`,
        ].join(" "),
      };
    },
  },
};
