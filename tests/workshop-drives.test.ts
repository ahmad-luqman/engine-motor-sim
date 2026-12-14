import test from "node:test";
import { strict as assert } from "node:assert";
import { defaults, getMachine, type Params } from "../src/sim/catalog";
import { rpmRad } from "../src/sim/common";
import { motor } from "../src/sim/electric";
import {
  mtpa,
  presetDrag,
  salientBaseRpm,
  salientDrive,
  salientPmDrive,
  salientTorque,
  salientVolts,
  voltageEllipse,
  voltageSlice,
  type SalientMachine,
} from "../src/sim/workshop/benches/salient-pm-drive";
import {
  airgapShear,
  boreField,
  dqTorque,
  fluxLinkage,
  measuredWindingFactor,
  shearTorque,
  winding,
  type GapMachine,
} from "../src/sim/workshop/benches/airgap-shear";
import {
  energy_J,
  excitation,
  measuredFrequency,
  naturalFrequency,
  relaxedLag,
  restAngle,
  simulate,
  canStart,
  singleStep,
  startLimit,
  staticLag,
  stepperMotor,
  stepperTorque,
  stepsPerTurn,
  walk,
  type Stepper,
} from "../src/sim/workshop/benches/stepper-motor";
import {
  corners,
  inductance,
  inductanceSlope,
  phaseTorque,
  strokeEnergy,
  strokeWork_J,
  switchedReluctance,
  torqueWave,
  totalTorque,
  type SrmMachine,
} from "../src/sim/workshop/benches/switched-reluctance";
import {
  axialFluxMotor,
  bestRatio,
  discTorque,
  discTorqueClosed,
  drumTorque,
  overRing,
  shearStress,
  type DiscMachine,
} from "../src/sim/workshop/benches/axial-flux-motor";
import {
  accelerationRun,
  activeArea,
  beltFactor,
  cornerSpeed,
  drivePoint,
  linearMotor,
  linkage,
  shearThrust,
  synchronousSpeed,
  thrustConstant,
  topSpeed,
  waveSpeed,
  type LinearMotor,
} from "../src/sim/workshop/benches/linear-motor";
import { drives } from "../src/sim/workshop/slices/drives";
import { verifyBench } from "./workshopHarness";

for (const bench of drives) verifyBench(bench);

const close = (a: number, b: number, eps: number, note = "") =>
  assert.ok(Math.abs(a - b) <= eps, `${note} ${a} vs ${b}`);

test("the drives slice lists its benches in order", () => {
  assert.deepEqual(
    drives.map((b) => b.id),
    [
      "salient-pm-drive",
      "motor-calibration",
      "airgap-shear",
      "switched-reluctance",
      "stepper-motor",
      "axial-flux-motor",
      "linear-motor",
    ],
  );
  assert.equal(salientPmDrive.related, "pmsm");
  assert.equal(airgapShear.related, "pmsm");
  assert.equal(switchedReluctance.related, undefined);
  assert.equal(stepperMotor.family, "Motors and drives");
  assert.equal(axialFluxMotor.family, "Motors and drives");
  assert.equal(linearMotor.family, "Motors and drives");
  assert.equal(new Set(drives.map((b) => b.id)).size, drives.length);
});

// The PM preset at its stock 65% command with 25 °C copper windings:
// R = 0.04·(1 + 0.00393·5) = 0.040786 Ω, λ = 0.072 Wb, p = 4, L = 0.3 mH,
// 400 V DC link (230.94 V peak phase) and a 280 A limit.
const round: SalientMachine = {
  pairs: 4,
  flux_Wb: 0.072,
  Ld_H: 0.3e-3,
  Lq_H: 0.3e-3,
  R_ohm: 0.04 * (1 + 0.00393 * 5),
  bus_V: 400,
  limit_A: 280,
};
const salient: SalientMachine = { ...round, Lq_H: 0.6e-3 };

test("with Ld = Lq the salient drive reproduces the PM preset's 68.57 N·m at 8,000 rpm", () => {
  const point = salientDrive(round, 8000, 0.65 * 280);
  // docs/PHYSICS.md quotes −113.4 A on d, 182 A on q and 68.57 N·m after
  // drag. Electromagnetic torque is 1.5·4·0.072·182 = 78.624 N·m and the
  // preset's drag is 0.012·8000·π/30 = 10.053 N·m.
  close(point.iq_A, 182, 1e-9);
  assert.equal(point.id_A.toFixed(1), "-113.4");
  close(point.torque_Nm, 78.624, 1e-9);
  close(presetDrag * 8000 * rpmRad, 10.053, 5e-4);
  assert.equal(point.shaft_Nm.toFixed(2), "68.57");
  close(point.phase_V, 400 / Math.sqrt(3), 1e-9);
  assert.equal(point.base_rpm.toFixed(0), "5944");
  close(point.reluctance_Nm, 0, 0);

  // The same figures straight from the existing solver, at several speeds
  // and commands, including the region where both limits bind.
  const m = getMachine("pmsm");
  for (const throttle of [0, 35, 65, 100])
    for (let rpm = 0; rpm <= 12500; rpm += 500) {
      const p = { ...defaults(m), weakening: 1, throttle };
      const reference = motor(m, p, rpm, 25),
        drive = reference.field!.drive!;
      const mine = salientDrive(round, rpm, (280 * throttle) / 100);
      const at = `${throttle}% at ${rpm} rpm`;
      close(mine.shaft_Nm, reference.torque, 1e-7, at);
      close(mine.id_A, drive.id_A, 1e-4, at);
      close(mine.iq_A, drive.iq_A, 1e-6, at);
      close(mine.copper_W, reference.heat, 1e-3, at);
      close(mine.input_W, reference.input, 1e-3, at);
      close(mine.base_rpm, drive.base_rpm, 1e-7, at);
      assert.equal(mine.open, drive.off || drive.unavailable, at);
      // The boundary is the preset's circle: equal axes, same centre.
      if (rpm > 0) {
        const e = voltageEllipse(round, rpm);
        close(e.major_A / e.minor_A, 1, 1e-12, at);
        close(e.major_A, drive.radius_A, 1e-9, at);
        close(e.centerD_A, drive.centerD_A, 1e-9, at);
        close(e.centerQ_A, drive.centerQ_A, 1e-9, at);
      }
    }
});

test("saliency adds reluctance torque along the MTPA line", () => {
  // Ld − Lq = −0.3 mH at 182 A:
  // id = (−λ + √(λ² + 8·ΔL²·I²)) / (4·ΔL)
  //    = (−0.072 + √(0.005184 + 0.0238493)) / (−0.0012) = −81.99 A
  // iq = √(182² − 81.99²) = 162.48 A
  // T  = 6·(0.072·162.48 + 0.0003·81.99·162.48) = 94.17 N·m
  const best = mtpa(salient, 182);
  close(best.id, -81.99, 0.005);
  close(best.iq, 162.48, 0.005);
  close(salientTorque(salient, best.id, best.iq), 94.17, 0.005);
  // Tangency: stepping along the current circle changes nothing to first order.
  const angle = Math.atan2(best.iq, best.id);
  for (const step of [-1e-4, 1e-4])
    assert.ok(
      salientTorque(
        salient,
        182 * Math.cos(angle + step),
        182 * Math.sin(angle + step),
      ) < salientTorque(salient, best.id, best.iq),
    );
  // Without saliency the best angle is pure q-axis current.
  assert.equal(mtpa(round, 182).id, 0);
  assert.equal(mtpa(round, 182).iq, 182);
  // Inverse saliency (Ld > Lq) leans the other way by symmetry of the formula.
  close(mtpa({ ...round, Ld_H: 0.6e-3 }, 182).id, 81.99, 0.005);
  // Below base speed the drive sits on that point and uses no more current.
  const slow = salientDrive(salient, 2000, 182);
  close(slow.id_A, best.id, 1e-12);
  close(slow.current_A, 182, 1e-9);
  assert.ok(!slow.weakening && !slow.limited);
});

test("without resistance the voltage boundary is the textbook ellipse", () => {
  // (Ld·id + λ)² + (Lq·iq)² = (V/ωe)². Centre −λ/Ld = −240 A on the d-axis,
  // semi-axes V/(ωe·Ld) and V/(ωe·Lq), so their ratio is Lq/Ld = 2.
  const ideal = { ...salient, R_ohm: 0 };
  const we = 6000 * rpmRad * 4,
    V = 400 / Math.sqrt(3);
  const e = voltageEllipse(ideal, 6000);
  close(e.centerD_A, -240, 1e-9);
  close(e.centerQ_A, 0, 1e-12);
  close(e.major_A, V / (we * 0.3e-3), 1e-9);
  close(e.minor_A, V / (we * 0.6e-3), 1e-9);
  close(e.major_A / e.minor_A, 2, 1e-12);
  close(voltageSlice(ideal, 6000, -240)!.high, V / (we * 0.6e-3), 1e-9);
  assert.equal(voltageSlice(ideal, 6000, 80), undefined);
  // Base speed is where the MTPA point's flux linkage needs the whole voltage.
  const best = mtpa(ideal, 182);
  const linkage = Math.hypot(0.3e-3 * best.id + 0.072, 0.6e-3 * best.iq);
  close(salientBaseRpm(ideal, 182), V / linkage / 4 / rpmRad, 1e-9);
  // Every boundary point of the general ellipse sits exactly on the limit.
  const real = voltageEllipse(salient, 9000);
  for (let i = 0; i < 12; i++) {
    const [d, q] = real.point(i * 0.5);
    close(salientVolts(salient, 9000, d, q).phase, V, 1e-9);
  }
});

test("the salient drive respects both limits and is continuous through base speed", () => {
  const machines: SalientMachine[] = [
    salient,
    { ...salient, Lq_H: 1.2e-3 },
    { ...salient, bus_V: 100, R_ohm: 0.3, limit_A: 500 },
    { ...salient, flux_Wb: 0.15, Ld_H: 0.1e-3, Lq_H: 0.4e-3 },
    { ...salient, flux_Wb: 0.03, Ld_H: 1e-3, Lq_H: 4e-3, limit_A: 50 },
    { ...round, Ld_H: 0.6e-3 }, // inverse saliency
  ];
  for (const m of machines)
    for (const fraction of [0.2, 0.65, 1]) {
      const command = fraction * m.limit_A;
      let previous = Infinity;
      for (let rpm = 0; rpm <= 12500; rpm += 125) {
        const r = salientDrive(m, rpm, command);
        const at = `${JSON.stringify(m)} ${command} A ${rpm} rpm`;
        assert.ok(r.current_A <= m.limit_A * (1 + 1e-12), at);
        if (!r.open) assert.ok(r.phase_V <= r.limit_V * (1 + 1e-9), at);
        assert.ok(r.iq_A >= 0 && r.torque_Nm >= 0, at);
        assert.ok(r.torque_Nm <= r.wanted_Nm * (1 + 1e-9), at);
        // The feasible region shrinks with speed, so torque never rises.
        assert.ok(r.torque_Nm <= previous + 1e-6, at);
        previous = r.torque_Nm;
        close(r.copper_W, r.input_W - r.torque_Nm * rpm * rpmRad, 1e-6, at);
        // A coarse search of the allowed currents finds nothing better.
        if (rpm % 1000 === 0) {
          let best = 0;
          for (let i = 1; i <= 40; i++)
            for (let j = 0; j <= 80; j++) {
              const d = ((m.limit_A * i) / 40) * Math.cos((j * Math.PI) / 80),
                q = ((m.limit_A * i) / 40) * Math.sin((j * Math.PI) / 80);
              if (salientVolts(m, rpm, d, q).phase <= r.limit_V)
                best = Math.max(best, salientTorque(m, d, q));
            }
          assert.ok(
            r.torque_Nm >= Math.min(r.wanted_Nm, best) * (1 - 1e-9),
            at + ` best ${best}`,
          );
          if (r.limited) close(r.torque_Nm, r.most_Nm, 1e-9, at);
        }
      }
      const base = salientBaseRpm(m, command);
      // With no voltage margin even at standstill there is no MTPA region.
      if (base === 0) continue;
      const before = salientDrive(m, base - 1e-3, command),
        after = salientDrive(m, base + 1e-3, command);
      assert.ok(!before.weakening && !before.limited, `base ${base}`);
      close(before.torque_Nm, after.torque_Nm, 1e-4);
      close(before.current_A, after.current_A, 1e-3);
      close(before.copper_W, after.copper_W, 0.05);
      close(salientDrive(m, base, command).phase_V, before.limit_V, 1e-7);
    }
  // A drive asked for nothing, or one that cannot hold its EMF, is open.
  assert.ok(salientDrive(salient, 8000, 0).off);
  const weak = {
    ...round,
    bus_V: 100,
    limit_A: 10,
    flux_Wb: 0.18,
    Ld_H: 1e-4,
    Lq_H: 1e-4,
  };
  const lost = salientDrive(weak, 12500, 10);
  assert.ok(lost.unavailable && lost.torque_Nm === 0 && lost.copper_W === 0);
  assert.ok(lost.phase_V > lost.limit_V);
});

// The air-gap bench at its defaults: 4 pole pairs, 2 slots per pole per
// phase, coils one slot short of a pole pitch, 2 turns per coil, a 50 mm
// rotor with a 0.8 mm gap, 110 mm long, 0.88 T at mid-gap.
const gapMachine: GapMachine = {
  pairs: 4,
  perPolePhase: 2,
  shortSlots: 1,
  turnsPerCoil: 2,
  rotor_m: 0.05,
  gap_m: 0.0008,
  length_m: 0.11,
  peak_T: 0.88,
};

test("the winding factor is the product of distribution, pitch and slot-spread factors", () => {
  // Slot pitch 30° electrical. kd = sin 30° / (2·sin 15°) = 0.965926,
  // kp = sin(5/6 · 90°) = 0.965926, ks = sin 15° / (π/12) = 0.988616.
  const w = winding(gapMachine);
  close(w.kd, 0.965926, 5e-7);
  close(w.kp, 0.965926, 5e-7);
  close(w.ks, 0.988616, 5e-7);
  close(w.kw, 0.922391, 5e-7);
  assert.equal(w.slots, 48); // 6·p·q
  assert.equal(w.turns, 32); // 2·p·q coils per phase × 2 turns
  // One slot per pole per phase, full pitch: a uniform 60° belt, 3/π.
  const plain = { ...gapMachine, perPolePhase: 1, shortSlots: 0 };
  close(winding(plain).kw, 3 / Math.PI, 1e-12);
  // The Fourier projection of the actual slot currents agrees in every case.
  for (const perPolePhase of [1, 2, 3, 4])
    for (const shortSlots of [0, 1, 2])
      for (const pairs of [1, 4, 6]) {
        const m = { ...gapMachine, pairs, perPolePhase, shortSlots };
        close(measuredWindingFactor(m), winding(m).kw, 1e-9);
      }
});

test("integrated air-gap shear matches 1.5·p·λ·iq and the hand calculation", () => {
  // Bore field from the probe: 0.88·(50.4/50.8)/cosh(4·ln(50.4/50.8)) = 0.872635 T.
  const B = boreField(gapMachine, 0, 0);
  close(B, 0.872635, 5e-7);
  // Flux per pole 2·B·r·l/p = 2·0.872635·0.0508·0.11/4 = 2.43814 mWb, so
  // λ = 0.922391·32·2.43814 mWb = 0.071965 Wb.
  close(fluxLinkage(gapMachine), 0.071965, 5e-7);
  // T = 1.5·4·0.071965·182 = 78.586 N·m.
  close(dqTorque(gapMachine, 182), 78.586, 5e-4);
  const shear = shearTorque(gapMachine, 0, 0, 182);
  close(shear.torque_Nm, 78.586, 5e-4);
  close(shear.torque_Nm, dqTorque(gapMachine, 182), 1e-9);
  // MIT 6.685 chapter 1: mean shear is half the product of the peak field
  // and peak current loading, K̂ = 3·kw·N·I/(π·r) = 100,982 A/m, so
  // ⟨τ⟩ = 0.5·0.872635·100,982 = 44,060 Pa and T = 2π·r²·l·⟨τ⟩.
  close(shear.mean_Pa, 44060, 1);
  close(
    shear.torque_Nm,
    2 * Math.PI * 0.0508 ** 2 * 0.11 * shear.mean_Pa,
    1e-9,
  );
  // Zero current, reversed current, and current on the d-axis only.
  assert.equal(shearTorque(gapMachine, 0, 0, 0).torque_Nm, 0);
  close(shearTorque(gapMachine, 0, 0, -182).torque_Nm, -shear.torque_Nm, 1e-12);
  close(shearTorque(gapMachine, 0, 182, 0).torque_Nm, 0, 1e-9);
  // 60° of current advance halves the torque: iq = I·cos 60°.
  close(
    shearTorque(gapMachine, 0, -182 * Math.sin(Math.PI / 3), 91).torque_Nm,
    shear.torque_Nm / 2,
    1e-9,
  );
  // Doubling the active length doubles the torque.
  close(
    shearTorque({ ...gapMachine, length_m: 0.22 }, 0, 0, 182).torque_Nm,
    2 * shear.torque_Nm,
    1e-9,
  );
});

test("air-gap shear is steady with rotor angle and reproduces the PM preset before drag", () => {
  for (const perPolePhase of [1, 2, 4])
    for (const shortSlots of [0, 2])
      for (const pairs of [1, 3, 6]) {
        const m = { ...gapMachine, pairs, perPolePhase, shortSlots };
        const expected = dqTorque(m, 150);
        for (const angle of [0, 0.123, 0.5, 1.7, 3.9, 6])
          close(shearTorque(m, angle, -60, 150).torque_Nm, expected, 1e-8);
      }
  // The PM preset at 8,000 rpm with field weakening carries id = −113.4 A
  // and iq = 182 A. Its electromagnetic torque is 1.5·4·0.072·182 =
  // 78.624 N·m, and 68.57 N·m remains after 10.053 N·m of drag.
  const m = getMachine("pmsm"),
    p: Params = { ...defaults(m), weakening: 1 };
  const reference = motor(m, p, 8000, 25),
    drive = reference.field!.drive!;
  const unit = {
    ...gapMachine,
    gap_m: p.gap / 1000,
    peak_T: reference.field!.flux,
    length_m: 1,
  };
  // One free dimension: the length that links the preset's 0.072 Wb.
  const sized = { ...unit, length_m: 0.072 / fluxLinkage(unit) };
  close(fluxLinkage(sized), 0.072, 1e-12);
  const shear = shearTorque(sized, 1, drive.id_A, drive.iq_A).torque_Nm;
  close(shear, 78.624, 1e-6);
  close(shear - presetDrag * 8000 * rpmRad, reference.torque, 1e-6);
  assert.equal((shear - presetDrag * 8000 * rpmRad).toFixed(2), "68.57");
});

// The 6/4 bench at its defaults: 60 mH aligned, 8 mH unaligned, a 30°
// stator pole arc and a 32° rotor pole arc.
const sr: SrmMachine = {
  aligned_H: 0.06,
  unaligned_H: 0.008,
  statorArc_deg: 30,
  rotorArc_deg: 32,
};

test("the reluctance motor's inductance profile follows the pole overlap", () => {
  // Overlap starts at 45° − (30° + 32°)/2 = 14° and is complete at
  // 45° − (32° − 30°)/2 = 44°. The profile mirrors about 45°.
  assert.deepEqual(corners(sr), { rise: 14, full: 44, fall: 46, end: 76 });
  close(inductance(sr, 0), 0.008, 1e-15);
  close(inductance(sr, 16), 0.008 + (0.052 * 2) / 30, 1e-15); // 11.467 mH
  close(inductance(sr, 29), 0.034, 1e-15); // half way up
  close(inductance(sr, 45), 0.06, 1e-15);
  close(inductance(sr, 61), inductance(sr, 29), 1e-15);
  close(inductance(sr, 90 + 29), 0.034, 1e-15); // next rotor pole
  // Slope 52 mH over 30° = 0.0993127 H/rad, so 20 A gives
  // ½·400·0.0993127 = 19.8625 N·m, and −20 A gives the same.
  close(inductanceSlope(sr, 20), 0.0993127, 5e-8);
  assert.equal(inductanceSlope(sr, 5), 0);
  assert.equal(inductanceSlope(sr, 45), 0);
  close(inductanceSlope(sr, 60), -0.0993127, 5e-8);
  const fire = { amps: 20, on_deg: 14, off_deg: 44 };
  close(phaseTorque(sr, fire, 20), 19.8625, 5e-5);
  close(phaseTorque(sr, { ...fire, amps: -20 }, 20), 19.8625, 5e-5);
  assert.equal(phaseTorque(sr, fire, 10), 0); // not yet switched on
  // Doubling the current quadruples the torque.
  close(phaseTorque(sr, { ...fire, amps: 40 }, 20), 4 * 19.8625, 2e-4);
  // The second phase does the same 30° later.
  close(phaseTorque(sr, fire, 50, 1), 19.8625, 5e-5);
});

test("average reluctance torque is twelve strokes of ½·I²·ΔL per turn", () => {
  // Firing over the whole rise: W = ½·400·0.052 = 10.4 J per stroke and
  // 12·10.4/(2π) = 19.8625 N·m with no ripple, since each phase hands
  // over exactly one 30° stroke later.
  const ideal = { amps: 20, on_deg: 14, off_deg: 44 };
  close(strokeWork_J(sr, ideal), 10.4, 1e-12);
  const smooth = torqueWave(sr, ideal);
  close(smooth.mean_Nm, 19.8625, 5e-5);
  close(smooth.min_Nm, smooth.max_Nm, 1e-9);
  // The bench default, 16° to 42°: ΔL = 52 mH·26/30, so W = 9.01333 J
  // and 17.2142 N·m, with gaps where no phase conducts.
  const short = { amps: 20, on_deg: 16, off_deg: 42 };
  close(strokeWork_J(sr, short), 9.01333, 5e-6);
  const gappy = torqueWave(sr, short);
  close(gappy.mean_Nm, 17.2142, 5e-5);
  assert.equal(gappy.min_Nm, 0);
  close(gappy.max_Nm, 19.8625, 5e-5);
  assert.equal(totalTorque(sr, short, 43), 0);
  // The waveform is unchanged by reversing the current.
  const reversed = torqueWave(sr, { ...short, amps: -20 });
  assert.deepEqual(reversed, gappy);
  // Firing on the falling slope brakes by the same amount.
  close(strokeWork_J(sr, { amps: 20, on_deg: 46, off_deg: 76 }), -10.4, 1e-12);
  close(
    torqueWave(sr, { amps: 20, on_deg: 46, off_deg: 76 }).mean_Nm,
    -19.8625,
    5e-5,
  );
  // Current that never switches off does no net work, and an empty
  // window does nothing at all.
  close(torqueWave(sr, { amps: 20, on_deg: 0, off_deg: 90 }).mean_Nm, 0, 1e-12);
  assert.equal(strokeWork_J(sr, { amps: 20, on_deg: 40, off_deg: 40 }), 0);
  assert.equal(torqueWave(sr, { amps: 20, on_deg: 50, off_deg: 30 }).max_Nm, 0);
  // A numerical mean over a fine grid agrees for an awkward geometry.
  const odd = { ...sr, statorArc_deg: 27, rotorArc_deg: 41 };
  const fire = { amps: 13, on_deg: 7.3, off_deg: 51.9 };
  let sum = 0;
  const n = 90000;
  for (let i = 0; i < n; i++)
    sum += totalTorque(odd, fire, ((i + 0.5) * 90) / n);
  close(torqueWave(odd, fire).mean_Nm, sum / n, 1e-3);
  close(
    torqueWave(odd, fire).mean_Nm,
    (12 * strokeWork_J(odd, fire)) / (2 * Math.PI),
    1e-12,
  );
});

test("a reluctance stroke balances electrical energy, returned field energy and work", () => {
  // Turn on at 14° (8 mH) and off at 44° (60 mH) with 20 A:
  // building the field takes ½·0.008·400 = 1.6 J, the dwell takes
  // I²·ΔL = 400·0.052 = 20.8 J, and ½·0.06·400 = 12 J comes back.
  // 1.6 + 20.8 − 12 = 10.4 J = ½·I²·ΔL.
  const fire = { amps: 20, on_deg: 14, off_deg: 44 };
  close(1.6 + 20.8 - 12, strokeWork_J(sr, fire), 1e-12);
  // The same balance by numerical integration of i·dλ with ramped edges.
  for (const ramp of [0.5, 0.05]) {
    const e = strokeEnergy(sr, fire, ramp);
    close(e.electrical_J, e.mechanical_J, 5e-3);
    // The ramps sit on the flat parts here, so the work is unchanged.
    close(e.mechanical_J, 10.4, 5e-3);
  }
  const late = strokeEnergy(sr, { amps: -20, on_deg: 50, off_deg: 70 });
  close(late.electrical_J, late.mechanical_J, 5e-3);
  assert.ok(late.mechanical_J < -6); // generating
});

// A 1.8° hybrid stepper: 50 rotor teeth, 0.4 N·m holding torque with one
// phase on, 57 g·cm² = 5.7e-6 kg·m² and light damping.
const stepper: Stepper = {
  teeth: 50,
  hold_Nm: 0.4,
  inertia_kgm2: 5.7e-6,
  damping: 2 * 0.1 * Math.sqrt(50 * 0.4 * 5.7e-6),
  load_Nm: 0,
};

test("a stepper sags by asin(load/holding) and lets go at the holding torque", () => {
  // Half the holding torque: asin 0.5 = 30° electrical = 0.6° of shaft.
  close(staticLag(0.2, 0.4), Math.PI / 6, 1e-15);
  close(staticLag(0.2, 0.4) / 50 / (Math.PI / 180), 0.6, 1e-12);
  // The bench default, 0.1 N·m: asin 0.25 = 14.4775° electrical.
  close(staticLag(0.1, 0.4) / (Math.PI / 180), 14.4775, 5e-5);
  // The torque balance relaxes to the same angle without using asin.
  for (const load of [0, 0.05, 0.2, 0.39])
    close(relaxedLag(load, 0.4), Math.asin(load / 0.4), 1e-9);
  // At that angle the motor torque equals the load.
  const sag = staticLag(0.2, 0.4);
  close(stepperTorque(stepper, 1, 0, -sag), 0.2, 1e-15);
  // Beyond the holding torque there is no rest position.
  assert.equal(staticLag(0.45, 0.4), Math.PI / 2);
  const overloaded = { ...stepper, load_Nm: 0.45 };
  assert.ok(singleStep(overloaded, "one").lost);
  // Two phases hold √2·0.4 = 0.5657 N·m, 45° between the phase axes,
  // which is enough for the same load: asin(0.45/0.5657) = 52.70°.
  close(excitation("two", 0).strength * 0.4, 0.5657, 5e-5);
  close(excitation("two", 0).angle, Math.PI / 4, 1e-15);
  close(staticLag(0.45, Math.SQRT2 * 0.4) / (Math.PI / 180), 52.7, 0.005);
});

test("a stepper can only step against loads below the crossover of adjacent torque curves", () => {
  // One phase on: after the step the new curve at the old rest position
  // gives T·sin(90° + δ) = T·cos δ, which beats the load T·sin δ only for
  // δ < 45°. The limit is T/√2 = 0.2828 N·m. With two phases on it is
  // √2·T/√2 = T = 0.4 N·m.
  close(startLimit(stepper, "one"), 0.4 / Math.SQRT2, 1e-12);
  close(startLimit(stepper, "two"), 0.4, 1e-12);
  // Half stepping: the weaker kind of step, from two phases to one, gives
  // T·sin(45° + δ) with sin δ = load/(√2·T), which reaches the load only
  // at load = T. The limit is the full one-phase holding torque.
  close(startLimit(stepper, "half"), 0.4, 1e-9);
  assert.ok(canStart({ ...stepper, load_Nm: 0.28 }, "one"));
  assert.ok(!canStart({ ...stepper, load_Nm: 0.29 }, "one"));
  // The equation of motion agrees: 0.28 N·m is stepped, 0.29 N·m is not.
  const moved = (load: number, mode: "one" | "two" | "half", from = 0) => {
    const run = singleStep({ ...stepper, load_Nm: load }, mode, from);
    return run.samples.at(-1)!.x - run.samples[0].x;
  };
  close(moved(0.28, "one"), Math.PI / 2, 0.05);
  assert.ok(moved(0.29, "one") < -Math.PI);
  close(moved(0.39, "two"), Math.PI / 2, 0.05);
  assert.ok(moved(0.41, "two") < -Math.PI);
  assert.ok(moved(0.39, "half", 0) > 0 && moved(0.39, "half", 1) > 0);
});

test("200 full steps turn a 1.8° stepper exactly once", () => {
  assert.equal(stepsPerTurn(stepper, "one"), 200);
  assert.equal(stepsPerTurn(stepper, "two"), 200);
  assert.equal(stepsPerTurn(stepper, "half"), 400);
  assert.equal(stepsPerTurn({ ...stepper, teeth: 100 }, "one"), 400);
  // Integer steps times 360/200 degrees.
  assert.equal((200 * 360) / 200, 360);
  // Walking the phase sequence through its rest positions.
  close(walk(stepper, "one", 200), 2 * Math.PI, 1e-11);
  close(walk(stepper, "two", 200), 2 * Math.PI, 1e-11);
  close(walk(stepper, "half", 400), 2 * Math.PI, 1e-11);
  close(walk(stepper, "one", 1), (1.8 * Math.PI) / 180, 1e-15);
  close(walk(stepper, "half", 1), (0.9 * Math.PI) / 180, 1e-15);
  // The same by integrating the equation of motion through 200 slow
  // steps against a 0.1 N·m load: the sag is the same at both ends.
  const loaded = {
    ...stepper,
    load_Nm: 0.1,
    damping: 2 * 0.5 * Math.sqrt(50 * 0.4 * 5.7e-6),
  };
  const start = restAngle(loaded, "one", 0);
  const run = simulate(
    loaded,
    "one",
    (t) => Math.min(200, Math.floor(t * 100 + 1e-9)),
    start,
    2.1,
    210,
    400,
  );
  assert.ok(!run.lost);
  const end = run.samples.at(-1)!;
  close((end.x - start) / 50, 2 * Math.PI, 1e-7);
  close(end.w, 0, 1e-3);
});

test("the stepper's natural frequency follows from holding stiffness and inertia", () => {
  // k = Nr·T = 50·0.4 = 20 N·m/rad, so ω = √(20/5.7e-6) = 1873.17 rad/s
  // or 298.12 Hz.
  close(naturalFrequency(stepper), 1873.17, 0.005);
  close(naturalFrequency(stepper) / (2 * Math.PI), 298.12, 0.005);
  close(measuredFrequency(stepper, "one"), 1873.17, 0.5);
  // At half the holding torque the stiffness falls by cos 30°.
  const loaded = { ...stepper, load_Nm: 0.2 };
  close(
    naturalFrequency(loaded),
    1873.17 * Math.sqrt(Math.cos(Math.PI / 6)),
    0.005,
  );
  close(measuredFrequency(loaded, "one"), naturalFrequency(loaded), 1);
  // Four times the inertia halves it. Two phases on raise it by 2^(1/4).
  close(
    naturalFrequency({ ...stepper, inertia_kgm2: 4 * 5.7e-6 }),
    1873.17 / 2,
    0.005,
  );
  close(naturalFrequency(stepper, Math.SQRT2), 1873.17 * 2 ** 0.25, 0.005);
  // Without damping a step conserves energy. With it, the damper takes
  // exactly what the rotor gives up by the time it has settled:
  // (T/Nr)·(1 − cos 90°) = 0.4/50 = 8 mJ for a no-load full step.
  const free = singleStep({ ...stepper, damping: 0 }, "one");
  const after = excitation("one", 1);
  const first = free.samples[0],
    last = free.samples.at(-1)!;
  close(
    energy_J(stepper, after, first.x, first.w),
    energy_J(stepper, after, last.x, last.w),
    1e-9,
  );
  assert.equal(free.dissipated_J, 0);
  const heavy = { ...stepper, damping: 2 * 0.5 * Math.sqrt(50 * 0.4 * 5.7e-6) };
  close(singleStep(heavy, "one").dissipated_J, 0.008, 2e-5);
});

// The disc bench at its defaults: 150 mm outer radius, Ri/Ro = 0.58,
// 0.8 T peak, 40 kA/m rms at the inner radius, one air gap.
const disc: DiscMachine = {
  outer_m: 0.15,
  inner_m: 0.087,
  peak_T: 0.8,
  loading_A_m: 40000,
  faces: 1,
  uniform: false,
};

test("disc torque is the radial integral of shear stress times radius", () => {
  // σ at the inner radius = 0.8·40,000/√2 = 22,627.4 Pa.
  close(shearStress(disc, 0.087), 22627.4, 0.05);
  // Radial conductors: σ falls as Ri/r, so
  // T = π·σi·Ri·(Ro² − Ri²) = π·22,627.4·0.087·0.014931 = 92.341 N·m.
  close(shearStress(disc, 0.15), (22627.4 * 0.087) / 0.15, 0.05);
  close(discTorque(disc).torque_Nm, 92.341, 5e-4);
  close(discTorque(disc).torque_Nm, discTorqueClosed(disc), 1e-10);
  // Uniform stress: (2π/3)·22,627.4·(0.15³ − 0.087³) = 128.737 N·m.
  const even = { ...disc, uniform: true };
  close(discTorque(even).torque_Nm, 128.737, 5e-4);
  close(
    discTorque(even).torque_Nm,
    ((2 * Math.PI) / 3) * shearStress(even, 0.1) * (0.15 ** 3 - 0.087 ** 3),
    1e-10,
  );
  // A second gap doubles it, and twice the size gives eight times.
  close(discTorque({ ...disc, faces: 2 }).torque_Nm, 2 * 92.341, 1e-3);
  close(
    discTorque({ ...disc, outer_m: 0.3, inner_m: 0.174 }).torque_Nm,
    8 * discTorque(disc).torque_Nm,
    1e-9,
  );
  // With radial conductors the force acts at the mean radius, 118.5 mm.
  const ring = discTorque(disc);
  close(ring.torque_Nm / ring.force_N, 0.1185, 1e-12);
  // No ring, no torque.
  assert.equal(discTorque({ ...disc, inner_m: 0.15 }).torque_Nm, 0);
});

test("with the loading fixed at the inner radius the best ratio is 1/√3", () => {
  // T ∝ k·(1 − k²) with k = Ri/Ro, so dT/dk = 1 − 3k² = 0 at k = 0.57735.
  const best = bestRatio(disc);
  close(best, 1 / Math.sqrt(3), 1e-6);
  // There T = π·σ·Ro³·2/(3√3) = 92.344 N·m, a shade above the default 0.58.
  const peak = discTorque({ ...disc, inner_m: best * 0.15 }).torque_Nm;
  close(peak, (Math.PI * 22627.4 * 0.15 ** 3 * 2) / (3 * Math.sqrt(3)), 1e-3);
  close(peak, 92.344, 5e-4);
  for (const k of [0.4, 0.5, 0.57, 0.585, 0.7])
    assert.ok(discTorque({ ...disc, inner_m: k * 0.15 }).torque_Nm < peak);
  // Uniform stress has no such optimum: a smaller hole always adds torque.
  assert.ok(bestRatio({ ...disc, uniform: true }) < 0.002);
});

test("the disc's EMF power and the drum comparison follow from the same shear stress", () => {
  // One radial conductor at 3,000 rpm (314.159 rad/s):
  // e = (0.8/√2)·ω·(Ro² − Ri²)/2 = 0.565685·314.159·0.014931/2 = 1.3267 V rms.
  const w = 3000 * rpmRad;
  const emf = overRing(disc, (r) => (0.8 / Math.SQRT2) * w * r);
  close(emf, 1.3267, 5e-5);
  // Ampere-conductors crossing the inner circle: 40,000·2π·0.087 = 21,865.5 A.
  const amps = 40000 * 2 * Math.PI * 0.087;
  close(amps, 21865.5, 0.05);
  close(emf * amps, discTorque(disc).torque_Nm * w, 1e-6);
  // Area-mean stress 2·σi·Ri/(Ro + Ri) = 16,612.5 Pa. A drum with its gap
  // at 0.6·150 = 90 mm and 80 mm long: 2π·0.09²·0.08·16,612.5 = 67.638 N·m,
  // which is also twice the stress times the rotor volume (MIT 6.685).
  const ring = discTorque(disc),
    mean = ring.force_N / ring.area_m2;
  close(mean, 16612.5, 0.05);
  const drum = drumTorque(0.15, 0.08, 0.6, mean);
  close(drum, 67.638, 5e-4);
  close(drum, 2 * mean * Math.PI * 0.09 ** 2 * 0.08, 1e-10);
  // The drum catches up at 92.341/67.638·80 = 109.2 mm of envelope.
  close((ring.torque_Nm / drum) * 80, 109.22, 0.005);
  close(drumTorque(0.15, 0.10922, 0.6, mean), ring.torque_Nm, 5e-3);
});

// The linear bench at its defaults: 50 mm pole pitch, 0.8 T, 100 mm wide,
// four pole pairs of 18 turns, 0.5 Ω, 3 mH, a 300 V link and 50 A.
const track: LinearMotor = {
  pitch_m: 0.05,
  peak_T: 0.8,
  width_m: 0.1,
  pairs: 4,
  turnsPerPair: 18,
  R_ohm: 0.5,
  L_H: 0.003,
  bus_V: 300,
  limit_A: 50,
};

test("the linear motor's field travels at 2·τ·f and its thrust is shear stress times area", () => {
  assert.equal(synchronousSpeed(0.05, 60), 6);
  close(waveSpeed(track, 60), 6, 1e-9);
  close(waveSpeed(track, -60), -6, 1e-9);
  close(waveSpeed(track, 0), 0, 1e-12);
  close(waveSpeed({ ...track, pitch_m: 0.1 }, 25), 5, 1e-9);
  // λ = (3/π)·72·(2/π)·0.8·0.05·0.1 = 0.175083 Wb.
  close(beltFactor, 0.95493, 5e-6);
  close(linkage(track), 0.175083, 5e-7);
  // Thrust constant 1.5·(π/0.05)·0.175083 = 16.5012 N/A, so 825.06 N at 50 A.
  close(thrustConstant(track), 16.5012, 5e-5);
  // Shear route: K̂ = 3·kw·N·I/τ = 3·0.95493·18·50/0.05 = 51,566 A/m,
  // ⟨σ⟩ = ½·0.8·51,566 = 20,626 Pa on 0.1 × 0.4 m = 0.04 m².
  close(activeArea(track), 0.04, 1e-15);
  const shear = shearThrust(track, 50);
  close(shear.mean_Pa, 20626, 0.5);
  close(shear.thrust_N, 825.06, 5e-3);
  close(shear.thrust_N, thrustConstant(track) * 50, 1e-9);
  for (const offset of [0.004, 0.0123, 0.05, 0.081])
    close(shearThrust(track, 50, offset).thrust_N, shear.thrust_N, 1e-9);
  // No current, no thrust. Reversed current, reversed thrust.
  assert.equal(shearThrust(track, 0).thrust_N, 0);
  close(shearThrust(track, -50).thrust_N, -shear.thrust_N, 1e-12);
});

test("the linear motor's back EMF rises with speed until the voltage runs out", () => {
  // At 6 m/s: ωe = π·6/0.05 = 376.99 rad/s (60 Hz), E = 66.005 V,
  // X = 1.131 Ω, so vd = −56.55 V, vq = 25 + 66.005 V and |v| = 107.14 V.
  const point = drivePoint(track, 6);
  close(point.emf_V, 66.005, 5e-4);
  close(point.iq_A, 50, 0);
  close(point.phase_V, 107.14, 5e-3);
  close(point.limit_V, 300 / Math.sqrt(3), 1e-12);
  // Input 1.5·91.005·50 = 6,825.4 W = 4,950.4 W of thrust power at
  // 825.06 N × 6 m/s plus 1.5·0.5·50² = 1,875 W of copper loss.
  close(point.input_W, 6825.4, 0.05);
  close(point.copper_W, 1875, 1e-9);
  close(
    shearThrust(track, 50).thrust_N * 6,
    point.input_W - point.copper_W,
    1e-8,
  );
  // The EMF is proportional to speed.
  close(drivePoint(track, 12).emf_V, 2 * point.emf_V, 1e-9);
  // Full current first needs the whole 173.2 V at 10.593 m/s (the positive
  // root of 209.84·v² + 550.04·v − 29,375 = 0), and thrust is gone where
  // the EMF alone reaches it: 173.205/11.0008 = 15.745 m/s.
  close(cornerSpeed(track), 10.593, 5e-4);
  close(
    drivePoint(track, cornerSpeed(track)).phase_V,
    300 / Math.sqrt(3),
    1e-9,
  );
  close(topSpeed(track), 15.745, 5e-4);
  const limited = drivePoint(track, 13);
  assert.ok(limited.voltageLimited && limited.iq_A > 0 && limited.iq_A < 50);
  close(limited.phase_V, limited.limit_V, 1e-9);
  assert.equal(drivePoint(track, 16).thrust_N, 0);
  assert.equal(drivePoint(track, 0).emf_V, 0);
  close(drivePoint(track, 0).thrust_N, 825.06, 5e-3);
  // Thrust never rises with speed.
  for (let v = 0.5; v <= 20; v += 0.5)
    assert.ok(
      drivePoint(track, v).thrust_N <= drivePoint(track, v - 0.5).thrust_N,
    );
});

test("the linear motor's end-of-track run obeys kinematics and the energy balance", () => {
  // With voltage to spare: a = (825.06 − 50)/200 = 3.8753 m/s², so after
  // 30 m v = √(2·3.8753·30) = 15.2485 m/s in √(60/3.8753) = 3.9348 s.
  const free = accelerationRun({ ...track, bus_V: 1e6 }, 200, 30, 50);
  close(free.end_m_s, 15.2485, 5e-5);
  close(free.time_s, 3.9348, 5e-5);
  // The 300 V link starts to limit thrust at 10.593 m/s, so the real run
  // ends slower but past the corner, and takes longer.
  const run = accelerationRun(track, 200, 30, 50);
  assert.ok(run.end_m_s > 10.593 && run.end_m_s < free.end_m_s);
  assert.ok(run.time_s > free.time_s);
  // Work of the thrust = kinetic energy + 50 N × 30 m.
  close(run.thrustWork_J, 0.5 * 200 * run.end_m_s ** 2 + 1500, 5);
  close(run.electrical_J, run.thrustWork_J + run.copper_J, 1e-6);
  assert.equal(run.points.at(-1)!.x, 30);
  // Before the corner speed the run is still uniform acceleration:
  // 10 m gives √(2·3.8753·10) = 8.804 m/s.
  close(accelerationRun(track, 200, 10, 50).end_m_s, 8.804, 5e-4);
  // A long track ends at the speed where thrust equals resistance.
  const long = accelerationRun(track, 200, 5000, 50);
  close(drivePoint(track, long.end_m_s).thrust_N, 50, 0.01);
  assert.ok(long.end_m_s < topSpeed(track));
  // More resistance than thrust: it never starts.
  const stuck = accelerationRun(track, 200, 30, 900);
  assert.ok(stuck.stalled);
  assert.equal(stuck.end_m_s, 0);
});
