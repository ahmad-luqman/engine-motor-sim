import { rpmRad } from "../common";
import type { motorEMF } from "./data/prius-emf";
import { rmsError, throughOrigin } from "./regression";

type Reading = (typeof motorEMF)[number];
const omega = (r: Reading) => r.rpm * rpmRad;
const reserved = (i: number) => i % 3 === 1;

// At zero current the PM voltage law is E = K ω. Estimate an effective
// coefficient for the report's RMS channel. The terminal readings alone
// cannot establish the phase flux linkage or loaded performance.
export function fitMotor(rows: Reading[]) {
  const train = rows.filter((_, i) => !reserved(i));
  const pairsEstimate = throughOrigin(
    train,
    (r) => r.rpm / 60,
    (r) => r.Hz,
  );
  const pairs = Math.round(pairsEstimate);
  const rmsK = throughOrigin(train, omega, (r) => r.rms_V);
  const peakK = throughOrigin(train, omega, (r) => r.peak_V);
  const crest = peakK / rmsK;
  const all = rows.map((r, i) => ({
    ...r,
    held: reserved(i),
    frequency: (pairs * r.rpm) / 60,
    rms: rmsK * omega(r),
    peak: peakK * omega(r),
    sine: Math.SQRT2 * rmsK * omega(r),
  }));
  const test = all.filter((r) => r.held);
  return {
    pairsEstimate,
    pairs,
    rmsK,
    peakK,
    crest,
    all,
    test,
    trainingCount: train.length,
    rmsRMSE: rmsError(test, (r) => r.rms - r.rms_V),
    peakRMSE: rmsError(test, (r) => r.peak - r.peak_V),
    sineRMSE: rmsError(test, (r) => r.sine - r.peak_V),
    frequencyRMSE: rmsError(test, (r) => r.frequency - r.Hz),
  };
}
