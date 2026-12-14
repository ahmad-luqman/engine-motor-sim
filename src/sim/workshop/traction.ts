import { clamp, rpmRad } from "../common";
import { vehicle } from "../roadPlan";
import {
  engineAt,
  engineInertia,
  firingShare,
  overallRatios,
  roadLoad_N,
  target_m_s,
  weight_N,
} from "./benches/standing-start";
import type { Params } from "./types";

const { mass_kg: m, radius_m: radius, efficiency: eta } = vehicle;
const J = engineInertia;
const shiftAt = 6000 * rpmRad;
const kOf = (gear: number) => overallRatios[gear - 1] / radius;
const maxTime = 45;
export const integrationStep = 0.004;

// All road resistance is lumped at the centre of mass. Quasi-static pitch
// balance gives Ndrive = Nstatic + q (F − R), q = ±height / wheelbase.
// Solve both inequalities −μN ≤ F ≤ μN before applying a contact force.
export function axleLimits(p: Params, resistance: number, mu: number) {
  const share = p.front / 100;
  const q = ((p.drive ? 1 : -1) * p.height) / p.wheelbase;
  const fixed = weight_N * (p.drive ? 1 - share : share);
  const base = mu * (fixed - q * resistance);
  return { low: -base / (1 + mu * q), high: base / (1 - mu * q) };
}

export type Motion = { v: number; u: number; w: number }; // road, tread (m/s), engine (rad/s)
type Contact = { mass: number; low: number; high: number; road: number };

// Piecewise-linear implicit impulse solve. First try no relative motion at
// either contact. If tyre friction is exhausted, solve clutch lock against
// the saturated force. Finally clip the clutch and re-evaluate tyre contact.
// Nothing resets a wheel or engine speed on a change of gear.
export function contactStep(
  y: Motion,
  h: number,
  gear: number,
  torque: number,
  clutchMax: number,
  c: Contact,
) {
  const { mass: mw, low, high, road } = c;
  const { u, v, w } = y,
    k = kOf(gear);
  const freeW = w + (h * torque) / J;
  const reduced = (m * mw) / (m + mw);
  const rollingForce = (wheelDrive: number) =>
    reduced * ((u - v) / h + wheelDrive / mw + road / m);
  const coastU = u - (h * clamp(rollingForce(0), low, high)) / mw;
  // A back-driven transmission loses power in the other direction.
  const ratio = k * (freeW >= k * coastU ? eta : 1 / eta);
  const common = (mw * u + m * v - h * road) / (mw + m);
  let clutch = (freeW - k * common) / (h * (1 / J + (k * ratio) / (m + mw)));
  const needed = rollingForce(ratio * clutch);
  if (needed > high || needed < low) {
    const force = clamp(needed, low, high);
    clutch =
      (freeW - k * (u - (h * force) / mw)) / (h * (1 / J + (k * ratio) / mw));
  }
  clutch = clamp(clutch, -clutchMax, clutchMax);
  const drive = ratio * clutch;
  const force = clamp(rollingForce(drive), low, high);
  const next = {
    w: w + (h * (torque - clutch)) / J,
    u: u + (h * (drive - force)) / mw,
    v: v + (h * (force - road)) / m,
  };
  const U = (u + next.u) / 2,
    V = (v + next.v) / 2,
    W = (w + next.w) / 2;
  return {
    next,
    force,
    clutch,
    crank: h * torque * W,
    road: h * road * V,
    distance: h * V,
    tread: h * U,
    transmission: h * (k * clutch - drive) * U,
    clutchHeat: h * clutch * (W - k * U),
    tyreHeat: h * force * (U - V),
  };
}

export type TractionSample = Motion & {
  t: number;
  distance: number;
  tread: number;
  force: number;
  front: number;
  rear: number;
  gear: number;
  open: boolean;
  input: number;
};
export function tractionRun(p: Params, step = integrationStep) {
  if (!(step > 0 && step <= 0.01))
    throw Error("Use a step between zero and 10 ms.");
  const mw = p.inertia / radius ** 2;
  const rolling = p.start > 0;
  const start = rolling ? 50 / 3.6 : 0;
  let gear = rolling ? 4 : 1;
  const initial: Motion = {
    u: start,
    v: start,
    w: rolling ? kOf(gear) * start : p.launch * rpmRad,
  };
  let y = initial,
    t = 0,
    openUntil = 0,
    launching = !rolling,
    matching = false;
  const energy = {
    crank: 0,
    road: 0,
    transmission: 0,
    clutchHeat: 0,
    tyreHeat: 0,
  };
  let distance = 0,
    tread = 0,
    fuel = 0,
    spin = 0,
    peakSlip = 0,
    peakTransfer = 0,
    peakForce = 0,
    maxExcess = 0;
  let minLoad = Infinity,
    minHeat = 0;
  const samples: TractionSample[] = [];
  const shifts: { at: number; from: number; to: number }[] = [];
  const change = (to: number) => {
    shifts.push({ at: t, from: gear, to });
    gear = to;
    openUntil = t + p.time;
    matching = true;
  };
  // The passing test starts at 50 km/h in fourth. Select the shortest
  // ratio with 1,000 rpm of headroom before the next upshift.
  if (p.start === 2) {
    const lower =
      overallRatios.findIndex(
        (_, i) => kOf(i + 1) * y.v <= shiftAt - 1000 * rpmRad,
      ) + 1;
    if (lower > 0 && lower < gear) change(lower);
  }
  const front0 = (weight_N * p.front) / 100;
  function record(force: number, front: number, open: boolean) {
    samples.push({
      ...y,
      t,
      distance,
      tread,
      front,
      rear: weight_N - front,
      gear,
      open,
      force,
      input: kOf(gear) * y.u,
    });
  }
  record(0, front0, t < openUntil);
  while (t < maxTime - 1e-9 && y.v < target_m_s - 1e-10) {
    // Use road speed for upshifts, so free-spinning wheels cannot trigger one.
    if (!matching && !launching && gear < 4 && kOf(gear) * y.v >= shiftAt)
      change(gear + 1);
    const open = t < openUntil - 1e-9;
    const k = kOf(gear);
    const road = roadLoad_N(y.v);
    const e = engineAt(y.w);
    const sliding = Math.abs(y.u - y.v) > 1e-7;
    const mu = p.grip * (sliding ? 0.8 : 1);
    const contact = { ...axleLimits(p, road, mu), mass: mw, road };
    const controlForce = 0.985 * contact.high;
    const accel = (controlForce - road) / m;
    const controlTorque = (controlForce + mw * accel) / (eta * k);
    const down = matching && y.w < k * y.u;
    let capacity = open ? 0 : launching || matching ? p.clutch : 450;
    // A simplified rev limiter gradually cuts fuel between 6,800 and 7,100 rpm.
    const share = clamp((7100 - y.w / rpmRad) / 300);
    let torque = e.motored + share * (e.fired - e.motored);
    if (p.control && !open && !down) {
      capacity = Math.min(capacity, controlTorque);
      torque = Math.min(torque, controlTorque + J * k * accel);
    }
    if (open || (matching && !down)) torque = e.motored;
    if (launching) {
      // Hold launch rpm with the fuel and clutch until speeds meet.
      capacity = Math.min(capacity, torque);
      torque = capacity;
    }
    const solve = (h: number) =>
      contactStep(y, h, gear, torque, capacity, contact);
    let dt = Math.min(step, maxTime - t, open ? openUntil - t : Infinity);
    let r = solve(dt);
    // Land on a meeting of tread and ground, or crank and input shaft.
    // Otherwise reversing friction within one impulse can create heat with
    // the wrong sign even while the overall work balance still closes.
    const land = (past: (state: Motion) => boolean) => {
      if (!past(r.next)) return;
      let lo = 0,
        hi = dt;
      for (let i = 0; i < 36; i++) {
        const mid = (lo + hi) / 2;
        if (past(solve(mid).next)) hi = mid;
        else lo = mid;
      }
      dt = hi;
      r = solve(dt);
    };
    if (sliding) {
      const sign = Math.sign(y.u - y.v);
      land((s) => sign * (s.u - s.v) <= 1e-9);
    }
    if (!open && Math.abs(y.w - k * y.u) > 1e-6) {
      const sign = Math.sign(y.w - k * y.u);
      land((s) => sign * (s.w - k * s.u) <= 1e-8);
    }
    land((s) => s.v >= target_m_s);
    const transfer = (m * (r.next.v - y.v) * p.height) / (dt * p.wheelbase);
    const front = front0 - transfer;
    const normal = p.drive ? weight_N - front : front;
    minLoad = Math.min(minLoad, front, weight_N - front);
    maxExcess = Math.max(maxExcess, Math.abs(r.force) - mu * normal);
    peakTransfer = Math.max(peakTransfer, transfer);
    peakForce = Math.max(peakForce, r.force);
    minHeat = Math.min(minHeat, r.tyreHeat, r.clutchHeat, r.transmission);
    energy.crank += r.crank;
    energy.road += r.road;
    energy.transmission += r.transmission;
    energy.clutchHeat += r.clutchHeat;
    energy.tyreHeat += r.tyreHeat;
    fuel += dt * firingShare(e, torque) * e.fuel;
    distance += r.distance;
    tread += r.tread;
    y = r.next;
    t += dt;
    if (!open && Math.abs(y.w - k * y.u) < 1e-6) {
      launching = false;
      matching = false;
    }
    if (y.u - y.v > 0.01) spin += dt;
    peakSlip = Math.max(peakSlip, y.u - y.v);
    record(r.force, front, open);
  }
  const kinetic = (s: Motion) =>
    (m * s.v ** 2 + mw * s.u ** 2 + J * s.w ** 2) / 2;
  const deltaK = kinetic(y) - kinetic(initial);
  const residual =
    energy.crank -
    deltaK -
    energy.road -
    energy.transmission -
    energy.tyreHeat -
    energy.clutchHeat;
  return {
    samples,
    shifts,
    time: t,
    reached: y.v >= target_m_s - 1e-8,
    energy,
    deltaK,
    residual,
    distance,
    fuel,
    spin,
    peakSlip,
    peakTransfer,
    peakForce,
    minLoad,
    minHeat,
    maxExcess,
  };
}
