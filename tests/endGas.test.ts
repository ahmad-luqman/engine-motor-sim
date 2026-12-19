import assert from "node:assert/strict";
import test from "node:test";
import {
  defaults,
  getMachine,
  machines,
  type Params,
} from "../src/sim/catalog";
import { combustion } from "../src/sim/thermal";
import { endGas } from "../src/sim/knock";
import {
  integrateKnock,
  pressureAt,
  reference,
  start,
  end,
} from "../src/sim/workshop/knock";
import { pressureTraces } from "../src/sim/workshop/data/knock-traces";

const i4 = getMachine("i4");
const knock = (change: Partial<Params> = {}, rpm = 1500, m = i4) =>
  combustion(m, { ...defaults(m), throttle: 100, ...change }, rpm).knock;
const integral = (change: Partial<Params> = {}, rpm = 1500) =>
  knock(change, rpm)!.integral;

test("the knock indicator moves the way each control should move it", () => {
  const base = integral();
  // A naturally aspirated iso-octane engine is near the edge only at full
  // load and low speed.
  assert.ok(base > 0.9 && base < 1.3, String(base));
  assert.ok(integral({ throttle: 65 }) < base, "part load");
  assert.ok(
    integral({}, 3000) < base && integral({}, 6000) < integral({}, 3000),
    "speed",
  );
  assert.ok(integral({ advance: 30 }) > base, "spark advance");
  assert.ok(integral({ cr: 13 }) > base, "compression ratio");
  assert.ok(integral({ boost: 1 }) > base, "boost");
  assert.ok(integral({ ambient: 40 }) > base, "intake heat");
  assert.ok(integral({ fuel: 1 }) < base, "ethanol");
  assert.ok(integral({ fuel: 2 }) < integral({ fuel: 1 }), "methane");
  // Onset is reported only once the integral reaches one.
  assert.equal(knock({ throttle: 65 })!.onset, undefined);
  assert.ok(knock({ boost: 1 })!.onset! > -20);
});

test("only fuelled spark-ignition cycles carry the indicator", () => {
  assert.equal(knock({ fuel: 3 }), undefined, "hydrogen");
  assert.equal(knock({}, 1500, getMachine("d4")), undefined, "diesel");
  assert.equal(knock({ cut: 15 }), undefined, "all four cut");
  assert.equal(knock({}, 0), undefined, "stopped shaft");
  // A partial cut keeps the firing cylinders' value and a consistent table.
  const cut = combustion(i4, { ...defaults(i4), throttle: 100, cut: 1 }, 1500);
  assert.equal(cut.knock!.integral, integral());
  assert.ok(cut.details.every(([, v]) => Number.isFinite(v)));
  assert.equal(
    cut.details.filter(([name]) => name.startsWith("Knock")).length,
    1,
  );
  const rotary = combustion(getMachine("r1"), defaults(getMachine("r1")), 3000);
  assert.ok(rotary.knock && rotary.knock.integral > 0, "rotary");
  for (const m of machines)
    if (m.kind === "diesel")
      assert.equal(combustion(m, defaults(m), 2000).knock, undefined, m.id);
});

test("the cycle integrator reproduces the bench on the six published traces", () => {
  for (const trace of pressureTraces) {
    const bench = integrateKnock(trace, reference.rpm, reference.initial);
    const cycle = [];
    for (let i = 0; i <= (end - start) * 10; i++) {
      const angle = start + i / 10;
      cycle.push({
        angle: angle + 360,
        pressure: pressureAt(trace, angle) * 101325,
        volume: 0,
        temp: 0,
        burn: 0,
      });
    }
    // Start the end gas where the bench does: 640 K at the first reading,
    // 40° before top dead centre, inside the default compression window.
    const k = endGas(
      cycle,
      { T: reference.initial, P: trace[0] * 101325 },
      reference.rpm,
      100,
    );
    assert.ok(
      Math.abs(k.onset! - bench.onset!) < 1e-9,
      `${k.onset} ${bench.onset}`,
    );
  }
});

test("the integral does not depend on the solver's angle step", () => {
  for (const change of [
    {},
    { boost: 1 },
    { advance: 30 },
  ] as Partial<Params>[]) {
    const p = { ...defaults(i4), throttle: 100, ...change };
    const fine = combustion(i4, p, 1500, 1).knock!.integral,
      coarse = combustion(i4, p, 1500, 2).knock!.integral;
    assert.ok(Math.abs(coarse / fine - 1) < 0.03, `${fine} ${coarse}`);
  }
});
