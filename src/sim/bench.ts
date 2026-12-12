import {
  aviation,
  steamEngine,
  space,
  electric,
  combustionEngine,
  piston,
  displacement,
  type Params,
  type Machine,
} from "./catalog";
import { clamp, rpmRad, mod, type Result } from "./common";
import {
  body,
  type BodyState,
  windingCapacity,
  materialInertia,
} from "./materials";
import { motor } from "./electric";
import { combustion, stirling } from "./thermal";
import { steam, steamWheel } from "./steam";
import { pumpColumns } from "./newcomen";
import { wheelAngle } from "./flywheel";
import { flight } from "./flight";
import { inSpace, spaceAxis, spaceColumns } from "./space";
export function evaluate(m: Machine, p: Params, x: number, temp = p.ambient) {
  if (steamEngine(m)) return steam(m, p, x);
  if (space(m)) return inSpace(m, p, x);
  if (aviation(m)) return flight(m, { ...p, mach: x });
  if (electric(m)) return motor(m, p, x, temp);
  return m.kind === "stirling" ? stirling(m, p, x) : combustion(m, p, x);
}
export function sweep(m: Machine, p: Params) {
  const axis = space(m) ? spaceAxis(m, p) : undefined;
  const max = aviation(m)
    ? m.kind === "ramjet"
      ? 3.5
      : m.kind === "turbojet"
        ? 2
        : m.kind === "turbofan"
          ? 0.95
          : 0.65
    : m.limit;
  return Array.from({ length: 121 }, (_, i) => {
    const x = axis
      ? axis.min + ((axis.max - axis.min) * i) / 120
      : m.kind === "newcomen"
        ? 1 + ((max - 1) * i) / 120
        : (max * i) / 120;
    const {
      torque,
      power,
      efficiency,
      fuel,
      thrust,
      rpm,
      space: state,
      steam: plant,
    } = evaluate(m, p, x);
    return {
      x,
      torque,
      power: power / 1000,
      efficiency: efficiency * 100,
      fuel: fuel * 3600,
      thrust,
      rpm,
      ...(state ? spaceColumns(state) : undefined),
      ...(plant?.mine ? pumpColumns(plant) : undefined),
    };
  });
}
export type Point = ReturnType<typeof sweep>[number];
export type Frame = {
  r: Result;
  time: number;
  flow: number;
  angle: number;
  temp: number;
  load: number;
  body: BodyState;
  pistons?: BodyState[];
  fieldAngle: number;
};
// Mean readings stay comparable across machine families. A cut changes
// gas temperature locally. Keep each crown's stored heat after re-light.
function solids(
  m: Machine,
  p: Params,
  r: Result,
  winding: number,
  dt: number,
  previous?: Frame,
) {
  const ambient = r.stream ? r.stream.ambient - 273.15 : p.ambient;
  const mean = body(m, p, r, previous?.body.temp ?? ambient, dt, winding);
  if (!piston(m)) return { body: mean };
  const pistons = Array.from({ length: m.n }, (_, i) => {
    const prior = previous?.pistons?.[i];
    if (!r.cylinders && prior?.temp === previous?.body.temp) return mean;
    const local = {
      ...r,
      cycle: r.cylinders?.[i] ?? r.cycle,
      cylinders: undefined,
    };
    return body(m, p, local, prior?.temp ?? ambient, dt, winding);
  });
  return { body: mean, pistons };
}
export const initial = (m: Machine, p: Params): Frame => {
  const r = evaluate(
    m,
    p,
    m.kind === "newcomen"
      ? p.rate
      : space(m)
        ? spaceAxis(m, p).value
        : aviation(m)
          ? p.mach
          : m.kind === "induction"
            ? (p.freq * 50) / p.pairs
            : m.limit * 0.26,
  );
  return {
    r,
    ...solids(m, p, r, p.ambient, 0),
    fieldAngle:
      electric(m) && m.kind !== "dc" && m.kind !== "induction" ? 78 : 0,
    time: 0,
    flow: 0,
    angle: m.kind === "newcomen" ? 246 : 438,
    temp: p.ambient ?? 25,
    load:
      aviation(m) || space(m) || m.kind === "newcomen" ? 0 : brake(m, p, r.rpm),
  };
};
export function brake(m: Machine, p: Params, rpm: number) {
  if (m.kind === "newcomen") return 0;
  const nominal = steamEngine(m)
    ? { locomotive: 7200, beam: 6500, marine: 8600, steamTurbine: 2250 }[m.kind]
    : combustionEngine(m)
      ? displacement(m, p) * (m.kind === "rotary" ? 150 : 90)
      : m.kind === "stirling"
        ? 25
        : m.kind === "induction"
          ? 40
          : m.kind === "pmsm"
            ? 110
            : 7;
  return ((nominal * p.load) / 100) * (0.16 + 4.7 * (rpm / m.limit) ** 2);
}
export function advance(
  m: Machine,
  p: Params,
  frame: Frame,
  seconds: number,
  slow: number,
): Frame {
  let { r, time, angle, temp, load } = frame;
  if (m.kind === "newcomen") {
    r = steam(m, p, p.rate);
    angle += 6 * p.rate * seconds * slow;
  } else if (space(m)) {
    r = inSpace(m, p, spaceAxis(m, p).value);
  } else if (aviation(m)) {
    r = flight(m, p);
    angle += r.rpm * 6 * seconds * slow;
  } else {
    const e = electric(m),
      steps = Math.max(1, Math.ceil(seconds * (e ? 2000 : 160))),
      dt = seconds / steps;
    let speed = r.rpm;
    const inertia = p.inertia + materialInertia(m, p);
    const capacity = e ? windingCapacity(m, p) : 1;
    for (let i = 0; i < steps; i++) {
      r = e ? motor(m, p, speed, temp, r.current, dt) : evaluate(m, p, speed);
      const J = inertia * rpmRad;
      // The starter tapers out near idle. A fully disabled bank can coast to rest.
      function net(rpm: number, tau: number) {
        const starter =
          combustionEngine(m) && p.throttle > 0 && p.cut !== (1 << m.n) - 1
            ? displacement(m, p) * 25 * clamp((500 - rpm) / 150)
            : 0;
        return tau + starter - brake(m, p, rpm);
      }
      const accel = net(speed, r.torque);
      const limit = m.limit * 1.2;
      const estimate = clamp(speed + (dt * accel) / J, 0, limit);
      let next = estimate;
      // Near synchronous speed and with very small inertia the torque slope
      // can make an explicit Euler step jump straight through equilibrium.
      // Solve the backward Euler residual inside the proposed interval.
      if (m.kind === "induction" || (!e && Math.abs(estimate - speed) > 0.01)) {
        const tau = (x: number) => net(x, evaluate(m, p, x, temp).torque);
        if (tau(estimate) * accel < 0) {
          let a = speed,
            b = estimate;
          for (let j = 0; j < 26 && Math.abs(a - b) > 1e-6; j++) {
            const mid = (a + b) / 2;
            if ((dt * tau(mid) - J * (mid - speed)) * accel > 0) a = mid;
            else b = mid;
          }
          next = (a + b) / 2;
        }
      }
      angle += (speed + next) * 3 * dt * slow;
      speed = next;
      if (e) temp += (dt * (r.heat - p.cool * (temp - p.ambient))) / capacity;
    }
    r = e ? motor(m, p, speed, temp, r.current, 0) : evaluate(m, p, speed);
    // Preserve integrated average travel and resolve the nonuniform
    // part of the turn at the midpoint speed of the displayed frame.
    if (r.steam?.stages.length && seconds * slow > 0) {
      const travel = angle - frame.angle;
      const meanRpm = travel / (6 * seconds * slow);
      const wheel = steamWheel(m, p, meanRpm, steam(m, p, meanRpm).torque);
      angle = wheelAngle(wheel, frame.angle, travel);
    }
    load = brake(m, p, speed);
    if (speed >= m.limit * 1.2) r.warning = "Bench speed limit";
    else if (speed === 0) r.warning = "Stopped";
  }
  return {
    ...solids(m, p, r, temp, seconds, frame),
    fieldAngle:
      m.kind === "induction"
        ? mod(frame.fieldAngle + (seconds * slow * p.freq * 360) / p.pairs, 360)
        : m.kind === "dc"
          ? 0
          : mod(angle, 360),
    time: time + seconds,
    flow: frame.flow + seconds * slow,
    angle: mod(angle, steamEngine(m) ? 360 : m.kind === "rotary" ? 1080 : 720),
    r,
    temp,
    load,
  };
}

// Parameter edits at rest change the operating point and heat flux, while
// preserving stored energy in the thermal node and its elapsed time.
export function retune(m: Machine, p: Params, f: Frame): Frame {
  const r = evaluate(
    m,
    p,
    m.kind === "newcomen"
      ? p.rate
      : space(m)
        ? spaceAxis(m, p).value
        : aviation(m)
          ? p.mach
          : f.r.rpm,
    f.temp,
  );
  return {
    ...f,
    r,
    ...solids(m, p, r, f.temp, 0, f),
    load:
      aviation(m) || space(m) || m.kind === "newcomen" ? 0 : brake(m, p, r.rpm),
  };
}
export function scrub(m: Machine, frame: Frame, angle: number): Frame {
  // A manual shaft adjustment leaves the AC supply phase unchanged.
  return {
    ...frame,
    angle,
    fieldAngle:
      m.kind === "bldc" || m.kind === "pmsm"
        ? mod(angle, 360)
        : frame.fieldAngle,
  };
}
