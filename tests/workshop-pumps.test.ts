import test from "node:test";
import { strict as assert } from "node:assert";
import { verifyBench } from "./workshopHarness";
import {
  gearDisplacement,
  gearPump,
  gearPumpPoint,
  gearRadii,
  leverVolumePerRad,
  meshVolumePerRad,
} from "../src/sim/workshop/benches/gear-pump";
import {
  pistonStroke,
  pistonTravel,
  portAFlow,
  portBFlow,
  rippleClosedForm,
  rippleScanned,
  slipperPosition,
  swashDisplacement,
  swashPoint,
  swashTorque,
  swashplatePump,
} from "../src/sim/workshop/benches/swashplate-pump";
import {
  lumenFraction,
  peristalticPoint,
  peristalticPump,
  pinchHalfLength,
  pinchVolume,
  pinchVolumeNumeric,
  pinchVolumeSlope,
  portVolumePerRad,
  releaseAngle,
  volumePerTurn,
} from "../src/sim/workshop/benches/peristaltic-pump";
import {
  archimedesScrew,
  momentArm,
  pocket,
  pocketByColumns,
  publishedRatio,
  screwPoint,
  spillPoint,
} from "../src/sim/workshop/benches/archimedes-screw";
import {
  columnVelocity,
  deliveredShare,
  hydraulicRam,
  ramCycle,
  ramPoint,
  waveSpeed,
} from "../src/sim/workshop/benches/hydraulic-ram";

const close = (actual: number, expected: number, relative = 1e-9) =>
  assert.ok(
    Math.abs(actual - expected) <= relative * Math.abs(expected),
    `${actual} against ${expected}`,
  );

verifyBench(gearPump);

test("the gear pump's displacement, torque and ripple follow from tooth geometry", () => {
  // 12 teeth of module 3 mm, 20 mm wide, 20° pressure angle.
  // Pitch radius 3 × 12 / 2 = 18 mm, tip radius 18 + 3 = 21 mm.
  const base = {
    teeth: 12,
    module_m: 0.003,
    face_m: 0.02,
    rpm: 1500,
    pressure_Pa: 100e5,
    slip: 0,
    friction_Nm: 0,
  };
  const radii = gearRadii(12, 0.003);
  close(radii.pitch, 0.018);
  close(radii.tip, 0.021);
  // tip² − pitch² = m²(z + 1), and the mesh term averages to
  // m² π² cos²(20°) / 12 = 0.726257 m². So the displacement is
  // 2π b m² (12 + 1 − 0.726257) = 2π × 0.02 × 9e-6 × 12.273743 m³
  // = 13.8813 cm³ per turn.
  const cos2 = Math.cos((20 * Math.PI) / 180) ** 2;
  const expected =
    2 * Math.PI * 0.02 * 9e-6 * (13 - (Math.PI ** 2 * cos2) / 12);
  close(gearDisplacement(base), expected, 1e-12);
  assert.equal((gearDisplacement(base) * 1e6).toFixed(3), "13.881");

  const ideal = gearPumpPoint(base);
  // 13.8813 cm³ × 1,500 rpm = 20.822 L/min.
  assert.equal((ideal.flow * 60000).toFixed(2), "20.82");
  // Torque = Δp D / 2π = 1e7 Pa × 13.8813e-6 m³ / 2π = 22.09 N·m.
  assert.equal(ideal.torque_Nm.toFixed(2), "22.09");
  // With no losses every watt at the shaft reaches the liquid.
  close(ideal.shaft_W, ideal.hydraulic_W, 1e-12);
  assert.equal(ideal.efficiency.toFixed(6), "1.000000");
  // Peak-to-peak ripple = (π² cos²(20°) / 4) / (z + 1 − 0.726257)
  // = 2.178770 / 12.273743 = 17.75%.
  assert.equal((ideal.ripple * 100).toFixed(2), "17.75");
  // One pulse per tooth: 12 × 25 rev/s.
  assert.equal(ideal.rippleHz, 300);

  // Doubling speed doubles flow. Back pressure moves torque, not flow.
  close(gearPumpPoint({ ...base, rpm: 3000 }).flow, 2 * ideal.flow, 1e-12);
  const light = gearPumpPoint({ ...base, pressure_Pa: 50e5 });
  close(light.flow, ideal.flow, 1e-12);
  close(light.torque_Nm, ideal.torque_Nm / 2, 1e-12);

  // At the pitch point both routes give b (tip² − pitch²) = b m² (z + 1)
  // = 0.02 × 9e-6 × 13 m³/rad. Half a tooth pitch away the flow is lowest.
  close(meshVolumePerRad(base, 0), 0.02 * 9e-6 * 13, 1e-12);
  close(leverVolumePerRad(base, 0), 0.02 * 9e-6 * 13, 1e-12);
  for (const psi of [-0.2, 0.05, Math.PI / 12, 1, 7])
    close(leverVolumePerRad(base, psi), meshVolumePerRad(base, psi), 1e-12);
  assert.ok(meshVolumePerRad(base, Math.PI / 12) < meshVolumePerRad(base, 0));
  close(meshVolumePerRad(base, 0.1), meshVolumePerRad(base, 0.1 + Math.PI / 6));
});

test("gear pump slip and friction take their share without breaking the balance", () => {
  const base = {
    teeth: 12,
    module_m: 0.003,
    face_m: 0.02,
    rpm: 1500,
    pressure_Pa: 100e5,
    slip: 10 / 1e6 / 60 / 1e5, // 10 mL/min per bar
    friction_Nm: 1,
  };
  const point = gearPumpPoint(base);
  // Slip is 10 mL/min × 100 bar = 1 L/min, leaving 20.822 − 1 = 19.82.
  assert.equal((point.slip * 60000).toFixed(3), "1.000");
  assert.equal((point.flow * 60000).toFixed(2), "19.82");
  // Friction adds 1 N·m to the 22.09 N·m of pressure torque.
  assert.equal(point.torque_Nm.toFixed(2), "23.09");
  close(
    point.shaft_W,
    point.hydraulic_W + point.slip_W + point.friction_W,
    1e-12,
  );
  // Slip loss is 1e7 Pa × (1 L/min = 1/60000 m³/s) = 166.7 W.
  assert.equal(point.slip_W.toFixed(1), "166.7");
  close(
    point.volumetric * point.mechanical,
    point.hydraulic_W / point.shaft_W,
    1e-12,
  );

  // At rest the pump still leaks and still needs torque to hold pressure.
  const still = gearPumpPoint({ ...base, rpm: 0 });
  assert.equal((still.flow * 60000).toFixed(3), "-1.000");
  assert.equal(still.shaft_W, 0);
  assert.equal(still.efficiency, 0);
  assert.equal(still.torque_Nm.toFixed(2), "22.09");
  // Turned backwards it moves liquid the other way and friction flips.
  const back = gearPumpPoint({ ...base, rpm: -1500 });
  assert.equal((back.ideal * 60000).toFixed(2), "-20.82");
  assert.equal(back.torque_Nm.toFixed(2), "21.09");
  assert.ok(Number.isFinite(back.ripple) && back.ripple > 0);
});

verifyBench(swashplatePump);

test("the swashplate pump's stroke, flow and torque follow the tilt through neutral", () => {
  // Nine 17 mm pistons on a 70 mm pitch circle at 12°, 1,500 rpm, 200 bar.
  const base = {
    pistons: 9,
    bore_m: 0.017,
    pitchCircle_m: 0.07,
    angle_rad: (12 * Math.PI) / 180,
    rpm: 1500,
    pressure_Pa: 200e5,
  };
  // Stroke = 70 mm × tan(12°) = 70 × 0.212557 = 14.879 mm.
  assert.equal((pistonStroke(base) * 1000).toFixed(3), "14.879");
  // Bore area = π × 17² / 4 = 226.980 mm². Displacement = 9 × 226.980 mm²
  // × 14.879 mm = 30.395 cm³ per turn.
  assert.equal((swashDisplacement(base) * 1e6).toFixed(2), "30.40");
  const point = swashPoint(base);
  // 30.395 cm³ × 1,500 rpm = 45.59 L/min.
  assert.equal((point.flow * 60000).toFixed(1), "45.6");
  // Torque = Δp D / 2π = 2e7 Pa × 30.395e-6 m³ / 2π = 96.75 N·m,
  // and power = 2e7 Pa × 45.59 L/min = 15.20 kW.
  assert.equal(point.torque_Nm.toFixed(1), "96.8");
  assert.equal((point.shaft_W / 1000).toFixed(2), "15.20");
  close(point.shaft_W, base.pressure_Pa * point.flow, 1e-12);
  // Peak piston speed = half the stroke × ω = 7.4395 mm × 157.08 rad/s.
  assert.equal(point.pistonSpeed.toFixed(3), "1.169");

  // Neutral gives no stroke and no flow at any shaft angle.
  const neutral = { ...base, angle_rad: 0 };
  assert.equal(swashDisplacement(neutral), 0);
  assert.equal(swashPoint(neutral).flow, 0);
  assert.equal(swashPoint(neutral).torque_Nm, 0);
  for (const theta of [0, 0.3, 2, 5])
    assert.equal(portAFlow(neutral, theta), 0);

  // The mirrored tilt reverses flow. The shaft and its torque do not.
  const mirrored = swashPoint({ ...base, angle_rad: -base.angle_rad });
  close(mirrored.flow, -point.flow, 1e-12);
  close(mirrored.torque_Nm, point.torque_Nm, 1e-12);
  assert.ok(mirrored.shaft_W > 0);
  for (const theta of [0.1, 1.3, 4]) {
    const mirror = { ...base, angle_rad: -base.angle_rad };
    close(portAFlow(mirror, theta), -portAFlow(base, theta), 1e-12);
    // Continuity between the ports, and torque against the pressure side.
    close(portBFlow(base, theta), portAFlow(base, theta), 1e-12);
    close(
      swashTorque(base, theta) * base.rpm * (Math.PI / 30),
      base.pressure_Pa * portAFlow(base, theta),
      1e-12,
    );
    close(swashTorque(mirror, theta + Math.PI), swashTorque(base, theta), 1e-9);
  }
  // A piston moves the whole stroke in half a turn.
  assert.equal(pistonTravel(base, 0), 0);
  close(pistonTravel(base, Math.PI), pistonStroke(base), 1e-12);
  // The plate's plane gives the same travel: ±35 mm × tan(12°) = ±7.4395 mm.
  assert.equal((slipperPosition(base, Math.PI) * 1000).toFixed(4), "7.4395");
  for (const phi of [0, 0.7, 2.5, 4])
    close(
      slipperPosition(base, phi) - slipperPosition(base, 0),
      pistonTravel(base, phi),
      1e-12,
    );
  // At rest nothing moves, but the formulas stay finite.
  const still = swashPoint({ ...base, rpm: 0 });
  assert.equal(still.flow, 0);
  assert.equal(still.shaft_W, 0);
  assert.equal(still.torque_Nm.toFixed(1), "96.8");
});

test("an odd piston count ripples less than its even neighbours", () => {
  // Even count z: the summed sines swing by (π/z) tan(π/2z) of the mean.
  //   8 pistons: (π/8) tan(π/16) = 0.392699 × 0.198912 = 7.811%.
  // Odd count z: (π/2z) tan(π/4z).
  //   9 pistons: (π/18) tan(π/36) = 0.174533 × 0.087489 = 1.527%.
  //   7 pistons: (π/14) tan(π/28) = 0.224399 × 0.112672 = 2.528%.
  assert.equal((100 * rippleClosedForm(8)).toFixed(3), "7.811");
  assert.equal((100 * rippleClosedForm(9)).toFixed(3), "1.527");
  assert.equal((100 * rippleClosedForm(7)).toFixed(3), "2.528");
  for (const z of [3, 4, 5, 6, 7, 8, 9, 10, 11, 12])
    close(rippleScanned(z), rippleClosedForm(z), 1e-4);
  assert.ok(rippleScanned(9) < rippleScanned(8));
  assert.ok(rippleScanned(9) < rippleScanned(10));
  // Two pulses per piston per turn when odd, one when even.
  const duty = {
    bore_m: 0.017,
    pitchCircle_m: 0.07,
    angle_rad: 0.2,
    rpm: 1500,
    pressure_Pa: 0,
  };
  assert.equal(swashPoint({ ...duty, pistons: 9 }).rippleHz, 450);
  assert.equal(swashPoint({ ...duty, pistons: 8 }).rippleHz, 200);
  // The mean of the summed flow is the displacement times the speed.
  const nine = { ...duty, pistons: 9 };
  let sum = 0;
  const n = 7200;
  for (let i = 0; i < n; i++) sum += portAFlow(nine, (2 * Math.PI * i) / n);
  close(sum / n, swashPoint(nine).flow, 1e-6);
});

verifyBench(peristalticPump);

test("the peristaltic pump's volume per turn is the tube's contents less one pinch per roller", () => {
  // An 8 mm bore tube on an 80 mm track with two rollers of 8 mm radius.
  // With the roller radius equal to the bore, the closed share of the bore
  // a distance x from the roller centre is (1 − x²/r²), so the pinch is
  // equivalent to 4r/3 = 10.667 mm of full tube over a 16 mm squeeze.
  const base = {
    rollers: 2,
    bore_m: 0.008,
    track_m: 0.04,
    roller_m: 0.008,
    rpm: 60,
  };
  const area = Math.PI * 16e-6; // π × 8² / 4 mm² = 50.265 mm²
  close(pinchHalfLength(base), 0.008, 1e-12);
  close(pinchVolume(base), (area * 4 * 0.008) / 3, 1e-12);
  assert.equal((pinchVolume(base) * 1e6).toFixed(4), "0.5362");
  close(pinchVolumeNumeric(base), pinchVolume(base), 1e-6);
  // Volume per turn = 50.265 mm² × (2π × 40 − 2 × 10.667) mm
  // = 50.265 × 229.994 = 11,561 mm³.
  close(volumePerTurn(base), area * (2 * Math.PI * 0.04 - 0.064 / 3), 1e-12);
  assert.equal((volumePerTurn(base) * 1e6).toFixed(3), "11.561");
  const point = peristalticPoint(base);
  // One turn a second: 11.561 mL/s = 693.6 mL/min, in two pulses.
  assert.equal((point.flow * 6e7).toFixed(1), "693.6");
  assert.equal(point.pulseHz, 2);
  close(point.pillow, volumePerTurn(base) / 2, 1e-12);
  // Between pulses: 50.265 mm² × 40 mm × 2π rad/s = 12,633 mm³/s.
  assert.equal((point.peak * 6e7).toFixed(1), "758.0");
  close(point.tubeSpeed, 0.04 * 2 * Math.PI, 1e-12);
  // The roller clears the tube after acos(1 − 8/40) = 36.87°.
  assert.equal(((releaseAngle(base) * 180) / Math.PI).toFixed(2), "36.87");
  assert.ok(point.low < point.peak);

  // Integrating the port flow over a turn recovers the geometric volume.
  let sum = 0;
  const n = 20000;
  for (let i = 0; i < n; i++)
    sum +=
      (portVolumePerRad(base, (2 * Math.PI * (i + 0.5)) / n) * 2 * Math.PI) / n;
  close(sum, volumePerTurn(base), 1e-6);

  // Each added roller costs one more pinch volume per turn.
  for (const rollers of [3, 4, 6])
    close(
      volumePerTurn({ ...base, rollers }),
      area * (2 * Math.PI * 0.04 - (rollers * 0.032) / 3),
      1e-12,
    );
  // Speed scales the flow and reverses it. Volume per turn does not move.
  close(peristalticPoint({ ...base, rpm: 120 }).flow, 2 * point.flow, 1e-12);
  close(peristalticPoint({ ...base, rpm: -60 }).flow, -point.flow, 1e-12);
  const still = peristalticPoint({ ...base, rpm: 0 });
  assert.equal(still.flow, 0);
  assert.equal(still.peak, 0);
  close(still.volumePerTurn, point.volumePerTurn, 1e-12);
});

test("a flattened tube is a stadium, and a lifting roller gives the pinch back", () => {
  // Height h in a bore d leaves (h/d)(2 − h/d) of the area open.
  assert.equal(lumenFraction(0, 0.008), 0);
  assert.equal(lumenFraction(0.004, 0.008), 0.75);
  assert.equal(lumenFraction(0.002, 0.008), 0.4375);
  assert.equal(lumenFraction(0.008, 0.008), 1);
  assert.equal(lumenFraction(0.02, 0.008), 1);
  const head = {
    rollers: 3,
    bore_m: 0.0064,
    track_m: 0.05,
    roller_m: 0.01,
    rpm: 120,
  };
  // Squeezed half-length = √(10² − (10 − 6.4)²) = √87.04 = 9.330 mm.
  assert.equal((pinchHalfLength(head) * 1000).toFixed(3), "9.330");
  // Lifted by half the bore: √(10² − (10 − 3.2)²) = √53.76 = 7.332 mm.
  assert.equal((pinchHalfLength(head, 0.0032) * 1000).toFixed(3), "7.332");
  assert.equal(pinchHalfLength(head, 0.0064), 0);
  assert.equal(pinchVolume(head, 0.0064), 0);
  assert.equal(pinchVolume(head, 0.01), 0);
  for (const lift of [0, 0.001, 0.0032, 0.006]) {
    close(pinchVolumeNumeric(head, lift), pinchVolume(head, lift), 1e-5);
    // The slope is the derivative of the volume with respect to lift.
    const step = 1e-7;
    const slope =
      (pinchVolume(head, lift + step) -
        pinchVolume(head, Math.max(0, lift - step))) /
      (lift === 0 ? step : 2 * step);
    close(pinchVolumeSlope(head, lift), slope, 1e-3);
    assert.ok(pinchVolumeSlope(head, lift) < 0);
  }
  // A pinch can never displace more than the squeezed length of full tube.
  const area = (Math.PI * 0.0064 ** 2) / 4;
  assert.ok(pinchVolume(head) > 0);
  assert.ok(pinchVolume(head) < area * 2 * pinchHalfLength(head));
});

verifyBench(archimedesScrew);

test("the Archimedes screw reproduces the pocket volumes published in its source", () => {
  // Hall, Caltech Civil Engineering Report 2024-02, page 13, quoting
  // Rorres (2000): tan β = 0.75, R_O = 2 R_I, L = 2π R_I and 8 blades give
  // a pocket of 0.1703 × π R_O² L / 8.
  assert.equal(publishedRatio().toFixed(4), "0.1703");
  // Page 15: Weisbach's blade screw with β = 40°, L = 0.60 m, two blades,
  // R_I = 0.15 m and R_O = 0.45 m. The report computes 0.0460 m³ and calls
  // it accurate to three significant digits.
  const weisbach = {
    outer_m: 0.45,
    inner_m: 0.15,
    pitch_m: 0.6,
    blades: 2,
    slope_rad: (40 * Math.PI) / 180,
    length_m: 3,
    rpm: 30,
    level: 1,
  };
  const full = pocket(weisbach);
  assert.ok(Math.abs(full.volume - 0.046) < 0.00015, String(full.volume));
  close(pocketByColumns(weisbach), full.volume, 1e-3);
  // Equation 5: moment arm = (L / 2π) tan β = 0.095493 × 0.839100
  // = 80.13 mm, whatever the water level.
  assert.equal((momentArm(weisbach) * 1000).toFixed(2), "80.13");
  for (const level of [0.2, 0.5, 1]) {
    const water = pocket(weisbach, level);
    close(-water.moment / water.volume, momentArm(weisbach), 1e-9);
  }
  // Equation 12: spill point at −180° + asin(80.13 / 150) = −147.71°,
  // on the shaft because the shaft radius exceeds the moment arm.
  const spill = spillPoint(weisbach);
  assert.equal(((spill.theta * 180) / Math.PI).toFixed(2), "-147.71");
  assert.equal(spill.radius, 0.15);
  // Equation 1: 2π T = W L sin β for the water in the pockets. With
  // 3 m / 0.6 m × 2 = 10 pockets on the screw, one turn delivers two.
  const point = screwPoint(weisbach);
  close(point.perTurn, 2 * full.volume, 1e-12);
  close(
    point.workPerTurn_J,
    1000 * 9.80665 * 10 * full.volume * 0.6 * Math.sin(weisbach.slope_rad),
    1e-9,
  );
  // Lift 3 m × sin 40° = 1.928 m. Thirty turns a minute deliver
  // one pocket a second, and power is weight flow times lift.
  assert.equal(point.lift_m.toFixed(3), "1.928");
  close(point.flow, full.volume, 1e-12);
  close(point.shaft_W, 1000 * 9.80665 * point.flow * point.lift_m, 1e-9);
  close(point.lifting_W, point.shaft_W, 1e-9);
});

test("the screw's pockets follow from level water in a tilted helix", () => {
  const base = {
    outer_m: 1,
    inner_m: 0.5,
    pitch_m: 1.2,
    blades: 1,
    slope_rad: 0,
    length_m: 6,
    rpm: 20,
    level: 1,
  };
  // Level screw with one blade: water stands to the top of the shaft, so a
  // pocket is one pitch of everything below that line. The casing circle
  // below y = R_I has area π − (acos 0.5 − 0.5 √0.75) = 2.527408 m², less
  // the shaft's π/4 = 0.785398. Times the 1.2 m pitch: 2.09041 m³.
  const flat =
    (Math.PI - (Math.acos(0.5) - 0.5 * Math.sqrt(0.75)) - Math.PI / 4) * 1.2;
  assert.equal(flat.toFixed(5), "2.09041");
  close(pocket(base).volume, flat, 1e-6);
  close(pocketByColumns(base), flat, 2e-3);
  // Nothing is lifted, so turning it takes no work in this ideal model.
  const level = screwPoint(base);
  assert.equal(level.lift_m, 0);
  assert.equal(level.shaft_W, 0);
  assert.ok(Math.abs(level.torque_Nm) < 1e-6);
  assert.ok(level.flow > 0);

  // Tipping it shrinks the pocket, steadily, until none is left where
  // (L / 2π) tan β = R_O: tan β = 2π / 1.2, β = 79.19°.
  let before = flat;
  for (const degrees of [10, 20, 30, 40, 50, 60, 70, 79]) {
    const tipped = pocket({ ...base, slope_rad: (degrees * Math.PI) / 180 });
    assert.ok(tipped.volume < before && tipped.volume > 0, String(degrees));
    // The column sum is coarse, so allow it 0.01% of the channel volume.
    assert.ok(
      Math.abs(
        pocketByColumns({ ...base, slope_rad: (degrees * Math.PI) / 180 }) -
          tipped.volume,
      ) <
        2e-3 * tipped.volume + 1e-4 * Math.PI * 1.2,
      String(degrees),
    );
    before = tipped.volume;
  }
  const limit = (Math.atan((2 * Math.PI) / 1.2) * 180) / Math.PI;
  assert.equal(limit.toFixed(2), "79.19");
  const beyond = screwPoint({ ...base, slope_rad: (80 * Math.PI) / 180 });
  assert.equal(beyond.pocket_m3, 0);
  assert.equal(beyond.flow, 0);
  assert.equal(beyond.torque_Nm, 0);
  assert.ok(beyond.steep);
  // A thin shaft moves the spill point out to the moment arm (Section 3):
  // at 60° the arm is (1.2 / 2π) tan 60° = 330.8 mm, past a 200 mm shaft.
  const thin = { ...base, inner_m: 0.2, slope_rad: Math.PI / 3 };
  assert.equal((spillPoint(thin).radius * 1000).toFixed(1), "330.8");
  close(spillPoint(thin).theta, -Math.PI / 2, 1e-12);
  close(pocketByColumns(thin), pocket(thin).volume, 5e-3);

  // A lower water level carries less, and more blades split the channel.
  const tipped = { ...base, slope_rad: Math.PI / 6 };
  assert.ok(pocket(tipped, 0.5).volume < pocket(tipped, 1).volume);
  assert.equal(pocket(tipped, 0).volume, 0);
  assert.ok(
    pocket({ ...tipped, blades: 3 }).volume < pocket(tipped).volume &&
      3 * pocket({ ...tipped, blades: 3 }).volume > pocket(tipped).volume * 0.5,
  );
  // Speed scales delivery and power, not torque.
  const slow = screwPoint(tipped),
    fast = screwPoint({ ...tipped, rpm: 40 });
  close(fast.flow, 2 * slow.flow, 1e-12);
  close(fast.torque_Nm, slow.torque_Nm, 1e-12);
  close(slow.shaft_W, 1000 * 9.80665 * slow.flow * slow.lift_m, 1e-9);
  assert.ok(Number.isFinite(screwPoint({ ...tipped, rpm: 0 }).torque_Nm));
});

verifyBench(hydraulicRam);

test("the hydraulic ram reproduces the survey's 60%, ten-fold lift, 6% example", () => {
  // Delivered share = efficiency × fall ÷ lift = 0.6 × 1 / 10 = 0.06.
  close(deliveredShare(0.6, 1, 10), 0.06, 1e-12);
  const base = {
    fall_m: 2,
    lift_m: 20,
    efficiency: 0.6,
    pipe_m: 12,
    bore_m: 0.05,
    loss: 10,
  };
  const point = ramPoint(base);
  // The two strokes of the beat give the same split: 6% up, 94% spilled.
  close(point.share, 0.06, 1e-12);
  close(point.waste / point.inlet, 0.94, 1e-12);
  close(point.delivered + point.waste, point.inlet, 1e-12);
  close(
    point.cycle.delivered_m3 /
      (point.cycle.delivered_m3 + point.cycle.waste_m3),
    0.06,
    1e-12,
  );
  // Useful power is 60% of what the falling supply gives up.
  close(point.useful_W, 0.6 * point.supply_W, 1e-12);
  // The split depends only on efficiency and the ratio of lift to fall.
  for (const change of [{ pipe_m: 30 }, { bore_m: 0.1 }, { loss: 25 }])
    close(ramPoint({ ...base, ...change }).share, 0.06, 1e-12);
  close(ramPoint({ ...base, fall_m: 4.5, lift_m: 45 }).share, 0.06, 1e-12);
  // Twice the lift halves the share.
  close(ramPoint({ ...base, lift_m: 40 }).share, 0.03, 1e-12);

  // The worked example on the source page: efficiency 0.6, 20 gallons a
  // minute from the source, 24 ft of lift and 4 ft of fall give
  // 1,440 × 0.6 × 20 / (24 / 4) = 2,880 gallons a day.
  close(1440 * 20 * deliveredShare(0.6, 4, 24), 2880, 1e-12);
  const feet = 0.3048;
  close(
    1440 *
      20 *
      ramPoint({ ...base, fall_m: 4 * feet, lift_m: 24 * feet }).share,
    2880,
    1e-9,
  );
});

test("one beat of the ram follows a rigid water column", () => {
  // Pick the efficiency that makes the valve shut at √0.75 of the terminal
  // velocity when the lift is ten times the fall. With y = 0.75,
  // efficiency = y h / ((h − H)(−ln(1 − y)) + y H)
  // = 0.75 × 20 / (18 × 1.386294 + 1.5) = 15 / 26.453298 = 0.567037.
  const efficiency = (0.75 * 20) / (18 * Math.log(4) + 0.75 * 2);
  assert.equal(efficiency.toFixed(6), "0.567037");
  const base = {
    fall_m: 2,
    lift_m: 20,
    efficiency,
    pipe_m: 12,
    bore_m: 0.05,
    loss: 10,
  };
  const c = ramCycle(base);
  // Terminal velocity √(2 g H / K) = √(2 × 9.80665 × 2 / 10) = 1.9806 m/s.
  assert.equal(c.terminal.toFixed(4), "1.9806");
  close(c.closing, Math.sqrt(0.75) * c.terminal, 1e-9);
  assert.equal(c.closing.toFixed(4), "1.7152");
  // τ = L v∞ / (g H) = 12 × 1.980571 / 19.6133 = 1.2118 s, and the valve
  // shuts after τ × atanh(√0.75) = 1.2118 × 1.316958 = 1.5959 s.
  assert.equal(c.accelerate_s.toFixed(3), "1.596");
  // The column then stops in vc L / (g (h − H)) = 1.715225 × 12 / 176.52
  // = 0.1166 s.
  assert.equal(c.deliver_s.toFixed(4), "0.1166");
  // Pipe volume A L = π × 0.05² / 4 × 12 = 23.562 L.
  // Spilled per beat = A L × −ln(1 − y) / K = 23.562 × 1.386294 / 10
  // = 3.2664 L. Lifted = A L × y H / (K (h − H)) = 23.562 × 1.5 / 180
  // = 0.19635 L.
  assert.equal((c.waste_m3 * 1000).toFixed(4), "3.2664");
  assert.equal((c.delivered_m3 * 1000).toFixed(5), "0.19635");
  // Kinetic energy ½ ρ A L vc² = 0.5 × 23.562 kg × 2.941995 = 34.66 J
  // equals ρ g (h − H) × 0.19635 L = 9806.65 × 18 × 1.9635e-4.
  assert.equal(c.kinetic_J.toFixed(2), "34.66");
  close(c.kinetic_J, 1000 * 9.80665 * 18 * c.delivered_m3, 1e-9);

  // Velocity: tanh rise, then a straight fall to rest.
  assert.equal(columnVelocity(base, c, 0), 0);
  close(columnVelocity(base, c, c.accelerate_s), c.closing, 1e-9);
  close(
    columnVelocity(base, c, c.accelerate_s + c.deliver_s / 2),
    c.closing / 2,
    1e-9,
  );
  assert.ok(columnVelocity(base, c, c.period_s) < 1e-12);
  assert.equal(columnVelocity(base, c, c.period_s + 1), 0);

  const point = ramPoint(base);
  // 60 / (1.5959 + 0.1166) = 35.04 beats a minute.
  assert.equal(point.beats.toFixed(1), "35.0");
  close(point.share, efficiency / 10, 1e-9);
  // An instant closure at 1.715 m/s with a 1,000 m/s wave gives 1,715 kPa,
  // far above the 196 kPa of a 20 m lift.
  assert.equal(waveSpeed, 1000);
  assert.equal((point.pulse_Pa / 1000).toFixed(0), "1715");
  assert.equal((point.delivery_Pa / 1000).toFixed(1), "196.1");
  assert.ok(point.opens);
  // A low fall, a lossy pipe and a high lift: the pulse cannot reach 60 m.
  const weak = ramPoint({ ...base, fall_m: 0.5, loss: 40, lift_m: 60 });
  assert.ok(weak.cycle.terminal < 0.5 && !weak.opens);
  assert.ok(Number.isFinite(weak.delivered) && weak.delivered > 0);
});
