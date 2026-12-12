import { test } from "node:test";
import { strict as assert } from "node:assert";
import { trochoid } from "../src/scene/rotary";
import { defaults, getMachine, displacement } from "../src/sim/catalog";
import { combustion } from "../src/sim/thermal";
import { cycleTrace } from "../src/sim/traces";
import { rad } from "../src/sim/common";
const m = getMachine("r1"),
  p = defaults(m);
test("all three tips stay on the housing throughout three shaft revolutions", () => {
  for (let deg = 0; deg <= 1080; deg += 3) {
    const a = deg * rad;
    for (const offset of [0, 120, 240]) {
      const t = a / 3 + offset * rad,
        h = trochoid(t, p.radius, p.ecc);
      assert.ok(
        Math.hypot(
          h.x - p.ecc * Math.cos(a) - p.radius * Math.cos(t),
          h.y - p.ecc * Math.sin(a) - p.radius * Math.sin(t),
        ) < 1e-10,
      );
    }
  }
});
test("integrating the housing contour reproduces chamber volume change", () => {
  // The area removed by the curved rotor flank relative to its chord is constant.
  function volume(deg: number) {
    const t = ((deg + 90) * rad) / 3;
    const curve = Array.from({ length: 1001 }, (_, i) =>
      trochoid(t + (i * 2 * Math.PI) / 3000, p.radius, p.ecc),
    );
    return (
      (curve.reduce(
        (a, b, i) => a + b.cross(curve[(i + 1) % curve.length]),
        0,
      ) /
        2) *
      p.width *
      1e-9
    );
  }
  const r = combustion(m, p, 3600);
  for (let i = 0; i <= 1080; i += 45)
    assert.ok(
      Math.abs(
        volume(i) - volume(0) - (r.cycle[i].volume - r.cycle[0].volume),
      ) < 1e-9,
    );
  assert.ok(Math.abs(displacement(m, p) - 0.6547) < 0.001);
});
test("two rotors double average work and produce a pulse every 180 degrees", () => {
  const twin = getMachine("r2");
  const one = combustion(m, p, 4000),
    two = combustion(twin, p, 4000);
  assert.equal(two.torque, 2 * one.torque);
  assert.equal(two.fuel, 2 * one.fuel);
  const trace = cycleTrace(twin, p, two);
  assert.equal(trace.length, 1080);
  for (let i = 0; i < 900; i++)
    assert.ok(Math.abs(trace[i].torque - trace[i + 180].torque) < 1e-8);
});
