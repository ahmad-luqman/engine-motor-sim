import { arrow, circle, line, polar, rect, text, tracers } from "../shapes";
import {
  check,
  control,
  near,
  type Bench,
  type Params,
  type Shape,
  type Tone,
  type Vec,
} from "../types";

// Helium as an ideal monatomic gas: R = 8.314462618 J/(mol K) over
// 4.002602 g/mol, cp = 5R/2 and (γ − 1)/γ = 2/5.
//
// How good is that? The NIST Chemistry WebBook isobar for helium at 1 MPa,
// https://webbook.nist.gov/cgi/fluid.cgi?Action=Data&Wide=on&ID=C7440597&Type=IsoBar&Digits=5&P=1&THigh=300&TLow=10&TInc=10&RefState=DEF&TUnit=K&PUnit=MPa&DUnit=kg%2Fm3&HUnit=kJ%2Fkg&WUnit=m%2Fs&VisUnit=uPa*s&STUnit=N%2Fm
// lists cp = 5.1935 J/(g K) at 300 K, 5.2106 at 100 K, 5.2695 at 50 K,
// 5.3127 at 40 K, 5.4064 at 30 K and 5.6901 at 20 K. Against 5R/2 = 5.1932
// that is within 0.4 % down to 100 K, 1.5 % at 50 K, 2.3 % at 40 K and
// almost 10 % at 20 K.
export const heliumR = 8.314462618 / 0.004002602,
  heliumCp = 2.5 * heliumR,
  idealFloor_K = 40;
const exponent = 2 / 5;

export type CryocoolerSetup = {
  ratio: number; // compressor pressure ratio
  reject_K: number; // gas temperature leaving the aftercooler
  flow: number; // helium, kg/s
  compressor: number; // isentropic efficiency
  turbine: number; // isentropic efficiency
  effectiveness: number; // balanced counterflow recuperator
  loss: number; // fraction of pressure lost in each recuperator pass
  load_W: number; // heat absorbed from the cold load
};

// Turbine outlet over inlet temperature. Both recuperator passes take
// their pressure loss out of the expansion.
export function turbineRatio(s: CryocoolerSetup) {
  const expansion = s.ratio * (1 - s.loss) ** 2;
  return 1 - s.turbine * (1 - expansion ** -exponent);
}

// Cooling power at a given cold-end temperature: the gas leaves the load
// at cold_K, having entered it from the turbine.
export function coolingAt(s: CryocoolerSetup, cold_K: number) {
  const inlet = s.reject_K - s.effectiveness * (s.reject_K - cold_K);
  return s.flow * heliumCp * (cold_K - turbineRatio(s) * inlet);
}

// Cold-end temperature with no load. Setting cooling to zero in
// T5 = τ·(T3 − ε·(T3 − T6)) with T6 = T5 gives τ·(1 − ε)·T3/(1 − τ·ε).
export function noLoadTemperature(s: CryocoolerSetup) {
  const tau = turbineRatio(s);
  const span = 1 - tau * s.effectiveness;
  return span > 0
    ? (tau * (1 - s.effectiveness) * s.reject_K) / span
    : s.reject_K;
}

export function cryocooler(s: CryocoolerSetup) {
  const capacity = s.flow * heliumCp; // W/K, equal in both passes
  const tau = turbineRatio(s);
  // Station numbers: 1 compressor inlet, 2 compressor outlet, 3 aftercooler
  // outlet, 4 turbine inlet, 5 turbine outlet, 6 load outlet.
  const T3 = s.reject_K;
  // With no flow nothing is refrigerated and the cold end sits at T3.
  const span = 1 - tau * s.effectiveness;
  const T6 =
    capacity > 0 && span > 0
      ? (tau * (1 - s.effectiveness) * T3 + s.load_W / capacity) / span
      : T3;
  const exchanged_K = s.effectiveness * (T3 - T6);
  const T4 = T3 - exchanged_K,
    T1 = T6 + exchanged_K;
  const T5 = tau * T4;
  const T2 = T1 * (1 + (s.ratio ** exponent - 1) / s.compressor);
  const compressor_W = capacity * (T2 - T1),
    turbine_W = capacity * (T4 - T5),
    rejected_W = capacity * (T2 - T3),
    cooling_W = capacity * (T6 - T5);
  const net_W = compressor_W - turbine_W;
  const refrigerating = T6 < T3 && cooling_W > 0 && net_W > 0;
  // Entropy generated in each component, W/K. The aftercooler rejects to a
  // sink at T3 and the load is at the gas outlet temperature T6.
  const R = s.flow * heliumR;
  const squeeze = -Math.log(1 - s.loss);
  // A perfect recuperator with no load would reach absolute zero in this
  // ideal-gas model. The logarithms have no meaning there.
  const defined = T5 > 0 && T6 > 0;
  const entropy = {
    compressor: capacity * Math.log(T2 / T1) - R * Math.log(s.ratio),
    aftercooler: rejected_W / T3 - capacity * Math.log(T2 / T3),
    recuperator: defined
      ? capacity * (Math.log(T4 / T3) + Math.log(T1 / T6)) + 2 * R * squeeze
      : 0,
    turbine: defined
      ? capacity * Math.log(T5 / T4) + R * Math.log(s.ratio * (1 - s.loss) ** 2)
      : 0,
    load: defined ? capacity * Math.log(T6 / T5) - cooling_W / T6 : 0,
  };
  return {
    T1,
    T2,
    T3,
    T4,
    T5,
    T6,
    tau,
    noLoad_K: noLoadTemperature(s),
    compressor_W,
    turbine_W,
    rejected_W,
    cooling_W,
    net_W, // the turbine's work is returned to the compressor shaft
    exchanged_W: capacity * exchanged_K,
    // Heat the recuperator fails to pass on. It arrives at the cold end.
    shortfall_W: capacity * (1 - s.effectiveness) * (T3 - T6),
    refrigerating,
    cop: refrigerating ? cooling_W / net_W : 0,
    carnot: T6 < T3 ? T6 / (T3 - T6) : 0,
    entropy,
  };
}

const setupOf = (p: Params): CryocoolerSetup => ({
  ratio: p.ratio,
  reject_K: p.reject,
  flow: p.flow / 1000,
  compressor: p.comp / 100,
  turbine: p.turb / 100,
  effectiveness: p.eff / 100,
  loss: p.loss / 100,
  load_W: p.load,
});

// Purple near ambient, red when compressed, blue when cryogenic.
const tone = (K: number): Tone => (K > 310 ? "hot" : K > 150 ? "gas" : "cool");
const kelvin = (K: number) => K.toFixed(K < 100 ? 1 : 0) + " K";
const power = (W: number) =>
  Math.abs(W) >= 1000 ? (W / 1000).toFixed(2) + " kW" : W.toFixed(0) + " W";

export const cryocoolerBench: Bench = {
  id: "cryocooler",
  name: "Reverse-Brayton cryocooler",
  family: "Heat engines and cycles",
  question:
    "Why does a recuperator that is 95% effective leave a cryocooler so much warmer than one that is 99% effective?",
  summary:
    "Lower the recuperator effectiveness a point at a time and watch the cold end warm up. Then add heat load and follow the cold end along its load curve.",
  source: {
    label: "NIST · Cryocoolers",
    url: "https://trc.nist.gov/cryogenics/cryocoolers.html",
  },
  limits: [
    "Helium is an ideal gas with cp = 5R/2. The bench sets no absolute pressure. Against NIST data at 1 MPa, taken as the highest high-side pressure, that holds within 0.4% above 100 K and 2.3% at 40 K, but is 10% off at 20 K. Below about 40 K read the results as a trend only.",
    "Supercritical cycles are not attempted. They need real-gas properties near the critical point, which this repository does not have. The same gap rules out helium liquefaction and Joule–Thomson stages.",
    "The recuperator is balanced, with one effectiveness that does not change with temperature or flow. Axial conduction, radiation and heat leaks into the cold end are left out.",
    "Turbine work is returned to the compressor shaft. Many small coolers dissipate it instead, and then the input is the compressor power alone. Motor and electronics losses are not included.",
  ],
  controls: [
    {
      title: "Cycle",
      items: [
        control("ratio", "Pressure ratio", 2, 1.5, 4, "", 0.1),
        control("reject", "Heat rejection temperature", 300, 280, 320, "K", 5),
        control("flow", "Helium flow", 1, 0.5, 5, "g/s", 0.1),
      ],
    },
    {
      title: "Recuperator",
      items: [
        control("eff", "Effectiveness", 95, 80, 99.5, "%", 0.5),
        control("loss", "Pressure loss per pass", 1, 0, 5, "%", 0.5),
      ],
    },
    {
      title: "Machines and load",
      items: [
        control("comp", "Compressor efficiency", 70, 50, 90, "%"),
        control("turb", "Turbine efficiency", 75, 50, 95, "%"),
        control("load", "Heat load", 5, 0, 50, "W"),
      ],
    },
  ],
  solve(p) {
    const s = setupOf(p),
      r = cryocooler(s);
    return {
      readings: [
        { label: "Cold-end temperature", value: r.T6, unit: "K", digits: 2 },
        {
          label: "No-load temperature",
          value: r.noLoad_K,
          unit: "K",
          digits: 2,
        },
        {
          label: "Turbine outlet temperature",
          value: r.T5,
          unit: "K",
          digits: 2,
        },
        { label: "Turbine work", value: r.turbine_W, unit: "W", digits: 2 },
        {
          label: "Recuperator shortfall",
          value: r.shortfall_W,
          unit: "W",
          digits: 2,
        },
        { label: "Net cooling", value: r.cooling_W, unit: "W", digits: 2 },
        {
          label: "Heat exchanged in the recuperator",
          value: r.exchanged_W,
          unit: "W",
          digits: 0,
        },
        {
          label: "Compressor power",
          value: r.compressor_W,
          unit: "W",
          digits: 0,
        },
        { label: "Net input power", value: r.net_W, unit: "W", digits: 0 },
        { label: "Heat rejected", value: r.rejected_W, unit: "W", digits: 0 },
        { label: "COP", value: r.cop, unit: "W/W", digits: 5 },
        { label: "Carnot COP", value: r.carnot, unit: "W/W", digits: 4 },
        {
          label: "Share of the Carnot COP",
          value: r.carnot > 0 ? (100 * r.cop) / r.carnot : 0,
          unit: "%",
        },
        {
          label: "Input per watt of cooling",
          value: r.refrigerating ? r.net_W / r.cooling_W : 0,
          unit: "W/W",
        },
      ],
      warning:
        r.T6 >= r.T3
          ? "The heat load is more than this cycle can lift. The cold end settles above the rejection temperature."
          : r.T5 < idealFloor_K
            ? `The gas reaches ${r.T5.toFixed(1)} K. Below about ${idealFloor_K} K helium is no longer close to an ideal gas, so read this as a trend.`
            : undefined,
    };
  },
  plots(p) {
    const s = setupOf(p),
      r = cryocooler(s);
    const loads = Array.from({ length: 51 }, (_, i) => i);
    const worse = { ...s, effectiveness: Math.max(0, s.effectiveness - 0.02) };
    const grades = Array.from({ length: 196 }, (_, i) => 80 + i * 0.1);
    const byGrade = grades.map((x) => {
      const at = { ...s, effectiveness: x / 100 };
      const inlet = at.reject_K - at.effectiveness * (at.reject_K - r.T6);
      return {
        x,
        idle: noLoadTemperature(at),
        loaded: cryocooler(at).T6,
        turbine: s.flow * heliumCp * inlet * (1 - turbineRatio(at)),
        shortfall:
          s.flow * heliumCp * (1 - at.effectiveness) * (at.reject_K - r.T6),
      };
    });
    return [
      {
        title: "Cold-end temperature against effectiveness",
        axis: "Effectiveness (%)",
        unit: "K",
        lines: [
          {
            label: "No load",
            points: byGrade.map((v) => ({ x: v.x, y: v.idle })),
          },
          {
            label: "With " + p.load + " W",
            points: byGrade.map((v) => ({ x: v.x, y: v.loaded })),
          },
        ],
        marker: { x: p.eff, label: kelvin(r.T6) },
      },
      {
        title: "Cold-end temperature against heat load",
        axis: "Heat load (W)",
        unit: "K",
        lines: [
          {
            label: "Effectiveness " + p.eff + " %",
            points: loads.map((x) => ({
              x,
              y: cryocooler({ ...s, load_W: x }).T6,
            })),
          },
          {
            label: "Two points lower",
            points: loads.map((x) => ({
              x,
              y: cryocooler({ ...worse, load_W: x }).T6,
            })),
          },
        ],
        marker: { x: p.load, label: "Now" },
      },
      {
        title: "Turbine work against shortfall, holding " + kelvin(r.T6),
        axis: "Effectiveness (%)",
        unit: "W",
        lines: [
          {
            label: "Turbine work",
            points: byGrade.map((v) => ({ x: v.x, y: v.turbine })),
          },
          {
            label: "Shortfall",
            points: byGrade.map((v) => ({ x: v.x, y: v.shortfall })),
          },
        ],
        marker: { x: p.eff, label: "Now" },
      },
    ];
  },
  draw(p, phase) {
    const s = setupOf(p),
      r = cryocooler(s);
    const high = 14,
      low = -14;
    const speed = Math.max(1, Math.round(p.flow));
    const spin = 2 * Math.PI * phase;
    const rotor = (hub: Vec, turns: number): Shape[] => [
      circle(hub, 8, { fill: "dark", stroke: "metal", width: 1.2 }),
      ...Array.from({ length: 5 }, (_, i) => {
        const a = spin * turns + (i * 2 * Math.PI) / 5;
        return line([polar(2, a, hub), polar(7, a + 0.5, hub)], {
          stroke: "accent",
          width: 1.3,
        });
      }),
    ];
    // Six sections of each pass through the recuperator. A balanced
    // counterflow exchanger has straight temperature profiles.
    const sections = (y: number, warm: number, cold: number): Shape[] =>
      Array.from({ length: 6 }, (_, i) =>
        line(
          [
            [-30 + i * 10, y],
            [-20 + i * 10, y],
          ],
          {
            stroke: tone(warm + ((i + 0.5) / 6) * (cold - warm)),
            width: 2.4,
          },
        ),
      );
    const delivery: Vec[] = [
      [-80, 8],
      [-80, high],
      [-62, high],
    ];
    const supply: Vec[] = [
      [30, high],
      [80, high],
      [80, 8],
    ];
    const cold: Vec[] = [
      [80, -8],
      [80, low],
      [30, low],
    ];
    const back: Vec[] = [
      [-30, low],
      [-80, low],
      [-80, -8],
    ];
    const loop: Vec[] = [
      [-80, high],
      [80, high],
      [80, low],
      [-80, low],
      [-80, high],
    ];
    const pull = Math.min(16, 4 + p.load / 4);
    return [
      line(delivery, { stroke: tone(r.T2), width: 2.4 }),
      line(
        [
          [-46, high],
          [-30, high],
        ],
        { stroke: tone(r.T3), width: 2.4 },
      ),
      line(supply, { stroke: tone(r.T4), width: 2.4 }),
      line(cold, { stroke: tone(r.T5), width: 2.4 }),
      line(back, { stroke: tone(r.T1), width: 2.4 }),
      // Recuperator.
      rect(-30, -22, 60, 44, { fill: "dark", stroke: "metal", width: 1.2 }),
      ...Array.from({ length: 11 }, (_, i) =>
        line(
          [
            [-25 + i * 5, high - 3],
            [-25 + i * 5, low + 3],
          ],
          { stroke: "muted", opacity: 0.5 },
        ),
      ),
      ...sections(high, r.T3, r.T4),
      ...sections(low, r.T1, r.T6),
      // Aftercooler and cold load.
      rect(-62, high - 5, 16, 10, { fill: "dark", stroke: "hot", width: 1.2 }),
      arrow([-54, high + 6], [-54, high + 18], "hot"),
      rect(46, low - 5, 16, 10, { fill: "dark", stroke: "cool", width: 1.2 }),
      ...(p.load > 0
        ? [arrow([54, low - 6 - pull], [54, low - 6], "cool")]
        : []),
      ...rotor([-80, 0], 2),
      ...rotor([80, 0], -4),
      ...(s.flow > 0 ? tracers(loop, 14, phase * speed, "metal", 1.1) : []),
      text(
        [-54, high + 21],
        power(r.rejected_W) + " out at " + kelvin(r.T3),
        "hot",
        4.5,
      ),
      text([54, low - 28], power(r.cooling_W) + " in", "cool", 4.5),
      text([33, 20], kelvin(r.T4), tone(r.T4), 4.5, "start"),
      text([72, -24], kelvin(r.T5), tone(r.T5), 4.5),
      text([38, -24], kelvin(r.T6), tone(r.T6), 4.5),
      text([0, 25], "recuperator " + p.eff + " %", "muted", 4.5),
      text([98, -34], "turbine " + power(r.turbine_W), "accent", 4.5, "end"),
      text(
        [-98, 51],
        kelvin(r.T6) +
          " at the cold end, " +
          kelvin(r.noLoad_K) +
          " with no load",
        "accent",
        6,
        "start",
      ),
    ];
  },
  checks(p) {
    const s = setupOf(p),
      r = cryocooler(s);
    const capacity = s.flow * heliumCp;
    const route = capacity * (r.T6 - r.T5);
    const generated =
      r.entropy.compressor +
      r.entropy.aftercooler +
      r.entropy.recuperator +
      r.entropy.turbine +
      r.entropy.load;
    const lost = r.T3 * generated;
    const reversible = r.cooling_W * (r.T3 / r.T6 - 1);
    // Numerical root of cooling = 0, against the closed form.
    let cold = 0,
      warm = s.reject_K;
    for (let i = 0; i < 60; i++) {
      const mid = (cold + warm) / 2;
      if (coolingAt(s, mid) < 0) cold = mid;
      else warm = mid;
    }
    const root = (cold + warm) / 2;
    // Ideal machines and a perfect recuperator, loaded until the cold end
    // sits where it is now: COP = T6/(x·T3 − T6).
    const perfect = {
      ...s,
      compressor: 1,
      turbine: 1,
      effectiveness: 1,
      loss: 0,
    };
    const ideal = cryocooler({ ...perfect, load_W: coolingAt(perfect, r.T6) });
    const x = s.ratio ** exponent;
    const scale = Math.max(1, r.compressor_W);
    const slack = -1e-9 * Math.max(1, capacity);
    return [
      check(
        "Cooling power equals mass flow × cp × (load-outlet temperature − turbine-outlet temperature), and compressor work − turbine work = heat rejected − heat absorbed",
        near(route, s.load_W, 1e-9, 1e-9 * scale) &&
          near(
            r.compressor_W - r.turbine_W,
            r.rejected_W - r.cooling_W,
            1e-9,
            1e-9 * scale,
          ),
        `${(1000 * s.flow).toFixed(1)} g/s × ${heliumCp.toFixed(0)} J/(kg·K) × (${r.T6.toFixed(2)} − ${r.T5.toFixed(2)} K) = ${route.toFixed(2)} W against the ${s.load_W} W applied. ${r.compressor_W.toFixed(1)} − ${r.turbine_W.toFixed(1)} = ${(r.compressor_W - r.turbine_W).toFixed(1)} W against ${r.rejected_W.toFixed(1)} − ${r.cooling_W.toFixed(1)} = ${(r.rejected_W - r.cooling_W).toFixed(1)} W.`,
      ),
      check(
        "The COP never exceeds the Carnot COP between the load and rejection temperatures, and the extra work is the rejection temperature times the entropy generated",
        (!r.refrigerating || r.cop <= r.carnot) &&
          near(r.net_W - reversible, lost, 1e-9, 1e-9 * scale) &&
          Object.values(r.entropy).every((v) => v >= slack),
        r.refrigerating
          ? `COP ${r.cop.toFixed(4)} against Carnot ${r.carnot.toFixed(4)} between ${r.T6.toFixed(1)} K and ${r.T3.toFixed(0)} K. Work above the reversible ${reversible.toFixed(1)} W is ${(r.net_W - reversible).toFixed(1)} W against ${lost.toFixed(1)} W of lost work.`
          : `Nothing is being refrigerated at these settings, so no COP is reported. Lost work ${lost.toFixed(1)} W against ${(r.net_W - reversible).toFixed(1)} W.`,
      ),
      check(
        "The no-load temperature τ·(1 − ε)·T3/(1 − τ·ε) is where the cooling power crosses zero",
        near(root, r.noLoad_K, 1e-9, 1e-9) &&
          Math.abs(coolingAt(s, r.noLoad_K)) <= 1e-9 * scale,
        `Bisection on the cooling power gives ${root.toFixed(4)} K against ${r.noLoad_K.toFixed(4)} K in closed form.`,
      ),
      check(
        "Net cooling is the turbine's work less the heat the recuperator fails to pass on",
        near(r.turbine_W - r.shortfall_W, r.cooling_W, 1e-9, 1e-9 * scale),
        `${r.turbine_W.toFixed(2)} − ${r.shortfall_W.toFixed(2)} = ${(r.turbine_W - r.shortfall_W).toFixed(2)} W against ${r.cooling_W.toFixed(2)} W. The recuperator passes ${r.exchanged_W.toFixed(0)} W.`,
      ),
      check(
        "With ideal machines and a perfect recuperator the COP is T6/(x·T3 − T6), where x is the isentropic temperature ratio",
        near(ideal.T6, r.T6, 1e-9) &&
          near(
            ideal.cooling_W * (x * ideal.T3 - ideal.T6),
            ideal.net_W * ideal.T6,
            1e-9,
            1e-9 * scale,
          ),
        ideal.refrigerating
          ? `Ideal cycle holding ${ideal.T6.toFixed(2)} K: COP ${ideal.cop.toFixed(4)} against ${(ideal.T6 / (x * ideal.T3 - ideal.T6)).toFixed(4)} in closed form, and ${r.cop.toFixed(4)} for the real cycle.`
          : `Above the rejection temperature nothing is refrigerated. Cooling × (x·T3 − T6) = ${(ideal.cooling_W * (x * ideal.T3 - ideal.T6)).toFixed(1)} W·K against net work × T6 = ${(ideal.net_W * ideal.T6).toFixed(1)} W·K.`,
      ),
    ];
  },
};
