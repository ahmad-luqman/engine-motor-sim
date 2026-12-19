import type { Sample } from "./common";
import { delayMs } from "./workshop/knock";

// An uncalibrated knock indicator for the spark-ignition cycle.
//
// The end gas, the charge the flame has not reached, is compressed
// adiabatically from the intake state. Its Livengood–Wu integral of
// 1 / τ uses the Douaud–Eyzat ignition delay from the iso-octane knock
// bench, which checks it against six published cycles. The integrator is
// new: it follows the simulator's own pressure trace. It runs from 60°
// before top dead centre until 98% of the charge has burned. An integral
// of 1 or more means the model's end gas would autoignite before the flame
// arrives.
//
// The end gas starts at the intake temperature without residual gas or
// wall heating, and how far that shifts absolute values is unquantified.
// The indicator shows which way spark advance, compression, boost, intake
// heat, speed and fuel move the margin; it does not set a knock limit.
const gamma = 1.3,
  exponent = (gamma - 1) / gamma;

// The bench's Douaud–Eyzat delay at ON = 100, scaled for octane number.
// Milliseconds, absolute atmospheres, kelvin.
export const ignitionDelay = (octane: number, atm: number, K: number) =>
  (octane / 100) ** 3.402 * delayMs(atm, K);

export type Knock = {
  integral: number;
  // Crank angle after top dead centre where the integral reaches one.
  onset?: number;
};

// Trapezoidal steps weighted by each sample's angle, with the onset
// interpolated between samples, as in the bench's integrateKnock.
export function endGas(
  cycle: Sample[],
  intake: { T: number; P: number },
  rpm: number,
  octane: number,
  quarter = 180,
): Knock {
  const msPerDegree = 1000 / (rpm * 6);
  let integral = 0,
    onset: number | undefined,
    last: { angle: number; rate: number } | undefined;
  for (const s of cycle) {
    // Before 60° ahead of top dead centre the gas is too cool to matter:
    // at most 0.18% of the integral across the presets. Skipping it keeps
    // maps and road runs fast.
    if (s.angle < 2 * quarter - 60 || s.angle > 3 * quarter) continue;
    if (s.burn >= 0.98) break;
    const T = intake.T * (s.pressure / intake.P) ** exponent;
    const rate = msPerDegree / ignitionDelay(octane, s.pressure / 101325, T);
    if (last) {
      const step = s.angle - last.angle,
        delta = ((last.rate + rate) / 2) * step;
      if (onset === undefined && integral + delta >= 1)
        onset = s.angle - step * (1 - (1 - integral) / delta) - 2 * quarter;
      integral += delta;
    }
    last = { angle: s.angle, rate };
  }
  return { integral, onset };
}
