import test from "node:test";
import { strict as assert } from "node:assert";
import { motors } from "../src/sim/workshop/slices/motors";
import { benchDefaults, type Bench } from "../src/sim/workshop/types";
import { verifyBench } from "./workshopHarness";
import {
  assumedMotor,
  fieldBranch,
  runUp,
  splitPhasePoint,
  timeStepped,
  type SplitPhase,
} from "../src/sim/workshop/benches/capacitor-start-motor";
import {
  bestField,
  fieldOriented,
  fixedVoltagePoint,
  magnetPoint,
  stator,
  woundFieldPoint,
} from "../src/sim/workshop/benches/wound-field-synchronous";
import {
  deflection,
  frictionDrive,
  measured,
  patchSums,
  ring,
  surfacePoint,
  travelling,
} from "../src/sim/workshop/benches/ultrasonic-motor";
import {
  displacement_m3,
  pistonTorque,
  transmissionPoint,
  turnOfPistons,
} from "../src/sim/workshop/benches/hydraulic-motor";
import {
  air,
  chamberPressure,
  chamberVolume,
  crescent,
  crescentBySteps,
  evenPressure,
  frame,
  reach,
  turnOfVanes,
  vaneMotorPoint,
  type VaneMotor,
} from "../src/sim/workshop/benches/vane-air-motor";
import {
  cycleSamples,
  seriesPoint,
  seriesWave,
} from "../src/sim/workshop/benches/universal-motor";

for (const b of motors) verifyBench(b);

const close = (a: number, b: number, tolerance = 1e-9) =>
  assert.ok(
    Math.abs(a - b) <= tolerance * Math.max(1, Math.abs(b)),
    `${a} ≠ ${b}`,
  );

// The harness moves one control at a time. This moves two at once: every
// pair of extremes must still be finite and pass its checks.
function corners(b: Bench) {
  const base = benchDefaults(b);
  const items = b.controls.flatMap((s) => s.items);
  for (const first of items)
    for (const second of items) {
      if (first.key >= second.key) continue;
      for (const a of [first.min, first.max])
        for (const c of [second.min, second.max]) {
          const p = { ...base, [first.key]: a, [second.key]: c };
          const at = `${b.id} at ${first.key}=${a}, ${second.key}=${c}`;
          for (const r of b.solve(p).readings)
            assert.ok(Number.isFinite(r.value), `${at}: ${r.label}`);
          for (const k of b.checks(p))
            assert.ok(k.pass, `${at}: ${k.claim} — ${k.detail}`);
          for (const plot of b.plots(p))
            for (const l of plot.lines)
              for (const v of l.points)
                assert.ok(Number.isFinite(v.y), `${at}: ${l.label}`);
          for (const s of b.draw(p, 0.37))
            assert.doesNotMatch(JSON.stringify(s), /null/, at);
        }
    }
}

test("motor benches stay finite and keep their checks at paired extremes", () => {
  for (const b of motors) corners(b);
});

test("the universal motor follows a 3-4-5 impedance triangle", () => {
  // R + Kω = 8 + 0.02 × 1100 = 30 Ω in phase, X = 2π·50·L = 40 Ω in
  // quadrature, so |Z| = 50 Ω. At 250 V RMS: I = 5 A, cos φ = 0.6.
  const m = {
    volts: 250,
    hz: 50,
    rpm: (1100 * 30) / Math.PI,
    ohms: 8,
    henry: 40 / (100 * Math.PI),
    K: 0.02,
  };
  const ac = seriesPoint(m);
  close(ac.amps, 5);
  close(ac.powerFactor, 0.6);
  close(ac.torque_Nm, 0.5); // K·I² = 0.02 × 25
  close(ac.peak_Nm, 1); // twice the mean
  assert.equal(ac.floor_Nm, 0);
  assert.equal(ac.ripple_Hz, 100);
  close(ac.emf_V, 110); // Kω·I = 22 × 5
  close(ac.input_W, 750); // 250 × 5 × 0.6
  close(ac.copper_W, 200); // 25 × 8
  close(ac.shaft_W, 550); // 0.5 × 1100, and 200 + 550 = 750

  // DC at the same voltage sees only the 30 Ω: I = 25/3 A.
  const dc = seriesPoint({ ...m, hz: 0 });
  close(dc.amps, 25 / 3);
  close(dc.torque_Nm, 0.02 * (25 / 3) ** 2);
  close(dc.input_W, dc.copper_W + dc.shaft_W);
  assert.equal(dc.ripple_Hz, 0);
  // Locked rotor on DC: I = 250 / 8, T = 0.02 × 31.25².
  close(seriesPoint({ ...m, hz: 0, rpm: 0 }).torque_Nm, 19.53125);

  // Instantaneous values: the current peaks a quarter cycle plus the lag
  // after the voltage zero, at √2 × 5 A, where torque is 2 × 0.5 N·m.
  const peakTime = (Math.PI / 2 + Math.atan2(40, 30)) / (2 * Math.PI * 50);
  const peak = seriesWave(m, peakTime);
  close(peak.amps, 5 * Math.SQRT2);
  close(peak.torque_Nm, 1);
  // Half a cycle later the current is reversed and the torque is not.
  const reversed = seriesWave(m, peakTime + 0.01);
  close(reversed.amps, -5 * Math.SQRT2);
  close(reversed.torque_Nm, 1);
  close(reversed.fixed_Nm, -1);

  const sampled = cycleSamples(m);
  close(sampled.torque_Nm, 0.5);
  close(sampled.atDouble_Nm, 0.5);
  assert.ok(sampled.atSupply_Nm < 1e-12);
  assert.ok(Math.abs(sampled.fixed_Nm) < 1e-12);
  close(sampled.input_W, 750);
});

test("a time-stepped series circuit settles on the phasor current", () => {
  // L di/dt = v − (R + Kω) i from rest, by classical Runge–Kutta. The
  // time constant is L / 30 Ω ≈ 4 ms, so 20 cycles is ample.
  const m = {
    volts: 250,
    hz: 50,
    rpm: (1100 * 30) / Math.PI,
    ohms: 8,
    henry: 40 / (100 * Math.PI),
    K: 0.02,
  };
  const slope = (t: number, i: number) =>
    (Math.SQRT2 * 250 * Math.sin(100 * Math.PI * t) - 30 * i) / m.henry;
  const steps = 2000,
    h = 0.02 / steps;
  let i = 0,
    square = 0,
    torque = 0;
  for (let n = 0; n < 20 * steps; n++) {
    const t = n * h;
    const a = slope(t, i),
      b = slope(t + h / 2, i + (h / 2) * a),
      c = slope(t + h / 2, i + (h / 2) * b),
      d = slope(t + h, i + h * c);
    if (n >= 19 * steps) {
      square += i * i;
      torque += m.K * i * i;
    }
    i += (h / 6) * (a + 2 * b + 2 * c + d);
  }
  close(Math.sqrt(square / steps), 5, 1e-6);
  close(torque / steps, 0.5, 1e-6);
});

// A machine with round numbers. At 50 Hz: main 2 + j4 Ω, magnetising 8 Ω,
// rotor 8 Ω with no leakage. At rest each field branch is
// j8 ∥ 8 = 4 + j4 Ω, so the main winding sees 2 + j4 + 4 + j4 = 6 + j8 Ω.
const round: SplitPhase = {
  volts: 100,
  hz: 50,
  pairs: 2,
  mainOhms: 2,
  mainLeak_H: 4 / (100 * Math.PI),
  auxOhms: 4,
  auxLeak_H: 2 / (100 * Math.PI),
  turns: 1,
  magnet_H: 8 / (100 * Math.PI),
  rotorOhms: 8,
  rotorLeak_H: 0,
  farads: 0,
  aux: false,
};

test("a single-phase motor at rest splits into two equal and opposite fields", () => {
  const [re, im] = fieldBranch(round, 1);
  close(re, 4);
  close(im, 4);
  // With no slip the rotor branch is open and only j8 Ω remains.
  assert.deepEqual(fieldBranch(round, 0), [0, 8]);

  const rest = splitPhasePoint(round, 0);
  close(rest.main_A, 10); // 100 V / |6 + j8| Ω
  // Each field takes I² × (4 / 2) = 200 W across the gap. The synchronous
  // speed is 100π / 2 rad/s, so each torque is 200 / 50π = 4/π N·m.
  close(rest.forward_Nm, 4 / Math.PI);
  close(rest.backward_Nm, -4 / Math.PI);
  assert.equal(rest.torque_Nm, 0);
  assert.ok(Math.abs(rest.windingTorque_Nm) < 1e-12);
  close(rest.input_W, 600); // 100 × 10 × 0.6
  close(rest.stator_W, 200); // 10² × 2
  close(rest.rotor_W, 400); // both gap powers end up as rotor heat
  assert.equal(rest.shaft_W, 0);

  // At synchronous speed the forward field induces nothing in the rotor,
  // so only the backward field acts and the torque is a drag.
  const sync = splitPhasePoint(round, 1500);
  assert.equal(sync.forward_Nm, 0);
  assert.ok(sync.torque_Nm < 0);
  close(sync.input_W, sync.stator_W + sync.rotor_W + sync.shaft_W);
});

test("the right capacitor makes a balanced two-phase start", () => {
  // The auxiliary branch at rest is 4 + j2 + (4 + j4) = 8 + j6 Ω. A
  // capacitor of 12 Ω turns it into 8 − j6 Ω: 10 A leading the voltage by
  // 36.87°, while the main current of 10 A lags by 53.13°. With equal
  // turns that is a quarter cycle apart at equal strength.
  const m = { ...round, aux: true, farads: 1 / (100 * Math.PI * 12) };
  const start = splitPhasePoint(m, 0);
  close(start.main_A, 10);
  close(start.aux_A, 10);
  close(start.lead_deg, 90);
  close(start.capacitor_V, 120); // 10 A × 12 Ω
  // The forward wave is 20 A and the backward wave vanishes, so the gap
  // power is ½ × 20² × 4 = 800 W and the torque 800 / 50π = 16/π N·m.
  assert.ok(Math.hypot(...start.minus) < 1e-12);
  close(start.torque_Nm, 16 / Math.PI);
  close(start.input_W, 1400); // 600 W main + 100 × 10 × 0.8 auxiliary
  close(start.stator_W, 600); // 10² × 2 + 10² × 4
  close(start.rotor_W, 800);
  // A rotating field of constant strength pulls steadily.
  assert.ok(start.pulsation_Nm < 1e-12);

  // Swapping the auxiliary leads reverses the direction of starting.
  close(splitPhasePoint({ ...m, turns: -1 }, 0).torque_Nm, -16 / Math.PI);
  // Without the capacitor both currents are 10 A but only
  // 53.13° − 36.87° apart. Torque scales with the sine of that angle:
  // 0.8 × 0.8 − 0.6 × 0.6 = 0.28.
  const plain = splitPhasePoint({ ...m, farads: 0 }, 0);
  close(plain.torque_Nm, (0.28 * 16) / Math.PI);
});

test("a time-stepped two-winding machine settles on the revolving-field torque", () => {
  // From rest in the electrical sense: zero flux and zero capacitor
  // voltage, with the shaft held at speed. The slowest transient here
  // decays in a few cycles, so the 40th cycle is steady.
  for (const [m, rpm] of [
    [assumedMotor, 0],
    [assumedMotor, 900],
    [{ ...assumedMotor, aux: false }, 1380],
    [{ ...assumedMotor, farads: 0 }, 600],
  ] as [SplitPhase, number][]) {
    const stepped = timeStepped(m, rpm, 40, 800);
    const phasor = splitPhasePoint(m, rpm);
    close(stepped.torque_Nm, phasor.torque_Nm, 1e-4);
    close(stepped.main_A, phasor.main_A, 1e-4);
    close(stepped.aux_A, phasor.aux_A, 1e-4);
  }
});

test("the motor runs up only with its start winding", () => {
  const sync = 1500,
    cutout = 0.75 * sync;
  const alone = runUp({ ...assumedMotor, aux: false }, cutout, 3, 0.08);
  assert.ok(alone.every((r) => r.rpm === 0));
  const run = runUp(assumedMotor, cutout, 3, 0.08);
  const opened = run.findIndex((r) => !r.closed);
  assert.ok(opened > 0 && run[opened - 1].rpm < cutout);
  assert.ok(run[opened].rpm >= cutout);
  assert.ok(run.slice(0, opened).every((r) => r.aux_A > 0));
  assert.ok(run.slice(opened).every((r) => r.aux_A === 0 && !r.closed));
  // It settles where the main winding alone balances the fan.
  const end = run.at(-1)!.rpm;
  assert.ok(end > 1400 && end < sync, String(end));
  const motor = splitPhasePoint({ ...assumedMotor, aux: false }, end);
  close(motor.torque_Nm, 3 * (end / sync) ** 2, 1e-6);
});

test("the wound-field motor inherits the permanent-magnet stator", () => {
  assert.deepEqual(stator, {
    ohms: 0.04,
    henry: 0.0003,
    pairs: 4,
    linkage_Wb: 0.072,
  });
  // 3,000 rpm is 100π rad/s. At 6 A of field K = 4 × 0.072 = 0.288, so
  // 43.2 N·m needs iq = 43.2 / (1.5 × 0.288) = 100 A and no d-axis current.
  const base = {
    rpm: 3000,
    torque_Nm: 43.2,
    field_A: 6,
    fieldOhms: 8,
    link_V: 400,
    limit_A: 280,
  };
  const point = woundFieldPoint(base);
  close(point.iq, 100);
  assert.equal(point.id, 0);
  close(point.E, 28.8 * Math.PI); // 100π × 0.288
  close(point.vd, -12 * Math.PI); // −X·iq with X = 100π × 4 × 0.0003
  close(point.vq, 4 + 28.8 * Math.PI); // R·iq + E
  close(point.stator_W, 600); // 1.5 × 0.04 × 100²
  close(point.rotor_W, 288); // 6² × 8
  close(point.field_V, 48);
  close(point.shaft_W, 4320 * Math.PI); // 43.2 × 100π
  close(point.terminal_W, 4320 * Math.PI + 600);
  close(point.input_W, 4320 * Math.PI + 888);

  // Half the field needs twice the q-axis current: four times the stator
  // loss and a quarter of the rotor loss.
  const half = woundFieldPoint({ ...base, field_A: 3 });
  close(half.iq, 200);
  close(half.stator_W, 2400);
  close(half.rotor_W, 72);
  // Twice the field: half the current, four times the rotor loss.
  const twice = woundFieldPoint({ ...base, field_A: 12 });
  close(twice.iq, 50);
  close(twice.rotor_W, 1152);
  // No field, no torque, and the bench says so.
  const none = woundFieldPoint({ ...base, field_A: 0 });
  assert.equal(none.torque_Nm, 0);
  assert.ok(none.short);
});

test("d-axis current is the least that fits the voltage circle", () => {
  // With R = 0 and X = 1 Ω: vd = −iq and vq = E + id. For E = 140 V and
  // iq = 60 A a 100 V limit needs (140 + id)² + 60² = 100², so id = −60 A.
  const weak = fieldOriented(100, 1000, 0, 1, 140, 1, 90);
  close(weak.iq, 60);
  close(weak.id, -60);
  // An 80 A current limit meets that circle where 280·id + 19600 = 3600:
  // id = −400/7 A and iq = √(80² − id²).
  const capped = fieldOriented(100, 80, 0, 1, 140, 1, 90);
  close(capped.id, -400 / 7, 1e-9);
  close(capped.iq, Math.sqrt(6400 - (400 / 7) ** 2), 1e-9);
  // Inside the voltage limit nothing is spent on the d-axis.
  assert.deepEqual(fieldOriented(100, 1000, 0, 1, 60, 1, 90), {
    id: 0,
    iq: 60,
    wanted: 60,
    unavailable: false,
  });
  // A 300 V back EMF needs −200 A just to idle. 150 A cannot do it.
  assert.ok(fieldOriented(100, 150, 0, 1, 300, 1, 90).unavailable);
});

test("the classic V-curve has its floor at unity power factor", () => {
  // R = 0, X = 1 Ω, V = E = 100 V: iq = V·sin δ / X = 50 A means δ = 30°.
  // The current is the chord 2 × 100 × sin 15° and lags V by 15°.
  const equal = fixedVoltagePoint(100, 0, 1, 100, 1, 75);
  close(equal.delta, Math.PI / 6);
  close(equal.iq, 50);
  close(equal.amps, 200 * Math.sin(Math.PI / 12));
  close(equal.powerFactor, Math.cos(Math.PI / 12));
  // Unity factor with 50 A: E = √(100² + 50²) and iq = 50·cos δ with
  // tan δ = 0.5, so the torque is 1.5 × 50 × 2/√5.
  const unity = fixedVoltagePoint(
    100,
    0,
    1,
    Math.sqrt(12500),
    1,
    150 / Math.sqrt(5),
  );
  close(unity.amps, 50);
  close(unity.powerFactor, 1);
  // The same shaft power with weaker or stronger excitation costs more.
  for (const E of [90, 135]) {
    const K = E / Math.sqrt(12500); // same speed, so torque scales with K·iq
    const other = fixedVoltagePoint(100, 0, 1, E, K, 150 / Math.sqrt(5));
    assert.ok(other.amps > 50 && !other.pulledOut, String(other.amps));
  }
  // More than V/X of q-axis current is past pull-out.
  assert.ok(fixedVoltagePoint(100, 0, 1, 100, 1, 1.5 * 101).pulledOut);
});

test("rotor excitation is compared fairly with the magnet motor", () => {
  const base = {
    rpm: 11000,
    torque_Nm: 20,
    field_A: 6,
    fieldOhms: 8,
    link_V: 400,
    limit_A: 280,
  };
  // Same flux, same stator: the existing solver returns the same currents,
  // also with no load, where both must weaken the field just to idle.
  for (const [rpm, torque_Nm] of [
    [11000, 20],
    [3000, 43.2],
    [12500, 0],
    [0, 60],
  ]) {
    const mine = woundFieldPoint({ ...base, rpm, torque_Nm });
    const theirs = magnetPoint({ ...base, rpm, torque_Nm });
    close(mine.id, theirs.id, 1e-6);
    close(mine.iq, theirs.iq, 1e-6);
    close(mine.stator_W, theirs.loss_W, 1e-6);
  }
  assert.ok(magnetPoint({ ...base, rpm: 12500, torque_Nm: 0 }).id < -50);

  // At 1,000 rpm the voltage is far away, and the total loss
  // 1.5·R·(T / 1.5·k·If)² + Rf·If² with k = 0.288 / 6 is least at
  // If⁴ = 1.5 × 0.04 × (20 / 0.072)² / 8, where both parts are equal.
  const slow = { ...base, rpm: 1000 };
  const best = bestField(slow, 30);
  const closed = Math.pow((0.06 * (20 / 0.072) ** 2) / 8, 0.25);
  close(best.field_A, closed, 1e-5);
  close(best.loss_W, 2 * 8 * closed ** 2, 1e-9);

  // At 11,000 rpm a lower field beats the magnet on copper loss even
  // after paying for the rotor, and the matched field does not.
  const fast = bestField(base);
  const magnet = magnetPoint(base);
  assert.ok(fast.field_A < 6 && fast.loss_W < magnet.loss_W);
  assert.ok(woundFieldPoint(base).loss_W > magnet.loss_W);
  close(woundFieldPoint(base).loss_W - magnet.loss_W, 288, 1e-6);
});

test("two standing waves make one travelling wave", () => {
  // k = 9 waves / 25 mm = 360 rad/m. At 40 kHz the wave runs round the
  // ring at ω/k = wavelength × frequency.
  const drive = { hz: 40000, amp_m: 1e-6, lag: Math.PI / 2 };
  const wavelength = (2 * Math.PI * ring.radius_m) / ring.waves;
  const wave = travelling(drive);
  close(wave.forward_m, 1e-6);
  assert.ok(wave.backward_m < 1e-21);
  close(wave.wave_m_s, wavelength * 40000);
  // Crest speed ω·lever·k·A = 2π × 40000 × 0.0025 × 360 × 10⁻⁶ m/s, against
  // the wave. At a 25 mm radius that is exactly 86.4 rpm.
  close(wave.crest_m_s, -2 * Math.PI * 0.036);
  close(
    frictionDrive(drive, { preload_N: 0, mu: 0.2, rpm: 0 }).ideal_rpm,
    86.4,
  );
  // The path of a surface point has semi-axes A and lever·k·A = 0.9·A.
  close(wave.area_m2, 0.9 * Math.PI * 1e-12);

  // A crest passes x = 0 at t = 0. A quarter period later the surface
  // there is level and displaced 0.9·A backwards.
  close(deflection(drive, 0, 0), 1e-6);
  const later = surfacePoint(drive, 0, 0.25 / 40000);
  assert.ok(Math.abs(later.w_m) < 1e-21);
  close(later.u_m, -0.9e-6);
  // The same crest has moved a quarter wavelength towards +x.
  close(deflection(drive, wavelength / 4, 0.25 / 40000), 1e-6);

  // In phase the two add to a standing wave of height √2·A: equal parts
  // forwards and backwards, and no enclosed path.
  const standing = travelling({ ...drive, lag: 0 });
  close(standing.forward_m, 1e-6 / Math.SQRT2);
  close(standing.backward_m, 1e-6 / Math.SQRT2);
  assert.equal(standing.net_m, 0);
  assert.equal(standing.area_m2, 0);
  // Reversed sequence: all of it travels backwards.
  const back = travelling({ ...drive, lag: -Math.PI / 2 });
  close(back.backward_m, 1e-6);
  close(back.crest_m_s, 2 * Math.PI * 0.036);
  // At 30° the powers differ by sin 30° = ½ of their sum.
  const part = travelling({ ...drive, lag: Math.PI / 6 });
  close(part.forward_m ** 2 - part.backward_m ** 2, 0.5e-12);
  close(part.forward_m ** 2 + part.backward_m ** 2, 1e-12);
  close(part.drift_m_s, 0.5 * wavelength * 40000);

  // The numerical routes agree at an awkward lag.
  const odd = { hz: 31000, amp_m: 1.7e-6, lag: 0.7 };
  const numeric = measured(odd),
    exact = travelling(odd);
  close(numeric.forward_m / exact.forward_m, 1, 1e-9);
  close(numeric.backward_m / exact.backward_m, 1, 1e-9);
  close(numeric.drift_m_s / exact.drift_m_s, 1, 1e-5);
  close(numeric.crest_m_s / exact.crest_m_s, 1, 1e-5);
  for (const a of numeric.area_m2) close(a / exact.area_m2, 1, 1e-5);
});

test("the assumed friction drive has hand-checkable corners", () => {
  const drive = { hz: 40000, amp_m: 1e-6, lag: Math.PI / 2 };
  const V = 2 * Math.PI * 0.036; // crest speed, m/s
  // A preload of 2·stiffness·r·A = 500 N makes the lining touch exactly
  // half of each wavelength, with pressure ∝ cos ψ.
  const half = (rpm: number) =>
    frictionDrive(drive, { preload_N: 500, mu: 0.2, rpm });
  close(half(0).contact, 0.5, 1e-9);
  // At rest the whole patch outruns the rotor: μ·N·r = 0.2 × 500 × 0.025.
  close(half(0).stall_Nm, 2.5);
  close(half(0).torque_Nm, 2.5);
  // Free speed: the driving share sin ψ reaches ½ at 30°, where the
  // stator moves at V·cos 30°.
  close(half(0).free_rpm, 86.4 * Math.cos(Math.PI / 6), 1e-9);
  assert.ok(Math.abs(half(half(0).free_rpm).torque_Nm) < 1e-9);
  // At V·cos 60° = 43.2 rpm the split is at 60°: force μN(2·sin 60° − 1).
  const mid = half(43.2);
  close(mid.torque_Nm, 2.5 * (Math.sqrt(3) - 1), 1e-9);
  // Stator power μNV·(2H(60°) − H(90°)) with H(ψ) = ψ/2 + sin 2ψ / 4.
  const H = (a: number) => a / 2 + Math.sin(2 * a) / 4;
  close(mid.stator_W, 100 * V * (2 * H(Math.PI / 3) - H(Math.PI / 2)), 1e-9);
  close(mid.shaft_W, 100 * (Math.sqrt(3) - 1) * (V / 2), 1e-9);
  close(mid.heat_W, mid.stator_W - mid.shaft_W);
  const sums = patchSums(drive, { preload_N: 500, mu: 0.2, rpm: 43.2 });
  close(sums.preload_N, 500, 1e-6);
  close(sums.heat_W, mid.heat_W, 1e-3);

  // Twice the flattening preload of 2π × 250 N: the troughs drag, and the
  // stall force settles at μ·4·stiffness·r·A = μ·N/π whatever the preload.
  const flat = frictionDrive(drive, {
    preload_N: 1000 * Math.PI,
    mu: 0.2,
    rpm: 0,
  });
  assert.ok(flat.full);
  close(flat.stall_Nm, 0.2 * 1000 * 0.025, 1e-9);

  // No preload, no torque at any speed. Reversing the phase sequence and
  // the shaft together mirrors the torque.
  for (const rpm of [-50, 0, 50])
    assert.equal(
      frictionDrive(drive, { preload_N: 0, mu: 0.2, rpm }).torque_Nm,
      0,
    );
  const forward = frictionDrive(drive, { preload_N: 100, mu: 0.2, rpm: 70 });
  const mirrored = frictionDrive(
    { ...drive, lag: -Math.PI / 2 },
    { preload_N: 100, mu: 0.2, rpm: -70 },
  );
  close(mirrored.torque_Nm, -forward.torque_Nm);
  close(mirrored.free_rpm, -forward.free_rpm);
  // With no vibration the lining is a plain brake of μ·N·r.
  const still = { ...drive, amp_m: 0 };
  close(
    frictionDrive(still, { preload_N: 100, mu: 0.2, rpm: 10 }).torque_Nm,
    -0.5,
  );
  assert.equal(
    frictionDrive(still, { preload_N: 100, mu: 0.2, rpm: 0 }).torque_Nm,
    0,
  );
});

test("piston forces add up to pressure times displacement", () => {
  // Seven 14 mm pistons on a 28 mm pitch radius, plate tilted 18°:
  // stroke 2 × 28 × tan 18° mm, volume = 7 × (π·14²/4) × stroke.
  const volume =
    7 * ((Math.PI * 0.014 ** 2) / 4) * 0.056 * Math.tan(Math.PI / 10);
  close(displacement_m3, volume);
  assert.equal((displacement_m3 * 1e6).toFixed(2), "19.61"); // cm³ per turn
  const turn = turnOfPistons(100e5);
  close(turn.work_J, 100e5 * volume, 1e-6);
  // With an odd number of pistons the pressure side holds either three or
  // four, and the torque is the mean × (π/14)·cos φ / sin(π/14) for φ
  // within ±π/14: a ripple from cos(π/14) to 1 of the peak.
  const mean = (100e5 * volume) / (2 * Math.PI);
  const peak = (mean * (Math.PI / 14)) / Math.sin(Math.PI / 14);
  close(turn.high_Nm, peak, 1e-6);
  // The trough is a sharp corner between samples, so it is found less finely.
  close(turn.low_Nm, peak * Math.cos(Math.PI / 14), 3e-4);
  // One piston a quarter turn into its stroke, with three more helping.
  assert.ok(pistonTorque(100e5, 0) > 0);
  assert.equal(pistonTorque(0, 1), 0);
});

test("leakage costs speed and friction costs torque", () => {
  const d = displacement_m3 / (2 * Math.PI); // m³ per radian
  const base = {
    pump_rpm: 1000,
    stroke: 1,
    load_Nm: 30,
    leak: 0,
    friction: 0,
    relief_Pa: 400e5,
    drag: 0,
  };
  // No losses: equal displacements turn at equal speed, and the pressure
  // is the load torque over the volume per radian.
  const ideal = transmissionPoint(base);
  close(ideal.rpm, 1000);
  close(ideal.pressure_Pa, 30 / d);
  close(ideal.pump_Nm, 30);
  close(ideal.motor, 1);
  // Half stroke: half the speed at the same pressure, half the pump torque.
  const half = transmissionPoint({ ...base, stroke: 0.5 });
  close(half.rpm, 500);
  close(half.pressure_Pa, 30 / d);
  close(half.pump_Nm, 15);
  // Reverse stroke mirrors it. Neutral stops it.
  close(transmissionPoint({ ...base, stroke: -0.5 }).rpm, -500);
  close(transmissionPoint({ ...base, stroke: -0.5 }).pressure_Pa, -30 / d);
  assert.equal(transmissionPoint({ ...base, stroke: 0 }).rpm, 0);

  // Leakage sized to pass a tenth of the pump flow at this pressure:
  // the motor loses a tenth of its speed and none of its torque.
  const flow = (d * 1000 * Math.PI) / 30;
  const leaky = transmissionPoint({ ...base, leak: (0.1 * flow) / (30 / d) });
  close(leaky.rpm, 900);
  close(leaky.volumetric, 0.9);
  close(leaky.mechanical, 1);
  close(leaky.shaft_Nm, 30);
  close(leaky.leak_W, 0.1 * ideal.pump_W);

  // Friction of a fifth of ideal torque: full speed, but the pressure
  // rises to 30 / 0.8 N·m worth and the pump works that much harder.
  const stiff = transmissionPoint({ ...base, friction: 0.2 });
  close(stiff.rpm, 1000);
  close(stiff.ideal_Nm, 37.5);
  close(stiff.mechanical, 0.8);
  close(stiff.pump_Nm, 37.5);
  close(stiff.friction_W, 7.5 * ((1000 * Math.PI) / 30));

  // Both together, with the leak resized for the higher pressure.
  const both = transmissionPoint({
    ...base,
    friction: 0.2,
    leak: (0.1 * flow) / (37.5 / d),
  });
  close(both.volumetric, 0.9);
  close(both.mechanical, 0.8);
  close(both.motor, 0.72);
  close(both.overall, 0.72);
});

test("the relief valve and leakage each set a limit", () => {
  const d = displacement_m3 / (2 * Math.PI);
  const base = {
    pump_rpm: 1000,
    stroke: 1,
    load_Nm: 30,
    leak: 0,
    friction: 0,
    relief_Pa: 400e5,
    drag: 0,
  };
  const flow = (d * 1000 * Math.PI) / 30;
  // A load needing twice the relief pressure: the motor stands still,
  // holds the relief torque and the whole pump flow crosses the valve.
  const blocked = transmissionPoint({ ...base, load_Nm: 2 * 400e5 * d });
  assert.ok(blocked.relief);
  assert.equal(blocked.rpm, 0);
  close(blocked.pressure_Pa, 400e5);
  close(blocked.shaft_Nm, 400e5 * d);
  close(blocked.reliefFlow, flow);
  close(blocked.relief_W, 400e5 * flow);
  close(blocked.pump_W, 400e5 * flow);

  // Near neutral the leak passes the whole pump flow below the pressure
  // the load needs. Here the leak takes 10% of full flow at load pressure,
  // so 5% stroke only builds half of that pressure.
  const leak = (0.1 * flow) / (30 / d);
  const creeping = transmissionPoint({ ...base, leak, stroke: 0.05 });
  assert.ok(creeping.stalled && !creeping.relief);
  assert.equal(creeping.rpm, 0);
  close(creeping.pressure_Pa, 15 / d);
  close(creeping.shaft_Nm, 15);
  // Just past the dead band of 10% stroke the motor starts to turn.
  assert.equal(transmissionPoint({ ...base, leak, stroke: 0.1 }).rpm, 0);
  close(transmissionPoint({ ...base, leak, stroke: 0.11 }).rpm, 10);
});

// Four vanes in a 30 mm bore with the rotor 4 mm off centre. The inlet
// closes at 90° and the exhaust opens at 180°, so a chamber is released
// the moment it is cut off and the air never expands.
const blunt: VaneMotor = {
  vanes: 4,
  offset_m: 0.004,
  supply_Pa: 7e5,
  exhaust_Pa: 1e5,
  closes: Math.PI / 2,
  opens: Math.PI,
  rpm: 1200,
  port: 0,
};

test("vane reach and chamber volumes follow the offset circle", () => {
  // The vane is flush at the seal, out by 2e opposite it, and at a right
  // angle it reaches √(R² − e²) by Pythagoras.
  close(reach(blunt, 0), 0.026);
  close(reach(blunt, Math.PI), 0.034);
  close(reach(blunt, Math.PI / 2), Math.sqrt(0.03 ** 2 - 0.004 ** 2));
  // The whole crescent is π(R² − r²) = π × (900 − 676) mm², half of it on
  // each side of the line through both centres.
  close(crescent(blunt, 2 * Math.PI), Math.PI * 224e-6);
  close(crescent(blunt, Math.PI), Math.PI * 112e-6);
  close(crescentBySteps(blunt, 1.3), crescent(blunt, 1.3), 1e-7);
  let total = 0;
  for (let i = 0; i < 4; i++) total += chamberVolume(blunt, (i * Math.PI) / 2);
  close(total, 0.04 * Math.PI * 224e-6); // 28.15 cm³ in a 40 mm long frame
  assert.equal((total * 1e6).toFixed(2), "28.15");
  // Mirror-image chambers either side of the widest point are equal.
  close(chamberVolume(blunt, Math.PI / 2), chamberVolume(blunt, Math.PI));
});

test("equal pressure gives no torque, and unexpanded air gives Δp·V", () => {
  const even = evenPressure(blunt, 7e5, 0.4);
  assert.ok(even.largest_Nm > 1);
  assert.ok(Math.abs(even.sum_Nm) < 1e-12 * even.largest_Nm);
  assert.ok(Math.abs(even.turn_J) < 1e-12 * even.largest_Nm);

  // Each chamber fills to V at 7 bar and is pushed out at 1 bar: 6 bar × V
  // of work, four times a turn.
  const V = chamberVolume(blunt, Math.PI / 2);
  const point = vaneMotorPoint(blunt);
  close(point.cut_m3, V);
  close(point.release_m3, V);
  close(point.ratio, 1);
  close(point.work_J, 6e5 * V);
  close(point.torque_Nm, (4 * 6e5 * V) / (2 * Math.PI));
  close(point.shaft_W, 4 * 6e5 * V * 20); // 1,200 rpm is 20 turns a second
  // The vane forces, summed with no reference to p·dV, agree.
  close(turnOfVanes(blunt, 7e5).mean_Nm, point.torque_Nm, 1e-4);
  // Air drawn: four chambers of 7 bar air a turn, measured at 1.01325 bar.
  close(point.freeAir_m3_s, (4 * V * 20 * 7e5) / air.atmosphere_Pa);
  assert.equal(frame.length_m, 0.04);
});

test("expansion, cut-off and inlet loss shape the vane motor's work", () => {
  // Six vanes, cut off at 50°, released when the leading vane is at 200°.
  const m: VaneMotor = {
    ...blunt,
    vanes: 6,
    closes: (50 * Math.PI) / 180,
    opens: (200 * Math.PI) / 180,
  };
  const point = vaneMotorPoint(m);
  const Vc = chamberVolume(m, m.closes),
    Ve = chamberVolume(m, m.opens - Math.PI / 3);
  // Adiabatic: p·V^1.4 is constant from cut-off to release.
  close(point.release_Pa, 7e5 * (Vc / Ve) ** 1.4);
  close(
    chamberPressure(m, 1.6, 7e5) * chamberVolume(m, 1.6) ** 1.4,
    7e5 * Vc ** 1.4,
  );
  // Work = filling + expansion − exhaust:
  // p·Vc + (p·Vc − p_release·Ve) / 0.4 − p_exhaust·Ve.
  close(
    point.work_J,
    7e5 * Vc + (7e5 * Vc - point.release_Pa * Ve) / 0.4 - 1e5 * Ve,
  );
  close(turnOfVanes(m, 7e5).mean_Nm, point.torque_Nm, 2e-4);
  // Each litre of air does more than in the motor with no expansion.
  assert.ok(point.share > vaneMotorPoint(blunt).share);
  assert.ok(point.share < 1);

  // Supply pressure chosen to end the expansion exactly at 1 bar: the
  // chamber then gives m·cp·T·(1 − (p_e/p_s)^(2/7)), the ideal work.
  const matched = { ...m, supply_Pa: 1e5 * (Ve / Vc) ** 1.4 };
  const full = vaneMotorPoint(matched);
  close(full.release_Pa, 1e5);
  close(full.share, 1);
  close(
    full.work_J,
    3.5 * matched.supply_Pa * Vc * (1 - (1e5 / matched.supply_Pa) ** (2 / 7)),
  );

  // An inlet loss sized to drop 1 bar at this filling rate.
  const rate = (6 * Vc * 1200) / 60;
  const throttled = vaneMotorPoint({ ...m, port: 1e5 / rate ** 2 });
  close(throttled.fill_Pa, 6e5);
  assert.ok(throttled.torque_Nm < point.torque_Nm);
  // At rest there is no flow and so no loss.
  close(
    vaneMotorPoint({ ...m, port: 1e5 / rate ** 2, rpm: 0 }).torque_Nm,
    point.torque_Nm,
  );
});
