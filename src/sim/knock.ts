import type { Sample } from "./common";

// An uncalibrated knock indicator for the spark-ignition cycle.
//
// The end gas, the charge the flame has not reached, is compressed
// adiabatically from the intake state. Its Livengood–Wu integral of
// 1 / τ uses the Douaud–Eyzat ignition delay, the correlation the
// iso-octane knock bench checks against six published cycles. It runs from
// the start of compression until 98% of the charge has burned. An integral
// of 1 or more means the model's end gas would autoignite before the flame
// arrives.
//
// The end gas starts at the intake temperature without residual gas or
// wall heating, so absolute values read low. The indicator shows which
// way spark advance, compression, boost, intake heat, speed and fuel move
// the margin; it does not set a knock limit.
const gamma = 1.3,
  exponent = (gamma - 1) / gamma;

// Douaud–Eyzat ignition delay in milliseconds, absolute atmospheres, kelvin.
export const ignitionDelay = (octane: number, atm: number, K: number) =>
  17.68 * (octane / 100) ** 3.402 * atm ** -1.7 * Math.exp(3800 / K);

export type Knock = {
  integral: number;
  // Crank angle after top dead centre where the integral reaches one.
  onset?: number;
};

export function endGas(
  cycle: Sample[],
  intake: { T: number; P: number },
  rpm: number,
  octane: number,
  quarter = 180,
): Knock {
  const msPerDegree = 1000 / (rpm * 6);
  let integral = 0,
    onset: number | undefined;
  for (const s of cycle) {
    if (s.angle <= quarter || s.angle > 3 * quarter) continue;
    if (s.burn >= 0.98) break;
    const T = intake.T * (s.pressure / intake.P) ** exponent;
    integral += msPerDegree / ignitionDelay(octane, s.pressure / 101325, T);
    if (integral >= 1 && onset === undefined) onset = s.angle - 2 * quarter;
  }
  return { integral, onset };
}
