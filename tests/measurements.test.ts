import { strict as assert } from "node:assert";
import test from "node:test";
import { defaults, getMachine } from "../src/sim/catalog";
import {
  compareMeasurements,
  measurementColumns,
} from "../src/sim/measurements";
import { mapPoint } from "../src/sim/maps";

const m = getMachine("i4"),
  p = defaults(m);
const header = "machine,rpm,throttle_pct,bsfc_g_kWh,conditions,source,split";
const row = (x: number, y: number, value: number, split: string) =>
  `i4,${x},${y},${value},"25 °C, 101 kPa","Synthetic ""bench"", A",${split}`;
const input = (...rows: string[]) => [header, ...rows].join("\r\n") + "\r\n";
const run = (csv: string) => compareMeasurements(m, p, "bsfc_g_kWh", csv);

test("the scale uses only fit speeds and raw predictions are evaluated off-grid", () => {
  const predicted = (x: number, y: number) =>
    mapPoint(m, p, x, y).values.bsfc_g_kWh!;
  const a = predicted(2241.25, 54.5),
    b = predicted(3301, 90),
    c = predicted(4257.2, 80);
  const data = (test: number) =>
    input(
      row(2241.25, 54.5, 2 * a, "fit"),
      row(3301, 90, 2 * b, "fit"),
      row(4257.2, 80, test, "test"),
      row(0, 90, 100, "test"),
    );
  const result = run("\uFEFF" + data(2 * c + 4));
  assert.equal(result.gain, 2);
  assert.equal(result.fit, 2);
  assert.equal(result.test, 1);
  assert.equal(result.skipped, 1);
  assert.equal(result.rows[0].conditions, "25 °C, 101 kPa");
  assert.equal(result.rows[0].source, 'Synthetic "bench", A');
  assert.equal(result.rows[2].prediction, c);
  assert.equal(result.rows[2].residual, -4);
  assert.equal(result.rows[3].scaled, null);
  assert.match(result.rows[3].reason, /positive shaft/);
  assert.equal(result.scaledRMSE, 4);
  assert.equal(result.rmse, c + 4);
  const other = run(data(10));
  assert.equal(other.gain, result.gain);
  assert.notEqual(other.rmse, result.rmse);
  assert.deepEqual(p, defaults(m));
});

test("measurement validation disallows leakage, missing provenance and invalid units", () => {
  const a = row(2000, 50, 250, "fit"),
    b = row(3000, 50, 240, "test");
  assert.throws(
    () => run(input(a, row(2000, 80, 255, "test"))),
    /Line 3: Keep each speed/,
  );
  assert.throws(() => run(input(a, a, b)), /Duplicate/);
  assert.throws(
    () => run(input(a, b).replace("bsfc_g_kWh", "bsfc_kg_kWh")),
    /units/,
  );
  assert.throws(() => run(input(a)), /different speed/);
  assert.throws(
    () => run(input(a, b).replace(/"Synthetic.*A"/, "")),
    /conditions and source/,
  );
  assert.throws(() => run(input(a, b).replace("i4", "fan")), /machine i4/);
  assert.throws(() => run(input(a, b).replace("3000", "7201")), /rpm/);
  assert.throws(() => run(input(a, b).replace("50", "101")), /throttle_pct/);
  assert.throws(() => run(input(a, b).replace("test", "train")), /fit or test/);
  assert.throws(() => run(input(a, b).replace("250", "NaN")), /numeric/);
  assert.throws(() => run(input(a, b).replace("250", "-4")), /bsfc/);
  assert.throws(() => run(input(a, b).replace("fit", '"fit')), /Unclosed/);
  assert.throws(() => run("a".repeat(1024 * 1024 + 1)), /1 MiB/);
});

test("unit-bearing columns follow the machine and reference winding temperature", () => {
  const motor = getMachine("pmsm"),
    fan = getMachine("fan"),
    marine = getMachine("marine");
  assert.deepEqual(measurementColumns(m, "bsfc_g_kWh"), header.split(","));
  assert.deepEqual(measurementColumns(fan, "thrust_N").slice(1, 4), [
    "mach",
    "altitude_m",
    "thrust_N",
  ]);
  assert.equal(measurementColumns(marine, "steam_kg_s")[2], "cutoff_pct");
  const cols = measurementColumns(motor, "efficiency_pct");
  assert.equal(cols[3], "winding_C");
  const csv = [
    cols.join(","),
    "pmsm,2000,40,80,91,400 V,Synthetic,fit",
    "pmsm,4000,50,80,96,400 V,Synthetic,test",
  ].join("\n");
  const motorRun = (text: string, temp: number) =>
    compareMeasurements(motor, defaults(motor), "efficiency_pct", text, temp);
  assert.throws(() => motorRun(csv, 25), /temperature/);
  assert.throws(() => motorRun(csv.replace("96", "106"), 80), /efficiency_pct/);
  assert.equal(motorRun(csv, 80).test, 1);
  assert.throws(
    () => measurementColumns(motor, "bsfc_g_kWh"),
    /efficiency_pct/,
  );
});
