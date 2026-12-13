import assert from "node:assert/strict";
import test from "node:test";
import { defaults, getMachine, type Params } from "../src/sim/catalog";
import { advance, evaluate, initial } from "../src/sim/bench";
import { rad, rpmRad } from "../src/sim/common";
import { flywheel, wheelAngle } from "../src/sim/flywheel";
import { materialInertia } from "../src/sim/materials";
import { cycleTrace } from "../src/sim/traces";
const near = (a: number, b: number, eps = 1e-7) =>
  assert.ok(Math.abs(a - b) < eps, `${a} differs from ${b}`);

test("a four-stroke flywheel traverses 720° in two turns and closes its energy integral", () => {
  const m = getMachine("i4"),
    p: Params = { ...defaults(m), cut: 3 },
    rpm = 3600;
  const r = evaluate(m, p, rpm),
    rows = cycleTrace(m, p, r);
  const J = p.inertia + materialInertia(m, p);
  const wheel = flywheel(
    rows.map((t) => t.torque),
    rpm,
    J,
    720,
  );
  assert.ok(wheel.continuous);
  near(wheel.mean, r.torque);
  let elapsed = 0,
    work = 0;
  for (let i = 0; i < 720; i++) {
    const a = rows[i],
      b = rows[(i + 1) % 720];
    near(a.rpm, wheel.speed[i]);
    const dK = 0.5 * J * rpmRad ** 2 * (b.rpm ** 2 - a.rpm ** 2);
    near(dK, rad * ((a.torque + b.torque) / 2 - r.torque));
    work += dK;
    elapsed += (2 * rad) / ((a.rpm + b.rpm) * rpmRad);
  }
  near(work, 0);
  near(elapsed, 120 / rpm, 1e-12);
  near(wheelAngle(wheel, 398.75, 720), 398.75);
  const slow = flywheel(wheel.torque, 0.01, J, 720);
  assert.ok(!slow.continuous);
  near(wheelAngle(slow, 685, 50), 15);
  assert.ok(slow.speed.every((v) => v === 0.01));
});

test("the 720° cursor follows cycle speed while physical time and heat are independent of playback", () => {
  const m = getMachine("i4"),
    p = defaults(m);
  const f = initial(m, p, { rpm: 3600, angle: 432 });
  const dt = 1e-8;
  const actual = (advance(m, p, f, dt, 1).angle - f.angle) / (dt * 6);
  near(actual, cycleTrace(m, p, f.r)[432].rpm, 0.001);
  const a = advance(m, p, f, 0.5, 1 / 64),
    b = advance(m, p, f, 0.5, 1 / 2);
  near(a.time, b.time);
  near(a.body.temp, b.body.temp);
  near(a.r.rpm, b.r.rpm);
  assert.notEqual(a.angle, b.angle);
});
