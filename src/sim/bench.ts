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
import { benchLoad, brake, type ShaftLoad } from "./load";
export { brake } from "./load";
import { motor } from "./electric";
import { combustion, stirling } from "./thermal";
import { steam, steamWheel } from "./steam";
import { pumpColumns } from "./newcomen";
import { cycleWheel } from "./traces";
import { wheelAngle } from "./flywheel";
import { flight } from "./flight";
import { inSpace, spaceAxis, spaceColumns } from "./space";
import {
  sweepAxis,
  operatingPoint,
  periodDegrees,
  experiments,
} from "./registry";
import { checkSpeed } from "./experiment";
import { checkCrown } from "./roadPlan";
export function evaluate(m: Machine, p: Params, x: number, temp = p.ambient) {
  if (steamEngine(m)) return steam(m, p, x);
  if (space(m)) return inSpace(m, p, x);
  if (aviation(m)) return flight(m, { ...p, mach: x });
  if (electric(m)) return motor(m, p, x, temp);
  return m.kind === "stirling" ? stirling(m, p, x) : combustion(m, p, x);
}
export function sweep(m: Machine, p: Params, temp = p.ambient) {
  return sweepAxis(m).map((x) => {
    const {
      torque,
      power,
      efficiency,
      fuel,
      thrust,
      rpm,
      space: state,
      steam: plant,
    } = evaluate(m, p, x, temp);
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
  heldRpm?: number;
  shaft?: ShaftLoad;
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
  crown?: number,
) {
  const start = crown ?? (r.stream ? r.stream.ambient - 273.15 : p.ambient);
  const mean = body(m, p, r, previous?.body.temp ?? start, dt, winding);
  if (!piston(m)) return { body: mean };
  const pistons = Array.from({ length: m.n }, (_, i) => {
    const prior = previous?.pistons?.[i];
    if (!r.cylinders && prior?.temp === previous?.body.temp) return mean;
    const local = {
      ...r,
      cycle: r.cylinders?.[i] ?? r.cycle,
      cylinders: undefined,
    };
    return body(m, p, local, prior?.temp ?? start, dt, winding);
  });
  return { body: mean, pistons };
}
export type Start = {
  rpm?: number;
  start?: number;
  angle?: number;
  winding?: number;
  crown?: number;
};
export const initial = (m: Machine, p: Params, point: Start = {}): Frame => {
  if (point.rpm !== undefined && point.start !== undefined)
    throw Error("Choose either a free start or imposed rpm.");
  if (point.rpm !== undefined) checkSpeed(m, point.rpm);
  if (point.start !== undefined) checkSpeed(m, point.start, true);
  if (point.crown !== undefined) {
    if (!experiments(m).road)
      throw Error("A four-stroke engine is required for a warm crown.");
    checkCrown(point.crown);
  }
  const rpm =
    point.rpm ??
    point.start ??
    (m.kind === "induction" ? (p.freq * 50) / p.pairs : m.limit * 0.26);
  const temp = point.winding ?? p.ambient ?? 25;
  const r = evaluate(m, p, operatingPoint(m, p, rpm), temp);
  const angle =
    point.angle ?? (m.kind === "newcomen" ? 246 : 438) % periodDegrees(m);
  return {
    r,
    ...solids(m, p, r, temp, 0, undefined, point.crown),
    fieldAngle:
      electric(m) && m.kind !== "dc" && m.kind !== "induction"
        ? mod(angle, 360)
        : 0,
    time: 0,
    flow: 0,
    angle,
    temp,
    heldRpm: point.rpm,
    ...shaftState(m, p, r, point.rpm),
  };
};
function shaftState(
  m: Machine,
  p: Params,
  r: Result,
  hold?: number,
  energy = 0,
) {
  if (!experiments(m).shaft) return { load: 0, shaft: undefined };
  // A dyno can also motor the shaft through a negative-output point.
  const shaft = benchLoad(
    m,
    p,
    r.rpm,
    energy,
    hold === undefined ? undefined : r.torque,
  );
  return { load: shaft.opposing_Nm, shaft };
}
export function advance(
  m: Machine,
  p: Params,
  frame: Frame,
  seconds: number,
  slow: number,
): Frame {
  let { r, time, angle, temp } = frame;
  let energy = frame.shaft?.transferred_J ?? 0;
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
      steps =
        !e && frame.heldRpm !== undefined
          ? 1
          : Math.max(1, Math.ceil(seconds * (e ? 2000 : 160))),
      dt = seconds / steps;
    let speed = r.rpm;
    const inertia = p.inertia + materialInertia(m, p);
    const capacity = e ? windingCapacity(m, p) : 1;
    for (let i = 0; i < steps; i++) {
      r = e
        ? motor(m, p, speed, temp, r.current, dt, r.field?.drive?.iq_A)
        : evaluate(m, p, speed);
      if (frame.heldRpm !== undefined) {
        energy += r.power * dt;
        angle += speed * 6 * dt * slow;
        if (e) temp += (dt * (r.heat - p.cool * (temp - p.ambient))) / capacity;
        continue;
      }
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
      const meanSpeed = (speed + next) / 2;
      energy += brake(m, p, meanSpeed) * meanSpeed * rpmRad * dt;
      angle += (speed + next) * 3 * dt * slow;
      speed = next;
      if (e) temp += (dt * (r.heat - p.cool * (temp - p.ambient))) / capacity;
    }
    r = e
      ? motor(m, p, speed, temp, r.current, 0, r.field?.drive?.iq_A)
      : evaluate(m, p, speed);
    // Preserve integrated average travel and resolve the nonuniform
    // part of the turn at the midpoint speed of the displayed frame.
    if ((r.steam?.stages.length || piston(m)) && seconds * slow > 0) {
      const travel = angle - frame.angle;
      const meanRpm = frame.heldRpm ?? travel / (6 * seconds * slow);
      const mid = frame.heldRpm === undefined ? evaluate(m, p, meanRpm) : r;
      const wheel = mid.steam
        ? steamWheel(m, p, meanRpm, mid.torque)
        : cycleWheel(m, p, mid);
      angle = wheelAngle(wheel, frame.angle, travel);
    }
    if (speed >= m.limit * 1.2) r.warning = "Bench speed limit";
    else if (speed === 0 && frame.heldRpm === undefined) r.warning = "Stopped";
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
    angle: mod(angle, periodDegrees(m)),
    heldRpm: frame.heldRpm,
    r,
    temp,
    ...shaftState(m, p, r, frame.heldRpm, energy),
  };
}

// Parameter edits at rest change the operating point and heat flux, while
// preserving stored energy in the thermal node and its elapsed time.
export function retune(m: Machine, p: Params, f: Frame): Frame {
  const r = evaluate(m, p, operatingPoint(m, p, f.heldRpm ?? f.r.rpm), f.temp);
  return {
    ...f,
    r,
    ...solids(m, p, r, f.temp, 0, f),
    ...shaftState(m, p, r, f.heldRpm, f.shaft?.transferred_J),
  };
}
export function holdSpeed(m: Machine, p: Params, frame: Frame, rpm?: number) {
  if (rpm !== undefined) checkSpeed(m, rpm);
  return retune(m, p, { ...frame, heldRpm: rpm });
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
