import { strict as assert } from "node:assert";
import { test } from "node:test";
import { vehicle } from "../src/sim/roadPlan";
import { wheelspin } from "../src/sim/workshop/benches/wheelspin";
import {
  weight_N,
  engineInertia,
  overallRatios,
} from "../src/sim/workshop/benches/standing-start";
import { benchDefaults } from "../src/sim/workshop/types";
import {
  axleLimits,
  contactStep,
  tractionRun,
  integrationStep,
} from "../src/sim/workshop/traction";

const defaults = benchDefaults(wheelspin);
const close = (x: number, y: number, tol = 1e-6) =>
  assert.ok(Math.abs(x - y) < tol, x + " vs " + y);
test("tyre limits solve both signs of dynamic load transfer", () => {
  for (const drive of [0, 1]) {
    const p: Record<string, number> = { ...defaults, drive, front: 50 };
    const R = 280,
      { low, high } = axleLimits(p, R, p.grip);
    for (const f of [low, high]) {
      const d = ((f - R) * p.height) / p.wheelbase;
      close(Math.abs(f), p.grip * (weight_N / 2 + (drive ? d : -d)));
    }
    close(
      axleLimits({ ...p, height: 0 }, R, p.grip).high,
      (p.grip * weight_N) / 2,
    );
  }
});

test("a locked wheel and clutch reflect wheel and engine inertia through the gear", () => {
  const k = overallRatios[1] / vehicle.radius_m,
    mass = 22,
    road = 200,
    dt = 0.004,
    torque = 140;
  const y = { v: 12, u: 12, w: 12 * k };
  const r = contactStep(y, dt, 2, torque, 500, {
    mass,
    road,
    low: -1e5,
    high: 1e5,
  });
  const acceleration =
    (torque * k * vehicle.efficiency - road) /
    (vehicle.mass_kg + mass + engineInertia * k ** 2 * vehicle.efficiency);
  close((r.next.v - y.v) / dt, acceleration);
  close(r.next.u, r.next.v);
  close(r.next.w, k * r.next.v);
  close(r.tyreHeat, 0);
  close(r.clutchHeat, 0);
  assert.ok(r.transmission > 0);
});

test("traction control prevents wheelspin and trades tyre heat for clutch heat", () => {
  const spin = tractionRun(defaults),
    limited = tractionRun({ ...defaults, control: 1 });
  assert.ok(spin.spin > 5 && spin.peakSlip > 10);
  close(limited.spin, 0);
  close(limited.energy.tyreHeat, 0, 1e-5);
  assert.ok(
    spin.energy.tyreHeat > 150000 &&
      limited.energy.clutchHeat > spin.energy.clutchHeat,
  );
  assert.ok(spin.time > limited.time + 1);
  close(spin.time, 14.69, 0.02);
  close(limited.time, 13.54, 0.02);
  const balanced = { ...defaults, front: 50 };
  close(
    tractionRun({ ...balanced, height: 0, drive: 1 }).time,
    tractionRun({ ...balanced, height: 0, drive: 0 }).time,
  );
  assert.ok(
    tractionRun({ ...balanced, drive: 1 }).time <
      tractionRun({ ...balanced, drive: 0 }).time,
  );
});
test("passing starts in fourth and re-engages in second without resetting either shaft", () => {
  const stay = tractionRun({ ...defaults, start: 1 });
  const pass = tractionRun({ ...defaults, start: 2 });
  assert.equal(stay.shifts.length, 0);
  assert.deepEqual(
    pass.shifts.map((s) => [s.from, s.to]),
    [
      [4, 2],
      [2, 3],
    ],
  );
  close(pass.samples[0].w, ((50 / 3.6) * overallRatios[3]) / vehicle.radius_m);
  assert.ok(pass.samples[0].open && pass.samples[1].w < pass.samples[0].w);
  assert.ok(
    pass.samples.some((s) => !s.open && s.w < s.input - 1 && s.u < s.v),
  );
  assert.ok(pass.time < stay.time && pass.energy.clutchHeat > 0);
});

test("slip reversals, launch, shifting and the rev limiter preserve energy", () => {
  for (const start of [0, 1, 2])
    for (const drive of [0, 1])
      for (const control of [0, 1])
        for (const opts of [
          {},
          {
            grip: 0.25,
            height: 0.85,
            front: 40,
            time: 0,
            clutch: 270,
            inertia: 1,
          },
          { grip: 1.2, launch: 5000, time: 0.8, clutch: 90, inertia: 5 },
        ] as Record<string, number>[]) {
          const p = { ...defaults, start, drive, control, ...opts };
          const run = tractionRun(p);
          assert.ok(
            Math.abs(run.residual) < 1e-4 &&
              run.minHeat >= -1e-5 &&
              run.maxExcess < 1e-4,
          );
          assert.ok(
            run.minLoad > 0 &&
              run.samples.every(
                (s) =>
                  s.w >= 0 &&
                  (s.w * 30) / Math.PI <= 7200 &&
                  s.u >= 0 &&
                  s.v >= 0,
              ),
          );
          if (run.reached) close(run.samples.at(-1)!.v, 100 / 3.6);
          if (!Object.keys(opts).length) {
            const fine = tractionRun(p, integrationStep / 2);
            close(run.time, fine.time, 0.01);
          }
        }
});
