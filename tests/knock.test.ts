import { strict as assert } from "node:assert";
import test from "node:test";
import {
  pressureTraces,
  pressureAngles,
  observedOnsets,
} from "../src/sim/workshop/data/knock-traces";
import {
  cutoff,
  delayMs,
  end,
  integrateKnock,
  pressureAt,
  start,
  timingMAE,
  validation,
} from "../src/sim/workshop/knock";
import { knockOnset } from "../src/sim/workshop/benches/knock-onset";

test("all pressure inputs precede observed ignition and share one projection rule", () => {
  assert.equal(pressureTraces.length, 6);
  assert.ok(cutoff < Math.min(...observedOnsets));
  for (const trace of pressureTraces) {
    assert.equal(trace.length, pressureAngles.length);
    pressureAngles.forEach((a, i) =>
      assert.equal(pressureAt(trace, a), trace[i]),
    );
    assert.equal(
      pressureAt(trace, 1),
      2 * pressureAt(trace, -3) - pressureAt(trace, -7),
    );
    assert.throws(() => pressureAt(trace, end + 0.1), /window/);
  }
  assert.throws(() => integrateKnock([], 1500, 640), /Invalid/);
});
test("constant pressure gives the analytic delay and interpolated crank angle", () => {
  const trace = pressureAngles.map(() => 30);
  const delay = 17.68 * 30 ** -1.7 * Math.exp(3.8);
  assert.equal(delayMs(30, 1000), delay);
  const { onset, samples } = integrateKnock(trace, 1500, 1000);
  assert.ok(Math.abs(onset! - (start + delay * 9)) < 1e-10);
  assert.ok(
    Math.abs(samples.at(-1)!.dose - (end - start) / (9 * delay)) < 1e-10,
  );
});
test("iso-octane replay reproduces the six published angles within the observed error envelope", () => {
  assert.ok(Math.abs(timingMAE - 0.43027) < 0.001);
  assert.equal(validation.length, 6);
  for (const v of validation) {
    const r = integrateKnock(pressureTraces[v.cycle - 1], 1500, 640, 200);
    assert.ok(Math.abs(r.onset! - v.estimated) < 0.0003);
    assert.ok(Math.abs(v.error) < 1.6);
    assert.ok(v.estimated > cutoff);
  }
});
test("faster replay reduces exposure and hotter gas advances onset without changing the trace", () => {
  for (const trace of pressureTraces) {
    const base = integrateKnock(trace, 1500, 640);
    const warm = integrateKnock(trace, 1500, 660);
    const fast = integrateKnock(trace, 2000, 640);
    assert.ok(warm.onset! < base.onset!);
    assert.ok(fast.onset === undefined || fast.onset > base.onset!);
    for (const [i, s] of base.samples.entries()) {
      assert.equal(s.atm, warm.samples[i].atm);
      assert.ok(Math.abs(s.dose * 0.75 - fast.samples[i].dose) < 1e-10);
    }
  }
});
test("no crossing produces a warning and no spurious timing or error", () => {
  const p = { cycle: 6, rpm: 2500, initial: 600 };
  const r = knockOnset.solve(p);
  assert.match(r.warning!, /stays below one/);
  assert.ok(
    !r.readings.some(
      (r) => r.label === "Predicted onset" || r.label === "Timing error",
    ),
  );
  assert.ok(knockOnset.checks(p).every((t) => t.pass));
  assert.deepEqual(
    knockOnset.plots(p).at(-1),
    knockOnset.plots({ ...p, rpm: 1500, initial: 640 }).at(-1),
  );
});
