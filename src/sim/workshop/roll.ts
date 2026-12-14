import { balance } from "../balance";
import { defaults, type Machine } from "../catalog";
import { rad, rpmRad } from "../common";
import { harmonic, forced } from "./oscillator";
import { arrow, circle, line, polygon, rect, rotate, text } from "./shapes";
import {
  check,
  near,
  type Params,
  type Output,
  type Plot,
  type Vec,
  type Shape,
} from "./types";

// Steady response about the crank axis. A prescribed-speed shaft puts
// the opposite of its brake torque on the block. Retain the mean and
// half-orders through 24× from the actual 720 degree torque trace.
export function rollResponse(torque: number[], rpm: number, p: Params) {
  if (torque.length !== 720 || !(rpm > 0))
    throw Error("Roll needs a full 720-degree torque cycle and positive rpm.");
  const half = p.width / 200,
    inertia = p.mass * (p.rollRadius / 100) ** 2;
  const omega = 2 * Math.PI * p.mount;
  const stiffness = p.mass * omega ** 2 * half ** 2;
  const damping = 2 * p.mass * p.zeta * omega * half ** 2;
  const natural = Math.sqrt(stiffness / inertia);
  const zeta = damping / (2 * inertia * natural);
  const n = torque.length;
  const mean = -torque.reduce((sum, t) => sum + t, 0) / n;
  const rest = mean / stiffness;
  const input = torque.map((t) => -t);
  const modes = Array.from({ length: 48 }, (_, i) => {
    const order = (i + 1) / 2,
      frequency = order * rpm * rpmRad;
    const h = harmonic(input, order);
    return {
      order,
      frequency,
      ...h,
      response: forced(h.amplitude, inertia, natural, zeta, frequency),
    };
  });
  const gravity = p.mass * 9.80665;
  const samples = input.map((raw, angle) => {
    let roll = rest,
      velocity = 0,
      acceleration = 0,
      load = mean;
    for (const { order, phase, amplitude, frequency, response } of modes) {
      const drive = angle * rad * order - phase;
      const displacement = response.amplitude * Math.cos(drive - response.lag);
      load += amplitude * Math.cos(drive);
      roll += displacement;
      velocity -=
        frequency * response.amplitude * Math.sin(drive - response.lag);
      acceleration -= frequency * frequency * displacement;
    }
    const through = stiffness * roll + damping * velocity;
    const difference = through / (2 * half);
    return {
      raw,
      angle,
      load,
      roll,
      velocity,
      acceleration,
      through,
      left: gravity / 2 - difference,
      right: gravity / 2 + difference,
    };
  });
  let work = 0,
    heat = 0,
    meanThrough = 0,
    peak = 0,
    peakThrough = 0,
    error = 0,
    unloaded = false;
  const dt = 120 / rpm / n;
  for (const s of samples) {
    work += s.load * s.velocity * dt;
    heat += damping * s.velocity ** 2 * dt;
    meanThrough += s.through / n;
    peak = Math.max(peak, Math.abs(s.roll - rest));
    peakThrough = Math.max(peakThrough, Math.abs(s.through - mean));
    error = Math.max(
      error,
      Math.abs(s.load - s.through - inertia * s.acceleration),
    );
    unloaded ||= Math.min(s.left, s.right) < 0;
  }
  return {
    samples,
    modes,
    mean,
    rest,
    peak,
    peakThrough,
    meanThrough,
    error,
    work,
    heat,
    unloaded,
    stiffness,
    damping,
    inertia,
    natural,
    zeta,
    half,
    gravity,
  };
}

export function rollStudy(m: Machine, p: Params) {
  const controls = {
    ...defaults(m),
    throttle: p.throttle,
    cut: [0, 1, 3, 9, 15][p.cutMode],
  };
  const trace = balance(m, controls, p.speed);
  const r = rollResponse(
    trace.rows.map((row) => row.torque_Nm),
    p.speed,
    p,
  );
  const output: Output = {
    readings: [
      { label: "Mean torque reaction", value: r.mean, unit: "N·m" },
      { label: "Static roll", value: r.rest / rad, unit: "°", digits: 3 },
      {
        label: "Peak roll about mean",
        value: r.peak / rad,
        unit: "°",
        digits: 4,
      },
      {
        label: "Peak mount travel",
        value: r.half * r.peak * 1000,
        unit: "mm",
        digits: 3,
      },
      {
        label: "Peak alternating mount torque",
        value: r.peakThrough,
        unit: "N·m",
        digits: 2,
      },
      {
        label: "Roll frequency",
        value: r.natural / (2 * Math.PI),
        unit: "Hz",
        digits: 2,
      },
      {
        label: "Half-order excitation",
        value: r.modes[0].amplitude,
        unit: "N·m",
        digits: 2,
      },
      { label: "Damper heat per cycle", value: r.heat, unit: "J", digits: 3 },
    ],
    warning: r.unloaded
      ? "One mount goes into tension. The linear model assumes that both mounts stay attached."
      : Math.abs(r.rest) + r.peak > 0.1
        ? "Large roll angles exceed the small-motion assumption."
        : undefined,
  };
  const series = (
    label: string,
    key: keyof (typeof r.samples)[number],
    scale = 1,
  ) => ({
    label,
    points: r.samples.map((s) => ({ x: s.angle, y: s[key] * scale })),
  });
  const axis = "Crank angle (°)";
  const plots: Plot[] = [
    {
      title: "Torque about the crank axis",
      axis,
      unit: "N·m",
      lines: [series("On block", "load"), series("Into body", "through")],
    },
    {
      title: "Roll over two turns",
      axis,
      unit: "°",
      lines: [series("Block", "roll", 1 / rad)],
    },
    {
      title: "Vertical support loads",
      axis,
      unit: "N",
      lines: [series("Left", "left"), series("Right", "right")],
    },
  ];
  const checks = [
    check(
      "Roll inertia and mount torque balance the applied torque",
      r.error < 1e-6,
      "The largest instantaneous mismatch over 720° is " +
        r.error.toExponential(2) +
        " N·m.",
    ),
    check(
      "The body receives the mean reaction",
      near(r.meanThrough, r.mean, 1e-9, 1e-8),
      r.meanThrough.toFixed(3) +
        " N·m through both mounts against " +
        r.mean.toFixed(3) +
        " N·m on the block.",
    ),
    check(
      "The two supports carry the block and generate the restoring couple",
      r.samples.every(
        (s) =>
          near(s.left + s.right, r.gravity) &&
          near((s.right - s.left) * r.half, s.through, 1e-8, 1e-7),
      ),
      "The vertical loads total " +
        r.gravity.toFixed(1) +
        " N while their difference produces the moment.",
    ),
    check(
      "Work per cycle leaves as damper heat",
      near(r.work, r.heat, 1e-7, 1e-8),
      r.work.toFixed(4) +
        " J of input and " +
        r.heat.toFixed(4) +
        " J of heat over two revolutions.",
    ),
  ];
  const draw = (phase: number): Shape[] => {
    const s = r.samples[Math.min(719, Math.floor(phase * 720))];
    const magnify = Math.min(250, 0.2 / Math.max(1e-8, r.peak));
    const tilt = -(s.roll - r.rest) * magnify;
    const half = 46;
    const body = (points: Vec[]) => rotate(points, tilt);
    const a = s.angle * rad;
    const pin: Vec = [6 * Math.sin(a), 6 * Math.cos(a)];
    const piston = pin[1] + Math.sqrt(20 ** 2 - pin[0] ** 2);
    const shapes: Shape[] = [
      text([-93, 48], "Shaft end", "metal", 5.1, "start"),
      text([93, 48], s.angle + "° of 720°", "muted", 5.1, "end"),
      line(
        [
          [-83, -36],
          [83, -36],
        ],
        { stroke: "metal", width: 2 },
      ),
      line(
        [
          [-71, 0],
          [71, 0],
        ],
        { stroke: "muted", dash: true },
      ),
      polygon(
        body([
          [-36, -12],
          [-36, 23],
          [-26, 33],
          [26, 33],
          [36, 23],
          [36, -12],
        ]),
        { fill: "dark", stroke: "metal", width: 1.2 },
      ),
      line(
        body([
          [-half, -10],
          [half, -10],
        ]),
        { stroke: "metal", width: 2 },
      ),
      polygon(
        body([
          [-9, 10],
          [-9, 30],
          [9, 30],
          [9, 10],
        ]),
        { fill: "cool", opacity: 0.28 },
      ),
      line(
        body([
          [-9, 10],
          [-9, 30],
          [9, 30],
          [9, 10],
        ]),
        { stroke: "metal", width: 1.1 },
      ),
      ...[-1, 1].flatMap((dir) => [
        circle(body([[dir * 23, 22]])[0], 2, { fill: "muted" }),
        ...[3, 8, 13].map((y) =>
          line(
            body([
              [dir * 18, y],
              [dir * 30, y],
            ]),
            { stroke: "muted", width: 1.2 },
          ),
        ),
      ]),
      circle([0, 0], 9, { fill: "dark", stroke: "accent", width: 1.5 }),
      line(body([[0, 0], pin]), { stroke: "accent", width: 3.3 }),
      line(body([pin, [0, piston]]), { stroke: "metal", width: 2 }),
      circle(body([pin])[0], 2, { fill: "accent" }),
      polygon(
        body([
          [-8, piston - 2.8],
          [-8, piston + 2.8],
          [8, piston + 2.8],
          [8, piston - 2.8],
        ]),
        { fill: "metal" },
      ),
      circle(body([[0, piston]])[0], 1.6, { fill: "dark" }),
      rect(-84, -38, 168, 2, { fill: "metal" }),
      text(
        [0, -48],
        (s.roll / rad).toFixed(3) +
          "° roll  ·  motion ×" +
          magnify.toFixed(magnify < 1 ? 2 : 0),
        "good",
        5,
      ),
    ];
    for (const sign of [-1, 1]) {
      const [tip] = body([[sign * half, -10]]);
      const force = sign < 0 ? s.left : s.right;
      const spring: Vec[] = Array.from({ length: 11 }, (_, i) => [
        tip[0] + (!i || i === 10 ? 0 : i % 2 ? -3 : 3),
        tip[1] + ((-36 - tip[1]) * i) / 10,
      ]);
      shapes.push(
        line(spring, { stroke: "cool", width: 1.4 }),
        arrow(
          [sign * 62, -23],
          [
            sign * 62,
            -23 +
              (22 * force) /
                (r.gravity / 2 +
                  r.peakThrough / (2 * r.half) +
                  Math.abs(r.mean) / (2 * r.half)),
          ],
          "force",
        ),
        text([sign * 69, 13], force.toFixed(0) + " N", "cool", 5),
      );
    }
    return shapes;
  };
  return { output, plots, checks, draw, r };
}
