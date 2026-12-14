import { rpmRad } from "../../common";
import {
  check,
  control,
  near,
  type Params,
  type Plot,
  type Section,
} from "../types";

export const knot = 1852 / 3600;
export const gravity = 9.80665;
export const waterControl = () =>
  control("density", "Water density", 1025, 1000, 1030, "kg/m³");
export const shipControls = (): Section[] => [
  {
    title: "Propeller",
    items: [
      control("rpm", "Requested shaft speed", 90, 0, 120, "rpm"),
      control("pitch", "Blade pitch", 90, 0, 120, "%", 5),
    ],
  },
  {
    title: "Hull and water",
    items: [
      waterControl(),
      control("fouling", "Extra skin friction", 10, 0, 80, "%", 5),
    ],
  },
];

// The two ships share the same assumed 110 m displacement hull and screw.
// ITTC open-water definitions. The coefficient curves here are illustrative.
export const hull = {
  length_m: 110,
  area_m2: 2350,
  diameter_m: 5.2,
  wake: 0.18,
  deduction: 0.16,
  shaftEfficiency: 0.975,
};

export function resistance(p: Params, speed: number) {
  const froude = speed / Math.sqrt(gravity * hull.length_m);
  const cd = 0.0035 * (1 + p.fouling / 100) + 0.48 * froude ** 4;
  return 0.5 * p.density * hull.area_m2 * cd * speed ** 2;
}

export function screw(p: Params, rpm: number, speed: number) {
  const n = rpm / 60,
    D = hull.diameter_m;
  const advance = speed * (1 - hull.wake);
  const J = n > 0 ? advance / (n * D) : 0;
  const pitch = p.pitch / 100;
  // Zero pitch produces no thrust, but a spinning disk still costs power.
  const slip = Math.max(0, pitch - J / 1.18);
  const kt = 0.36 * slip;
  const kq = 0.006 + 0.019 * pitch ** 2 + 0.031 * pitch * slip;
  const thrust_N = p.density * n ** 2 * D ** 4 * kt;
  const torque_Nm = p.density * n ** 2 * D ** 5 * kq;
  const propeller_W = rpmRad * rpm * torque_Nm;
  return {
    J,
    kt,
    kq,
    thrust_N,
    torque_Nm,
    propeller_W,
    push_N: thrust_N * (1 - hull.deduction),
    openWater: propeller_W > 0 ? (thrust_N * advance) / propeller_W : 0,
  };
}

// Return the last feasible point, including zero at rest.
function boundary(high: number, fits: (v: number) => boolean) {
  let low = 0;
  for (let step = 0; step < 44; step++) {
    const mid = (low + high) / 2;
    if (fits(mid)) low = mid;
    else high = mid;
  }
  return low;
}

export function atShaft(p: Params, rpm: number) {
  const noThrust =
    (((1.18 * p.pitch) / 100) * (rpm / 60) * hull.diameter_m) / (1 - hull.wake);
  const speed =
    noThrust > 0
      ? boundary(noThrust, (v) => screw(p, rpm, v).push_N >= resistance(p, v))
      : 0;
  const prop = screw(p, rpm, speed);
  const drag_N = resistance(p, speed);
  return {
    ...prop,
    rpm,
    speed,
    knots: speed / knot,
    drag_N,
    tow_W: drag_N * speed,
    shaft_W: prop.propeller_W / hull.shaftEfficiency,
  };
}

// Direct drive and electric drive both regulate shaft rpm until the
// available mechanical power intersects the propeller load curve.
export function governed(p: Params, supply_W: (rpm: number) => number) {
  const request = atShaft(p, p.rpm);
  const limited = request.shaft_W > supply_W(p.rpm);
  const rpm = limited
    ? boundary(p.rpm, (v) => atShaft(p, v).shaft_W <= supply_W(v))
    : p.rpm;
  const run = limited ? atShaft(p, rpm) : request;
  return {
    ...run,
    limited,
    requested_W: request.shaft_W,
    available_W: supply_W(rpm),
  };
}
export type Passage = ReturnType<typeof governed>;

export const hullCheck = (run: Passage) =>
  check(
    "Propeller thrust after deduction balances hull resistance",
    near(run.push_N, run.drag_N, 1e-8, 1e-5),
    `${(run.push_N / 1000).toFixed(2)} kN delivered against ${(run.drag_N / 1000).toFixed(2)} kN of drag at ${run.knots.toFixed(2)} kn.`,
  );
export const shaftCheck = (run: Passage) =>
  check(
    "Shaft torque accounts for the power in the screw",
    near(
      (run.torque_Nm * 2 * Math.PI * run.rpm) / 60,
      run.shaft_W * hull.shaftEfficiency,
    ) &&
      run.tow_W <= run.propeller_W + 1e-6 &&
      run.openWater <= 1 &&
      run.shaft_W <= run.available_W + 1e-6 &&
      (!run.limited || near(run.shaft_W, run.available_W, 1e-7, 1e-5)),
    `${(run.shaft_W / 1e6).toFixed(3)} MW at the shaft, ${(run.propeller_W / 1e6).toFixed(3)} MW after transmission and ${(run.tow_W / 1e6).toFixed(3)} MW overcoming drag.`,
  );

export function loadPlot(
  p: Params,
  run: Passage,
  available: (rpm: number) => number,
): Plot {
  const points = Array.from({ length: 61 }, (_, i) => i * 2);
  return {
    title: "Propeller load and drive limit",
    axis: "Shaft speed (rpm)",
    unit: "MW",
    lines: [
      {
        label: "Required",
        points: points.map((x) => ({ x, y: atShaft(p, x).shaft_W / 1e6 })),
      },
      {
        label: "Available",
        points: points.map((x) => ({ x, y: available(x) / 1e6 })),
      },
    ],
    marker: { x: run.rpm, label: "Actual" },
  };
}

export function pitchPlot(p: Params, supply_W: (rpm: number) => number): Plot {
  const rows = Array.from({ length: 61 }, (_, i) => {
    const x = i * 2;
    return { x, y: governed({ ...p, pitch: x }, supply_W).knots };
  });
  return {
    title: "Speed at different blade pitches",
    axis: "Blade pitch (%)",
    unit: "kn",
    lines: [{ label: "Through water", points: rows }],
    marker: { x: p.pitch, label: "Pitch" },
  };
}
