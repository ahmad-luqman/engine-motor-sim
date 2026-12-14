import test from "node:test";
import assert from "node:assert/strict";
import { motorEMF } from "../src/sim/workshop/data/prius-emf";
import { fitMotor } from "../src/sim/workshop/motorFit";
import { motorCalibration } from "../src/sim/workshop/benches/motor-calibration";

test("an eight-pole rotor gives four electrical periods per turn", () => {
  const f = fitMotor(motorEMF);
  assert.equal(f.trainingCount, 8);
  assert.deepEqual(
    f.test.map((r) => r.rpm),
    [1000, 2501, 3999, 5500],
  );
  assert.ok(Math.abs(f.pairsEstimate - 3.99564625) < 1e-8);
  assert.equal(f.pairs, 4);
  const at = f.test[3];
  assert.equal(at.Hz, 366.3);
  assert.equal(at.frequency, (5500 * 4) / 60);
  assert.equal(at.rms_V, 503.4);
  assert.equal(at.peak_V, 775);
  assert.ok(Math.abs(at.peak - 777.7669) < 1e-4);
  assert.ok(Math.abs(at.sine - 696.6061) < 1e-4);
});
test("all measured channels at the test speeds are excluded from fitting", () => {
  const a = fitMotor(motorEMF);
  const b = fitMotor(
    motorEMF.map((r, i) =>
      a.all[i].held
        ? { ...r, Hz: r.Hz + 160, rms_V: r.rms_V + 400, peak_V: r.peak_V + 20 }
        : r,
    ),
  );
  for (const key of ["rmsK", "peakK", "crest", "pairsEstimate"] as const)
    assert.equal(a[key], b[key]);
  for (const key of ["peakRMSE", "rmsRMSE", "frequencyRMSE"] as const)
    assert.notEqual(a[key], b[key]);
});
test("voltage fit matches independent least squares and predicts the peak better than a sine on this record", () => {
  const f = fitMotor(motorEMF);
  assert.ok(Math.abs(f.rmsK - 0.855226115) < 1e-9);
  assert.ok(Math.abs(f.peakK - 1.350386692) < 1e-9);
  assert.ok(Math.abs(f.crest - 1.57898206) < 1e-8);
  assert.ok(Math.abs(f.peakRMSE - 6.80076) < 1e-5);
  assert.ok(Math.abs(f.sineRMSE - 55.8746) < 1e-5);
  assert.ok(Math.abs(f.rmsRMSE - 6.11226) < 1e-5);
  for (const [i, r] of f.test.entries()) {
    assert.ok(Math.abs(r.peak - r.peak_V) < Math.abs(r.sine - r.peak_V));
    assert.equal(
      (motorCalibration.cyclePeriod!({ point: i + 1 }) * r.rpm) / 60,
      200,
    );
    for (const model of [0, 1])
      assert.ok(
        motorCalibration.checks({ model, point: i + 1 }).every((c) => c.pass),
      );
  }
});
