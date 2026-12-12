import { region1, ideal2, residual2 } from "./if97";

// SI throughout. Pressures are absolute in Pa, T is in K, h in J/kg,
// s and cp in J/(kg K), and v in m³/kg. Quality is defined only on
// the saturation line (including its pure liquid/vapor endpoints).
export type Water = {
  P: number;
  T: number;
  v: number;
  h: number;
  s: number;
  quality?: number;
};
const R = 461.526;

// IAPWS-IF97 Region 4, equation 31 and Table 34.
export function boiling(P: number) {
  if (!(P >= 611.213 && P <= 22.064e6))
    throw new RangeError("Outside the water saturation curve");
  const b = (P / 1e6) ** 0.25;
  const e = b * b - 17.073846940092 * b + 14.91510861353;
  const f = 1167.0521452767 * b * b + 12020.82470247 * b - 4823.2657361591;
  const g = -724213.16703206 * b * b - 3232555.0322333 * b + 405113.40542057;
  const d = (2 * g) / (-f - Math.sqrt(f * f - 4 * e * g));
  const a = 650.17534844798;
  return (
    (a + d - Math.sqrt((a + d) ** 2 - 4 * (-0.23855557567849 + a * d))) / 2
  );
}

// Forward evaluator for a specified region. Callers select liquid (1)
// or vapor (2) explicitly, including either side of the phase boundary.
export function singlePhase(region: 1 | 2, P: number, T: number) {
  const liquid = region === 1;
  const pi = P / (liquid ? 16.53e6 : 1e6),
    tau = (liquid ? 1386 : 540) / T;
  const x = liquid ? 7.1 - pi : pi,
    y = tau - (liquid ? 1.222 : 0.5);
  let gamma = liquid ? 0 : Math.log(pi),
    gp = liquid ? 0 : 1 / pi,
    gt = 0,
    gtt = 0;
  for (const [i, j, n] of liquid ? region1 : residual2) {
    const a = n * x ** i;
    const term = a * y ** j;
    gamma += term;
    if (i) gp += ((liquid ? -1 : 1) * i * term) / x;
    if (j) gt += a * j * y ** (j - 1);
    if (j && j !== 1) gtt += a * j * (j - 1) * y ** (j - 2);
  }
  if (!liquid)
    for (const [, j, n] of ideal2) {
      const term = n * tau ** j;
      gamma += term;
      gt += (j * term) / tau;
      gtt += (j * (j - 1) * term) / (tau * tau);
    }
  return {
    P,
    T,
    v: (pi * gp * R * T) / P,
    h: R * T * tau * gt,
    s: R * (tau * gt - gamma),
    cp: -R * tau * tau * gtt,
  };
}

// This lab never crosses into the dense supercritical region.
export function saturation(P: number) {
  if (P > 16.529e6)
    throw new RangeError(
      "Steam lab covers Region 1 and Region 2 saturation endpoints",
    );
  const T = boiling(P);
  return { P, T, liquid: singlePhase(1, P, T), vapor: singlePhase(2, P, T) };
}
export type Saturation = ReturnType<typeof saturation>;
export function wet(a: Saturation, x: number): Water {
  if (!(x >= 0 && x <= 1)) throw new RangeError("Invalid vapor mass fraction");
  const mix = (k: "v" | "h" | "s") =>
    a.liquid[k] + x * (a.vapor[k] - a.liquid[k]);
  return { P: a.P, T: a.T, v: mix("v"), s: mix("s"), h: mix("h"), quality: x };
}

// Invert a monotonic isobar. Use the lever rule in the two-phase
// region and a safeguarded Newton iteration in either single phase.
export function atPressure(
  a: Saturation,
  key: "h" | "s",
  value: number,
): Water {
  const x = (value - a.liquid[key]) / (a.vapor[key] - a.liquid[key]);
  if (x >= 0 && x <= 1) return { ...wet(a, x), [key]: value };
  const liquid = x < 0;
  let lo = liquid ? 273.15 : a.T,
    hi = liquid ? a.T : 1073.15;
  let t = a.T;
  for (let i = 0; i < 44; i++) {
    const state = singlePhase(liquid ? 1 : 2, a.P, t);
    const err = state[key] - value;
    // Preserve the specified coordinate exactly, especially across a
    // zero-work throttle. Re-evaluating it after inversion can otherwise
    // introduce a small fictitious port energy difference.
    if (Math.abs(err) < 1e-11 * Math.max(1, Math.abs(value)))
      return { ...state, [key]: value };
    if (err < 0) lo = t;
    else hi = t;
    const trial = t - (err * (key === "s" ? t : 1)) / state.cp;
    t = trial > lo && trial < hi ? trial : (lo + hi) / 2;
  }
  throw new RangeError("State is outside the supported isobar");
}
