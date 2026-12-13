import {
  atPressure,
  saturation,
  singlePhase,
  wet,
  type Water,
} from "../../water";
import { line, polygon, rect, text, tracers } from "../shapes";
import {
  check,
  control,
  near,
  type Bench,
  type Params,
  type Shape,
  type Vec,
} from "../types";

// Topping cycle: a cold-air-standard Brayton cycle. Air is an ideal gas
// with constant specific heat, the fuel adds heat but no mass, and there
// are no pressure losses. All of these are assumed simplifications.
export const air = {
  cp: 1005, // J/(kg·K)
  gamma: 1.4,
  inlet_K: 288.15, // 15 °C compressor inlet and heat-rejection datum
  flow_kg_s: 50,
};
// Bottoming cycle assumptions.
export const hrsg = {
  approach_K: 25, // exhaust inlet minus steam outlet, assumed
  steamCap_K: 838.15, // 565 °C superheater limit, assumed
  pump: 0.78, // the existing steam solver's feed pump efficiency
};

export type GasSetup = {
  ratio: number; // compressor pressure ratio
  inlet_K: number; // turbine inlet temperature
  compressor: number; // isentropic efficiency
  turbine: number;
};

export function gasTurbine(g: GasSetup, flow = air.flow_kg_s) {
  const k = (air.gamma - 1) / air.gamma;
  const T1 = air.inlet_K;
  const T2 = T1 * (1 + (g.ratio ** k - 1) / g.compressor);
  const T3 = g.inlet_K;
  const T4 = T3 * (1 - g.turbine * (1 - g.ratio ** -k));
  const C = flow * air.cp; // heat capacity rate, W/K
  const compressor_W = C * (T2 - T1),
    turbine_W = C * (T3 - T4),
    fuel_W = C * (T3 - T2);
  const net_W = turbine_W - compressor_W;
  return {
    T1,
    T2,
    T3,
    T4,
    C,
    compressor_W,
    turbine_W,
    fuel_W,
    net_W,
    // Heat left in the exhaust above the compressor inlet temperature.
    exhaust_W: C * (T4 - T1),
    efficiency: fuel_W > 0 ? net_W / fuel_W : 0,
  };
}

export type SteamSetup = {
  pressure_Pa: number;
  condenser_Pa: number;
  pinch_K: number;
  stack_K: number; // lowest allowed stack temperature
  turbine: number; // steam turbine isentropic efficiency
};

// Water heated from the pump outlet to saturated liquid, as enthalpy and
// temperature samples. It depends only on the two pressures.
const economiserCache = new Map<string, { h: number; T: number }[]>();
function economiser(s: SteamSetup, pumped: Water, liquid: Water) {
  const key = s.pressure_Pa + "/" + s.condenser_Pa;
  let rows = economiserCache.get(key);
  if (!rows) {
    const high = saturation(s.pressure_Pa);
    const n = 96;
    rows = Array.from({ length: n + 1 }, (_, i) => {
      if (i === 0) return { h: pumped.h, T: pumped.T };
      if (i === n) return { h: liquid.h, T: liquid.T };
      const h = pumped.h + ((liquid.h - pumped.h) * i) / n;
      return { h, T: atPressure(high, "h", h).T };
    });
    if (economiserCache.size > 400) economiserCache.clear();
    economiserCache.set(key, rows);
  }
  return rows;
}

// Single-pressure heat-recovery steam generator and Rankine cycle on
// IAPWS-IF97 properties. Steam flow is the largest that keeps the gas at
// least the pinch above the water everywhere from the cold end to the
// evaporator, and the stack above its minimum.
export function bottoming(
  s: SteamSetup,
  exhaust_K: number,
  C: number, // gas heat capacity rate, W/K
  datum_K = air.inlet_K,
) {
  const high = saturation(s.pressure_Pa),
    low = saturation(s.condenser_Pa);
  const feed = wet(low, 0);
  const pumped = atPressure(
    high,
    "h",
    feed.h + (feed.v * (high.P - low.P)) / hrsg.pump,
  );
  const liquid = wet(high, 0);
  const steam_K = Math.min(exhaust_K - hrsg.approach_K, hrsg.steamCap_K);
  // Too cool to superheat: raise saturated steam if the pinch still allows.
  const steam: Water =
    steam_K > high.T ? singlePhase(2, high.P, steam_K) : wet(high, 1);
  const rows = economiser(s, pumped, liquid);
  // Each sample caps the flow: T_gas(h) = T4 − m (h_steam − h)/C must stay
  // at least the pinch above the water there.
  let flow = Infinity,
    limit: "pinch" | "stack" | "cold end" = "pinch";
  rows.forEach((row, i) => {
    const cap = (C * (exhaust_K - row.T - s.pinch_K)) / (steam.h - row.h);
    if (cap < flow) {
      flow = cap;
      limit = i === 0 ? "cold end" : "pinch";
    }
  });
  const stackCap = (C * (exhaust_K - s.stack_K)) / (steam.h - pumped.h);
  if (stackCap < flow) {
    flow = stackCap;
    limit = "stack";
  }
  flow = Math.max(0, flow);
  const recovered_W = flow * (steam.h - pumped.h);
  const stack_K = exhaust_K - recovered_W / C;
  const ideal = atPressure(low, "s", steam.s);
  const outlet = atPressure(
    low,
    "h",
    steam.h - s.turbine * (steam.h - ideal.h),
  );
  const turbine_W = flow * (steam.h - outlet.h),
    pump_W = flow * (pumped.h - feed.h),
    condenser_W = flow * (outlet.h - feed.h);
  const gasAt = (h: number) => exhaust_K - (flow * (steam.h - h)) / C;
  return {
    high,
    low,
    feed,
    pumped,
    liquid,
    steam,
    outlet,
    flow,
    limit: limit as "pinch" | "stack" | "cold end",
    recovered_W,
    stack_K,
    stack_W: C * (stack_K - datum_K),
    turbine_W,
    pump_W,
    condenser_W,
    net_W: turbine_W - pump_W,
    // Gas temperature where the water starts to boil, less saturation.
    pinch_K: gasAt(liquid.h) - high.T,
    coldEnd_K: stack_K - pumped.T,
    hotEnd_K: exhaust_K - steam.T,
    gasAt,
    efficiency: recovered_W > 0 ? (turbine_W - pump_W) / recovered_W : 0,
  };
}
export type Bottoming = ReturnType<typeof bottoming>;

// Water temperature at an enthalpy on the boiler isobar, evaluated
// directly rather than from the solver's economiser table.
export function waterAt(b: Bottoming, h: number) {
  if (h <= b.pumped.h) return b.pumped.T;
  if (h >= b.steam.h) return b.steam.T;
  return atPressure(b.high, "h", h).T;
}

export function plant(g: GasSetup, s: SteamSetup) {
  const gas = gasTurbine(g);
  const steam = bottoming(s, gas.T4, gas.C);
  const recovery = gas.exhaust_W > 0 ? steam.recovered_W / gas.exhaust_W : 0;
  return {
    gas,
    steam,
    recovery,
    net_W: gas.net_W + steam.net_W,
    efficiency: gas.fuel_W > 0 ? (gas.net_W + steam.net_W) / gas.fuel_W : 0,
  };
}

function remember<T>(build: (p: Params) => T) {
  let key = "",
    value: T;
  return (p: Params) => {
    const next = JSON.stringify(p);
    if (next !== key) {
      value = build(p);
      key = next;
    }
    return value;
  };
}

const gasOf = (p: Params): GasSetup => ({
  ratio: p.pr,
  inlet_K: p.tit,
  compressor: p.etac / 100,
  turbine: p.etat / 100,
});
const steamOf = (p: Params): SteamSetup => ({
  pressure_Pa: p.psteam * 1e5,
  condenser_Pa: p.cond * 1000,
  pinch_K: p.pinch,
  stack_K: p.stack + 273.15,
  turbine: p.etas / 100,
});

const state = remember((p: Params) => plant(gasOf(p), steamOf(p)));

const ratios = Array.from({ length: 49 }, (_, i) => 6 + i * 0.5);
const pressures = Array.from({ length: 45 }, (_, i) => 10 + i * 2.5);
const sweeps = remember((p: Params) => ({
  ratio: ratios.map((x) => ({
    x,
    ...plant({ ...gasOf(p), ratio: x }, steamOf(p)),
  })),
  pressure: pressures.map((x) => ({
    x,
    ...plant(gasOf(p), { ...steamOf(p), pressure_Pa: x * 1e5 }),
  })),
}));

// Gas and water temperatures against heat taken from the gas, from the
// stack end to the exhaust inlet.
const profile = remember((p: Params) => {
  const { steam: b } = state(p);
  return Array.from({ length: 101 }, (_, i) => {
    const h = b.pumped.h + ((b.steam.h - b.pumped.h) * i) / 100;
    return {
      x: i,
      gas_C: b.gasAt(h) - 273.15,
      water_C: waterAt(b, h) - 273.15,
    };
  });
});

const MW = (watts: number) => watts / 1e6;
const C = (kelvin: number) => kelvin - 273.15;
const fixed = (v: number, digits = 0) => v.toFixed(digits);

// A row of blades that scrolls while the machine runs.
function blades(x: number, y: number, half: number, scroll: number): Shape[] {
  const out: Shape[] = [];
  for (let k = -4; k < 4; k++) {
    const dy = (k + scroll) * 4;
    if (Math.abs(dy) < half - 1)
      out.push(
        line(
          [
            [x - 1, y + dy - 1.3],
            [x + 1, y + dy + 1.3],
          ],
          { stroke: "accent", width: 1 },
        ),
      );
  }
  return out;
}

const zigzag = (x: number, bottom: number, top: number): Vec[] =>
  Array.from({ length: 9 }, (_, i): Vec => [
    x + (i % 2 ? 4 : -4),
    top + ((bottom - top) * i) / 8,
  ]);

export const combinedCycle: Bench = {
  id: "combined-cycle",
  name: "Combined cycle",
  family: "Power systems",
  question:
    "How much of a gas turbine’s exhaust heat can a steam cycle turn into work, and what limits it?",
  summary:
    "Raise the steam pressure and watch the pinch squeeze the heat recovered while each kilogram of steam does more work. Then change the pressure ratio and see the two cycles trade places.",
  source: {
    label: "US Department of Energy · How gas turbine power plants work",
    url: "https://www.energy.gov/hgeo/how-gas-turbine-power-plants-work",
  },
  related: "steam-turbine",
  limits: [
    "The gas turbine is a cold-air-standard cycle: constant specific heat of 1,005 J/(kg·K), γ = 1.4, no fuel mass, no pressure losses and no blade cooling. Its exhaust temperature and efficiency differ from any real machine’s.",
    "One steam pressure, no reheat and no deaerator. The economiser is assumed to deliver saturated liquid. The 25 K superheater approach, 565 °C steam limit and 50 kg/s air flow are assumed.",
    "Shaft work is reported. Generator, auxiliary and heat losses from the casing are left out.",
    "No published plant is reproduced, so the efficiencies show trends and limits, not a guarantee for any machine.",
  ],
  controls: [
    {
      title: "Gas turbine",
      items: [
        control("pr", "Pressure ratio", 16, 6, 30, "", 0.5),
        control("tit", "Turbine inlet", 1500, 1100, 1700, "K", 10),
        control("etac", "Compressor efficiency", 86, 70, 92, "%"),
        control("etat", "Turbine efficiency", 90, 75, 94, "%"),
      ],
    },
    {
      title: "Heat recovery",
      items: [
        control("psteam", "Steam pressure", 60, 10, 120, "bar abs", 2.5),
        control("pinch", "Pinch point", 10, 5, 40, "K"),
        control("stack", "Minimum stack temperature", 90, 60, 180, "°C", 5),
      ],
    },
    {
      title: "Steam cycle",
      items: [
        control("etas", "Steam turbine efficiency", 85, 60, 92, "%"),
        control("cond", "Condenser pressure", 8, 4, 30, "kPa"),
      ],
    },
  ],
  solve(p) {
    const { gas, steam, recovery, efficiency, net_W } = state(p);
    return {
      readings: [
        {
          label: "Combined efficiency",
          value: 100 * efficiency,
          unit: "%",
          digits: 2,
        },
        {
          label: "Gas turbine efficiency",
          value: 100 * gas.efficiency,
          unit: "%",
          digits: 2,
        },
        {
          label: "Exhaust heat recovered",
          value: 100 * recovery,
          unit: "%",
          digits: 1,
        },
        {
          label: "Steam cycle efficiency",
          value: 100 * steam.efficiency,
          unit: "%",
          digits: 2,
        },
        { label: "Fuel heat", value: MW(gas.fuel_W), unit: "MW", digits: 2 },
        {
          label: "Gas turbine net work",
          value: MW(gas.net_W),
          unit: "MW",
          digits: 2,
        },
        {
          label: "Steam cycle net work",
          value: MW(steam.net_W),
          unit: "MW",
          digits: 2,
        },
        { label: "Plant net work", value: MW(net_W), unit: "MW", digits: 2 },
        {
          label: "Exhaust temperature",
          value: C(gas.T4),
          unit: "°C",
          digits: 0,
        },
        { label: "Steam flow", value: steam.flow, unit: "kg/s", digits: 2 },
        {
          label: "Steam temperature",
          value: C(steam.steam.T),
          unit: "°C",
          digits: 0,
        },
        {
          label: "Pinch at the evaporator",
          value: steam.pinch_K,
          unit: "K",
          digits: 1,
        },
        {
          label: "Stack temperature",
          value: C(steam.stack_K),
          unit: "°C",
          digits: 0,
        },
        {
          label: "Steam turbine exhaust vapor",
          value: 100 * (steam.outlet.quality ?? 1),
          unit: "%",
          digits: 1,
        },
      ],
      warning:
        gas.net_W <= 0
          ? "The compressor takes more work than the gas turbine gives"
          : steam.flow === 0
            ? "The exhaust is too cool to raise steam at this pressure"
            : (steam.outlet.quality ?? 1) < 0.85
              ? "Wet steam turbine exhaust"
              : undefined,
    };
  },
  plots(p) {
    const { steam: b } = state(p);
    const rows = profile(p);
    const sweep = sweeps(p);
    const span = b.steam.h - b.pumped.h;
    return [
      {
        title: "Heat recovery temperatures",
        axis: "Heat (%)",
        unit: "°C",
        lines: [
          { label: "Gas", points: rows.map((r) => ({ x: r.x, y: r.gas_C })) },
          {
            label: "Water",
            points: rows.map((r) => ({ x: r.x, y: r.water_C })),
          },
        ],
        marker: {
          x: span > 0 ? (100 * (b.liquid.h - b.pumped.h)) / span : 0,
          label: "Boiling starts",
        },
      },
      {
        title: "Efficiency against pressure ratio",
        axis: "Ratio",
        unit: "%",
        lines: [
          {
            label: "Combined",
            points: sweep.ratio.map((r) => ({ x: r.x, y: 100 * r.efficiency })),
          },
          {
            label: "Gas",
            points: sweep.ratio.map((r) => ({
              x: r.x,
              y: 100 * r.gas.efficiency,
            })),
          },
          {
            label: "Steam",
            points: sweep.ratio.map((r) => ({
              x: r.x,
              y: 100 * r.steam.efficiency,
            })),
          },
        ],
        marker: { x: p.pr, label: "Now" },
      },
      {
        title: "Recovery against steam pressure",
        axis: "bar abs",
        unit: "%",
        lines: [
          {
            label: "Combined",
            points: sweep.pressure.map((r) => ({
              x: r.x,
              y: 100 * r.efficiency,
            })),
          },
          {
            label: "Recovered",
            points: sweep.pressure.map((r) => ({
              x: r.x,
              y: 100 * r.recovery,
            })),
          },
          {
            label: "Steam",
            points: sweep.pressure.map((r) => ({
              x: r.x,
              y: 100 * r.steam.efficiency,
            })),
          },
        ],
        marker: { x: p.psteam, label: "Now" },
      },
    ];
  },
  draw(p, phase) {
    const { gas, steam: b, efficiency } = state(p);
    const scroll = (phase * 6) % 1;
    const running = gas.net_W > 0;
    const axis = -32;
    const gasPath: Vec[] = [
      [-98, axis],
      [-41, axis],
      [50, axis],
      [50, 8],
    ];
    const steamPath: Vec[] = [
      [-12, axis + 11],
      [-12, 28],
      [-8, 28],
    ];
    const feedPath: Vec[] = [
      [14, 28],
      [32, 28],
      [32, axis + 11],
    ];
    const shapes: Shape[] = [
      // Compressor, combustor and turbine on one shaft.
      polygon(
        [
          [-94, axis + 11],
          [-76, axis + 5],
          [-76, axis - 5],
          [-94, axis - 11],
        ],
        { fill: "dark", stroke: "metal" },
      ),
      rect(-74, axis - 5, 13, 10, { fill: "hot", opacity: 0.55 }),
      polygon(
        [
          [-59, axis + 5],
          [-41, axis + 12],
          [-41, axis - 12],
          [-59, axis - 5],
        ],
        { fill: "dark", stroke: "metal" },
      ),
      // Exhaust duct, heat-recovery steam generator and stack.
      rect(-41, axis - 4, 19, 8, { fill: "gas", opacity: 0.25 }),
      rect(-22, axis - 14, 66, 28, { fill: "dark", stroke: "metal" }),
      rect(44, axis - 14, 12, 56, { fill: "dark", stroke: "metal" }),
      // Tube banks: superheater, evaporator and economiser.
      line(zigzag(-12, axis - 11, axis + 11), { stroke: "hot", width: 1.4 }),
      line(zigzag(10, axis - 11, axis + 11), { stroke: "accent", width: 1.4 }),
      line(zigzag(32, axis - 11, axis + 11), { stroke: "cool", width: 1.4 }),
      // Steam loop: turbine, condenser and feed pump.
      line(
        [
          [-12, axis + 11],
          [-12, 28],
          [-8, 28],
        ],
        { stroke: "hot", width: 1.6 },
      ),
      polygon(
        [
          [-8, 32],
          [12, 37],
          [12, 19],
          [-8, 24],
        ],
        { fill: "dark", stroke: "metal" },
      ),
      line(
        [
          [12, 28],
          [24, 28],
        ],
        { stroke: "cool", width: 2.4 },
      ),
      rect(24, 21, 16, 14, { fill: "cool", opacity: 0.3, stroke: "metal" }),
      line(
        [
          [32, 21],
          [32, axis + 11],
        ],
        { stroke: "fluid", width: 1.6 },
      ),
      text([32, 26], "cond.", "muted", 4),
      text(
        [-96, 50],
        "Combined " + fixed(100 * efficiency, 1) + "%",
        "good",
        6,
        "start",
      ),
      text(
        [-96, 41],
        `gas ${fixed(100 * gas.efficiency, 1)}% alone`,
        "muted",
        4.5,
        "start",
      ),
      text(
        [-68, axis - 22],
        fixed(MW(gas.net_W), 1) + " MW gas turbine",
        "force",
        4.5,
      ),
      text([2, 42], fixed(MW(b.net_W), 1) + " MW steam", "force", 4.5),
      text([-31, axis + 8], fixed(C(gas.T4)) + " °C", "gas", 4.5),
      text([62, 12], fixed(C(b.stack_K)) + " °C", "gas", 4.5, "start"),
      text(
        [-16, 6],
        b.flow > 0
          ? `${fixed(b.flow, 1)} kg/s at ${fixed(C(b.steam.T))} °C`
          : "no steam",
        "hot",
        4.5,
        "end",
      ),
      text(
        [96, 50],
        b.flow === 0
          ? "no steam raised"
          : b.limit === "pinch"
            ? `steam limited by the ${fixed(b.pinch_K, 1)} K pinch`
            : `steam limited by the ${b.limit}, pinch ${fixed(b.pinch_K, 1)} K`,
        "accent",
        4.5,
        "end",
      ),
    ];
    if (running) {
      shapes.push(
        ...blades(-88, axis, 9, scroll),
        ...blades(-81, axis, 7, scroll),
        ...blades(-53, axis, 7, scroll),
        ...blades(-46, axis, 10, scroll),
        ...tracers(gasPath, 12, phase * 3, "gas", 1.2),
      );
    }
    if (b.flow > 0)
      shapes.push(
        ...blades(-2, 28, 5, scroll),
        ...blades(6, 28, 7, scroll),
        ...tracers(steamPath, 4, phase * 2, "hot", 1.1),
        ...tracers(feedPath, 4, phase * 2, "fluid", 1.1),
      );
    return shapes;
  },
  checks(p) {
    const { gas, steam: b, recovery, efficiency } = state(p);
    const product =
      gas.efficiency + (1 - gas.efficiency) * recovery * b.efficiency;
    const rejected = 1 - (b.stack_W + b.condenser_W) / gas.fuel_W;
    // Walk the exchanger at points that are not the solver's own samples.
    let gap = Infinity,
      where = 0;
    for (let i = 0; i <= 333; i++) {
      const h = b.pumped.h + ((b.liquid.h - b.pumped.h) * i) / 333;
      const d = b.gasAt(h) - waterAt(b, h);
      if (d < gap) [gap, where] = [d, h];
    }
    const boiling = b.gasAt(b.steam.h - 1e-9) - b.high.T; // evaporator outlet
    const steamSide = b.net_W + b.condenser_W;
    const lean = plant(gasOf(p), { ...steamOf(p), pinch_K: p.pinch + 10 });
    return [
      check(
        "Combined efficiency equals η_gas + (1 − η_gas)·η_recovery·η_steam, and steam generation never violates the pinch",
        near(efficiency, product, 1e-9, 1e-12) &&
          near(efficiency, rejected, 1e-9, 1e-12) &&
          (b.flow === 0 || gap >= p.pinch - 0.01),
        `Net work over fuel heat ${fixed(100 * efficiency, 4)}%, component product ${fixed(100 * product, 4)}%, one minus rejected heat ${fixed(100 * rejected, 4)}%. Smallest gas-to-water gap ${fixed(b.flow > 0 ? gap : 0, 2)} K against a ${p.pinch} K pinch at ${fixed(C(waterAt(b, where)))} °C water.`,
      ),
      check(
        "Recovered heat never exceeds what the exhaust holds above the stack limit",
        b.recovered_W <= gas.C * (gas.T4 - (p.stack + 273.15)) + 1e-6 ||
          b.flow === 0,
        `${fixed(MW(b.recovered_W), 3)} MW recovered. Cooling the exhaust to ${p.stack} °C would release ${fixed(MW(gas.C * (gas.T4 - (p.stack + 273.15))), 3)} MW.`,
      ),
      check(
        "The air-standard gas turbine rejects exactly the fuel heat it does not turn into work",
        near(gas.fuel_W, gas.net_W + gas.exhaust_W, 1e-12, 1e-6),
        `${fixed(MW(gas.fuel_W), 4)} MW in against ${fixed(MW(gas.net_W), 4)} MW of work plus ${fixed(MW(gas.exhaust_W), 4)} MW of exhaust heat.`,
      ),
      check(
        "Heat given up by the gas equals steam work plus condenser heat",
        near(gas.C * (gas.T4 - b.stack_K), steamSide, 1e-9, 1e-6),
        `Gas side ${fixed(MW(gas.C * (gas.T4 - b.stack_K)), 4)} MW against ${fixed(MW(b.net_W), 4)} + ${fixed(MW(b.condenser_W), 4)} MW on the water side.`,
      ),
      check(
        "The gas stays hotter than the water through the evaporator and superheater",
        b.flow === 0 ||
          (boiling >= b.pinch_K - 1e-9 &&
            b.hotEnd_K >= Math.min(hrsg.approach_K, b.pinch_K) - 1e-9),
        `${fixed(boiling, 1)} K above saturation where boiling ends and ${fixed(b.hotEnd_K, 1)} K above the steam at the exhaust inlet.`,
      ),
      check(
        "A wider pinch raises less steam",
        lean.steam.flow <= b.flow + 1e-12,
        `${fixed(b.flow, 3)} kg/s at ${p.pinch} K and ${fixed(lean.steam.flow, 3)} kg/s at ${p.pinch + 10} K.`,
      ),
    ];
  },
};
