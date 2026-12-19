import { disk } from "../../flight";
import { apcSlowFlyer9x38 as prop, type TunnelRow } from "../data/apc-sf-9x3.8";
import {
  arc,
  circle,
  line,
  polygon,
  rect,
  rotate,
  text,
  tracers,
} from "../shapes";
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

// Every coefficient on this bench comes from the measured tables in
// ../data/apc-sf-9x3.8.ts. The procedure is the one in
// docs/FUTURE-MACHINES.md, "Predict a wind-tunnel run".

export type Coefficients = { CT: number; CP: number };

const { low, high, test: reserved, diameter_m } = prop;
const diskArea_m2 = (Math.PI * diameter_m ** 2) / 4;

// The advance ratios both reference runs cover: 0.154 to 0.530.
export const commonInterval = {
  from: Math.max(low.rows[0].J, high.rows[0].J),
  to: Math.min(low.rows.at(-1)!.J, high.rows.at(-1)!.J),
};

const lerp = (a: number, b: number, f: number) => a + f * (b - a);

// Linear interpolation between neighbouring rows of one run, including the
// published efficiency column. Blank outside the run's own advance ratios:
// nothing is extrapolated.
export function withinRun(
  rows: TunnelRow[],
  J: number,
): (Coefficients & { eta: number }) | null {
  if (!(J >= rows[0].J && J <= rows.at(-1)!.J)) return null;
  let i = 1;
  while (i < rows.length - 1 && rows[i].J < J) i++;
  const a = rows[i - 1],
    b = rows[i],
    f = (J - a.J) / (b.J - a.J);
  return {
    CT: lerp(a.CT, b.CT, f),
    CP: lerp(a.CP, b.CP, f),
    eta: lerp(a.eta, b.eta, f),
  };
}

// The survey's predictor. Interpolate in J within the 4,017 and 6,018 rpm
// runs, then linearly in rpm. The 5,010 rpm run is never read here.
export function predict(rpm: number, J: number): Coefficients | null {
  if (!(rpm >= low.rpm && rpm <= high.rpm)) return null;
  const a = withinRun(low.rows, J),
    b = withinRun(high.rows, J);
  if (!a || !b) return null;
  const f = (rpm - low.rpm) / (high.rpm - low.rpm);
  return { CT: lerp(a.CT, b.CT, f), CP: lerp(a.CP, b.CP, f) };
}

export const efficiencyOf = (J: number, c: Coefficients) =>
  c.CP !== 0 ? (J * c.CT) / c.CP : 0;

// Every row of the reserved run beside its prediction. Rows outside the
// common interval keep a blank prediction.
export function heldOutRun() {
  return reserved.rows.map((measured) => {
    const c = predict(reserved.rpm, measured.J);
    return {
      J: measured.J,
      measured,
      predicted: c && { ...c, eta: efficiencyOf(measured.J, c) },
    };
  });
}

export function heldOutErrors() {
  const covered = heldOutRun().flatMap((r) =>
    r.predicted ? [{ ...r, predicted: r.predicted }] : [],
  );
  const rms = (pick: (c: { CT: number; CP: number; eta: number }) => number) =>
    Math.sqrt(
      covered.reduce(
        (sum, r) => sum + (pick(r.predicted) - pick(r.measured)) ** 2,
        0,
      ) / covered.length,
    );
  const worst = covered.reduce((a, b) =>
    Math.abs(b.predicted.eta - b.measured.eta) >
    Math.abs(a.predicted.eta - a.measured.eta)
      ? b
      : a,
  );
  return {
    rows: reserved.rows.length,
    covered,
    rms: { CT: rms((c) => c.CT), CP: rms((c) => c.CP), eta: rms((c) => c.eta) },
    worst,
  };
}

// Zero airspeed: the separate static run, interpolated in rpm.
export function staticAt(rpm: number): Coefficients | null {
  const rows = prop.static;
  if (!(rpm >= rows[0].rpm && rpm <= rows.at(-1)!.rpm)) return null;
  let i = 1;
  while (i < rows.length - 1 && rows[i].rpm < rpm) i++;
  const a = rows[i - 1],
    b = rows[i],
    f = (rpm - a.rpm) / (b.rpm - a.rpm);
  return { CT: lerp(a.CT, b.CT, f), CP: lerp(a.CP, b.CP, f) };
}

export type StandSource = "static" | "bridge" | "map" | "blank";

// Coefficients for the stand at any airspeed it can reach.
//   J = 0             the static run
//   0 < J < 0.154     a straight line from the static point to the map edge.
//                     This is a bridge across a gap in the data, not a
//                     measurement, and the bench warns when it is in use.
//   0.154 … 0.530     the survey's two-run interpolation
//   beyond            blank
export function coefficientsAt(
  rpm: number,
  J: number,
): { source: StandSource; c: Coefficients } {
  const blank = { source: "blank" as const, c: { CT: 0, CP: 0 } };
  const still = staticAt(rpm),
    edge = predict(rpm, commonInterval.from);
  if (!(J >= 0) || !still || !edge) return blank;
  if (J === 0) return { source: "static", c: still };
  if (J < commonInterval.from) {
    const f = J / commonInterval.from;
    return {
      source: "bridge",
      c: {
        CT: lerp(still.CT, edge.CT, f),
        CP: lerp(still.CP, edge.CP, f),
      },
    };
  }
  const c = predict(rpm, J);
  return c ? { source: "map", c } : blank;
}

// Dimensional thrust and power from the coefficient definitions
// T = CT·ρ·n²·D⁴ and P = CP·ρ·n³·D⁵, with n in revolutions per second.
export function standPoint(rpm: number, airspeed_m_s: number, rho: number) {
  const n = rpm / 60;
  const J = n > 0 ? airspeed_m_s / (n * diameter_m) : 0;
  const { source, c } = coefficientsAt(rpm, J);
  const thrust_N = c.CT * rho * n ** 2 * diameter_m ** 4;
  const shaft_W = c.CP * rho * n ** 3 * diameter_m ** 5;
  // Momentum theory: the most thrust a loss-free actuator disk of the same
  // diameter could make from this shaft power (the existing flight model).
  const ideal_N = disk(shaft_W, rho, airspeed_m_s, diameter_m);
  // Induced velocity at the disk for the measured thrust, for the drawing.
  const induced_m_s =
    thrust_N > 0
      ? (-airspeed_m_s +
          Math.sqrt(
            airspeed_m_s ** 2 + (2 * thrust_N) / (rho * diskArea_m2 || 1),
          )) /
        2
      : 0;
  return {
    J,
    source,
    ...c,
    thrust_N,
    shaft_W,
    torque_Nm: n > 0 ? shaft_W / (2 * Math.PI * n) : 0,
    useful_W: thrust_N * airspeed_m_s,
    efficiency: efficiencyOf(J, c),
    ideal_N,
    induced_m_s,
  };
}

// Largest change in J·CT/CP that the tables' rounding can hide: half a unit
// in the last printed digit of J, CT, CP and eta, to first order.
function roundingBound(r: TunnelRow) {
  const eta = (r.J * r.CT) / r.CP;
  return (
    Math.abs(r.CT / r.CP) * 0.0005 +
    Math.abs(r.J / r.CP) * 0.00005 +
    Math.abs(eta / r.CP) * 0.00005 +
    0.0005
  );
}

// Worst row of the three tunnel runs, as a multiple of its rounding bound.
export function publishedEfficiencyAudit() {
  let worst = { rpm: 0, row: low.rows[0], computed: 0, ratio: 0 };
  let rows = 0;
  for (const run of [low, reserved, high])
    for (const row of run.rows) {
      rows++;
      const computed = (row.J * row.CT) / row.CP;
      const ratio = Math.abs(computed - row.eta) / roundingBound(row);
      if (ratio > worst.ratio) worst = { rpm: run.rpm, row, computed, ratio };
    }
  return { rows, worst };
}

const covered = heldOutErrors().covered;
const percent = (x: number) => (100 * x).toFixed(2) + "%";

// The plots of the reserved run share a grid of 0.001 in J across the
// common interval, so every published row falls on a grid point. Between
// rows the measured curve is a straight line through the published values.
const gridJ = Array.from(
  {
    length: Math.round((commonInterval.to - commonInterval.from) * 1000) + 1,
  },
  (_, i) => Math.round(commonInterval.from * 1000 + i) / 1000,
);

const rowOf = (p: Params) =>
  covered[Math.min(covered.length, Math.max(1, Math.round(p.row))) - 1];

export const propellerStand: Bench = {
  id: "propeller-stand",
  name: "Propeller test stand",
  family: "Propulsion",
  question:
    "Can wind-tunnel runs at two propeller speeds predict the thrust and power at a third?",
  summary:
    "Hold the propeller speed and raise the airspeed until the thrust fades. Then step along the reserved 5,010 rpm run and compare each measured row with the value interpolated from the 4,017 and 6,018 rpm runs.",
  source: {
    label: "University of Illinois · UIUC Propeller Data Site, volume 1",
    url: "https://m-selig.ae.illinois.edu/props/volume-1/propDB-volume-1.html",
  },
  related: "bldc",
  limits: [
    "One propeller only: the APC Slow Flyer 9 × 3.8. The interpolation says nothing about other blades or about speeds outside 4,017 to 6,018 rpm.",
    "The two reference runs overlap only for advance ratios from 0.154 to 0.530. Below 0.154 the stand draws a straight line from the static run to the edge of the map. That stretch is a bridge across missing data, not a measurement.",
    "Air density is a setting. The tables hold coefficients, so thrust and power scale in proportion to it. Reynolds-number effects inside one run are not separated out.",
    "The ideal disk is the momentum-theory ceiling with no swirl, tip or profile loss. No motor is attached: shaft power is what the propeller absorbs.",
  ],
  controls: [
    {
      title: "Stand",
      items: [
        control("speed", "Propeller speed", 5010, 4020, 6010, "rpm", 10),
        control("air", "Airspeed", 6.7, 0, 8, "m/s", 0.1),
        control("rho", "Air density", 1.225, 0.9, 1.3, "kg/m³", 0.005),
      ],
    },
    {
      title: "Reserved 5,010 rpm run",
      items: [control("row", "Covered test row", 6, 1, 11)],
    },
  ],
  solve(p) {
    const point = standPoint(p.speed, p.air, p.rho);
    const row = rowOf(p),
      errors = heldOutErrors();
    return {
      readings: [
        { label: "Thrust", value: point.thrust_N, unit: "N", digits: 3 },
        { label: "Shaft power", value: point.shaft_W, unit: "W", digits: 2 },
        {
          label: "Useful flight power",
          value: point.useful_W,
          unit: "W",
          digits: 2,
        },
        {
          label: "Propeller efficiency",
          value: 100 * point.efficiency,
          unit: "%",
          digits: 1,
        },
        { label: "Advance ratio J", value: point.J, unit: "", digits: 3 },
        { label: "Thrust coefficient", value: point.CT, unit: "", digits: 4 },
        { label: "Power coefficient", value: point.CP, unit: "", digits: 4 },
        {
          label: "Ideal disk thrust at this power",
          value: point.ideal_N,
          unit: "N",
          digits: 3,
        },
        { label: "Test row J", value: row.J, unit: "", digits: 3 },
        {
          label: "Predicted efficiency there",
          value: 100 * row.predicted.eta,
          unit: "%",
          digits: 2,
        },
        {
          label: "Measured efficiency there",
          value: 100 * row.measured.eta,
          unit: "%",
          digits: 1,
        },
        {
          label: "RMS error in CT, 11 rows",
          value: errors.rms.CT,
          unit: "",
          digits: 6,
        },
        {
          label: "RMS error in CP, 11 rows",
          value: errors.rms.CP,
          unit: "",
          digits: 6,
        },
        {
          label: "RMS error in efficiency",
          value: 100 * errors.rms.eta,
          unit: "% points",
          digits: 2,
        },
      ],
      warning:
        point.source === "bridge"
          ? `Below J = ${commonInterval.from} the reference runs do not overlap. These values lie on a straight line from the static run.`
          : point.source === "blank"
            ? "No data at this setting."
            : undefined,
    };
  },
  plots(p) {
    const row = rowOf(p);
    const predicted = gridJ.map((x) => ({
      x,
      c: predict(reserved.rpm, x) ?? { CT: 0, CP: 0 },
    }));
    const measured = gridJ.map((x) => ({
      x,
      c: withinRun(reserved.rows, x) ?? { CT: 0, CP: 0, eta: 0 },
    }));
    const speeds = Array.from({ length: 81 }, (_, i) => i / 10);
    const sweep = speeds.map((x) => ({ x, ...standPoint(p.speed, x, p.rho) }));
    return [
      {
        title: "Reserved 5,010 rpm run: efficiency",
        axis: "Advance ratio J",
        unit: "%",
        lines: [
          {
            label: "Predicted",
            points: predicted.map(({ x, c }) => ({
              x,
              y: 100 * efficiencyOf(x, c),
            })),
          },
          {
            label: "Measured",
            // The published eta column, not J × CT / CP of rounded values.
            points: measured.map(({ x, c }) => ({ x, y: 100 * c.eta })),
          },
        ],
        marker: { x: row.J, label: "Test row" },
      },
      {
        // Thousandths, so the errors read as ordinary numbers.
        title: "Reserved 5,010 rpm run: predicted minus measured",
        axis: "Advance ratio J",
        unit: "×0.001",
        lines: [
          {
            label: "CT error",
            points: predicted.map(({ x, c }, i) => ({
              x,
              y: 1000 * (c.CT - measured[i].c.CT),
            })),
          },
          {
            label: "CP error",
            points: predicted.map(({ x, c }, i) => ({
              x,
              y: 1000 * (c.CP - measured[i].c.CP),
            })),
          },
        ],
        marker: { x: row.J, label: "Test row" },
      },
      {
        title: `Thrust against airspeed at ${p.speed} rpm`,
        axis: "Airspeed (m/s)",
        unit: "N",
        lines: [
          {
            label: "Measured map",
            points: sweep.map((r) => ({ x: r.x, y: r.thrust_N })),
          },
          {
            label: "Ideal disk",
            points: sweep.map((r) => ({ x: r.x, y: r.ideal_N })),
          },
        ],
        marker: { x: p.air, label: "Now" },
      },
    ];
  },
  draw(p, phase) {
    const point = standPoint(p.speed, p.air, p.rho);
    const hub: Vec = [-22, 0],
      front: Vec = [70, 6];
    const radius = 26; // the 9 in disk, to scene scale
    const angle = 2 * Math.PI * phase * Math.max(1, Math.round(p.speed / 1000));
    const reach = radius * Math.cos(angle);
    // Far-wake speed from momentum theory for the measured thrust. It is an
    // estimate for the drawing, not a measurement.
    const wake = p.air + 2 * point.induced_m_s;
    const outer = (y: number): Vec[] => [
      [-96, y],
      [96, y],
    ];
    const upstream = (s: number): Vec[] => [
      [-96, 17 * s],
      [-50, 16.5 * s],
      [hub[0], 15 * s],
    ];
    const slipstream = (s: number): Vec[] => [
      [hub[0], 15 * s],
      [-6, 13.5 * s],
      [20, 12.5 * s],
      [46, 12 * s],
    ];
    const blade: Vec[] = [
      [0, 0],
      [2.6, radius * 0.35],
      [1.8, radius * 0.8],
      [0, radius],
      [-1.8, radius * 0.8],
      [-2.6, radius * 0.35],
    ];
    const shapes: Shape[] = [
      // Tunnel walls.
      line(outer(44), { stroke: "dark", width: 2.5 }),
      line(outer(-44), { stroke: "dark", width: 2.5 }),
      // Stream tube through the disk. It contracts as the air speeds up.
      ...[1, -1].flatMap((s) => [
        line([...upstream(s), ...slipstream(s).slice(1)], {
          stroke: "gas",
          opacity: 0.3,
        }),
        line(outer(31 * s), { stroke: "gas", opacity: 0.18 }),
      ]),
      // Sting, strut and load cell.
      rect(hub[0] + 20, -1.2, 16, 2.4, { fill: "metal" }),
      rect(hub[0] + 33, -44, 3, 44, { fill: "metal" }),
      rect(hub[0] + 27, -54, 15, 9, { fill: "dark", stroke: "metal" }),
      text([hub[0] + 46, -52], "load cell", "muted", 4, "start"),
      // Motor and spinner.
      rect(hub[0] + 2, -4.5, 18, 9, { fill: "dark", stroke: "metal" }),
      polygon(
        [
          [hub[0] - 5, 0],
          [hub[0] + 2, 3],
          [hub[0] + 2, -3],
        ],
        { fill: "metal" },
      ),
      // Side view: the swept disk edge-on, and the two blades foreshortened.
      line(
        [
          [hub[0], -radius],
          [hub[0], radius],
        ],
        { stroke: "muted", dash: true },
      ),
      ...[1, -1].map((s) =>
        polygon(
          [
            [hub[0] - 1.1, 0],
            [hub[0] + 1.1, 0],
            [hub[0] + 0.5, s * reach],
            [hub[0] - 0.5, s * reach],
          ],
          { fill: "accent" },
        ),
      ),
      // Front view of the same propeller.
      arc(front, 18, 0, 2 * Math.PI, { stroke: "muted", dash: true }),
      ...[0, Math.PI].map((turn) =>
        polygon(
          rotate(
            blade.map(([x, y]): Vec => [
              front[0] + (x * 18) / radius,
              front[1] + (y * 18) / radius,
            ]),
            -angle + turn,
            front,
          ),
          { fill: "accent" },
        ),
      ),
      circle(front, 2.2, { fill: "metal" }),
      text([front[0], front[1] - 26], "front view", "muted", 4),
      text([hub[0], -40.5], p.speed.toFixed(0) + " rpm", "accent", 5),
      // Thrust acts on the stand, against the wind.
      {
        type: "arrow",
        from: [hub[0] - 6, 0],
        to: [hub[0] - 6 - 9 * point.thrust_N, 0],
        tone: "force",
      },
      text(
        [hub[0] - 8, 5],
        "thrust " + point.thrust_N.toFixed(2) + " N",
        "force",
        4.5,
        "end",
      ),
      text(
        [-94, 35.5],
        p.air > 0 ? "air " + p.air.toFixed(1) + " m/s" : "still air",
        "gas",
        4.5,
        "start",
      ),
      text([94, 35.5], "wake ≈ " + wake.toFixed(1) + " m/s", "gas", 4.5, "end"),
      text(
        [0, 50],
        `${point.thrust_N.toFixed(2)} N from ${point.shaft_W.toFixed(1)} W at J = ${point.J.toFixed(3)}`,
        "force",
        6,
      ),
    ];
    // Tracers move with the free stream outside the tube and with the
    // faster wake behind the disk. In still air only the wake moves.
    const free = Math.round(p.air / 2),
      fast = Math.round(wake / 2);
    for (const s of [1, -1]) {
      if (free > 0)
        shapes.push(
          ...tracers(outer(31 * s), 9, phase * free, "gas", 1),
          ...tracers(upstream(s), 4, phase * free, "gas", 1),
        );
      if (fast > 0 && point.thrust_N > 0)
        shapes.push(...tracers(slipstream(s), 6, phase * fast, "gas", 1.2));
    }
    return shapes;
  },
  checks(p) {
    const point = standPoint(p.speed, p.air, p.rho);
    const still = standPoint(p.speed, 0, p.rho);
    const errors = heldOutErrors(),
      worst = errors.worst;
    const audit = publishedEfficiencyAudit();
    const viaPower = point.efficiency * point.shaft_W;
    return [
      check(
        "Static thrust can be positive while useful flight power is zero",
        still.thrust_N > 0 && still.useful_W === 0 && still.shaft_W > 0,
        `At ${p.speed} rpm in still air the static run gives ${still.thrust_N.toFixed(3)} N of thrust for ${still.shaft_W.toFixed(2)} W at the shaft. Thrust × airspeed is ${still.useful_W} W.`,
      ),
      check(
        "A complete speed run is reserved for testing, and two reference runs predict its efficiency within 2 percentage points (root mean square)",
        errors.covered.length === 11 &&
          errors.rows === 17 &&
          errors.rms.eta > 0 &&
          errors.rms.eta < 0.02,
        `${errors.covered.length} of ${errors.rows} rows at 5,010 rpm lie in ${commonInterval.from} ≤ J ≤ ${commonInterval.to.toFixed(3)}; the rest stay blank. RMS errors: CT ${errors.rms.CT.toFixed(6)}, CP ${errors.rms.CP.toFixed(6)}, efficiency ${(100 * errors.rms.eta).toFixed(2)} points. Largest at J = ${worst.J}: ${percent(worst.predicted.eta)} predicted against ${(100 * worst.measured.eta).toFixed(1)}% measured.`,
      ),
      check(
        "The published efficiency column equals J × CT / CP within the rounding of the tables",
        audit.worst.ratio <= 1,
        `${audit.rows} rows in three runs. The row nearest its rounding bound is J = ${audit.worst.row.J} at ${audit.worst.rpm} rpm: ${audit.worst.computed.toFixed(4)} computed against ${audit.worst.row.eta} published, ${(100 * audit.worst.ratio).toFixed(0)}% of the bound.`,
      ),
      check(
        "Thrust × airspeed equals efficiency × shaft power",
        near(point.useful_W, viaPower, 1e-9, 1e-9),
        `${point.thrust_N.toFixed(4)} N × ${p.air} m/s = ${point.useful_W.toFixed(4)} W, and J × CT / CP × P = ${viaPower.toFixed(4)} W.`,
      ),
      check(
        "Measured thrust stays below the ideal actuator disk at the same shaft power",
        point.thrust_N <= point.ideal_N && still.thrust_N <= still.ideal_N,
        `Now ${point.thrust_N.toFixed(3)} N against ${point.ideal_N.toFixed(3)} N ideal. In still air ${still.thrust_N.toFixed(3)} N against ${still.ideal_N.toFixed(3)} N.`,
      ),
    ];
  },
  predict: {
    question:
      "Open the tunnel to its top speed of 8 m/s at the same propeller speed. What happens to thrust and efficiency?",
    choices: [
      { id: "both-rise", label: "Both rise" },
      { id: "thrust-falls", label: "Thrust falls, efficiency rises" },
      { id: "both-fall", label: "Both fall" },
    ],
    test: {
      label: "Set the airspeed to 8 m/s",
      apply: (p) => ({ ...p, air: 8 }),
    },
    unready: (p) =>
      p.air > 7.5
        ? "The tunnel is already close to its top speed. Lower the airspeed to try a prediction."
        : undefined,
    answer(before, after) {
      const read = (q: Params) => {
        const out = propellerStand.solve(q);
        return {
          thrust: reading(out, "Thrust"),
          eta: reading(out, "Propeller efficiency"),
          J: reading(out, "Advance ratio J"),
        };
      };
      const a = read(before),
        b = read(after);
      // Sweep the airspeed at this propeller speed to find the best J.
      let best = { ...a, air: before.air };
      for (let air = 0.5; air <= 8.001; air += 0.05) {
        const x = read({ ...before, air });
        if (x.eta > best.eta) best = { ...x, air };
      }
      const id =
        b.thrust > a.thrust
          ? "both-rise"
          : b.eta > a.eta
            ? "thrust-falls"
            : "both-fall";
      const pct = (v: number) => v.toFixed(1) + "%";
      const explain = [
        `Faster air raises the advance ratio J from ${a.J.toFixed(3)} to ${b.J.toFixed(3)}, so each blade meets the air at a smaller angle and thrust falls from ${a.thrust.toFixed(3)} to ${b.thrust.toFixed(3)} N.`,
        `Efficiency, thrust times airspeed over shaft power, goes from ${pct(a.eta)} to ${pct(b.eta)}.`,
        best.air > 7.95
          ? "Within the tunnel's range it keeps rising all the way to 8 m/s."
          : b.J < best.J
            ? `It peaks near J = ${best.J.toFixed(2)} (${pct(best.eta)}), beyond this change.`
            : b.eta > a.eta
              ? `It peaks near J = ${best.J.toFixed(2)} (${pct(best.eta)}) on the way and falls back, but still ends above where it started.`
              : `It peaks near J = ${best.J.toFixed(2)} (${pct(best.eta)}). Past that point thrust falls faster than airspeed grows, so efficiency falls too.`,
      ].join(" ");
      return { id, explain };
    },
  },
};
