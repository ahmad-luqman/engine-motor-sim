import assert from "node:assert/strict";
import test from "node:test";
import {
  customMachine,
  defaults,
  getMachine,
  type Machine,
} from "../src/sim/catalog";
import { balance } from "../src/sim/balance";
import { rpmRad } from "../src/sim/common";
const near = (a: number, b: number, eps = 1e-7) =>
  assert.ok(Math.abs(a - b) < eps, `${a} differs from ${b}`);

const model = (m: Machine, rpm = 3600, cut = 0) =>
  balance(m, { ...defaults(m), cut }, rpm);
test("matched i4 torque can hide a primary rocking couple", () => {
  const m = getMachine("i4"),
    straight = customMachine("inline", "petrol", [1, 2, 3, 4], 0)!;
  const a = model(m),
    b = model(straight);
  near(a.peak.primaryForce, 0);
  near(b.peak.primaryForce, 0);
  near(a.peak.primaryMoment, 0);
  near(a.peak.secondaryMoment, 0);
  assert.ok(a.peak.secondaryForce > 1000);
  near(a.peak.secondaryForce, b.peak.secondaryForce);
  near(
    b.peak.primaryMoment,
    (2 *
      b.mass_kg *
      (defaults(m).stroke / 2000) *
      (3600 * rpmRad) ** 2 *
      b.pitch_mm) /
      1000,
  );
  a.rows.forEach((row, i) => near(row.torque_Nm, b.rows[i].torque_Nm));
});

test("symmetric six cancels both orders, speed scales quadratically and cuts leave inertia untouched", () => {
  for (const v of Object.values(model(getMachine("i6")).peak)) near(v, 0);
  const m = getMachine("v6"),
    a = model(m),
    b = model(m, 1800),
    cut = model(m, 3600, 1);
  a.rows.forEach(({ torque_Nm, rpm, ...forces }, i) => {
    const { torque_Nm: other, rpm: otherRpm, ...unchanged } = cut.rows[i];
    assert.deepEqual(forces, unchanged);
    near(forces.primary_Fy_N, 4 * b.rows[i].primary_Fy_N);
    near(forces.secondary_Mz_Nm, 4 * b.rows[i].secondary_Mz_Nm);
  });
  assert.notEqual(a.rows[380].torque_Nm, cut.rows[380].torque_Nm);
});

test("opposed pistons cancel net force but stagger leaves a couple", () => {
  const m = customMachine("boxer", "petrol", [1, 2], 180)!;
  const b = model(m);
  near(b.peak.primaryForce, 0);
  near(b.peak.secondaryForce, 0);
  assert.ok(b.stagger_mm > 0);
  near(
    b.peak.primaryMoment,
    (b.mass_kg *
      (defaults(m).stroke / 2000) *
      (3600 * rpmRad) ** 2 *
      b.stagger_mm) /
      1000,
  );
  assert.ok(b.peak.secondaryMoment > 0);
  assert.throws(() => model(getMachine("prop")));
});

import { decodeExperiment, encodeExperiment } from "../src/sim/experiment";

test("a point counterweight trades vertical primary shaking for lateral force", () => {
  const m = getMachine("single"),
    p = defaults(m);
  const bare = model(m),
    weights = { pinMass: 0, cwMass: 173, cwRadius: 40 };
  const r = balance(m, p, 3600, weights);
  const force = 0.173 * 0.04 * (3600 * rpmRad) ** 2;
  near(r.rows[0].rotating_Fy_N, -force);
  near(r.rows[90].rotating_Fz_N, -force);
  near(r.rows[0].primary_Fy_N, bare.rows[0].primary_Fy_N - force);
  near(r.rows[90].primary_Fz_N, -force);
  near(r.peak.secondaryForce, bare.peak.secondaryForce);
  near(r.peak.primaryForce, 983.48633936);
  near(r.peak.primaryMoment, 0);
  near(r.added_kgm2, 0.173 * 0.04 ** 2);
  assert.notEqual(r.rows[0].rpm, bare.rows[0].rpm);
  r.rows.forEach((row, i) => near(row.torque_Nm, bare.rows[i].torque_Nm));
  near(balance(m, p, 1800, weights).peak.primaryForce * 4, r.peak.primaryForce);
});

test("matched rotating mass moments cancel through every angle but both add inertia", () => {
  const m = getMachine("v6"),
    p = defaults(m);
  const w = { pinMass: 200, cwMass: 200, cwRadius: p.stroke / 2 };
  const equal = balance(m, p, 3000, w);
  const bare = model(m, 3000);
  near(equal.unbalance_kgm, 0);
  near(equal.added_kgm2, m.n * 0.4 * (p.stroke / 2000) ** 2);
  equal.rows.forEach((r, i) => {
    near(r.rotating_Fy_N, 0);
    near(r.rotating_My_Nm, 0);
    near(r.primary_Mz_Nm, bare.rows[i].primary_Mz_Nm);
    near(r.primary_Fz_N, bare.rows[i].primary_Fz_N);
  });
  const straight = customMachine("inline", "petrol", [1, 2, 3, 4], 0)!;
  const r = balance(straight, defaults(straight), 3600, {
    ...w,
    pinMass: 0,
    cwRadius: 40,
  });
  near(r.rows[0].rotating_Fy_N, 0);
  near(
    Math.abs(r.rows[0].rotating_Mz_Nm),
    ((2 * r.pitch_mm) / 1000) * 0.2 * 0.04 * (3600 * rpmRad) ** 2,
  );
});
test("counterweight links accept only physical integer controls on balance experiments", () => {
  const base = "#single?v=1&d=1&rpm=3000";
  const e = decodeExperiment(base + "&lab=balance&cwMass=170");
  assert.deepEqual(e.weights, { pinMass: 0, cwMass: 170, cwRadius: 40 });
  assert.deepEqual(decodeExperiment(encodeExperiment(e)), e);
  assert.throws(() => decodeExperiment(base + "&cwMass=170"), /requires/);
  for (const value of ["cwMass=-1", "cwMass=0.5", "pinMass=1001", "cwRadius=0"])
    assert.throws(
      () => decodeExperiment(base + "&lab=balance&" + value),
      /integer/,
    );
});
