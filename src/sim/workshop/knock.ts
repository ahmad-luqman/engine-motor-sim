import {
  observedOnsets,
  pressureAngles,
  pressureTraces,
} from "./data/knock-traces";

export const start = pressureAngles[0],
  cutoff = pressureAngles.at(-1)!,
  end = 8;
export const reference = { rpm: 1500, initial: 640 };
const gamma = 1.3;
const exponent = (gamma - 1) / gamma;

// Douaud–Eyzat at ON = 100 (iso-octane), absolute atmospheres and kelvin.
export const delayMs = (atm: number, K: number) =>
  17.68 * atm ** -1.7 * Math.exp(3800 / K);

export function pressureAt(trace: number[], angle: number) {
  if (!Number.isFinite(angle) || angle < start || angle > end)
    throw Error("Outside pressure window.");
  if (angle >= cutoff) {
    // Project the same four-degree secant for every cycle. No pressure
    // spikes or measured end angles from the event being predicted.
    const slope = (trace.at(-1)! - trace.at(-4)!) / 4;
    return trace.at(-1)! + slope * (angle - cutoff);
  }
  let i = 1;
  while (angle > pressureAngles[i]) i++;
  const a = pressureAngles[i - 1],
    b = pressureAngles[i];
  return trace[i - 1] + ((trace[i] - trace[i - 1]) * (angle - a)) / (b - a);
}

// Replay a short pressure record at the given crank speed. The unburned
// core has its own adiabatic state and never uses the cylinder mean T.
// The induction integral continues as a diagnostic beyond its first
// crossing. It cannot predict post-ignition pressure, heat or sound.
export function integrateKnock(
  trace: number[],
  rpm: number,
  initial: number,
  perDegree = 10,
) {
  if (
    !Number.isInteger(perDegree) ||
    perDegree < 1 ||
    !Number.isFinite(rpm) ||
    rpm <= 0 ||
    !Number.isFinite(initial) ||
    initial <= 0 ||
    trace.length !== pressureAngles.length ||
    !trace.every((p) => Number.isFinite(p) && p > 0) ||
    pressureAt(trace, end) <= 0
  )
    throw Error("Invalid pressure record or replay settings.");
  const msPerDegree = 1000 / (rpm * 6);
  const samples = [];
  let dose = 0,
    rate = 0,
    onset: number | undefined;
  for (let i = 0; i <= (end - start) * perDegree; i++) {
    const angle = start + i / perDegree;
    const atm = pressureAt(trace, angle);
    const K = initial * (atm / trace[0]) ** exponent;
    const delay = delayMs(atm, K);
    const nextRate = msPerDegree / delay;
    if (i > 0) {
      const delta = (rate + nextRate) / (2 * perDegree);
      if (onset === undefined && dose + delta >= 1) {
        onset = angle - (1 - (1 - dose) / delta) / perDegree;
      }
      dose += delta;
    }
    rate = nextRate;
    samples.push({ angle, atm, K, delay, dose });
  }
  return { samples, onset, msPerDegree };
}

export const validation = pressureTraces.map((trace, i) => {
  const result = integrateKnock(trace, reference.rpm, reference.initial);
  if (result.onset === undefined) throw Error("Missing reference onset.");
  const observed = observedOnsets[i];
  return {
    cycle: i + 1,
    observed,
    estimated: result.onset,
    error: result.onset - observed,
  };
});
export const timingMAE =
  validation.reduce((total, row) => total + Math.abs(row.error), 0) /
  validation.length;
