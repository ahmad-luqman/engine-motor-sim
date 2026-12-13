import test from "node:test";
import { strict as assert } from "node:assert";
import {
  benches,
  benchById,
  benchReport,
  decodeLab,
  encodeLab,
  plotTable,
  validateBench,
} from "../src/sim/workshop";
import {
  benchDefaults,
  families,
  type Bench,
  type Params,
  type Shape,
} from "../src/sim/workshop/types";
import {
  coupledSpeed,
  equalDeliveryRpm,
  pumpPoint,
} from "../src/sim/workshop/benches/centrifugal-pump";
import { defaults, getMachine, machines } from "../src/sim/catalog";
import { motor } from "../src/sim/electric";

// Each control is taken to both ends of its range while the others stay
// at their defaults. A bench must stay finite and keep its physics checks.
function settings(b: Bench) {
  const base = benchDefaults(b);
  const cases: [string, Params][] = [["defaults", base]];
  for (const c of b.controls.flatMap((s) => s.items))
    for (const v of [c.min, c.max])
      if (v !== c.value) cases.push([`${c.key}=${v}`, { ...base, [c.key]: v }]);
  return cases;
}

function coordinates(s: Shape) {
  if (s.type === "path") return s.points.flat();
  if (s.type === "circle") return [...s.at, s.r];
  if (s.type === "arrow") return [...s.from, ...s.to];
  return [...s.at, s.size ?? 5];
}

test("workshop benches have unique ids and stay clear of preset ids", () => {
  const ids = benches.map((b) => b.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const b of benches) {
    assert.match(b.id, /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/);
    assert.ok(!machines.some((m) => m.id === b.id), b.id);
    assert.ok(families.includes(b.family), b.id);
    assert.match(b.source.url, /^https:\/\//);
    assert.ok(b.question.endsWith("?"), b.id + " asks a question");
    assert.ok(b.limits.length, b.id + " states its limits");
    if (b.related) assert.equal(getMachine(b.related).id, b.related);
    const keys = b.controls.flatMap((s) => s.items.map((c) => c.key));
    assert.equal(new Set(keys).size, keys.length, b.id + " control keys");
    assert.ok(!keys.includes("v") && !keys.includes("embed"), b.id);
    assert.equal(benchById(b.id), b);
  }
});

for (const b of benches)
  test(`${b.id} stays finite and passes its checks across each control`, () => {
    for (const [name, p] of settings(b)) {
      const at = `${b.id} at ${name}`;
      validateBench(b, p);
      const { readings } = b.solve(p);
      assert.ok(readings.length >= 3, at);
      for (const r of readings)
        assert.ok(Number.isFinite(r.value), `${at}: ${r.label}`);
      const plots = b.plots(p);
      assert.ok(plots.length >= 1 && plots.length <= 3, at);
      for (const plot of plots) {
        const xs = plot.lines[0].points.map((v) => v.x);
        assert.ok(xs.length >= 2 && xs.at(-1)! > xs[0], `${at}: ${plot.title}`);
        for (const l of plot.lines) {
          assert.equal(l.points.length, xs.length, `${at}: ${l.label}`);
          l.points.forEach((v, i) => {
            assert.equal(v.x, xs[i], `${at}: ${l.label} shares the x grid`);
            assert.ok(Number.isFinite(v.y), `${at}: ${l.label} at ${v.x}`);
          });
        }
        if (plot.marker) assert.ok(Number.isFinite(plot.marker.x), at);
        assert.ok(plotTable(plot).length === xs.length);
      }
      for (const phase of [0, 0.25, 0.5, 0.999]) {
        const shapes = b.draw(p, phase);
        assert.ok(shapes.length > 3, at);
        for (const s of shapes)
          for (const v of coordinates(s))
            assert.ok(Math.abs(v) <= 130, `${at}: ${s.type} at phase ${phase}`);
      }
      const checks = b.checks(p);
      assert.ok(checks.length >= 2, at);
      for (const c of checks)
        assert.ok(c.pass, `${at}: ${c.claim} — ${c.detail}`);
      assert.doesNotMatch(
        JSON.stringify(benchReport(b, p)),
        /NaN|Infinity|undefined/,
        at,
      );
    }
  });

test("workshop links round-trip every control and reject stray input", () => {
  for (const b of benches) {
    const p = benchDefaults(b);
    const link = encodeLab(b, p);
    assert.deepEqual(decodeLab(link), { bench: b, p, embed: false });
    assert.equal(decodeLab(encodeLab(b, p, true)).embed, true);
    assert.deepEqual(decodeLab("#lab/" + b.id).p, p);
  }
  assert.equal(decodeLab("#lab").bench, undefined);
  assert.throws(() => decodeLab("#lab/nothing"), /Unknown workshop bench/);
  assert.throws(() => decodeLab("#lab/centrifugal-pump?speed=1080"), /version/);
  assert.throws(
    () => decodeLab("#lab/centrifugal-pump?v=1&speed=1085"),
    /steps of 10/,
  );
  assert.throws(
    () => decodeLab("#lab/centrifugal-pump?v=1&boost=1"),
    /Unknown parameter/,
  );
  assert.throws(
    () => decodeLab("#lab/centrifugal-pump?v=1&speed=1080&speed=1440"),
    /Duplicate/,
  );
});

test("the centrifugal pump reproduces the survey's equal-delivery example", () => {
  const base = {
    lift_m: 4,
    pipe: 0.08,
    valve: 0,
    efficiency: 0.7,
    shutoff: 0.4,
  };
  const open = pumpPoint({ ...base, rpm: 1440 });
  assert.ok(Math.abs(open.flow - 10) < 1e-12);
  assert.ok(Math.abs(open.hydraulic_W - 1176.798) < 1e-3);
  assert.equal(open.torque_Nm.toFixed(2), "11.15");
  assert.ok(Math.abs(open.efficiency - 0.7) < 1e-12);

  const slowed = pumpPoint({ ...base, rpm: 1080 });
  const throttled = pumpPoint({ ...base, rpm: 1440, valve: 0.168 });
  assert.equal(slowed.flow.toFixed(2), "6.45");
  assert.ok(Math.abs(slowed.flow - throttled.flow) < 1e-12);
  assert.equal(throttled.hydraulic_W.toFixed(0), "907");
  assert.equal(slowed.hydraulic_W.toFixed(0), "464");
  assert.equal((throttled.hydraulic_W - slowed.hydraulic_W).toFixed(0), "443");
  assert.equal(throttled.valve_W.toFixed(0), "443");
  assert.ok(
    Math.abs(equalDeliveryRpm({ ...base, rpm: 1440 }, throttled.flow) - 1080) <
      1e-9,
  );
  // Slowing also saves shaft power, by more than the loss in the water.
  assert.ok(throttled.shaft_W - slowed.shaft_W > 443);

  for (const rpm of [0, 360, 720]) {
    const stalled = pumpPoint({ ...base, rpm });
    assert.equal(stalled.flow, 0);
    assert.equal(stalled.hydraulic_W, 0);
    assert.ok(Number.isFinite(stalled.torque_Nm));
    // Zero delivery can still cost shaft power.
    assert.equal(stalled.shaft_W > 0, rpm > 0);
  }
  assert.ok(pumpPoint({ ...base, rpm: 730 }).flow > 0);
});

test("the induction motor settles where its torque meets the pump", () => {
  const m = getMachine("induction"),
    p = defaults(m);
  // The motor-side figure quoted in the survey is unchanged.
  assert.equal(motor(m, p, 1440, 25).torque.toFixed(2), "33.44");
  const base = {
    lift_m: 4,
    pipe: 0.08,
    valve: 0,
    efficiency: 0.7,
    shutoff: 0.4,
  };
  const rpm = coupledSpeed(base, 50);
  assert.ok(rpm > 1440 && rpm < 1500, String(rpm));
  const load = pumpPoint({ ...base, rpm }).torque_Nm;
  assert.ok(Math.abs(motor(m, p, rpm, 25).torque - load) < 1e-6);
  // A lower drive frequency moves the balance to a lower speed.
  const slow = coupledSpeed(base, 37.5);
  assert.ok(slow > 1000 && slow < (60 * 37.5) / p.pairs, String(slow));
});
