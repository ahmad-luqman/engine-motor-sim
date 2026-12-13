import { evaluate } from "../../bench";
import { defaults, getMachine, offset } from "../../catalog";
import { clamp, rad } from "../../common";
import { torquePeak } from "../../firing";
import { body } from "../../materials";
import { portTemperature } from "../../thermal";
import { cycleTrace } from "../../traces";
import { line, rect, text } from "../shapes";
import {
  check,
  choice,
  control,
  near,
  type Bench,
  type Params,
  type Shape,
  type Vec,
} from "../types";

const machine = getMachine("i4");
const base = defaults(machine);

// Four explanations the learner can choose between. Each fault is one
// existing control of the inline-four moved to an assumed severity.
export const explanations = [
  "Healthy engine",
  "One cylinder not firing",
  "Intake restriction",
  "Degraded oil cooling",
];
const healthy = 0,
  misfire = 1,
  restricted = 2,
  overheated = 3;
export const severity = {
  cylinder: 3, // the cylinder whose fuel is cut
  restriction_kPa: 20, // intake loss at rated flow, against 2 kPa healthy
  oilFilm_W_m2K: 250, // oil film coefficient, against 740 healthy
};
// Which explanation hides behind Case A, B, C and D.
const hidden = [restricted, overheated, healthy, misfire];

function settings(kind: number, throttle: number): Params {
  const p = { ...base, throttle };
  if (kind === misfire) return { ...p, cut: 1 << (severity.cylinder - 1) };
  if (kind === restricted)
    return { ...p, restriction: severity.restriction_kPa };
  if (kind === overheated) return { ...p, cooling: severity.oilFilm_W_m2K };
  return p;
}

// What a technician could measure, with the smallest change each
// instrument is assumed to resolve. A change below it counts as none.
export const quantities = [
  { name: "Brake torque", unit: "N·m", resolves: 3, digits: 1 },
  { name: "Fuel flow", unit: "kg/h", resolves: 0.3, digits: 2 },
  { name: "Intake pressure", unit: "kPa", resolves: 2, digits: 1 },
  { name: "Exhaust port spread", unit: "K", resolves: 50, digits: 0 },
  { name: "Half-order torque", unit: "N·m", resolves: 5, digits: 1 },
  { name: "Hottest piston crown", unit: "°C", resolves: 10, digits: 0 },
  { name: "Heat to the oil per piston", unit: "W", resolves: 40, digits: 0 },
];

export function measure(kind: number, rpm: number, throttle: number) {
  const p = settings(kind, throttle);
  const r = evaluate(machine, p, rpm);
  const rows = cycleTrace(machine, p, r);
  const ports_C = Array.from(
    { length: machine.n },
    (_, i) => portTemperature(r, i) - 273.15,
  );
  // Each crown settles against its own cylinder's gas, as the 3D bench does.
  const crowns = ports_C.map((_, i) => {
    const local = {
      ...r,
      cycle: r.cylinders?.[i] ?? r.cycle,
      cylinders: undefined,
    };
    const settled = body(
      machine,
      p,
      local,
      p.ambient,
      0,
      p.ambient,
    ).equilibrium;
    return body(machine, p, local, settled, 0, p.ambient);
  });
  const crown = crowns.reduce((a, b) => (b.temp > a.temp ? b : a));
  const intake_kPa =
    r.details.find((d) => d[0] === "Intake pressure")![1] * 100;
  return {
    values: [
      r.torque,
      r.fuel * 3600,
      intake_kPa,
      Math.max(...ports_C) - Math.min(...ports_C),
      torquePeak(rows, 0.5),
      crown.temp,
      crown.heatOut,
    ],
    ports_C,
    trace: rows.map((row) => row.torque),
    crownIn_W: crown.heatIn,
    crownOut_W: crown.heatOut,
    secondOrder_Nm: torquePeak(rows, 2),
  };
}
export type Measurement = ReturnType<typeof measure>;

// −1, 0 or +1 for each quantity: lower, unchanged or higher than the
// healthy engine at the same test point.
export const signature = (values: number[], baseline: number[]) =>
  values.map((v, i) =>
    Math.abs(v - baseline[i]) > quantities[i].resolves
      ? Math.sign(v - baseline[i])
      : 0,
  );

// Every explanation's predicted measurements at one test point.
export function predict(rpm: number, throttle: number) {
  const all = explanations.map((_, kind) => measure(kind, rpm, throttle));
  const marks = all.map((m) => signature(m.values, all[healthy].values));
  return { all, marks };
}
export type Prediction = ReturnType<typeof predict>;

// Does a set of quantities tell two explanations apart?
const separates = (marks: number[][], a: number, b: number, picks: number[]) =>
  picks.some((q) => marks[a][q] !== marks[b][q]);

// For each fault: the quantities that deviate, and a pair of deviating
// quantities that also separates it from every other explanation.
export function separability({ marks }: Prediction) {
  return explanations.map((_, kind) => {
    const deviating = quantities
      .map((_, q) => q)
      .filter((q) => marks[kind][q] !== 0);
    const pairs: number[][] = [];
    for (const a of deviating)
      for (const b of deviating)
        if (
          a < b &&
          explanations.every(
            (_, other) =>
              other === kind || separates(marks, kind, other, [a, b]),
          )
        )
          pairs.push([a, b]);
    return { deviating, pairs, pair: pairs[0] as number[] | undefined };
  });
}

// Judge a diagnosis and two chosen pieces of evidence against what the
// hidden case actually measures.
export function judge(
  prediction: Prediction,
  actual: number,
  diagnosis: number,
  first: number,
  second: number,
) {
  const { marks } = prediction;
  const picks = first === second ? [first] : [first, second];
  const seen = marks[actual];
  const deviating = picks.filter((q) => seen[q] !== 0).length;
  // An explanation is ruled out when its predicted pattern contradicts a
  // chosen measurement.
  const ruledOut = explanations.filter(
    (_, other) =>
      other !== diagnosis && picks.some((q) => marks[other][q] !== seen[q]),
  ).length;
  const consistent = picks.every((q) => marks[diagnosis][q] === seen[q]);
  const matches = diagnosis === actual;
  const sufficient =
    picks.length === 2 &&
    consistent &&
    ruledOut === explanations.length - 1 &&
    (diagnosis === healthy ? deviating === 0 : deviating === 2);
  return { matches, deviating, ruledOut, consistent, sufficient, picks };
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

const predictions = remember((p: Params) => predict(p.speed, p.throttle));
const state = (p: Params) => {
  const prediction = predictions({ speed: p.speed, throttle: p.throttle });
  const actual = hidden[p.case];
  return {
    prediction,
    actual,
    seen: prediction.all[actual],
    reference: prediction.all[healthy],
    verdict: judge(prediction, actual, p.diag, p.ev1, p.ev2),
  };
};

// The fixed test point for the first check: fast and wide open, where the
// intake restriction costs the most.
export const reference = { rpm: 4800, throttle: 100 };
let fixed: Prediction | undefined;

const speeds = Array.from({ length: 46 }, (_, i) => 1200 + i * 120);
const sweeps = remember((p: Params) =>
  speeds.map((x) => {
    const at = (kind: number) =>
      evaluate(machine, settings(kind, p.throttle), x);
    const seen = at(hidden[p.case]),
      clean = at(healthy);
    const intake = (r: typeof seen) =>
      r.details.find((d) => d[0] === "Intake pressure")![1] * 100;
    return {
      x,
      torque: seen.torque,
      torque0: clean.torque,
      intake: intake(seen),
      intake0: intake(clean),
    };
  }),
);

const show = (v: number, digits = 0) => v.toFixed(digits);

export const mysteryFault: Bench = {
  id: "mystery-fault",
  name: "Mystery fault",
  family: "Diagnosis",
  question:
    "Which two measurements together pin down what is wrong with this engine?",
  summary:
    "Pick a case and compare its measurements with the healthy baseline. Choose a diagnosis and two pieces of evidence, then change the test point: some faults only show at speed and full throttle.",
  source: {
    label: "MIT OpenCourseWare 2.61 · Internal Combustion Engines",
    url: "https://ocw.mit.edu/courses/2-61-internal-combustion-engines-spring-2017/",
  },
  related: "i4",
  limits: [
    "Three faults and a healthy engine, each at one assumed severity on the existing inline-four model. A real engine has many more faults, and several can share these symptoms.",
    "Evidence is judged by whether a measurement moves by more than an assumed instrument resolution, not by how far. The resolutions are assumed.",
    "A hot piston crown or a tight clearance is a warning to investigate. The model has no wear, scuffing or seizure, so nothing here is evidence of permanent damage.",
    "Measurements are steady-state values at a held speed, without sensor noise, cylinder-to-cylinder variation or warm-up.",
  ],
  controls: [
    {
      title: "Engine under test",
      items: [choice("case", "Case", ["Case A", "Case B", "Case C", "Case D"])],
    },
    {
      title: "Test point",
      items: [
        control("speed", "Held speed", 4800, 1200, 6600, "rpm", 100),
        control("throttle", "Throttle", 100, 20, 100, "%", 5),
      ],
    },
    {
      title: "Your diagnosis",
      items: [
        choice("diag", "Diagnosis", explanations),
        choice(
          "ev1",
          "First evidence",
          quantities.map((q) => q.name),
        ),
        choice(
          "ev2",
          "Second evidence",
          quantities.map((q) => q.name),
          1,
        ),
      ],
    },
  ],
  solve(p) {
    const { seen, reference: clean, verdict } = state(p);
    const measured = quantities.map((q, i) => ({
      label: q.name,
      value: seen.values[i],
      unit: q.unit,
      digits: q.digits,
    }));
    return {
      readings: [
        {
          label: "Diagnosis matches the hidden case",
          value: Number(verdict.matches),
          unit: "1 = yes",
          digits: 0,
        },
        {
          label: "Chosen evidence that deviates from healthy",
          value: verdict.deviating,
          unit: "of 2",
          digits: 0,
        },
        {
          label: "Other explanations the evidence rules out",
          value: verdict.ruledOut,
          unit: "of 3",
          digits: 0,
        },
        ...measured,
        ...[0, 1, 2, 5].map((i) => ({
          label: quantities[i].name + ", healthy baseline",
          value: clean.values[i],
          unit: quantities[i].unit,
          digits: quantities[i].digits,
        })),
      ],
      warning:
        seen.values[5] - clean.values[5] > 50
          ? "Piston crown well above baseline. That alone is not evidence of seizure or permanent damage."
          : undefined,
    };
  },
  plots(p) {
    const { seen, reference: clean } = state(p);
    const rows = sweeps({ case: p.case, throttle: p.throttle });
    const angles = Array.from({ length: 180 }, (_, i) => i * 4);
    return [
      {
        title: "Crank torque over two turns",
        axis: "Crank (°)",
        unit: "N·m",
        lines: [
          {
            label: "This case",
            points: angles.map((x) => ({ x, y: seen.trace[x] })),
          },
          {
            label: "Healthy",
            points: angles.map((x) => ({ x, y: clean.trace[x] })),
          },
        ],
      },
      {
        title: "Intake pressure against speed",
        axis: "rpm",
        unit: "kPa",
        lines: [
          {
            label: "This case",
            points: rows.map((r) => ({ x: r.x, y: r.intake })),
          },
          {
            label: "Healthy",
            points: rows.map((r) => ({ x: r.x, y: r.intake0 })),
          },
        ],
        marker: { x: p.speed, label: "Test point" },
      },
      {
        title: "Brake torque against speed",
        axis: "rpm",
        unit: "N·m",
        lines: [
          {
            label: "This case",
            points: rows.map((r) => ({ x: r.x, y: r.torque })),
          },
          {
            label: "Healthy",
            points: rows.map((r) => ({ x: r.x, y: r.torque0 })),
          },
        ],
        marker: { x: p.speed, label: "Test point" },
      },
    ];
  },
  draw(p, phase) {
    const { seen, reference: clean, verdict } = state(p);
    const crank = 720 * phase; // two turns per loop
    const shapes: Shape[] = [];
    const level = (celsius: number) => 3 + 19 * clamp(celsius / 900);
    // Four cylinders in a row with their exhaust ports above.
    for (let i = 0; i < machine.n; i++) {
      const x = -92 + i * 21;
      const travel = (1 - Math.cos((crank - offset(machine, i)) * rad)) / 2;
      const top = -4 - 16 * travel;
      const port = seen.ports_C[i];
      const hotter = seen.values[5] - clean.values[5] > quantities[5].resolves;
      shapes.push(
        rect(x, -34, 16, 34, { fill: "dark", stroke: "metal" }),
        rect(x + 1, top - 7, 14, 7, { fill: hotter ? "hot" : "metal" }),
        line(
          [
            [x + 8, top - 7],
            [x + 8, -40],
          ],
          { stroke: "metal", width: 1.4 },
        ),
        // Port bar: height and colour follow the port temperature. The
        // tick is the same port on the healthy engine.
        rect(x + 5, 2, 6, level(port), {
          fill: port > 300 ? "hot" : "cool",
          opacity: 0.85,
        }),
        line(
          [
            [x + 2, 2 + level(clean.ports_C[i])],
            [x + 14, 2 + level(clean.ports_C[i])],
          ],
          { stroke: "good", width: 1 },
        ),
        text(
          [x + 8, 5.5 + Math.max(level(port), level(clean.ports_C[i]))],
          show(port),
          port > 300 ? "hot" : "cool",
          3.8,
        ),
      );
    }
    // Crank torque over two turns, against the healthy trace.
    const peak = Math.max(
      1,
      ...seen.trace.map(Math.abs),
      ...clean.trace.map(Math.abs),
    );
    const strip = (trace: number[]): Vec[] =>
      Array.from({ length: 121 }, (_, k): Vec => [
        -92 + (79 * k) / 120,
        -50 + (7 * trace[(k * 6) % 720]) / peak,
      ]);
    shapes.push(
      line(strip(clean.trace), { stroke: "muted", width: 0.7, dash: true }),
      line(strip(seen.trace), { stroke: "accent", width: 1 }),
      line(
        [
          [-92 + 79 * phase, -58],
          [-92 + 79 * phase, -42],
        ],
        { stroke: "force", width: 0.7 },
      ),
      text([-92, 37], "exhaust ports, °C", "muted", 4, "start"),
      text([-8, -58], "crank torque, two turns", "muted", 4, "start"),
    );
    // Gauges: bar is the measurement, the tick is the healthy baseline.
    [0, 1, 2, 4, 5, 6].forEach((q, row) => {
      const y = 27 - row * 12;
      const full = 1.25 * Math.max(seen.values[q], clean.values[q], 1e-9);
      const reach = (v: number) => 86 * clamp(v / full);
      const moved =
        Math.abs(seen.values[q] - clean.values[q]) > quantities[q].resolves;
      shapes.push(
        rect(8, y, 86, 4, { fill: "dark", stroke: "metal", width: 0.5 }),
        rect(8, y, reach(seen.values[q]), 4, {
          fill: moved ? "accent" : "metal",
          opacity: 0.9,
        }),
        line(
          [
            [8 + reach(clean.values[q]), y - 1.5],
            [8 + reach(clean.values[q]), y + 5.5],
          ],
          { stroke: "good", width: 1 },
        ),
        text(
          [8, y + 6.5],
          `${quantities[q].name.toLowerCase()} ${show(seen.values[q], quantities[q].digits)} ${quantities[q].unit}`,
          moved ? "accent" : "muted",
          4,
          "start",
        ),
      );
    });
    shapes.push(
      text([-92, 50], "Case " + "ABCD"[p.case], "accent", 6, "start"),
      text(
        [94, 50],
        !verdict.matches
          ? "diagnosis does not match"
          : verdict.sufficient
            ? "diagnosis and both pieces of evidence hold"
            : "right fault, evidence incomplete",
        !verdict.matches ? "hot" : verdict.sufficient ? "good" : "force",
        4.5,
        "end",
      ),
      text([94, 41], "green tick: healthy baseline", "good", 4, "end"),
    );
    return shapes;
  },
  checks(p) {
    const { prediction, seen, reference: clean } = state(p);
    fixed ??= predict(reference.rpm, reference.throttle);
    const found = separability(fixed);
    const faults = [misfire, restricted, overheated];
    const quiet = fixed.marks[healthy].every((m) => m === 0);
    const cut = prediction.all[misfire],
      choked = prediction.all[restricted],
      warm = prediction.all[overheated];
    // thermal.ts: intake pressure is (ambient − loss·(rpm/limit)²·c²) ×
    // (0.2 + 0.8c) at throttle fraction c with no boost.
    const c = p.throttle / 100;
    const drop =
      (severity.restriction_kPa - base.restriction) *
      (p.speed / machine.limit) ** 2 *
      c ** 2 *
      (0.2 + 0.8 * c);
    const lost = clean.values[2] - choked.values[2];
    const others = cut.ports_C.filter((_, i) => i !== severity.cylinder - 1);
    return [
      check(
        "At the fixed test point every fault moves at least two measurements beyond their resolution, a pair of them separates it from every other case, and the healthy case shows no deviation",
        quiet &&
          faults.every(
            (kind) => found[kind].deviating.length >= 2 && !!found[kind].pair,
          ),
        `At ${reference.rpm} rpm and ${reference.throttle}% throttle: ` +
          faults
            .map(
              (kind) =>
                `${explanations[kind].toLowerCase()} moves ${found[kind].deviating.length} measurements and ${found[kind].pairs.length} pairs of them pin it`,
            )
            .join("; ") +
          ". Healthy moves none.",
      ),
      check(
        "The restriction lowers intake pressure by its loss coefficient times speed squared and throttle squared",
        near(lost, drop, 1e-9, 1e-9),
        `${show(lost, 4)} kPa measured against ${show(drop, 4)} kPa from the closed form at ${p.speed} rpm and ${p.throttle}%.`,
      ),
      check(
        "A cylinder without fuel takes a quarter of the fuel flow and leaves the other ports as hot as before",
        near(cut.values[1], 0.75 * clean.values[1], 1e-9) &&
          others.every((t) => t === clean.ports_C[0]) &&
          cut.ports_C[severity.cylinder - 1] < clean.ports_C[0] - 200,
        `${show(cut.values[1], 3)} against ${show(0.75 * clean.values[1], 3)} kg/h. Ports at ${cut.ports_C.map((t) => show(t)).join(", ")} °C against ${show(clean.ports_C[0])} °C healthy.`,
      ),
      check(
        "Half-order torque appears only when the cylinders stop firing evenly",
        clean.values[4] < 1e-6 * clean.secondOrder_Nm &&
          choked.values[4] < 1e-6 * choked.secondOrder_Nm &&
          cut.values[4] > quantities[4].resolves,
        `${show(clean.values[4], 6)} N·m healthy and ${show(cut.values[4], 2)} N·m with one cylinder out, beside a second order of ${show(clean.secondOrder_Nm, 1)} N·m.`,
      ),
      check(
        "Degraded oil cooling heats the piston and changes no gas-side measurement",
        [0, 1, 2, 3, 4].every((q) => warm.values[q] === clean.values[q]) &&
          warm.values[5] > clean.values[5] + quantities[5].resolves,
        `Crown ${show(warm.values[5], 1)} °C against ${show(clean.values[5], 1)} °C with torque ${show(warm.values[0], 2)} and ${show(clean.values[0], 2)} N·m.`,
      ),
      check(
        "At its settled temperature the crown passes on all the heat it takes from the gas",
        near(seen.crownIn_W, seen.crownOut_W, 1e-9, 1e-9),
        `${show(seen.crownIn_W, 3)} W in from the gas and ${show(seen.crownOut_W, 3)} W out to the oil.`,
      ),
    ];
  },
};
