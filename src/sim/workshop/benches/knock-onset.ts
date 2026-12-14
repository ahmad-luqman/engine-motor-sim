import { observedOnsets, pressureTraces } from "../data/knock-traces";
import {
  cutoff,
  end,
  start,
  integrateKnock,
  reference,
  timingMAE,
  validation,
} from "../knock";
import { circle, line, polygon, rect, text } from "../shapes";
import {
  check,
  control,
  near,
  type Bench,
  type Params,
  type Shape,
  type Vec,
} from "../types";

function replay(p: Params) {
  return integrateKnock(pressureTraces[p.cycle - 1], p.rpm, p.initial);
}

const atTestPoint = (p: Params) =>
  p.rpm === reference.rpm && p.initial === reference.initial;
const angleUnit = "° ATDC";
const angleAxis = "Crank angle (° from TDC)";

export const knockOnset: Bench = {
  id: "knock-onset",
  name: "Knock onset in iso-octane",
  family: "Heat engines and cycles",
  question: "Why does the same engine knock earlier on one cycle than another?",
  summary:
    "Compare cycles 1 and 6. The unburned gas heats up as pressure rises. When its ignition integral reaches one, the model predicts autoignition. Negative angles come before top dead centre.",
  companion: "boost-response",
  source: {
    label: "Chun, Heywood & Keck · Pressure traces and onset angles, Fig. 3",
    url: "https://james-keck-memorial-collection.unibs.it/JCKeck-papers/ChunHeywoodKeck-IntlSympCombustionInst-22-455-1989.pdf#page=5",
  },
  limits: [
    "Six traces were read from a printed graph for one iso-octane test at 1,500 rpm with spark at −40°. Observed onset is approximate to half a degree. This small comparison cannot establish a knock limit for other engines or fuels.",
    "The pressure comes from the graph up to −3°. The last four degrees of slope are projected to +8°. The unburned core starts at an estimated 640 K and follows adiabatic compression with a constant heat capacity ratio of 1.30.",
    "The Livengood–Wu integral uses the Douaud–Eyzat delay for octane number 100. The sketch follows one parcel. Flame arrival, two-stage chemistry, knock intensity and the effects of ignition on the pressure trace are omitted.",
    "Changing speed or temperature holds the pressure record fixed. The final plot always compares the six original test cases.",
  ],
  period_s: 7,
  controls: [
    {
      title: "Pressure record",
      items: [control("cycle", "Test cycle", 3, 1, 6)],
    },
    {
      title: "Sensitivity",
      items: [
        control(
          "initial",
          "End gas at spark",
          reference.initial,
          600,
          680,
          "K",
          5,
        ),
        control("rpm", "Replay speed", reference.rpm, 1000, 2500, "rpm", 50),
      ],
    },
  ],
  solve(p) {
    const r = replay(p);
    const final = r.samples.at(-1)!;
    const observed = observedOnsets[p.cycle - 1];
    const issues = [];
    if (!atTestPoint(p))
      issues.push(
        "Sensitivity run. The observations apply only at 1,500 rpm and the reference start of 640 K.",
      );
    if (r.onset === undefined)
      issues.push(
        "The ignition integral stays below one through +8°. Later onset is unknown.",
      );
    return {
      readings: [
        ...(r.onset === undefined
          ? []
          : [{ label: "Predicted onset", value: r.onset, unit: angleUnit }]),
        { label: "Observed at test", value: observed, unit: angleUnit },
        ...(atTestPoint(p) && r.onset !== undefined
          ? [{ label: "Timing error", value: r.onset - observed, unit: "°" }]
          : []),
        {
          label: "Mean absolute error at test",
          value: timingMAE,
          unit: "°",
          digits: 2,
        },
        {
          label: "Pressure at −3°",
          value: pressureTraces[p.cycle - 1].at(-1)!,
          unit: "atm",
        },
        { label: "Time per degree", value: 1000 * r.msPerDegree, unit: "µs" },
        { label: "Integral at +8°", value: final.dose, unit: "", digits: 3 },
      ],
      warning: issues.join(" ") || undefined,
    };
  },
  plots(p) {
    const { samples } = replay(p);
    const points = (key: "atm" | "dose") =>
      samples.map((s) => ({ x: s.angle, y: s[key] }));
    return [
      {
        title: "Cylinder pressure and projection",
        axis: angleAxis,
        unit: "atm",
        marker: { x: cutoff, label: "Projection starts" },
        lines: [{ label: "Pressure", points: points("atm") }],
      },
      {
        title: "Ignition integral",
        axis: angleAxis,
        unit: "–",
        marker: { x: observedOnsets[p.cycle - 1], label: "Observed at test" },
        lines: [
          { label: "Integral", points: points("dose") },
          {
            label: "Onset",
            points: samples.map((s) => ({ x: s.angle, y: 1 })),
          },
        ],
      },
      {
        title: "Onset at 1,500 rpm and 640 K",
        axis: "Cycle",
        unit: angleUnit,
        marker: { x: p.cycle, label: "Cycle" },
        lines: [
          {
            label: "Estimated",
            points: validation.map((s) => ({ x: s.cycle, y: s.estimated })),
          },
          {
            label: "Observed",
            dots: true,
            points: validation.map((s) => ({ x: s.cycle, y: s.observed })),
          },
        ],
      },
    ];
  },
  draw(p, phase) {
    const { samples } = replay(p);
    const s = samples[Math.round(phase * (samples.length - 1))];
    const angle = (s.angle * Math.PI) / 180;
    const x = -50,
      radius = 24,
      rod = 54,
      axis = -46;
    const crank: Vec = [
      x + radius * Math.sin(angle),
      axis + radius * Math.cos(angle),
    ];
    const y = crank[1] + Math.sqrt(rod ** 2 - (crank[0] - x) ** 2);
    const top = y + 6,
      lit = s.dose >= 1;
    const tone = lit ? "hot" : "force";
    const shapes: Shape[] = [
      text(
        [x, 54],
        "Cycle " + p.cycle + "   " + s.angle.toFixed(1) + "° ATDC",
        "metal",
        5.3,
      ),
      rect(x - 35, top, 70, 46 - top, { fill: "cool", opacity: 0.23 }),
      rect(x - 38, 46, 76, 2.5, { fill: "metal" }),
      rect(x - 38, 0, 3, 46, { fill: "metal" }),
      rect(x + 35, 0, 3, 46, { fill: "metal" }),
      line(
        [
          [x, 45],
          [x, -53],
        ],
        { stroke: "muted", width: 0.5, dash: true },
      ),
      line([[x, axis], crank], { stroke: "accent", width: 6 }),
      circle([x, axis], 8, { fill: "dark", stroke: "metal", width: 1 }),
      line([crank, [x, y]], { stroke: "metal", width: 5 }),
      circle(crank, 5, { fill: "dark", stroke: "accent", width: 1.6 }),
      rect(x - 34, y - 10, 68, 16, {
        fill: "dark",
        stroke: "metal",
        width: 1.4,
      }),
      ...[0, 1].map((i) =>
        rect(x - 34, y + 1 + i * 2, 68, 1, { fill: "muted" }),
      ),
      circle([x, y], 4.3, { fill: "metal", stroke: "dark" }),
      circle([x, y], 2.2, { fill: "dark" }),
      polygon(
        [
          [x - 26, 49],
          [x - 20, 49],
          [x - 21, 44],
          [x - 25, 44],
        ],
        { fill: "metal" },
      ),
      circle([x - 23, 43], 1.5, { fill: "accent" }),
      circle([x + 25, 42], 3.2, { fill: tone }),
      line(
        [
          [x + 25, 42],
          [-5, 42],
          [1, 47],
          [7, 47],
        ],
        { stroke: tone, width: 0.7 },
      ),
      text([10, 47], "Unburned core", tone, 5.2, "start"),
      text([10, 35], s.K.toFixed(0) + " K", "metal", 6.2, "start"),
      text(
        [10, 21],
        s.angle <= cutoff ? "Trace pressure" : "Projected pressure",
        "muted",
        4.7,
        "start",
      ),
      text([10, 11], s.atm.toFixed(1) + " atm", "metal", 5.6, "start"),
      text([10, -3], "Ignition delay", "muted", 4.7, "start"),
      text([10, -13], s.delay.toFixed(2) + " ms", "metal", 5.6, "start"),
      text([10, -28], "Integral   " + s.dose.toFixed(3), tone, 5.1, "start"),
      rect(10, -40, 80, 6, { fill: "dark", stroke: "muted", width: 0.6 }),
      rect(10, -40, Math.min(80, 60 * s.dose), 6, { fill: tone }),
      line(
        [
          [70, -43],
          [70, -31],
        ],
        { stroke: "metal", width: 0.8 },
      ),
      text([70, -49], "1", "metal", 5),
      text([10, -49], lit ? "Onset passed" : "Induction", tone, 4.6, "start"),
    ];
    return shapes;
  },
  checks(p) {
    const { samples, msPerDegree, onset } = replay(p);
    const last = samples.at(-1)!;
    const first = samples.findIndex((s) => s.dose >= 1);
    return [
      check(
        "End gas follows adiabatic compression",
        samples.every((s) =>
          near(s.K / p.initial, (s.atm / samples[0].atm) ** (3 / 13)),
        ),
        "At −3° the unburned core reaches " +
          samples.find((s) => s.angle === cutoff)!.K.toFixed(1) +
          " K from " +
          p.initial +
          " K at spark.",
      ),
      check(
        "The induction clock advances at the selected speed",
        near((end - start) * msPerDegree, 8000 / p.rpm) &&
          samples.every(
            (s, i) => s.delay > 0 && (i === 0 || s.dose > samples[i - 1].dose),
          ),
        "The 48° window takes " +
          ((end - start) * msPerDegree).toFixed(3) +
          " ms.",
      ),
      check(
        "Onset is the first crossing of one",
        onset === undefined
          ? first < 0 && last.dose < 1
          : first > 0 &&
              samples[first - 1].angle <= onset &&
              onset <= samples[first].angle,
        onset === undefined
          ? "No crossing within the window."
          : "The integral reaches one at " +
              onset.toFixed(1) +
              "° relative to TDC.",
      ),
      check(
        "All six pressure inputs end before observed knock",
        validation.every((s) => s.observed > cutoff),
        "At the original settings the largest absolute error is " +
          Math.max(...validation.map((s) => Math.abs(s.error))).toFixed(2) +
          "° across six cycles.",
      ),
    ];
  },
};
