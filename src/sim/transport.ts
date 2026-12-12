import { displacement, offset, type Machine, type Params } from "./catalog";
import { clamp, mod, rad, rpmRad, type Result } from "./common";
import { enabled, position } from "./thermal";

// ds/dθ in stroke lengths per radian, including finite rod length.
function liftRate(angle: number, p: Params) {
  const a = angle * rad,
    k = (0.5 * p.stroke) / p.rod;
  return (
    0.5 *
    Math.sin(a) *
    (1 + (k * Math.cos(a)) / Math.sqrt(1 - (k * Math.sin(a)) ** 2))
  );
}

// Distribute each measured cycle mass over its ideal open stroke in
// proportion to swept volume. Progress is dimensionless, flow is kg/s.
// A rotor has three faces and repeats its port events every 360 shaft degrees.
export function port(
  m: Machine,
  p: Params,
  r: Result,
  angle: number,
  index: number,
  intake: boolean,
) {
  const rotary = m.kind === "rotary";
  const phase = rotary
    ? mod(angle + index * 180 - (intake ? 0 : 810), 360)
    : mod(angle - offset(m, index) - (intake ? 0 : 540), 720);
  const span = rotary ? 270 : 180;
  if (phase >= span) return { progress: 1, relative: 0, flow: 0 };
  const theta = intake ? phase : span - phase;
  const swept = rotary
    ? (1 - Math.cos((theta * rad * 2) / 3)) / 2
    : position(theta, p.stroke, p.rod) / p.stroke;
  const rate = rotary
    ? Math.sin((theta * rad * 2) / 3) / 3
    : liftRate(theta, p);
  // The air is evenly distributed. All metered fuel goes to active cylinders.
  let mean = r.stream!.air / m.n;
  if (!intake && r.fuel && (rotary || enabled(p, index))) {
    const active = !p.cut
      ? m.n
      : m.order.filter((i) => enabled(p, i - 1)).length;
    if (active) mean += r.fuel / active;
  }
  return {
    progress: clamp(intake ? swept : 1 - swept),
    relative: mean ? clamp(rate * (rotary ? 3 : 1.85)) : 0,
    flow: mean * (rotary ? 2 : 4) * Math.PI * rate,
  };
}

// Differentiate the Schmidt mass fractions analytically. Signed flow is
// positive from the hot end toward the cold end. The regenerator holds
// gas, so inflow at one end need not equal outflow at the other.
export function helium(m: Machine, p: Params, r: Result, angle: number) {
  const swept = displacement(m, p) / 2000;
  const v = (a: number) =>
    swept * (0.08 + position(a, p.stroke, p.rod) / p.stroke);
  const hot = v(angle) / p.hot,
    cold = v(angle - 90) / p.cold;
  const regen = (p.dead * 1e-6 * Math.log(p.hot / p.cold)) / (p.hot - p.cold);
  const total = hot + cold + regen;
  const base = r.cycle[0];
  const nR = (base.pressure * base.volume) / base.temp;
  const mass = (nR * 0.004) / 8.314;
  const dHot = (swept * liftRate(angle, p)) / p.hot,
    dCold = (swept * liftRate(angle - 90, p)) / p.cold;
  const relativeRate = (dHot + dCold) / total;
  const w = r.rpm * rpmRad;
  const hotOut = (-mass * w * (dHot - hot * relativeRate)) / total;
  const coldIn = (mass * w * (dCold - cold * relativeRate)) / total;
  return {
    pressure: nR / total,
    hot: (mass * hot) / total,
    cold: (mass * cold) / total,
    regen: (mass * regen) / total,
    hotOut,
    coldIn,
    transfer: (hotOut + coldIn) / 2,
    progress: (cold + 0.5 * regen) / total,
    relative: w ? clamp(Math.abs(hotOut + coldIn) / (mass * w)) : 0,
  };
}
