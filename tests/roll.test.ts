import { test } from "node:test";
import { strict as assert } from "node:assert";
import {
  engineMounts,
  engines,
} from "../src/sim/workshop/benches/engine-mounts";
import { benchDefaults } from "../src/sim/workshop/types";
import { rollResponse, rollStudy } from "../src/sim/workshop/roll";

const p = { ...benchDefaults(engineMounts), motion: 1 };
function close(a: number, b: number, tol = 1e-8) {
  assert.ok(Math.abs(a - b) < tol, a + " vs " + b);
}

test("steady engine torque produces static mount deflection with no damper work", () => {
  const r = rollResponse(Array(720).fill(120), 3000, p);
  const k = 150 * (2 * Math.PI * 12) ** 2 * 0.25 ** 2;
  close(r.stiffness, k);
  close(r.rest, -120 / k);
  close(r.peak, 0);
  close(r.meanThrough, -120);
  close(r.heat, 0);
  close(r.samples[45].left - r.samples[45].right, 120 / 0.25);
  assert.throws(() => rollResponse([], 3000, p), /720/);
});
test("a half-order forcing at resonance gives the closed-form damped response", () => {
  // The roll mode is at 15 Hz, so half order coincides at 1,800 rpm.
  const t = Array.from(
    { length: 720 },
    (_, i) => -80 * Math.cos((i * Math.PI) / 360),
  );
  const r = rollResponse(t, 1800, p);
  const omega = 2 * Math.PI * 15;
  close(r.natural, omega);
  close(r.samples[0].roll, 0);
  close(r.samples[180].roll, 80 / (r.damping * omega));
  close(r.heat, (Math.PI * 80 ** 2) / (r.damping * omega));
  close(r.work, r.heat);
});
test("two equal mean torques create different alternating roll loads", () => {
  const cut = (cutMode: number) => rollStudy(engines[0], { ...p, cutMode }).r;
  const a = cut(2),
    b = cut(3);
  close(a.mean, b.mean);
  close(a.mean, -40.805334, 1e-6);
  close(a.modes[0].amplitude, 89.38549, 1e-5);
  close(b.modes[0].amplitude, 0);
  assert.ok(
    a.peak > 2 * b.peak && a.peakThrough > 2 * b.peakThrough && a.heat > b.heat,
  );
});
test("the 720 degree response closes over cuts, crank orders and mount extremes", () => {
  for (const order of [0, 1])
    for (const cutMode of [0, 1, 2, 3, 4])
      for (const extremes of [
        {
          speed: 600,
          mount: 4,
          zeta: 0.02,
          rollRadius: 35,
          width: 35,
          mass: 80,
          throttle: 100,
        },
        {
          speed: 7200,
          mount: 60,
          zeta: 0.8,
          rollRadius: 15,
          width: 75,
          mass: 250,
          throttle: 0,
        },
        {
          speed: 1800,
          mount: 12,
          zeta: 0.02,
          rollRadius: 20,
          width: 50,
          mass: 80,
          throttle: 100,
        },
      ]) {
        const study = rollStudy(engines[order], {
          ...p,
          order,
          cutMode,
          ...extremes,
        });
        assert.ok(study.checks.every((c) => c.pass));
        assert.ok(
          study.plots.every((plot) =>
            plot.lines.every((l) => l.points.length === 720),
          ),
        );
        assert.ok(study.output.readings.every((r) => Number.isFinite(r.value)));
        assert.ok(study.draw(0.75).length > 15);
      }
});
