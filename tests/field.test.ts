import test from "node:test";
import assert from "node:assert/strict";
import { annulus, fieldVector } from "../src/sim/field";
import { defaults, getMachine } from "../src/sim/catalog";
import { initial } from "../src/sim/bench";

for (const id of ["bldc", "pmsm", "dc", "induction"]) {
  const m = getMachine(id),
    p = defaults(m),
    f = initial(m, p);
  const a = annulus(m, p, f),
    r = (a.rotor + a.stator) / 2,
    angle = 0.212;
  test(
    id +
      " harmonic matches peak flux, flips sign at an adjacent pole and has a normal passive boundary",
    () => {
      const peak = fieldVector(a, r, a.phase);
      assert.ok(Math.abs(peak.magnitude - f.r.field!.flux) < 1e-10);
      const opposite = fieldVector(a, r, a.phase + Math.PI / a.pairs);
      assert.ok(Math.abs(opposite.radial + peak.radial) < 1e-10);
      assert.equal(
        Math.abs(
          fieldVector(a, a.outerSource ? a.rotor : a.stator, angle).tangential,
        ),
        0,
      );
    },
  );
  test(id + " gap has zero divergence and zero free current", () => {
    const h = 1e-6,
      d = h / r;
    const R = fieldVector(a, r + h, angle),
      L = fieldVector(a, r - h, angle);
    const A = fieldVector(a, r, angle + d),
      B = fieldVector(a, r, angle - d);
    const div =
      ((r + h) * R.radial - (r - h) * L.radial) / (2 * h * r) +
      (A.tangential - B.tangential) / (2 * d * r);
    const curl =
      ((r + h) * R.tangential - (r - h) * L.tangential) / (2 * h * r) -
      (A.radial - B.radial) / (2 * d * r);
    assert.ok(Math.abs(div) < 1e-5);
    assert.ok(Math.abs(curl) < 1e-5);
  });
}
