import {
  advance,
  evaluate,
  holdSpeed,
  initial,
  sweep,
  type Point,
  type Frame,
} from "./bench";
import { type Machine, type Params, offset } from "./catalog";
import { mod, rad } from "./common";
import { checkSpeed, solverRevision, type Experiment } from "./experiment";
import { experiments } from "./registry";
import { machineById, type Configuration } from "./setup";
import { enabled, portTemperature } from "./thermal";
import { cycleTrace } from "./traces";

// The active run owns the crank cursor, including its flywheel ripple.
// Integrate the other engine's heat and shaft work in physical time without
// applying a second, different angle correction to the shared shaft.
export function companionFrame(
  m: Machine,
  p: Params,
  active: Frame,
  previous?: Frame,
): Frame {
  if (active.heldRpm === undefined)
    throw Error("A comparison needs an imposed speed.");
  let frame =
    previous && previous.time <= active.time
      ? previous
      : initial(m, p, { rpm: active.heldRpm, angle: active.angle });
  if (frame.heldRpm !== active.heldRpm)
    frame = holdSpeed(m, p, frame, active.heldRpm);
  if (active.time > frame.time)
    frame = advance(m, p, frame, active.time - frame.time, 0);
  if (frame.angle === active.angle && frame.flow === active.flow) return frame;
  return { ...frame, angle: active.angle, flow: active.flow };
}

// These are the source coefficients sent to the Web Audio oscillator,
// before normalization, the low-pass filter, gain and added noise.
export function pulseCoefficients(m: Machine, p: Params) {
  const re = new Float32Array(129),
    im = new Float32Array(129);
  m.order.forEach((id, j) => {
    if (!enabled(p, id - 1)) return;
    for (let k = 1; k < re.length; k++) {
      const phase = 2 * Math.PI * k * (j / m.n + 0.75);
      const decay = Math.exp(-k / (4 * m.n));
      re[k] += decay * Math.cos(phase);
      im[k] += decay * Math.sin(phase);
    }
  });
  return { re, im };
}

// A four-stroke sequence is two revolutions. Each bin advances half an
// order. Use a single 720° cycle with no repeated endpoint or History data.
export function torquePeak(
  rows: { x: number; torque: number }[],
  order: number,
) {
  let real = 0,
    imaginary = 0;
  for (const { x, torque } of rows) {
    const theta = order * x * rad;
    real += torque * Math.cos(theta);
    imaginary -= torque * Math.sin(theta);
  }
  return (2 * Math.hypot(real, imaginary)) / rows.length;
}

export function firingRun(config: Configuration, rpm: number) {
  const { id, p } = config,
    m = machineById(id);
  if (!experiments(m).firing)
    throw Error("A four-stroke bench engine is required.");
  const r = evaluate(m, p, checkSpeed(m, rpm));
  const rows = cycleTrace(m, p, r);
  const { re, im } = pulseCoefficients(m, p);
  const orders = Array.from({ length: 12 }, (_, i) => {
    const k = i + 1,
      order = k / 2;
    return {
      order,
      frequency_Hz: (order * rpm) / 60,
      torquePeak_Nm: torquePeak(rows, order),
      pulse_relative: r.fuel ? Math.hypot(re[k], im[k]) / m.n : 0,
    };
  });
  const events = m.order
    .filter((n) => enabled(p, n - 1) && r.fuel > 0)
    .map((n) => ({ cylinder: n, angle: mod(360 + offset(m, n - 1), 720) }))
    .sort((a, b) => a.angle - b.angle);
  const gaps = events.map(
    ({ angle }, i) => (events[i + 1]?.angle ?? events[0].angle + 720) - angle,
  );
  const ports_C = Array.from(
    { length: m.n },
    (_, i) => portTemperature(r, i) - 273.15,
  );
  return {
    rows,
    summary: {
      id,
      rpm,
      mean_Nm: r.torque,
      power_kW: r.power / 1000,
      orders,
      events,
      gaps_deg: gaps,
      ports_C,
    },
  };
}
export type FiringRun = ReturnType<typeof firingRun>;

export function compareSweeps(a: Point[], b: Point[]) {
  const matched = a.filter(
    (v, i) =>
      v.x === b[i]?.x &&
      Math.abs(v.torque - b[i].torque) < 1e-9 &&
      Math.abs(v.power - b[i].power) < 1e-9,
  ).length;
  return { matched, total: a.length };
}

export function firingComparison(
  a: Configuration,
  b: Configuration,
  rpm: number,
) {
  const runs = [firingRun(a, rpm), firingRun(b, rpm)];
  const curves = [a, b].map(({ id, p }) => sweep(machineById(id), p));
  const matches = compareSweeps(curves[0], curves[1]);
  return { runs, curves, matches };
}
export type Comparison = ReturnType<typeof firingComparison>;

export function firingTable({ runs: [a, b] }: Comparison) {
  return a.rows.map(({ x, torque, rpm, power }, i) => ({
    angle_deg: x,
    A_torque_Nm: torque,
    B_torque_Nm: b.rows[i].torque,
    A_rpm: rpm,
    B_rpm: b.rows[i].rpm,
    A_power_kW: power,
    B_power_kW: b.rows[i].power,
  }));
}

export function firingReport(e: Experiment, comparison: Comparison) {
  return {
    solver: solverRevision,
    experiment: e,
    matchedSweepPoints: comparison.matches,
    results: comparison.runs.map(({ summary, rows }) => ({
      ...summary,
      cursor: rows[e.angle],
    })),
  };
}
