import test from "node:test";
import assert from "node:assert/strict";
import { machines, getMachine, defaults, controls } from "../src/sim/catalog";
import { flight, atmosphere, disk } from "../src/sim/flight";
import { advance, initial, sweep } from "../src/sim/bench";
test("ISA, static momentum limit, propulsive efficiency", () => {
  const { rho } = atmosphere(0, 0);
  assert.ok(Math.abs(rho - 1.225) < 0.001);
  const F = disk(1e5, rho, 0, 2);
  assert.ok(Math.abs(F ** 3 / (2 * rho * Math.PI * 1e10) - 1) < 1e-8);
  assert.ok(disk(1e5, rho, 80, 2) * 80 < 1e5);
});
test("ramjet has no static thrust and positive supersonic thrust", () => {
  const m = getMachine("ram"),
    p = defaults(m);
  assert.equal(flight(m, { ...p, mach: 0 }).thrust, 0);
  assert.ok(flight(m, p).thrust > 0);
});
for (const m of machines)
  test(m.id + " operates and sweeps across control limits", () => {
    const p = defaults(m);
    const { r } = advance(m, p, initial(m, p), 0.5, 0.02);
    assert.ok(r.power > 0, m.id + " power " + r.power);
    assert.ok(r.efficiency > 0 && r.efficiency < 1);
    for (const edge of ["min", "max"] as const) {
      const q = { ...p };
      for (const row of controls(m))
        for (const c of row.items) q[c.key] = c[edge];
      for (const point of sweep(m, q))
        assert.ok(Object.values(point).every(Number.isFinite));
    }
  });
