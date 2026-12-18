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
import {
  balanceLesson,
  driveLesson,
  lessonGrade,
  mapLesson,
  pullDone,
  roadLesson,
  throws,
} from "../src/sim/lessons";
import { roadRun } from "../src/sim/road";
import { operatingMap } from "../src/sim/maps";
import { roadDefaults } from "../src/sim/roadPlan";
type Pull = { ratio: number; run: ReturnType<typeof roadRun> };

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

test("the road lesson flips from the taller gear on the level to the lower gear uphill", () => {
  const m = getMachine("i4"),
    p: Params = { ...defaults(m), throttle: 100 };
  const pulls = (grade: number) =>
    [5, 8].map((ratio) => ({
      ratio,
      run: roadRun(m, p, { ...roadDefaults(), ratio, grade }),
    })) as [Pull, Pull];
  const level = pulls(0),
    hill = pulls(lessonGrade);
  assert.ok([...level, ...hill].every(pullDone));
  const lesson = roadLesson(level, hill);
  assert.ok(lesson.flat[0].fuel < lesson.flat[1].fuel, "A wins on the level");
  assert.equal(lesson.outcome, "b");
  assert.ok(lesson.hill[1].rate > lesson.hill[0].rate, "B burns faster");
  assert.ok(
    lesson.hill[0].time / lesson.flat[0].time >
      lesson.hill[1].time / lesson.flat[1].time,
    "the hill stretches A's pull more",
  );
});

test("the map lesson compares two cells of equal power and finds the slow one cheaper", () => {
  const m = getMachine("i4"),
    grid = operatingMap(m, defaults(m));
  const lesson = mapLesson(grid)!;
  const { slow, fast, target } = lesson;
  for (const c of [slow, fast])
    assert.ok(Math.abs(c.power - target) < 0.03 * target, "same power");
  assert.ok(fast.x > 1.6 * slow.x && slow.y > fast.y, "fast at light load");
  assert.equal(lesson.outcome, "slow");
  assert.ok(fast.bsfc! > 1.2 * slow.bsfc!);
  // Machines without a fuel map have no lesson.
  const motor = getMachine("pmsm");
  assert.equal(mapLesson(operatingMap(motor, defaults(motor))), undefined);
});
