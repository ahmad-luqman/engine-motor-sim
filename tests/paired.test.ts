import { test } from "node:test";
import assert from "node:assert/strict";
import { paneBox } from "../src/scene/paired";
import { advance, holdSpeed, initial, scrub } from "../src/sim/bench";
import { getMachine } from "../src/sim/catalog";
import {
  decodeExperiment,
  encodeExperiment,
  firingExample,
} from "../src/sim/experiment";
import { companionFrame } from "../src/sim/firing";

test("dual 3D is opt-in, validated and round-trips with the active engine", () => {
  const base = decodeExperiment(firingExample);
  assert.equal(base.dual, undefined);
  const dual = decodeExperiment(firingExample + "&dual=1&active=b");
  assert.deepEqual(dual, { ...base, dual: 1, active: "b" });
  assert.deepEqual(decodeExperiment(encodeExperiment(dual)), dual);
  assert.throws(() => decodeExperiment("#i4?v=1&d=1&dual=1"), /comparison/);
  assert.throws(() => decodeExperiment(firingExample + "&dual=0"), /dual=1/);
  assert.throws(
    () => decodeExperiment(firingExample + "&dual=1&dual=1"),
    /Duplicate/,
  );
});

test("both engines follow one crank and clock with their own thermal history", () => {
  const { a, b } = decodeExperiment(firingExample);
  const m = getMachine("i4");
  const p = { ...b!.p, throttle: 55 };
  let primary = initial(m, a.p, { rpm: 3600, angle: 405 });
  let second = companionFrame(m, p, primary);
  let independent = initial(m, p, { rpm: 3600, angle: 405 });
  for (let i = 0; i < 100; i++) {
    primary = advance(m, a.p, primary, 0.02, 0.05);
    independent = advance(m, p, independent, 0.02, 0.05);
    second = companionFrame(m, p, primary, second);
    assert.equal(second.angle, primary.angle);
    assert.equal(second.time, primary.time);
    assert.equal(second.flow, primary.flow);
    assert.ok(Math.abs(second.body.temp - independent.body.temp) < 1e-9);
    assert.ok(
      Math.abs(second.shaft!.transferred_J - independent.shaft!.transferred_J) <
        1e-7,
    );
  }
  assert.notEqual(second.body.temp, primary.body.temp);
  primary = scrub(m, primary, 719);
  const paused = companionFrame(m, p, primary, second);
  assert.equal(paused.angle, 719);
  assert.equal(paused.body.temp, second.body.temp);
  assert.equal(companionFrame(m, p, primary, paused), paused);
  assert.equal(
    companionFrame(m, p, holdSpeed(m, a.p, primary, 1800), paused).r.rpm,
    1800,
  );
  const restart = initial(m, a.p, { rpm: 0 });
  assert.deepEqual(
    companionFrame(m, p, restart, paused),
    initial(m, p, { rpm: 0 }),
  );
  assert.throws(() => companionFrame(m, p, initial(m, a.p)), /imposed/);
});
test("the same split rectangles drive paired rendering and picking on odd sizes", () => {
  for (const stacked of [false, true]) {
    const a = paneBox(933, 451, stacked, false);
    const b = paneBox(933, 451, stacked, true);
    assert.equal(a.left + a.top, 0);
    assert.equal(a.width * a.height + b.width * b.height, 933 * 451);
    assert.equal(b.left + b.width, 933);
    assert.equal(b.top + b.height, 451);
  }
});
