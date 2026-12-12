import test from "node:test";
import assert from "node:assert/strict";
import { machines, defaults, getMachine, controls } from "../src/sim/catalog";
import { advance, initial, evaluate } from "../src/sim/bench";
import { warm, materialInertia, body, stock } from "../src/sim/materials";
import { parseSetup } from "../src/sim/setup";
const i4 = getMachine("i4"),
  base = defaults(i4);
const near = (x: number, y: number, tol = 1e-6) =>
  assert.ok(Math.abs(x - y) < tol, x + " vs " + y);
test("lumped heat equation reaches 1−1/e in one time constant", () => {
  near(warm(20, 120, 10, 10), 120 - 100 / Math.E);
  near(warm(warm(20, 120, 5, 10), 120, 5, 10), warm(20, 120, 10, 10));
});
test("clearance and free expansion use micrometres at a 20°C reference", () => {
  const s = body(i4, base, initial(i4, base).r, 20, 0, 25);
  near(s.growth, 0);
  near(s.clearance!, 220 + 86 * 0.011 * 70);
  const hot = body(i4, base, initial(i4, base).r, 120, 0, 25);
  near(hot.growth, 86 * 19.4 * 0.1);
  assert.ok(hot.clearance! < s.clearance!);
});
test("more intake heat reduces filling and intercooling recovers density", () => {
  const boost = { ...base, boost: 1, intercooler: 0 };
  const cold = evaluate(i4, { ...boost, intercooler: 100 }, 3500);
  const hot = evaluate(i4, boost, 3500);
  assert.ok(cold.stream!.air > hot.stream!.air);
  assert.ok(cold.torque > hot.torque);
  near(
    cold.stream!.intakeT * cold.stream!.air,
    hot.stream!.intakeT * hot.stream!.air,
  );
  assert.ok(
    evaluate(i4, { ...base, back: 40 }, 4500).torque <
      evaluate(i4, base, 4500).torque,
  );
});
test("flow continuity includes disabled cylinders, bypass and injected fuel", () => {
  for (const m of machines) {
    const p = defaults(m);
    const r = initial(m, p).r,
      s = r.stream;
    if (!s) continue;
    near(s.out, s.air + r.fuel);
    if (r.exhaust)
      near(
        s.out,
        Object.values(r.exhaust).reduce((a, b) => a + b),
      );
  }
  const cut = evaluate(i4, { ...base, cut: 5 }, 4000);
  near(cut.stream!.air + cut.fuel, cut.stream!.out);
  assert.ok(cut.stream!.outletT < evaluate(i4, base, 4000).stream!.outletT);
});
test("cast iron has greater inertia and lower growth than aluminium at equal temperature", () => {
  const iron = { ...base, material: 2 };
  assert.ok(materialInertia(i4, iron) > materialInertia(i4, base));
  assert.ok(stock(i4, iron).alpha < stock(i4, base).alpha);
});
test("magnetic reluctance, temperature and conductor resistivity affect the electrical solution", () => {
  for (const id of ["bldc", "dc", "pmsm"]) {
    const m = getMachine(id),
      p = defaults(m);
    const normal = evaluate(m, p, 1100),
      hot = evaluate(m, { ...p, magTemp: 120 }, 1100),
      wide = evaluate(m, { ...p, gap: 2 }, 1100),
      al = evaluate(m, { ...p, material: 1 }, 1100);
    assert.ok(normal.field!.emf > hot.field!.emf);
    assert.ok(normal.field!.flux > wide.field!.flux);
    assert.ok(normal.torque > wide.torque);
    near(
      al.field!.resistance / normal.field!.resistance,
      (2.65 * (1 + 0.00429 * 5)) / (1.68 * (1 + 0.00393 * 5)),
      1e-6,
    );
  }
});
test("AC field advances by supply frequency independent of rotor slip", () => {
  const m = getMachine("induction"),
    p = defaults(m);
  const f = advance(m, p, initial(m, p), 0.01, 1);
  near(f.fieldAngle, 90);
  assert.ok(f.r.field!.slip > 0);
});
test("every preset retains legacy parameter import and finite thermal state", () => {
  for (const m of machines) {
    const old = defaults(m);
    for (const s of controls(m))
      if (["Materials", "Gas exchange"].includes(s.title))
        for (const c of s.items) delete old[c.key];
    assert.deepEqual(
      parseSetup({ id: m.id, name: "old", p: old })?.p,
      defaults(m),
    );
    for (const side of ["min", "max"] as const) {
      const p = defaults(m);
      for (const g of controls(m)) for (const c of g.items) p[c.key] = c[side];
      const f = advance(m, p, initial(m, p), 0.05, 1);
      for (const v of Object.values(f.body))
        if (typeof v === "number") assert.ok(Number.isFinite(v), m.name);
    }
  }
});
import { scrub, retune } from "../src/sim/bench";
import { phaseCurrents } from "../src/sim/electric";
test("shaft scrubbing follows PM flux while an independent field stays put", () => {
  for (const id of ["bldc", "pmsm", "induction", "dc"]) {
    const m = getMachine(id),
      p = defaults(m);
    const f = initial(m, p),
      next = scrub(m, f, 517);
    near(next.fieldAngle, ["dc", "induction"].includes(id) ? 0 : 157);
    for (let a = 0; a < 360; a += 11) {
      const currents = phaseCurrents(m, p, a, 23, 0.2, 0.4);
      if (id !== "dc")
        near(
          currents.reduce((a, b) => a + b, 0),
          0,
        );
      if (id === "pmsm")
        near(
          currents.reduce((a, b) => a + b * b, 0),
          1.5 * 23 ** 2,
        );
      if (id === "bldc")
        near(
          currents.reduce((a, b) => a + Math.abs(b), 0),
          46,
        );
    }
  }
});
test("tuning at rest changes heat transfer without advancing the wall temperature", () => {
  const s = initial(i4, base);
  const t = retune(i4, { ...base, cooling: 150, material: 2 }, s);
  assert.notEqual(s.body.tau, t.body.tau);
  near(t.body.temp, s.body.temp);
  near(t.time, s.time);
});

import { sample } from "../src/sim/recorder";
test("heat balance matches the slope of each single-node thermal solution", () => {
  for (const m of machines) {
    const p = defaults(m),
      f = initial(m, p),
      b = f.body;
    near(b.heatIn - b.heatOut, ((b.equilibrium - b.temp) * b.capacity) / b.tau);
    const row = sample(f, p);
    for (const [key, v] of Object.entries(row))
      assert.ok(Number.isFinite(v), m.id + "." + key);
    if (f.r.stream) near(row.exhaust_C! + 273.15, f.r.stream.outletT);
    if (f.r.field) near(row.emf_V!, f.r.field.emf);
  }
});
test("fan bypass conserves stagnation enthalpy through the cold nozzle", () => {
  const m = getMachine("fan"),
    p = defaults(m);
  const res = evaluate(m, p, 0.78);
  const fan = res.stations!.find((s) => s.label === "Fan")!;
  const gas = res.stream!;
  near(
    fan.temp,
    gas.bypassT! + gas.bypassVelocity! ** 2 / (2 * (3.5 * 287.05)),
  );
  near(gas.air * p.bypass, gas.bypass!);
});
import { compareAtPoint, slab } from "../src/sim/soak";
test("implicit wall conserves energy per time step and converges to the series resistance solution", () => {
  const metal = stock(i4, base),
    fixed = initial(i4, base).body;
  const dt = 0.05,
    wall = fixed.wall!;
  const grid = slab(wall, metal, 16, dt, 35);
  let previous = 35;
  for (let i = 0; i < 12000; i++) {
    grid.step();
    const state = grid.state();
    near(
      (fixed.capacity * (state.temp - previous)) / dt,
      state.heatIn - state.heatOut,
      1e-5,
    );
    previous = state.temp;
  }
  near(previous, fixed.equilibrium, 0.0001);
  near(
    grid.state().heatIn,
    ((wall.hot - wall.cold) * wall.area) /
      (1 / wall.h + wall.thickness / metal.k + 1 / wall.g),
    0.0001,
  );
});
test("all heat soak comparisons start with the same bulk temperature and stay finite", () => {
  for (const m of machines) {
    const p = defaults(m),
      f = initial(m, p),
      curves = compareAtPoint(m, p, f, 180);
    for (const { rows } of curves) {
      near(rows[0].temp, f.body.temp);
      near(rows.at(-1)!.time, 180);
      assert.ok(
        rows.every((v) =>
          Number.isFinite(v.growth + v.heatIn + v.heatOut + v.temp),
        ),
      );
    }
  }
});

test("cut and refire preserve each crown's temperature while the bulk mean tracks the bank", () => {
  const disabled = { ...base, cut: 1 };
  let state = initial(i4, disabled);
  for (let i = 0; i < 50; i++) state = advance(i4, disabled, state, 0.1, 0.01);
  const crowns = state.pistons!;
  near(crowns.reduce((s, b) => s + b.temp, 0) / 4, state.body.temp);
  assert.ok(
    crowns[0].temp < crowns[1].temp &&
      crowns[0].clearance! > crowns[1].clearance!,
  );
  const record = sample(state, disabled) as Record<string, number>;
  assert.ok(record.port1_C < record.port2_C);
  const relit = retune(i4, base, state);
  near(relit.pistons![0].temp, crowns[0].temp);
  near(relit.pistons![1].temp, crowns[1].temp);
  const warming = advance(i4, base, relit, 0.1, 0.01);
  const after = warming.pistons!;
  near(after.reduce((s, b) => s + b.temp, 0) / 4, warming.body.temp);
  assert.ok(after[1].temp - after[0].temp < crowns[1].temp - crowns[0].temp);
});
