import { evaluate } from "../../bench";
import { defaults, getMachine } from "../../catalog";
import { rpmRad } from "../../common";
import { atPressure, saturation, singlePhase, wet } from "../../water";
import { arcPoints, polygon, rect, text, tracers } from "../shapes";
import {
  check,
  choice,
  control,
  near,
  type Bench,
  type Params,
  type Shape,
  type Tone,
  type Vec,
} from "../types";

const machine = getMachine("steam-turbine");
const base = defaults(machine);
// Both values are stated in docs/STEAM.md for the existing steam solver.
const mechanical = 0.97,
  pumpEfficiency = 0.78;

export type PlantSetup = {
  flow_kg_s: number;
  boiler_bar: number;
  superheat_K: number;
  condenser_kPa: number;
  expansion_pct: number;
  rpm: number;
  environment_K: number; // reference environment, which also takes the rejected heat
  source_K: number; // reservoir that supplies the boiler heat
};

// The closed steam power balance of the existing turbine preset. Shaft
// power comes from the solver's torque. Every heat flow is rebuilt here
// from IAPWS-IF97 states, so the residual compares two routes.
export function plantFlows(c: PlantSetup) {
  const r = evaluate(
    machine,
    {
      ...base,
      steamFlow: c.flow_kg_s,
      boiler: c.boiler_bar,
      superheat: c.superheat_K,
      backP: c.condenser_kPa,
      expansion: c.expansion_pct,
    },
    c.rpm,
  );
  const solver = r.steam!;
  const m = c.flow_kg_s;
  const high = saturation(c.boiler_bar * 1e5),
    low = saturation(c.condenser_kPa * 1000);
  const feed = wet(low, 0);
  const pumpWork = (feed.v * (high.P - low.P)) / pumpEfficiency;
  const pump = atPressure(high, "h", feed.h + pumpWork);
  const inlet =
    c.superheat_K > 0
      ? singlePhase(2, high.P, high.T + c.superheat_K)
      : wet(high, 1);
  // The exhaust state is re-evaluated from its pressure and vapor fraction
  // or temperature, not copied from the solver's enthalpy.
  const outlet =
    solver.outlet.quality !== undefined
      ? wet(low, solver.outlet.quality)
      : singlePhase(2, low.P, solver.outlet.T);

  const boiler_W = m * (inlet.h - pump.h),
    pump_W = m * pumpWork,
    shaft_W = r.torque * c.rpm * rpmRad,
    indicated_W = m * (inlet.h - outlet.h),
    bearing_W = (1 - mechanical) * indicated_W,
    condenser_W = m * (outlet.h - feed.h);
  const residual_W = boiler_W + pump_W - shaft_W - bearing_W - condenser_W;
  const net_W = shaft_W - pump_W;

  // Exergy needs a reference environment at T0 and a defined reservoir at
  // TH for the heat supplied. Heat rejected to the environment carries none.
  const T0 = c.environment_K,
    TH = c.source_K;
  const heat_X = boiler_W * (1 - T0 / TH);
  const destroyed = {
    boiler: T0 * (m * (inlet.s - pump.s) - boiler_W / TH),
    turbine: T0 * m * (outlet.s - inlet.s),
    bearings: bearing_W, // friction heat leaves at T0
    condenser: condenser_W - T0 * m * (outlet.s - feed.s),
    pump: T0 * m * (pump.s - feed.s),
  };
  const destroyed_W =
    destroyed.boiler +
    destroyed.turbine +
    destroyed.bearings +
    destroyed.condenser +
    destroyed.pump;
  // Entropy leaving to the environment less entropy arriving from the source.
  const generated_W_K = (condenser_W + bearing_W) / T0 - boiler_W / TH;
  const carnot = 1 - T0 / TH;
  return {
    solver,
    states: { feed, pump, inlet, outlet },
    boiler_W,
    pump_W,
    shaft_W,
    indicated_W,
    bearing_W,
    condenser_W,
    residual_W,
    net_W,
    firstLaw: boiler_W > 0 ? net_W / boiler_W : 0,
    heat_X,
    destroyed,
    destroyed_W,
    residual_X: heat_X + pump_W - shaft_W - destroyed_W,
    generated_W_K,
    carnot,
    secondLaw: heat_X > 0 ? net_W / heat_X : 0,
    wet: r.warning,
  };
}
export type Flows = ReturnType<typeof plantFlows>;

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

const setupOf = (p: Params): PlantSetup => ({
  flow_kg_s: p.flow,
  boiler_bar: p.boiler,
  superheat_K: p.superheat,
  condenser_kPa: p.backP,
  expansion_pct: p.expansion,
  rpm: p.speed,
  environment_K: p.t0 + 273.15,
  source_K: p.source + 273.15,
});
const state = remember((p: Params) => plantFlows(setupOf(p)));

const environments = Array.from({ length: 41 }, (_, i) => i * 0.875);
const pressures = Array.from({ length: 45 }, (_, i) => 10 + i * 1.25);
const sources = Array.from({ length: 41 }, (_, i) => 600 + i * 25);
const sweeps = remember((p: Params) => {
  const c = setupOf(p);
  return {
    environment: environments.map((x) => ({
      x,
      ...plantFlows({ ...c, environment_K: x + 273.15 }),
    })),
    pressure: pressures.map((x) => ({
      x,
      ...plantFlows({ ...c, boiler_bar: x }),
    })),
    source: sources.map((x) => ({
      x,
      ...plantFlows({ ...c, source_K: x + 273.15 }),
    })),
  };
});

const kW = (watts: number) => watts / 1000;
const fixed = (v: number, digits = 0) => v.toFixed(digits);
const power = (watts: number): string =>
  Math.abs(watts) < 0.05
    ? "0.0 W"
    : Math.abs(watts) >= 99950
      ? fixed(kW(watts)) + " kW"
      : Math.abs(watts) >= 1000
        ? fixed(kW(watts), 1) + " kW"
        : fixed(watts, Math.abs(watts) < 10 ? 1 : 0) + " W";

type Branch = { name: string; watts: number; tone: Tone };

// The flow diagram of either view: what enters, what peels off in order,
// and what is left as shaft work.
export function branches(f: Flows, exergy: boolean) {
  const input: Branch[] = [
    exergy
      ? { name: "exergy of boiler heat", watts: f.heat_X, tone: "hot" }
      : { name: "boiler heat", watts: f.boiler_W, tone: "hot" },
    { name: "feed pump work", watts: f.pump_W, tone: "accent" },
  ];
  const lost: Branch[] = exergy
    ? [
        { name: "boiler", watts: f.destroyed.boiler, tone: "hot" },
        { name: "turbine", watts: f.destroyed.turbine, tone: "gas" },
        {
          name: "pump, bearings",
          watts: f.destroyed.pump + f.destroyed.bearings,
          tone: "accent",
        },
        { name: "condenser", watts: f.destroyed.condenser, tone: "cool" },
        { name: "residual", watts: f.residual_X, tone: "muted" },
      ]
    : [
        { name: "bearings", watts: f.bearing_W, tone: "accent" },
        { name: "condenser heat", watts: f.condenser_W, tone: "cool" },
        { name: "residual", watts: f.residual_W, tone: "muted" },
      ];
  return {
    input,
    lost,
    output: {
      name: "gross shaft work",
      watts: f.shaft_W,
      tone: "good" as Tone,
    },
  };
}

export const energyExergy: Bench = {
  id: "energy-exergy",
  name: "Energy and exergy flow",
  family: "Power systems",
  question:
    "Where does the boiler’s heat go, and how much of it could ever have become work?",
  summary:
    "Read the energy bands first, then switch to exergy. The condenser carries away most of the energy but little work potential. Lower the heat source temperature and watch the boiler’s share of the destruction shrink.",
  source: {
    label:
      "Exergy efficiency of closed and unsteady-flow systems (open access)",
    url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC12468809/",
  },
  related: "steam-turbine",
  limits: [
    "The boundary is the existing steam turbine preset: heat enters the water, and combustion, flue and boiler shell losses lie outside it. The heat source is one reservoir at a chosen temperature, not a flame cooling along the tubes.",
    "The environment both defines exergy and receives the condenser and bearing heat. Cooling-water pumping and the temperature rise of the coolant are left out, so all exergy in the condenser heat counts as destroyed.",
    "The plant is steady. Nothing is stored, so there is no storage band.",
    "Bands narrower than a hairline are drawn at a minimum width. The readings carry the true values.",
  ],
  controls: [
    {
      title: "View",
      items: [choice("view", "Flow diagram", ["Energy", "Exergy"])],
    },
    {
      title: "Steam plant",
      items: [
        control("flow", "Steam flow", 1, 0.1, 3, "kg/s", 0.05),
        control("boiler", "Boiler pressure", 30, 10, 65, "bar abs", 0.5),
        control("superheat", "Superheat", 175, 0, 290, "K", 5),
        control("backP", "Condenser pressure", 12, 6, 40, "kPa"),
        control("expansion", "Expansion efficiency", 83, 50, 95, "%"),
        control("speed", "Turbine speed", 3240, 600, 5400, "rpm", 60),
      ],
    },
    {
      title: "Reservoirs",
      items: [
        control("t0", "Environment temperature", 20, 0, 35, "°C"),
        control("source", "Heat source temperature", 1200, 600, 1600, "°C", 25),
      ],
    },
  ],
  solve(p) {
    const f = state(p);
    return {
      readings: [
        {
          label: "Net thermal efficiency",
          value: 100 * f.firstLaw,
          unit: "%",
          digits: 2,
        },
        {
          label: "Second-law efficiency",
          value: 100 * f.secondLaw,
          unit: "%",
          digits: 2,
        },
        {
          label: "Carnot limit of the two reservoirs",
          value: 100 * f.carnot,
          unit: "%",
          digits: 2,
        },
        {
          label: "Boiler heat in",
          value: kW(f.boiler_W),
          unit: "kW",
          digits: 1,
        },
        {
          label: "Feed pump work in",
          value: kW(f.pump_W),
          unit: "kW",
          digits: 2,
        },
        {
          label: "Gross shaft work",
          value: kW(f.shaft_W),
          unit: "kW",
          digits: 1,
        },
        {
          label: "Bearing and seal loss",
          value: kW(f.bearing_W),
          unit: "kW",
          digits: 2,
        },
        {
          label: "Condenser heat rejected",
          value: kW(f.condenser_W),
          unit: "kW",
          digits: 1,
        },
        {
          label: "Unexplained energy residual",
          value: f.residual_W,
          unit: "W",
          digits: 6,
        },
        {
          label: "Exergy of the heat supplied",
          value: kW(f.heat_X),
          unit: "kW",
          digits: 1,
        },
        {
          label: "Exergy destroyed in the boiler",
          value: kW(f.destroyed.boiler),
          unit: "kW",
          digits: 1,
        },
        {
          label: "Exergy destroyed in the turbine",
          value: kW(f.destroyed.turbine),
          unit: "kW",
          digits: 1,
        },
        {
          label: "Exergy destroyed in the condenser",
          value: kW(f.destroyed.condenser),
          unit: "kW",
          digits: 1,
        },
        {
          label: "Exergy destroyed in pump and bearings",
          value: kW(f.destroyed.pump + f.destroyed.bearings),
          unit: "kW",
          digits: 2,
        },
      ],
      warning: f.wet || undefined,
    };
  },
  plots(p) {
    const s = sweeps(p);
    return [
      {
        title: "Exergy destroyed against environment",
        axis: "T0 (°C)",
        unit: "kW",
        lines: [
          {
            label: "Boiler",
            points: s.environment.map((r) => ({
              x: r.x,
              y: kW(r.destroyed.boiler),
            })),
          },
          {
            label: "Turbine",
            points: s.environment.map((r) => ({
              x: r.x,
              y: kW(r.destroyed.turbine),
            })),
          },
          {
            label: "Condenser",
            points: s.environment.map((r) => ({
              x: r.x,
              y: kW(r.destroyed.condenser),
            })),
          },
        ],
        marker: { x: p.t0, label: "Now" },
      },
      {
        title: "Efficiency against boiler pressure",
        axis: "bar abs",
        unit: "%",
        lines: [
          {
            label: "First law",
            points: s.pressure.map((r) => ({ x: r.x, y: 100 * r.firstLaw })),
          },
          {
            label: "Second",
            points: s.pressure.map((r) => ({ x: r.x, y: 100 * r.secondLaw })),
          },
          {
            label: "Carnot",
            points: s.pressure.map((r) => ({ x: r.x, y: 100 * r.carnot })),
          },
        ],
        marker: { x: p.boiler, label: "Now" },
      },
      {
        title: "Efficiency against heat source",
        axis: "Source (°C)",
        unit: "%",
        lines: [
          {
            label: "First law",
            points: s.source.map((r) => ({ x: r.x, y: 100 * r.firstLaw })),
          },
          {
            label: "Second",
            points: s.source.map((r) => ({ x: r.x, y: 100 * r.secondLaw })),
          },
          {
            label: "Carnot",
            points: s.source.map((r) => ({ x: r.x, y: 100 * r.carnot })),
          },
        ],
        marker: { x: p.source, label: "Now" },
      },
    ];
  },
  draw(p, phase) {
    const f = state(p);
    const exergy = p.view === 1;
    const { input, lost, output } = branches(f, exergy);
    const total = input[0].watts + input[1].watts;
    const height = 40; // scene units for the whole input
    const hairline = 0.5;
    const width = (watts: number) =>
      total > 0 ? Math.max(hairline, (height * Math.max(0, watts)) / total) : 0;
    const top = 36,
      left = -98,
      first = -66,
      bend = 3,
      floor = -34;
    const shapes: Shape[] = [];
    // Inputs stack at the left: heat above, pump work below.
    const heat = width(input[0].watts),
      pumped = width(input[1].watts);
    shapes.push(
      rect(left, top - heat, first - left, heat, {
        fill: input[0].tone,
        opacity: 0.75,
      }),
      rect(left, top - heat - pumped, first - left, pumped, {
        fill: input[1].tone,
      }),
    );
    // Each loss peels off the bottom of the main band and turns down.
    const widths = lost.map((b) => width(b.watts));
    const used = widths.reduce((a, w) => a + w + bend, 0);
    const slack = Math.max(0, (76 - first - used) / lost.length);
    let x = first,
      low = top - heat - pumped;
    lost.forEach((b, i) => {
      const w = widths[i];
      const centre: Vec = [x, low - bend];
      shapes.push(
        polygon(
          [
            [x, low + w],
            ...arcPoints(centre, bend + w, Math.PI / 2, 0, 10),
            [x + bend + w, floor],
            [x + bend, floor],
            ...arcPoints(centre, bend, 0, Math.PI / 2, 10),
          ],
          {
            fill: b.tone,
            opacity: b.name === "residual" ? 0.5 : 0.75,
          },
        ),
        text([x + bend + w / 2, i % 2 ? -50 : -41], b.name, b.tone, 4),
        text(
          [x + bend + w / 2, i % 2 ? -55.5 : -46.5],
          power(b.watts),
          "muted",
          4,
        ),
        ...tracers(
          [
            [x - 6, low + w / 2],
            [x + bend + w / 2, low + w / 2],
            [x + bend + w / 2, floor],
          ],
          3,
          phase * 2,
          "dark",
          Math.min(1, w / 3),
        ),
      );
      const next = x + bend + w + slack;
      // The main band carries on, narrower by what just left.
      shapes.push(
        rect(x, low + w, next - x, top - low - w, {
          fill: i === lost.length - 1 ? output.tone : "metal",
          opacity: i === lost.length - 1 ? 0.8 : 0.45,
        }),
      );
      x = next;
      low += w;
    });
    const work = top - low;
    shapes.push(
      polygon(
        [
          [x, top + 2],
          [x + 8, top - work / 2],
          [x, low - 2],
        ],
        { fill: output.tone, opacity: 0.8 },
      ),
      ...tracers(
        [
          [left, top - work / 2],
          [x + 4, top - work / 2],
        ],
        8,
        phase * 2,
        "dark",
        Math.min(1.2, work / 3),
      ),
      text(
        [left, 52],
        exergy ? "Exergy flow" : "Energy flow",
        exergy ? "gas" : "hot",
        6,
        "start",
      ),
      text(
        [left, 44.5],
        `in: ${input[0].name} ${power(input[0].watts)}`,
        input[0].tone,
        4.5,
        "start",
      ),
      text(
        [left, top - heat - pumped - 6],
        input[1].name,
        input[1].tone,
        4,
        "start",
      ),
      // On its own line so the first loss cannot run through the figure.
      text(
        [left, top - heat - pumped - 11.5],
        power(input[1].watts),
        "muted",
        4,
        "start",
      ),
      text(
        [98, 52],
        `out: ${output.name} ${power(output.watts)}`,
        output.tone,
        4.5,
        "end",
      ),
      text(
        [98, 44.5],
        exergy
          ? `second-law efficiency ${fixed(100 * f.secondLaw, 1)}%`
          : `net thermal efficiency ${fixed(100 * f.firstLaw, 1)}%`,
        "muted",
        4.5,
        "end",
      ),
    );
    return shapes;
  },
  checks(p) {
    const f = state(p);
    const s = f.solver;
    const outputs = f.shaft_W + f.bearing_W + f.condenser_W;
    const parts = Object.entries(f.destroyed);
    const least = parts.reduce((a, b) => (b[1] < a[1] ? b : a));
    const fromReservoirs = setupOf(p).environment_K * f.generated_W_K;
    return [
      check(
        "Energy in equals the sum of all outputs plus the displayed residual, and the residual is negligible",
        near(f.boiler_W + f.pump_W, outputs + f.residual_W, 1e-12, 1e-9) &&
          Math.abs(f.residual_W) <= 1e-9 * f.boiler_W,
        `${fixed(f.boiler_W + f.pump_W, 3)} W in against ${fixed(outputs, 3)} W out, of which shaft work comes from torque × speed and heat from IF97 states. Residual ${f.residual_W.toExponential(2)} W.`,
      ),
      check(
        "Exergy destroyed in every component is non-negative",
        parts.every(([, watts]) => watts >= 0),
        `The smallest is ${fixed(least[1], 2)} W in the ${least[0]}. ${parts.map(([name, watts]) => `${name} ${fixed(kW(watts), 2)} kW`).join(", ")}.`,
      ),
      check(
        "Total exergy destruction equals T0 times total entropy generated",
        near(f.destroyed_W, fromReservoirs, 1e-9, 1e-6),
        `${fixed(f.destroyed_W, 2)} W summed over components from stream entropies against ${fixed(fromReservoirs, 2)} W from ${fixed(f.generated_W_K, 3)} W/K crossing the two reservoirs.`,
      ),
      check(
        "Exergy in equals shaft work plus all destruction",
        Math.abs(f.residual_X) <= 1e-9 * f.boiler_W,
        `${fixed(f.heat_X + f.pump_W, 2)} W in against ${fixed(f.shaft_W, 2)} + ${fixed(f.destroyed_W, 2)} W. Residual ${f.residual_X.toExponential(2)} W.`,
      ),
      check(
        "The steam solver’s own balance agrees with the rebuilt IF97 states",
        near(s.boiler, f.boiler_W, 1e-9) &&
          near(s.pumpPower, f.pump_W, 1e-9) &&
          near(s.rejected, f.condenser_W, 1e-9) &&
          near(s.loss, f.bearing_W, 1e-7, 1e-6),
        `Boiler ${fixed(s.boiler, 1)} against ${fixed(f.boiler_W, 1)} W, condenser ${fixed(s.rejected, 1)} against ${fixed(f.condenser_W, 1)} W, loss ${fixed(s.loss, 1)} against ${fixed(f.bearing_W, 1)} W.`,
      ),
      check(
        "Second-law efficiency is the thermal efficiency over the Carnot limit, which it never exceeds",
        near(f.secondLaw * f.carnot, f.firstLaw, 1e-12, 1e-15) &&
          f.firstLaw <= f.carnot,
        `${fixed(100 * f.firstLaw, 3)}% of the heat against a Carnot limit of ${fixed(100 * f.carnot, 3)}% gives ${fixed(100 * f.secondLaw, 3)}%.`,
      ),
    ];
  },
};
