import assert from "node:assert/strict";
import test from "node:test";
import {
  customMachine,
  defaults,
  getMachine,
  type Params,
} from "../src/sim/catalog";
import { balance } from "../src/sim/balance";
import { driveSweep } from "../src/sim/driveSweep";
import { balanceLesson, driveLesson, throws } from "../src/sim/lessons";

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

test("the balance lesson finds a rocking moment, not a force, on the sequential crank", () => {
  const stock = getMachine("i4"),
    p = defaults(stock),
    sequential = customMachine("inline", "petrol", [1, 2, 3, 4], 0)!;
  assert.deepEqual(throws(stock), [
    [1, 4],
    [2, 3],
  ]);
  assert.deepEqual(throws(sequential), [
    [1, 3],
    [2, 4],
  ]);
  const lesson = balanceLesson(
    balance(stock, p, 3600),
    balance(sequential, p, 3600),
  );
  assert.equal(lesson.outcome, "moment");
  assert.ok(lesson.now.primaryMoment < 1 && lesson.next.primaryMoment > 300);
  assert.ok(
    Math.abs(lesson.now.secondaryForce - lesson.next.secondaryForce) < 1e-6,
  );
});
