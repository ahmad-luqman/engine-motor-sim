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
