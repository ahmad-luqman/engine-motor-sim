import { strict as assert } from "node:assert";
import test from "node:test";
import { swiftBins } from "../src/sim/workshop/data/swift-power";
import { windCalibration } from "../src/sim/workshop/benches/wind-calibration";
import { fitWind } from "../src/sim/workshop/windFit";

test("SWIFT bin 28 is excluded and interpolated using the actual neighbouring speeds", () => {
  const fit = fitWind(swiftBins);
  assert.equal(fit.trainingCount, 33);
  assert.equal(fit.test.length, 15);
  assert.equal(fit.standby_W, -10);
  const b = fit.test[8];
  assert.equal(b.bin, 28);
  assert.equal(b.wind, 14);
  assert.equal(b.power_W, 1430);
  assert.equal(b.uncertainty_W, 40);
  assert.equal(b.capped_W, 1000);
  // Bin 27 is 1390 W at 13.49 m/s. Bin 29 is 1410 W at 14.50 m/s.
  assert.ok(Math.abs(b.local_W - (1390 + (20 * 0.51) / 1.01)) < 1e-8);
  assert.ok(
    Math.abs(b.wind_W - 0.5 * 1.225 * Math.PI * 1.05 ** 2 * 14 ** 3) < 1e-8,
  );
});
test("changing all test powers cannot change the fitted capture, standby or any prediction", () => {
  const a = fitWind(swiftBins);
  const b = fitWind(
    swiftBins.map((r, i) =>
      a.all[i].held ? { ...r, power_W: r.power_W + 450 } : r,
    ),
  );
  assert.equal(a.capture, b.capture);
  assert.equal(a.standby_W, b.standby_W);
  for (const key of ["local_W", "capped_W"] as const)
    assert.deepEqual(
      a.all.map((r) => r[key]),
      b.all.map((r) => r[key]),
    );
  assert.notEqual(a.localRMSE, b.localRMSE);
});
test("the wind coefficient and excluded wind errors match an independent least squares calculation", () => {
  const f = fitWind(swiftBins);
  assert.ok(Math.abs(f.capture - 0.29185460904) < 1e-10);
  assert.ok(Math.abs(f.localRMSE - 20.5606) < 1e-5);
  assert.ok(Math.abs(f.cappedRMSE - 352.98899) < 1e-5);
  assert.equal(
    f.test.filter((b) => Math.abs(b.local_W - b.power_W) <= b.uncertainty_W)
      .length,
    14,
  );
  for (const model of [0, 1])
    for (let point = 1; point <= f.test.length; point++) {
      assert.ok(windCalibration.checks({ model, point }).every((c) => c.pass));
    }
});
