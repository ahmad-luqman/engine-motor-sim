import { heliumCycle } from "../brayton";
import { exchangerPlot, gasChecks, gasDiagram } from "../cycleDiagram";
import { heliumGas } from "../realGas";
import {
  check,
  choice,
  control,
  near,
  type Bench,
  type Params,
} from "../types";
import { coolingAt, heliumCp } from "./cryocooler";

const pressures = [0.25, 0.4, 0.5, 0.625];
const study = (p: Params) => {
  const ratio = 1 / pressures[p.pressure];
  const r = heliumCycle({ ...p, ratio });
  const ideal = coolingAt(
    {
      ratio,
      flow: p.flow / 1000,
      effectiveness: p.eff / 100,
      compressor: p.comp / 100,
      turbine: p.turb / 100,
      loss: 0,
      reject_K: 300,
      load_W: 0,
    },
    p.cold,
  );
  return { ...r, ideal };
};
export const realHelium: Bench = {
  id: "real-helium",
  name: "Real-gas helium refrigerator",
  family: "Heat engines and cycles",
  question:
    "How much cooling is left at 20 K when helium departs from ideal behaviour?",
  summary:
    "Set a cold-end temperature. Compare the available cooling with the ideal-gas cryocooler under the same conditions. Reduce heat recovery until the gas leaves the turbine too warm to cool the load.",
  source: {
    label: "CoolProp · Helium properties from Ortiz-Vega et al.",
    url: "https://coolprop.org/fluid_properties/fluids/Helium.html",
  },
  companion: "cryocooler",
  limits: [
    "This reverse Brayton cycle fixes the high side at 1 MPa and the aftercooler at 300 K. It uses tabulated helium properties at discrete pressures. The cold-end setting is the load outlet temperature.",
    "A negative heat lift means additional refrigeration is required. The ideal comparison uses the original cryocooler with the same pressure ratio and zero pressure drop.",
    "Heat leaks, pressure losses and drive losses are omitted. The stage returns turbine power to the compressor. The model covers only the single-phase gas and cannot simulate liquefaction.",
  ],
  controls: [
    {
      title: "Helium",
      items: [
        control("cold", "Cold end", 20, 15, 100, "K"),
        choice(
          "pressure",
          "Return pressure",
          pressures.map((n) => n + " MPa"),
          2,
        ),
        control("flow", "Helium flow", 1, 0.5, 5, "g/s", 0.1),
      ],
    },
    {
      title: "Components",
      items: [
        control("eff", "Heat recovery", 99, 85, 99.5, "%", 0.5),
        control("comp", "Compressor efficiency", 70, 50, 95, "%"),
        control("turb", "Turbine efficiency", 75, 50, 95, "%"),
      ],
    },
  ],
  solve(p) {
    const r = study(p);
    return {
      readings: [
        { label: "Net heat lift", value: r.cooling, unit: "W", digits: 3 },
        { label: "Ideal-gas heat lift", value: r.ideal, unit: "W", digits: 3 },
        {
          label: "Heat capacity at 1 MPa",
          value: r.high.at(p.cold).cp,
          unit: "kJ/(kg·K)",
          digits: 4,
        },
        { label: "Expander inlet", value: r.turbineIn.T, unit: "K", digits: 2 },
        { label: "Expander outlet", value: r.expanded.T, unit: "K", digits: 2 },
        { label: "Compressor input", value: r.compressor, unit: "W" },
        { label: "Turbine recovery", value: r.turbine, unit: "W" },
        { label: "Net shaft input", value: r.net, unit: "W" },
        { label: "Heat rejected", value: r.heat, unit: "W" },
        { label: "Cooling COP", value: r.cop, unit: "W/W", digits: 4 },
      ],
      warning:
        r.cooling <= 0
          ? "No cooling at this temperature. Raise the cold-end target or improve heat recovery."
          : undefined,
    };
  },
  plots(p) {
    const rows = Array.from({ length: 86 }, (_, i) =>
      study({ ...p, cold: 15 + i }),
    );
    const base = {
      axis: "Cold end (K)",
      marker: { x: p.cold, label: "Target" },
    };
    const r = study(p);
    return [
      {
        ...base,
        title: "Heat lift at the load",
        unit: "W",
        lines: [
          {
            label: "Real helium",
            points: rows.map((s) => ({ x: s.load.T, y: s.cooling })),
          },
          {
            label: "Ideal helium",
            points: rows.map((s) => ({ x: s.load.T, y: s.ideal })),
          },
        ],
      },
      {
        ...base,
        title: "Heat capacity at 1 MPa",
        unit: "kJ/(kg·K)",
        lines: [
          {
            label: "Real helium",
            points: rows.map((s) => ({
              x: s.load.T,
              y: heliumGas(1).at(s.load.T).cp,
            })),
          },
          {
            label: "Ideal helium",
            points: rows.map((s) => ({ x: s.load.T, y: heliumCp / 1000 })),
          },
        ],
      },
      exchangerPlot(r.high, r.low, r.hx),
    ];
  },
  draw(p, phase) {
    const r = study(p);
    return gasDiagram(r.loop, true, phase, r.cooling.toFixed(2) + " W lift");
  },
  checks(p) {
    const r = study(p);
    return [
      ...gasChecks(
        r.inlet,
        r.compressed,
        r.turbineIn,
        r.expanded,
        r.rejected,
        r.load,
        r.hx,
      ),
      check(
        "Net work and heat lift sum to aftercooler duty",
        near(r.net + r.cooling, r.heat, 1e-8) && r.net > 0,
        (r.net + r.cooling).toFixed(3) +
          " W in and " +
          r.heat.toFixed(3) +
          " W out.",
      ),
      check(
        "Cooling COP stays below the reversible ceiling",
        r.cop >= 0 &&
          r.cop <= r.carnot &&
          (r.cooling <= 0 || r.expanded.T < r.load.T),
        "Cooling COP " +
          r.cop.toFixed(4) +
          " against a Carnot ceiling of " +
          r.carnot.toFixed(4) +
          ".",
      ),
    ];
  },
};
