import test from "node:test";
import assert from "node:assert/strict";
import {
  machines,
  customMachine,
  getMachine,
  defaults,
  counts,
  type Layout,
  bank,
  offset,
} from "../src/sim/catalog";
import { parseSetup } from "../src/sim/setup";
import { combustion } from "../src/sim/thermal";
test("all presets and custom layouts round trip through portable setups", () => {
  const presets = machines.slice();
  for (const layout of Object.keys(counts) as Layout[])
    for (const n of counts[layout]) {
      const machine = customMachine(
        layout,
        "diesel",
        Array.from({ length: n }, (_, i) => n - i),
        72,
      )!;
      assert.deepEqual(getMachine(machine.id), machine);
      assert.ok(combustion(machine, defaults(machine), 2500).power > 0);
      presets.push(machine);
    }
  for (const m of presets) {
    const setup = { name: m.name, p: defaults(m), id: m.id };
    assert.deepEqual(
      parseSetup(JSON.parse(JSON.stringify(setup))),
      setup,
      m.id,
    );
  }
});
test("invalid configurations and fractional options are rejected", () => {
  assert.equal(customMachine("V", "diesel", [1, 1], 90), undefined);
  assert.equal(customMachine("boxer", "petrol", [1, 2, 3], 90), undefined);
  assert.equal(getMachine("custom-V-diesel-45-9.2").id, "i4");
  const setup = { id: "i4", p: defaults(machines[0]), name: "test" };
  for (const bad of [
    { fuel: 0.5 },
    { cut: 16 },
    { rod: 0 },
    { boost: NaN },
    { advance: Infinity },
  ])
    assert.equal(
      parseSetup({ ...setup, p: { ...setup.p, ...bad } }),
      undefined,
    );
});
test("paired V8 and V12 journals coincide and boxer throws oppose", () => {
  for (const id of ["v8", "v12", "flat", "prop"]) {
    const m = getMachine(id);
    const pin = (n: number) => bank(m, n) - offset(m, n);
    for (let i = 0; i < m.n; i += 2)
      assert.equal(
        Math.abs(pin(i) - pin(i + 1)) % 360,
        m.layout === "V" ? 0 : 180,
      );
  }
});
