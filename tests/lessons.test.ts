import assert from "node:assert/strict";
import test from "node:test";
import { defaults, getMachine, type Params } from "../src/sim/catalog";
import { driveSweep } from "../src/sim/driveSweep";
import { driveLesson } from "../src/sim/lessons";

test("the drive lesson answer follows the sweep at the held speed", () => {
  const m = getMachine("pmsm"),
    p: Params = { ...defaults(m), weakening: 1 };
  const at = (rpm: number) =>
    driveLesson(driveSweep(m, p, p.ambient, rpm), rpm)!;
  assert.equal(at(3000).ready, false);
  assert.equal(at(6250).outcome, "keeps");
  assert.equal(at(7300).outcome, "drops");
  const guide = at(8000);
  assert.equal(guide.outcome, "opens");
  assert.ok(guide.without! < 0, "an open drive leaves only shaft drag");
  assert.ok(guide.dropout! > guide.base && guide.dropout! <= 8000);
  // A stronger bus keeps the q-only drive in control at the same speed.
  const strong: Params = { ...p, voltage: 800 };
  assert.notEqual(
    driveLesson(driveSweep(m, strong, p.ambient, 8000), 8000)!.outcome,
    "opens",
  );
});
