import { strict as assert } from "node:assert";
import test from "node:test";
import {
  pumpRecords,
  waterHead_Pa,
} from "../src/sim/workshop/data/pump-curves";
import { fitPump, waterPower, withheld } from "../src/sim/workshop/pumpFit";
import { pumpCalibration } from "../src/sim/workshop/benches/pump-calibration";
import { benchReport } from "../src/sim/workshop/report";

function close(a: number, b: number, tol = 1e-7) {
  assert.ok(Math.abs(a - b) < tol, a + " vs " + b);
}
test("published pump records use water head and input power exactly once", () => {
  const [lab, wilo] = pumpRecords;
  const a = lab.rows[5],
    b = wilo.rows[5];
  close(a.flow_Ls * 3.6, 3.1);
  assert.equal(a.head_m, 27.55);
  assert.equal(a.input_W, 696);
  close(waterPower(a), 232.649150903);
  close(b.flow_Ls, 18.1605975724);
  close(b.head_m * waterHead_Pa, 142807.085577);
  close(b.input_W, 3435.07911022);
  close(waterPower(b), 2593.462011651);
  assert.equal(
    benchReport(pumpCalibration, { model: 1, point: 2, record: 1 }).source,
    wilo.source.url,
  );
});

test("the pump fits reproduce independent least-squares solutions", () => {
  // NumPy lstsq on unscaled Vandermonde columns, test rows removed.
  const rmse = [
    [
      [0.91111312, 8.01731984],
      [0.09911021, 6.16491498],
      [0.09459329, 4.75770985],
    ],
    [
      [0.88843965, 157.23569052],
      [0.09307604, 37.54150849],
      [0.05912963, 28.02793786],
    ],
  ];
  pumpRecords.forEach(({ rows }, record) => {
    for (let model = 0; model < 3; model++) {
      const curve = fitPump(rows, model + 1);
      close(curve.headRMSE, rmse[record][model][0]);
      close(curve.inputRMSE, rmse[record][model][1]);
      assert.equal(curve.trainingCount, rows.length - 3);
      for (let point = 1; point <= 3; point++) {
        const p = { record, model, point };
        assert.ok(pumpCalibration.checks(p).every((c) => c.pass));
        assert.equal(
          pumpCalibration.plots(p)[2].marker?.x,
          rows[withheld[point - 1]].flow_Ls,
        );
      }
    }
  });
});
test("modifying every held-out head and input cannot change the predictions", () => {
  for (const { rows } of pumpRecords) {
    const altered = structuredClone(rows);
    for (const i of withheld) {
      altered[i].head_m *= 2;
      altered[i].input_W *= 3;
    }
    for (let degree = 1; degree <= 3; degree++) {
      const before = fitPump(rows, degree),
        after = fitPump(altered, degree);
      assert.deepEqual(
        before.all.map((a) => a.fit),
        after.all.map((a) => a.fit),
      );
      assert.ok(
        after.headRMSE > before.headRMSE && after.inputRMSE > before.inputRMSE,
      );
    }
  }
  const rows = pumpRecords[0].rows;
  assert.throws(() => fitPump(rows, 0), /linear/);
  assert.throws(() => fitPump([...rows].reverse(), 1), /increasing/);
});
