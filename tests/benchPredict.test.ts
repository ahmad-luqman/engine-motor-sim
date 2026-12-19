import assert from "node:assert/strict";
import test from "node:test";
import { benches } from "../src/sim/workshop";
import { benchDefaults, type Params } from "../src/sim/workshop/types";

const asked = benches.filter((b) => b.predict);
const answer = (id: string, change: Params = {}) => {
  const b = benches.find((x) => x.id === id)!,
    p = { ...benchDefaults(b), ...change };
  return b.predict!.answer(p, b.predict!.test.apply(p));
};

test("bench predictions give the solver's answer at the defaults", () => {
  assert.deepEqual(asked.map((b) => b.id).sort(), [
    "capacitor-start-motor",
    "heat-pump",
    "hydraulic-ram",
    "marine-propeller-load",
    "propeller-stand",
    "wind-turbine",
  ]);
  const prop = answer("propeller-stand");
  assert.equal(prop.id, "both-fall");
  assert.match(prop.explain, /55\.3% to 51\.0%.*peaks near J = 0\.36/);
  assert.equal(answer("propeller-stand", { air: 3 }).id, "thrust-falls");
  const heat = answer("heat-pump");
  assert.equal(heat.id, "double");
  assert.match(heat.explain, /7\.53 to 14\.59/);
  const tow = answer("marine-propeller-load");
  assert.equal(tow.id, "low");
  assert.match(tow.explain, /30\.8 kW needed against 18\.7 kW/);
  const ram = answer("hydraulic-ram");
  assert.equal(ram.id, "same");
  assert.match(
    ram.explain,
    /185\.6 to 371\.2 mL.*37\.5 to 18\.7.*6\.95 L\/min/,
  );
  const motor = answer("capacitor-start-motor");
  assert.equal(motor.id, "fall");
  assert.match(
    motor.explain,
    /10\.09 to 12\.95 A.*falls from 11\.13 to 8\.60 N·m/,
  );
  const wind = answer("wind-turbine");
  assert.equal(wind.id, "thrust");
  assert.match(
    wind.explain,
    /344\.6 to 385\.8 kN.*falls from 2,078 to 1,910 kW/,
  );
});

test("starting from lower induction can increase both disk power and thrust", () => {
  const wind = answer("wind-turbine", { induction: 0.2 });
  assert.equal(wind.id, "both");
  assert.match(wind.explain, /rises from 1,796 to 1,910 kW/);
  const b = benches.find((x) => x.id === "wind-turbine")!;
  const p = benchDefaults(b);
  assert.match(b.predict!.unready!({ ...p, mode: 1 })!, /Set by hand/);
  assert.match(b.predict!.unready!({ ...p, induction: 0.45 })!, /maximum/);
});

test("a larger start capacitor can also raise torque or leave it close", () => {
  const id = "capacitor-start-motor";
  const smaller = answer(id, { cap: 20 });
  assert.equal(smaller.id, "rise");
  assert.match(smaller.explain, /rises from 1\.26 to 8\.60 N·m/);
  const close = answer(id, { cap: 395 });
  assert.equal(close.id, "close");
  assert.match(close.explain, /0\.85% change/);
  const b = benches.find((x) => x.id === id)!;
  const blocked: Params[] = [
    { speed: 100 },
    { start: 1 },
    { start: 2 },
    { cap: 400 },
  ];
  for (const change of blocked)
    assert.ok(b.predict!.unready!({ ...benchDefaults(b), ...change }));
});

test("the ram needs room to double the pipe and enough pressure to deliver", () => {
  const b = benches.find((x) => x.id === "hydraulic-ram")!;
  const p = benchDefaults(b);
  assert.equal(b.predict!.test.apply(p).pipe, 24);
  assert.match(b.predict!.unready!({ ...p, pipe: 21 })!, /Shorten/);
  assert.match(
    b.predict!.unready!({ ...p, lift: 60, fall: 0.5, eta: 85, loss: 40 })!,
    /delivery valve/,
  );
});

test("every bench prediction holds at each control's limits", () => {
  for (const b of asked) {
    assert.equal(b.predict!.choices.length, 3, b.id);
    assert.equal(new Set(b.predict!.choices.map((c) => c.id)).size, 3, b.id);
    const base = benchDefaults(b),
      settings = [base];
    for (const s of b.controls)
      for (const c of s.items)
        settings.push({ ...base, [c.key]: c.min }, { ...base, [c.key]: c.max });
    let tried = 0;
    for (const p of settings) {
      if (b.predict!.unready?.(p)) continue;
      const after = b.predict!.test.apply(p);
      assert.equal(
        Object.keys(p).filter((key) => after[key] !== p[key]).length,
        1,
        b.id + " changes one control",
      );
      // The test must stay inside every control's range.
      for (const s of b.controls)
        for (const c of s.items)
          assert.ok(
            after[c.key] >= c.min && after[c.key] <= c.max,
            `${b.id} ${c.key}`,
          );
      const { id, explain } = b.predict!.answer(p, after);
      assert.ok(
        b.predict!.choices.some((c) => c.id === id),
        `${b.id}: ${id}`,
      );
      assert.doesNotMatch(explain, /NaN|Infinity|undefined/, b.id);
      tried++;
    }
    assert.ok(
      tried > settings.length / 2,
      `${b.id} asked at ${tried} settings`,
    );
  }
});
