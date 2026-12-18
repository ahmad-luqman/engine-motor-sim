import assert from "node:assert/strict";
import test from "node:test";
import {
  customMachine,
  defaults,
  getMachine,
  machines,
  type Machine,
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
  type Pull,
  roadLesson,
  throws,
} from "../src/sim/lessons";
import { roadRun } from "../src/sim/road";
import { experiments } from "../src/sim/registry";
import { operatingMap } from "../src/sim/maps";
import { roadDefaults } from "../src/sim/roadPlan";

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

const pulls = (m: Machine, grade: number) => {
  const p: Params = { ...defaults(m), throttle: 100 };
  return [5, 8].map((ratio) => ({
    ratio,
    run: roadRun(m, p, { ...roadDefaults(), ratio, grade }),
  })) as [Pull, Pull];
};

test("the road lesson flips from the taller gear on the level to the lower gear uphill", () => {
  const m = getMachine("i4");
  const lesson = roadLesson(pulls(m, 0), pulls(m, lessonGrade))!;
  const [fa, fb] = lesson.flat,
    [a, b] = lesson.hill;
  assert.ok(fa.done && fb.done && a.done && b.done);
  assert.ok(fa.fuel < fb.fuel, "ratio 5 wins on the level");
  assert.equal(lesson.outcome, "b");
  assert.equal(lesson.lower, 1, "ratio 8 is the lower gear");
  assert.ok(b.rate > a.rate, "the lower gear burns faster");
  assert.ok(a.time / fa.time > b.time / fb.time, "the hill stretches A more");
  // Swapping the gears after the test keeps each run with its ratio.
  const [x, y] = pulls(m, lessonGrade);
  assert.deepEqual(roadLesson(pulls(m, 0), [y, x]), lesson);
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

test("each lesson gives a consistent answer on every machine its lab supports", () => {
  for (const m of machines) {
    const lab = experiments(m);
    if (lab.road) {
      const level = pulls(m, 0);
      // The lesson only asks when both level pulls finish.
      if (!level.every(pullDone)) continue;
      const lesson = roadLesson(level, pulls(m, lessonGrade))!;
      const [a, b] = lesson.hill;
      if (lesson.outcome === undefined)
        assert.ok(
          !a.done && !b.done,
          m.id + " has a verdict when one finishes",
        );
      else if (lesson.outcome !== "same")
        assert.ok(lesson.hill[lesson.outcome === "a" ? 0 : 1].done, m.id);
    }
    if (lab.map) {
      const lesson = mapLesson(operatingMap(m, defaults(m)));
      if (lesson) {
        assert.ok(m.kind !== "pmsm" && m.kind !== "turbofan", m.id);
        for (const c of [lesson.slow, lesson.fast])
          assert.ok(Math.abs(c.power - lesson.target) < 0.03 * lesson.target);
        assert.ok(lesson.fast.x > 1.6 * lesson.slow.x, m.id);
      }
    }
    if (lab.balance && m.n === 4 && m.layout === "inline") {
      const p = defaults(m),
        sequential = customMachine(
          "inline",
          m.kind === "diesel" ? "diesel" : "petrol",
          [1, 2, 3, 4],
          0,
        )!;
      assert.equal(
        balanceLesson(balance(m, p, 3600), balance(sequential, p, 3600))
          .outcome,
        "moment",
        m.id,
      );
    }
  }
  // An open drive is a different reason from a speed below base.
  const motor = getMachine("pmsm"),
    off: Params = { ...defaults(motor), weakening: 1, throttle: 0 };
  assert.equal(
    driveLesson(driveSweep(motor, off, off.ambient, 8000), 8000)!.reason,
    "off",
  );
});
