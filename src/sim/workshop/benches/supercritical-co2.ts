import { co2Cycle } from "../brayton";
import { exchangerPlot, gasChecks, gasDiagram } from "../cycleDiagram";
import { check, control, near, type Bench } from "../types";

export const supercriticalCO2: Bench = {
  id: "supercritical-co2",
  name: "Supercritical CO₂ cycle",
  family: "Heat engines and cycles",
  question:
    "Why does cooling the compressor inlet by a few degrees change the net work?",
  summary:
    "Sweep the 8 MPa inlet through 308 K. Compare real and ideal compression, then raise heat recovery. The recuperator changes external heat demand while the two machines hold their work.",
  source: {
    label: "CoolProp · CO₂ properties from Span and Wagner",
    url: "https://coolprop.org/fluid_properties/fluids/CarbonDioxide.html",
  },
  companion: "real-helium",
  limits: [
    "This closed Brayton cycle keeps the low side at 8 MPa and all states above the CO₂ critical point. Only the tabulated single-phase isobars are available.",
    "The compressor and turbine have constant isentropic efficiencies. The equal-flow recuperator checks for internal temperature crossings. Pressure drop, leakage, generator losses and transients are omitted.",
    "The comparison gas has constant heat capacity of 1.00 kJ/(kg·K) and gas constant 0.188924 kJ/(kg·K). The sketch uses illustrative rotor speeds.",
  ],
  controls: [
    {
      title: "Working fluid",
      items: [
        control("inlet", "Compressor inlet", 308, 305, 355, "K", 0.5),
        control("high", "High pressure", 20, 12, 28, "MPa", 2),
        control("hot", "Turbine inlet", 900, 650, 1050, "K", 10),
        control("flow", "CO₂ flow", 10, 1, 100, "kg/s"),
      ],
    },
    {
      title: "Components",
      items: [
        control("comp", "Compressor efficiency", 85, 65, 95, "%"),
        control("turb", "Turbine efficiency", 90, 70, 95, "%"),
        control("eff", "Heat recovery", 85, 0, 95, "%", 5),
      ],
    },
  ],
  solve(p) {
    const r = co2Cycle(p);
    return {
      readings: [
        { label: "Net shaft output", value: r.net * p.flow, unit: "kW" },
        {
          label: "Net work / heat input",
          value: 100 * r.efficiency,
          unit: "%",
          digits: 2,
        },
        { label: "Inlet density", value: r.inlet.rho, unit: "kg/m³" },
        {
          label: "Inlet heat capacity",
          value: r.inlet.cp,
          unit: "kJ/(kg·K)",
          digits: 3,
        },
        {
          label: "Compressor work",
          value: r.compressor,
          unit: "kJ/kg",
          digits: 2,
        },
        {
          label: "Ideal-gas comparison",
          value: r.compressionIdealGas,
          unit: "kJ/kg",
          digits: 2,
        },
        { label: "Turbine work", value: r.turbine, unit: "kJ/kg", digits: 2 },
        { label: "Recovered heat", value: p.flow * r.hx.q, unit: "kW" },
        { label: "External heat", value: p.flow * r.heat, unit: "kW" },
        { label: "Heat rejected", value: p.flow * r.rejected, unit: "kW" },
      ],
      warning:
        r.net <= 0
          ? "Compression requires at least the turbine output. This setting needs external shaft power."
          : undefined,
    };
  },
  plots(p) {
    const states = Array.from({ length: 101 }, (_, i) =>
      co2Cycle({ ...p, inlet: 305 + i / 2 }),
    );
    const base = {
      axis: "Compressor inlet (K)",
      marker: { x: p.inlet, label: "Inlet" },
    };
    const line = (
      label: string,
      key: "compressor" | "compressionIdealGas" | "net",
    ) => ({ label, points: states.map((s) => ({ x: s.inlet.T, y: s[key] })) });
    return [
      {
        ...base,
        title: "Work of compression",
        unit: "kJ/kg",
        lines: [
          line("Real CO₂", "compressor"),
          line("Ideal gas", "compressionIdealGas"),
        ],
      },
      {
        ...base,
        title: "Net specific work",
        unit: "kJ/kg",
        lines: [line("Turbine less compressor", "net")],
      },
      exchangerPlot(states[0].low, states[0].high, co2Cycle(p).hx),
    ];
  },
  draw(p, phase) {
    const r = co2Cycle(p);
    return gasDiagram(
      r.loop,
      false,
      phase,
      (r.net * p.flow).toFixed(1) + " kW net",
    );
  },
  checks(p) {
    const r = co2Cycle(p);
    return [
      ...gasChecks(
        r.inlet,
        r.compressed,
        r.heated,
        r.expanded,
        r.expanded,
        r.compressed,
        r.hx,
      ),
      check(
        "Heat input equals shaft work plus rejected heat",
        near(r.heat, r.net + r.rejected, 1e-8) && r.efficiency <= r.carnot,
        r.heat.toFixed(3) +
          " kJ/kg supplied and " +
          (r.net + r.rejected).toFixed(3) +
          " kJ/kg accounted for.",
      ),
      check(
        "All six stations remain supercritical",
        r.loop.every((s) => s.T > 304.1282 && s.MPa > 7.3773),
        "The coldest station is " +
          Math.min(...r.loop.map((s) => s.T)).toFixed(2) +
          " K. Minimum pressure is 8 MPa.",
      ),
    ];
  },
};
