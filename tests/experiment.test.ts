import test from "node:test";
import assert from "node:assert/strict";
import { defaults, getMachine } from "../src/sim/catalog";
import {
  encodeExperiment,
  decodeExperiment,
  type Experiment,
} from "../src/sim/experiment";

test("a shared firing experiment restores both cuts, the imposed speed and the 3D cursor", () => {
  const m = getMachine("i4");
  const run = (cut: number) => ({ id: m.id, p: { ...defaults(m), cut } });
  const experiment: Experiment = {
    a: run(3),
    b: run(9),
    rpm: 3600,
    angle: 418,
    view: "Cutaway",
    overlay: "Thermal",
  };
  const link = encodeExperiment(experiment);
  assert.match(link, /^#i4\?v=1&d=1&/);
  assert.match(link, /cut=3/);
  assert.match(link, /b.cut=9/);
  assert.doesNotMatch(link, /throttle/);
  assert.deepEqual(decodeExperiment(link), experiment);
  assert.equal(encodeExperiment(decodeExperiment(link)), link);
});

import { machines, customMachine, controls } from "../src/sim/catalog";
import { defaultsV1 } from "../src/sim/defaultsV1";
import { parseSetup } from "../src/sim/setup";
import { preset } from "../src/sim/experiment";
import { experiments, operatingAxis, overlays } from "../src/sim/registry";
import { advance, initial, holdSpeed, retune } from "../src/sim/bench";

test("all presets, all overlay types and a custom crank round-trip against frozen defaults", () => {
  const custom = customMachine("V", "diesel", [1, 3, 2, 6, 4, 5], 71)!;
  for (const m of [...machines, custom]) {
    assert.deepEqual(defaultsV1(m), defaults(m), m.id);
    const e = preset(m);
    assert.deepEqual(decodeExperiment("#" + m.id), e);
    assert.deepEqual(decodeExperiment(encodeExperiment(e)), e);
    for (const group of controls(m))
      for (const c of group.items) e.a.p[c.key] = c.max;
    for (const overlay of overlays(m)) {
      const chosen = { ...e, overlay, view: "Exploded" as const };
      assert.deepEqual(decodeExperiment(encodeExperiment(chosen)), chosen);
    }
  }
  assert.equal(machines.filter((m) => experiments(m).shaft).length, 22);
  const prop = getMachine("prop");
  assert.equal(operatingAxis(prop).key, "mach");
  assert.equal(experiments(prop).firing, false);
});

test("old JSON with missing optional control groups still imports", () => {
  const m = getMachine("i4"),
    p = defaults(m);
  for (const group of controls(m))
    if (["Gas exchange", "Materials"].includes(group.title))
      for (const c of group.items) delete p[c.key];
  assert.deepEqual(parseSetup({ name: " Legacy ", id: m.id, p }), {
    name: "Legacy",
    id: m.id,
    p: defaults(m),
  });
});

test("links fail closed for unsupported versions, wrong units, axes and invalid masks", () => {
  const base = "#i4?v=1&d=1&";
  assert.equal(decodeExperiment(base + "boost=1.2").a.p.boost, 1.2);
  assert.throws(
    () => decodeExperiment(base + "boost=120"),
    /boost=120.*0–1.5 bar.*0.05/,
  );
  for (const key of [
    "boost=1.21",
    "cut=16",
    "rpm=7201",
    "rpm=NaN",
    "rpm=0x10",
    "start=2000&rpm=3600",
    "overlay=Field",
    "angle=720",
    "angle=0.5",
    "v=1",
    "cut=1&cut=2",
    "__proto__=1",
    "constructor=1",
    "b.cut=3",
    "compare=prop&rpm=600",
    "compare=i4&rpm=1000&b.boost=99",
    "compare=d4&rpm=5300",
    "rpm=1&compare=i4&b.rpm=1000",
    "view=abc",
    "mach=0",
    "unknown=1",
    "cut=",
  ])
    assert.throws(() => decodeExperiment(base + key), key);
  for (const hash of [
    "#missing",
    "#i4?v=2&d=1",
    "#i4?v=1&d=2",
    "#i4?cut=2",
    "#prop?v=1&d=1&rpm=2700",
    "#steam?v=1&d=1&cut=3",
  ])
    assert.throws(() => decodeExperiment(hash));
});

test("a speed hold resists brake changes, preserves heat and releases to the free shaft", () => {
  const m = getMachine("i4"),
    p = { ...defaults(m), cut: 3 };
  const start = initial(m, p);
  assert.equal(start.r.rpm, 1872);
  const held = initial(m, p, { rpm: 3600, angle: 405 });
  assert.equal(held.angle, 405);
  const f = advance(m, p, held, 0.5, 1 / 64);
  assert.equal(f.r.rpm, 3600);
  assert.equal(f.load, f.r.torque);
  assert.ok(f.body.temp > held.body.temp);
  const edited = retune(m, { ...p, load: 100 }, f);
  assert.equal(edited.r.rpm, 3600);
  assert.equal(edited.r.torque, held.r.torque);
  const released = holdSpeed(m, p, f);
  assert.equal(released.body.temp, f.body.temp);
  assert.ok(advance(m, p, released, 0.05, 1).r.rpm < 3600);
  assert.equal(advance(m, p, holdSpeed(m, p, f, 0), 0.5, 1).r.rpm, 0);
  assert.throws(() =>
    initial(getMachine("prop"), defaults(getMachine("prop")), { rpm: 1000 }),
  );
});
