import test from "node:test";
import assert from "node:assert/strict";
import { advance, initial } from "../src/sim/bench";
import { defaults, getMachine, type Params } from "../src/sim/catalog";
import { driveSweep } from "../src/sim/driveSweep";
import { motor, phaseCurrents } from "../src/sim/electric";
import {
  decodeExperiment,
  encodeExperiment,
  preset,
} from "../src/sim/experiment";
import { mapPoint } from "../src/sim/maps";
import { rpmRad } from "../src/sim/common";
import { parseSetup } from "../src/sim/setup";

const m = getMachine("pmsm"),
  base = defaults(m),
  p: Params = { ...base, weakening: 1 };
function near(a: number, b: number, eps = 1e-7) {
  assert.ok(Math.abs(a - b) < eps, `${a} vs ${b}`);
}
test("old PM links and portable setups keep the original q-only controller", () => {
  const legacy = { ...base };
  delete legacy.weakening;
  assert.equal(
    parseSetup({ id: m.id, p: legacy, name: "baseline" })?.p.weakening,
    0,
  );
  assert.equal(decodeExperiment("#pmsm?v=1&d=1").a.p.weakening, 0);
  const e = { ...preset(m, p), rpm: 8000, winding: 90 };
  assert.deepEqual(decodeExperiment(encodeExperiment(e)), e);
  assert.throws(() => decodeExperiment("#pmsm?v=1&d=1&weakening=0.5"));
  for (const rpm of [0, 5000, 6000, 7000, 7500, 10000]) {
    const r = motor(m, base, rpm, 25),
      f = r.field!;
    const R = f.resistance,
      X = f.reactance,
      E = f.emf,
      A = R * R + X * X;
    const q = Math.max(
      0,
      (Math.sqrt(Math.max(0, (A * base.voltage ** 2) / 3 - (X * E) ** 2)) -
        R * E) /
        A,
    );
    near(r.current, Math.min(q, (base.amps * base.throttle) / 100));
    near(f.drive!.id_A, 0);
  }
});

test("base speed is continuous in current, torque and heating through the voltage boundary", () => {
  for (const throttle of [35, 65, 100]) {
    const settings = { ...p, throttle };
    const point = (rpm: number) => motor(m, settings, rpm, 80);
    const speed = point(0).field!.drive!.base_rpm;
    assert.ok(speed > 0 && speed < m.limit);
    const before = point(speed - 1e-4),
      at = point(speed),
      after = point(speed + 1e-4);
    near(before.field!.drive!.id_A, 0);
    near(at.field!.drive!.phase_V, p.voltage / Math.sqrt(3));
    near(at.field!.drive!.iq_A, (p.amps * throttle) / 100);
    assert.ok(after.field!.drive!.id_A < 0);
    near(before.torque, after.torque, 1e-5);
    near(before.current, after.current, 1e-5);
    near(before.heat, after.heat, 1e-4);
  }
});

test("the voltage and current circles bound the maximum feasible q current over speed, temperature and magnet choices", () => {
  for (const temp of [-30, 25, 95, 220])
    for (const overrides of [
      {},
      { throttle: 100 },
      { material: 1, magnet: 1, pairs: 6 },
      { throttle: 0 },
      { voltage: 100, amps: 10, inductance: 0.1, ke: 0.18 },
      {
        voltage: 500,
        amps: 500,
        inductance: 6,
        resistance: 0.4,
        pairs: 6,
        throttle: 100,
      },
      {
        magTemp: 120,
        gap: 2.5,
        throttle: 100,
        amps: 500,
        voltage: 100,
        resistance: 0.4,
        material: 1,
      },
    ] as Params[]) {
      const settings = { ...p, ...overrides };
      for (let rpm = 0; rpm <= m.limit; rpm += 125) {
        const r = motor(m, settings, rpm, temp),
          B = r.field!,
          d = B.drive!;
        for (const n of Object.values(d))
          if (typeof n === "number") assert.ok(Number.isFinite(n));
        assert.ok(d.id_A <= 0 && d.iq_A >= 0 && d.iq_A <= d.command_A + 1e-7);
        near(Math.hypot(d.id_A, d.iq_A), r.current);
        assert.ok(r.current <= d.limit_A + 1e-8);
        const phase = (id: number, iq: number) =>
          Math.hypot(
            B.resistance * id - B.reactance * iq,
            B.resistance * iq + B.reactance * id + B.emf,
          );
        near(d.phase_V, phase(d.id_A, d.iq_A));
        near(r.heat, 1.5 * B.resistance * r.current ** 2);
        near(r.input, r.power + r.heat + 0.012 * (rpm * rpmRad) ** 2);
        near(r.input, 1.5 * (d.vd_V * d.id_A + d.vq_V * d.iq_A));
        if (d.off || d.unavailable) {
          near(r.current, 0);
          near(r.input, 0);
          if (d.unavailable)
            assert.ok(
              phase(Math.max(-d.limit_A, d.centerD_A), 0) > d.limit_V - 1e-7,
            );
          continue;
        }
        assert.ok(d.phase_V <= d.limit_V + 1e-7);
        if (d.weakening) {
          near(d.phase_V, d.limit_V);
          assert.ok(phase(d.id_A + 0.001, d.iq_A) > d.limit_V);
        }
        // Independently minimize voltage over the current-limited d interval
        // at a marginally higher q. That request must be infeasible.
        if (d.iq_A + 0.001 < d.command_A) {
          const q = d.iq_A + 0.001;
          const minD = -Math.sqrt(d.limit_A ** 2 - q ** 2);
          const best = Math.max(
            minD,
            (-B.reactance * B.emf) / (B.resistance ** 2 + B.reactance ** 2),
          );
          assert.ok(phase(best, q) > d.limit_V);
        }
      }
    }
});

test("negative d-axis current increases winding loss and rotates the balanced phases", () => {
  const r = motor(m, p, 8000, 25),
    B = r.field!,
    d = B.drive!;
  assert.ok(d.id_A < -100);
  near(d.iq_A, 182);
  near(r.torque, 1.5 * p.ke * p.pairs * d.iq_A - 0.012 * rpmRad * 8000);
  assert.ok(r.heat > motor(m, p, 3000, 25).heat);
  const phases = (angle: number) =>
    phaseCurrents(m, p, angle, r.current, B.slip, B.resistance, d);
  near(phases(0)[0], d.id_A);
  near(phases(90 / p.pairs)[0], -d.iq_A);
  for (let angle = 0; angle < 360; angle += 7) {
    const [a, b, c] = phases(angle);
    near(a + b + c, 0);
    near(a * a + b * b + c * c, 1.5 * r.current ** 2);
  }
  const hot = advance(m, p, initial(m, p, { rpm: 8000, winding: 25 }), 0.2, 1);
  const slow = advance(
    m,
    p,
    initial(m, p, { rpm: 8000, winding: 25 }),
    0.2,
    1 / 256,
  );
  assert.ok(hot.temp > 25);
  near(slow.temp, hot.temp);
  near(slow.r.current, hot.r.current);
  assert.ok(hot.r.field!.drive!.phase_V <= d.limit_V + 1e-7);
});

test("open circuit and impossible commands deliver no shaft drive, and unavailable cells are blank", () => {
  const weak = { ...p, voltage: 100, amps: 10, ke: 0.18, inductance: 0.1 };
  const r = motor(m, weak, m.limit, 25);
  assert.ok(r.field!.drive!.unavailable);
  assert.ok(r.torque < 0);
  near(r.heat, 0);
  const c = mapPoint(m, weak, m.limit, 90);
  assert.equal(c.values.power_kW, null);
  assert.equal(c.values.efficiency_pct, null);
  assert.match(c.reason, /limits/);
  const off = motor(m, { ...p, throttle: 0 }, m.limit, 25);
  assert.ok(off.field!.drive!.off);
  near(off.input, 0);
  const curve = driveSweep(m, p, 25, 8000);
  const point = curve.find((row) => row.rpm === 8000)!;
  assert.ok(point.torque_Nm > 60);
  assert.equal(point.controlled, 1);
  assert.equal(point.qOnly_controlled, 0);
  assert.ok(point.qOnly_torque_Nm < 0);
});

test("field weakening links require a compatible motor and controlled speed", () => {
  const example = decodeExperiment(
    "#pmsm?v=1&d=1&weakening=1&lab=drive&rpm=8000&overlay=Field&winding=90",
  );
  assert.equal(example.a.p.weakening, 1);
  assert.deepEqual(decodeExperiment(encodeExperiment(example)), example);
  assert.throws(() => decodeExperiment("#pmsm?v=1&d=1&lab=drive"));
  assert.throws(() =>
    decodeExperiment("#induction?v=1&d=1&lab=drive&rpm=1200"),
  );
});
