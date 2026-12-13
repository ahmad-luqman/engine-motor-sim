import test from "node:test";
import { strict as assert } from "node:assert";
import {
  exlink,
  fitLinkage,
  fitted,
  fittedLinkage,
  idealCycle,
  layout,
  pistonRate,
  pose,
  shaftTorques,
  strokes,
  tracedWork_J_kg,
} from "../src/sim/workshop/benches/exlink";
import {
  compression,
  fitControl,
  fitted as vcFit,
  layout as vcLayout,
  fittedLinkage as vcFitted,
  pistonRate as vcRate,
  pose as vcPose,
  shaftAngle,
  shaftTorques as vcTorques,
  variableCompression,
} from "../src/sim/workshop/benches/variable-compression";
import {
  deadCentres,
  exactForce,
  firingAngle,
  firingOrder,
  pistonRates,
  pose as radialPose,
  poseByLoop,
  primaryForce,
  radialEngine,
  strokeByLoop,
} from "../src/sim/workshop/benches/radial-engine";
import {
  measuredVolume,
  orbitRadius,
  performance as scrollPerformance,
  pocketVolume,
  scrollCompressor,
  sealedTravel,
  stepSealed,
  volumeRatio,
} from "../src/sim/workshop/benches/scroll-compressor";
import { verifyBench } from "./workshopHarness";

const deg = Math.PI / 180;
const close = (a: number, b: number, tolerance: number, note = "") =>
  assert.ok(Math.abs(a - b) <= tolerance, `${note} ${a} against ${b}`);

verifyBench(exlink);

test("the extended-expansion linkage reproduces the survey's swept volumes", () => {
  // The survey quotes 110 cm³ intake and 163 cm³ expansion for Honda's
  // GFV110. Swept volume is stroke × π/4 × bore².
  const s = strokes(fittedLinkage);
  const area = (Math.PI / 4) * fitted.bore_m ** 2;
  close(s.intake_m * area * 1e6, 110, 1e-6, "intake cm³");
  close(s.expansion_m * area * 1e6, 163, 1e-6, "expansion cm³");
  close(s.ratio, 163 / 110, 1e-9, "ratio");
  assert.equal(s.ratio.toFixed(2), "1.48");
  // The fit also levels the two top dead centres, so the compression
  // stroke equals the intake stroke and the exhaust equals the expansion.
  close(s.compression_m, s.intake_m, 1e-12);
  close(s.exhaust_m, s.expansion_m, 1e-12);
  // The stored constants are what the fit returns for the assumed layout.
  const again = fitLinkage(layout);
  close(again.throw_m, fitted.throw_m, 1e-12, "throw");
  close(again.phase, fitted.phase, 1e-9, "phase");
  close(again.bore_m, fitted.bore_m, 1e-12, "bore");
  // The eccentric turns once in 720°, so the motion repeats only then.
  for (const angle of [10, 100, 250, 333]) {
    const h = pose(fittedLinkage, angle * deg).height_m;
    close(pose(fittedLinkage, (angle + 720) * deg).height_m, h, 1e-13);
    assert.ok(
      Math.abs(pose(fittedLinkage, (angle + 360) * deg).height_m - h) > 1e-4,
    );
  }
});

test("the linkage reduces to known mechanisms", () => {
  // With no eccentric throw the swing rod's far end is fixed. Both
  // revolutions are then the same and all four strokes are equal.
  const still = { ...fittedLinkage, throw_m: 0 };
  const s = strokes(still);
  close(s.ratio, 1, 1e-12);
  close(s.intake_m, s.exhaust_m, 1e-12);
  close(pose(still, 50 * deg).height_m, pose(still, 410 * deg).height_m, 1e-15);
  // With the rod joint on the crank pin and the cylinder over the crank,
  // the piston is on a plain slider-crank: y = r·cos θ + √(L² − r²·sin² θ).
  // Stroke is 2r and at 90° the piston moves at −r per radian.
  const plain = { ...still, toRod_m: 0, offset_m: 0 };
  const r = plain.crank_m,
    rod = plain.rod_m;
  for (const angle of [0, 37, 90, 180, 301]) {
    const t = angle * deg;
    close(
      pose(plain, t).height_m,
      r * Math.cos(t) + Math.sqrt(rod * rod - (r * Math.sin(t)) ** 2),
      1e-15,
    );
  }
  close(strokes(plain).intake_m, 2 * r, 1e-12);
  close(pistonRate(plain, 90 * deg), -r, 1e-15);
  // Statics on the same slider-crank: at 90° a 100 N push on the piston
  // turns the crank with 100·r, and nothing reaches the eccentric shaft.
  const torque = shaftTorques(plain, 90 * deg, 100);
  close(torque.crank_Nm, 100 * r, 1e-12);
  close(torque.eccentric_Nm, 0, 1e-12);
});

test("the ideal cycle gains work from the longer expansion", () => {
  // Equal ratios give the Otto cycle: η = 1 − r^(1 − γ). For r = 10 and
  // γ = 1.4 that is 1 − 10^−0.4 = 0.601893, whatever the heat added.
  for (const heat of [8e5, 2e6])
    close(idealCycle(10, 10, heat).efficiency, 1 - 10 ** -0.4, 1e-12);
  // T2 = 300·10^0.4 = 753.57 K. With cv = 287.05/0.4 = 717.625 J/(kg·K),
  // 2 MJ/kg raises it by 2786.97 K.
  close(idealCycle(10, 10, 2e6).peak_K, 753.566 + 2786.971, 1e-2);
  // Expanding further always leaves less heat to reject.
  const long = idealCycle(10, 14.8, 2e6);
  assert.ok(long.efficiency > idealCycle(10, 10, 2e6).efficiency);
  // Expanding all the way to intake pressure is the Atkinson limit. The
  // release temperature then equals T1·re/rc, so only constant-pressure
  // heat rejection remains: η = 1 − γ·(T5 − T1)/(T3 − T2).
  const t2 = 300 * 10 ** 0.4,
    t3 = t2 + 2e6 / 717.625;
  // p4 = p1 needs T3·re^(−0.4) = 300·re/10, so re = (T3/30)^(1/1.4).
  const full = (t3 / 30) ** (1 / 1.4);
  const atkinson = idealCycle(10, full, 2e6);
  close(atkinson.release_Pa, 100e3, 1e-6);
  close(atkinson.efficiency, 1 - (1.4 * (30 * full - 300)) / (t3 - t2), 1e-12);
  // The work integral along the real piston motion agrees with the heat
  // balance at the fitted expansion ratio 1 + 9 × 163/110.
  const closed = idealCycle(10, 1 + (9 * 163) / 110, 2e6).work_J_kg;
  close(tracedWork_J_kg(fittedLinkage, 10, 2e6) / closed, 1, 1e-8);
});

verifyBench(variableCompression);

test("the variable-compression linkage spans the range Nissan quotes", () => {
  // Compression ratio is the largest gap between crown and head over the
  // smallest. The fit puts 8:1 at one end of the travel and 14:1 at the
  // other.
  const low = compression(vcFitted, shaftAngle(0)),
    high = compression(vcFitted, shaftAngle(100));
  close(low.ratio, 8, 1e-9, "low end");
  close(high.ratio, 14, 1e-9, "high end");
  // The same ratio from its definition: 1 + stroke / clearance.
  close(1 + low.stroke_m / low.clearance_m, 8, 1e-9);
  close(1 + high.stroke_m / high.clearance_m, 14, 1e-9);
  // The stored constants are what the fit returns for the assumed layout.
  const again = fitControl(vcLayout);
  close(again.throw_m, vcFit.throw_m, 1e-12, "throw");
  close(again.head_m, vcFit.head_m, 1e-12, "head");
  // The actuator moves both dead centres the same way, and the ratio
  // changes at every step.
  assert.ok(high.top.height_m > low.top.height_m);
  assert.ok(high.bottom.height_m > low.bottom.height_m);
  let previous = low.ratio;
  for (let setting = 5; setting <= 100; setting += 5) {
    const next = compression(vcFitted, shaftAngle(setting)).ratio;
    assert.ok(next > previous, `ratio rises at ${setting}%`);
    previous = next;
  }
  // A full turn of the control shaft returns the same ratio.
  close(
    compression(vcFitted, shaftAngle(30) + 2 * Math.PI).ratio,
    compression(vcFitted, shaftAngle(30)).ratio,
    1e-9,
  );
});

test("the variable-compression linkage reduces to a slider-crank", () => {
  // With the upper link on the crank pin and the cylinder over the crank,
  // the piston follows y = r·cos θ + √(L² − r²·sin² θ) at any actuator
  // setting. Stroke is 2r. With the head 2r/9 above top dead centre the
  // ratio is 1 + 2r/(2r/9) = 10.
  const r = vcLayout.crank_m,
    rod = vcLayout.upper_m;
  const plain = {
    ...vcFitted,
    toUpper_m: 0,
    offset_m: 0,
    head_m: r + rod + (2 * r) / 9,
  };
  for (const setting of [0, 40, 100]) {
    const alpha = shaftAngle(setting);
    for (const angle of [0, 37, 90, 180, 301]) {
      const t = angle * deg;
      close(
        vcPose(plain, alpha, t).height_m,
        r * Math.cos(t) + Math.sqrt(rod * rod - (r * Math.sin(t)) ** 2),
        1e-15,
      );
    }
    const c = compression(plain, alpha);
    close(c.stroke_m, 2 * r, 1e-12);
    close(c.ratio, 10, 1e-9);
    close(c.top.angle, 0, 1e-9);
    close(c.bottom.angle, Math.PI, 1e-9);
    // At 90° the piston moves at −r per radian, so 100 N on the piston
    // gives 100·r of crank torque and loads neither the control link nor
    // its shaft.
    close(vcRate(plain, alpha, 90 * deg), -r, 1e-15);
    const torque = vcTorques(plain, alpha, 90 * deg, 100);
    close(torque.crank_Nm, 100 * r, 1e-12);
    close(torque.control_Nm, 0, 1e-12);
    close(torque.control_N, 0, 1e-9);
    // The upper link leans by asin(r/L), so it carries 100/cos of that in
    // compression.
    close(torque.upper_N, -100 / Math.sqrt(1 - (r / rod) ** 2), 1e-9);
  }
});

verifyBench(radialEngine);

test("the radial fires 1-3-5-2-4 at even 144° intervals", () => {
  // Five cylinders are 72° apart. A four-stroke cylinder fires on every
  // second turn, so the crank passes one cylinder between power strokes:
  // 2 × 72° = 144°, and five of them fill the 720° cycle.
  assert.deepEqual(firingOrder(), [1, 3, 5, 2, 4]);
  const angles = [0, 1, 2, 3, 4]
    .map((k) => firingAngle(k) / deg)
    .sort((a, b) => a - b);
  angles.forEach((angle, i) => close(angle, 144 * i, 1e-9));
});

test("articulated rods change the strokes and timing", () => {
  const engine = { throw_m: 0.045, rod_m: 0.16, knuckle_m: 0.03 };
  // The master piston is on a plain slider-crank: stroke 2r, with top
  // dead centre on its own axis.
  const master = deadCentres(engine, 0);
  close(master.stroke_m, 0.09, 1e-12);
  close(master.late, 0, 1e-9);
  // With the crank on cylinder 1's axis the master rod is upright, so
  // knuckle pin k sits R out along a line parallel to its own cylinder.
  // Its piston is then R + r·cos(72°k) + √(ℓ² − r²·sin²(72°k)) from the
  // centre, with ℓ = L − R.
  const r = 0.045,
    knuckle = 0.03,
    link = 0.16 - 0.03;
  const upright = radialPose(engine, 0);
  for (let k = 1; k < 5; k++) {
    const angle = 72 * k * deg;
    close(
      upright.radius_m[k],
      knuckle +
        r * Math.cos(angle) +
        Math.sqrt(link * link - (r * Math.sin(angle)) ** 2),
      1e-15,
    );
  }
  // Mirror-image cylinders share a stroke and have opposite timing errors.
  const centres = [0, 1, 2, 3, 4].map((k) => deadCentres(engine, k));
  close(centres[1].stroke_m, centres[4].stroke_m, 1e-12);
  close(centres[2].stroke_m, centres[3].stroke_m, 1e-12);
  close(centres[1].late, -centres[4].late, 1e-9);
  close(centres[2].late, -centres[3].late, 1e-9);
  // The articulated strokes are not the master's, and the two solutions of
  // the rod loops agree on by how much.
  for (let k = 1; k < 5; k++) {
    assert.ok(Math.abs(centres[k].stroke_m - 0.09) > 5e-5, "cylinder " + k);
    close(strokeByLoop(engine, k), centres[k].stroke_m, 1e-11);
  }
  for (const angle of [0, 50, 200, 333]) {
    const direct = radialPose(engine, angle * deg).radius_m,
      newton = poseByLoop(engine, angle * deg).radius_m;
    for (let k = 0; k < 5; k++) close(newton[k], direct[k], 1e-13);
  }
  // With the knuckle pins on the crank pin every rod is a plain rod, so
  // each piston repeats the master's motion 72° later and all strokes are
  // 2r.
  const plain = { ...engine, knuckle_m: 0 };
  for (let k = 0; k < 5; k++) {
    const c = deadCentres(plain, k);
    close(c.stroke_m, 0.09, 1e-12);
    close(c.late, 0, 1e-9);
    close(
      radialPose(plain, (40 + 72 * k) * deg).radius_m[k],
      radialPose(plain, 40 * deg).radius_m[0],
      1e-15,
    );
  }
  // Master piston at 90°: it moves at −r per radian.
  close(pistonRates(engine, 90 * deg)[0], -r, 1e-15);
});

test("the radial's primary inertia force is one rotating vector", () => {
  // Σ m·r·ω²·cos(θ − 72°k)·û_k over five cylinders is (5/2)·m·r·ω² along
  // the crank pin. With m = 0.8 kg, r = 45 mm and 1,800 rpm:
  // ω = 188.4956 rad/s and 2.5 × 0.8 × 0.045 × ω² = 3,197.75 N.
  const engine = { throw_m: 0.045, rod_m: 0.16, knuckle_m: 0.03 };
  const omega = (1800 * Math.PI) / 30;
  for (const angle of [0, 17, 90, 144, 301]) {
    const [x, y] = primaryForce(engine, 0.8, omega, angle * deg);
    close(Math.hypot(x, y), 3197.75, 0.01);
    // It points along the crank pin, which is 90° + θ from the x axis.
    close(x, -3197.7518 * Math.sin(angle * deg), 1e-3);
    close(y, 3197.7518 * Math.cos(angle * deg), 1e-3);
  }
  // With plain rods of infinite length the true force is the primary one.
  // A 100 m rod leaves less than a thousandth.
  const long = { throw_m: 0.045, rod_m: 100, knuckle_m: 0 };
  const [x, y] = exactForce(long, 0.8, omega, 40 * deg);
  const [px, py] = primaryForce(long, 0.8, omega, 40 * deg);
  assert.ok(Math.hypot(x - px, y - py) < 3.2);
  // The articulated rods leave a residue the counterweight cannot cancel.
  const [ex, ey] = exactForce(engine, 0.8, omega, 40 * deg);
  const [qx, qy] = primaryForce(engine, 0.8, omega, 40 * deg);
  assert.ok(Math.hypot(ex - qx, ey - qy) > 30);
});

verifyBench(scrollCompressor);

// 20 mm pitch, 4 mm walls and 30 mm tall, with 3.5 wraps from a tip at
// 90° of involute angle.
const scroll = {
  base_m: 0.02 / (2 * Math.PI),
  wall_m: 0.004,
  start: Math.PI / 2,
  end: Math.PI / 2 + 7 * Math.PI,
  height_m: 0.03,
};

test("the scroll's pocket volume follows from its involutes", () => {
  // A wall of thickness t rolls in a gap of pitch − t, so the orbit radius
  // is pitch/2 − t = 10 − 4 = 6 mm.
  close(orbitRadius(scroll), 0.006, 1e-15);
  // Pocket area between contacts at φ − 2π and φ is π·ρ·a·(2φ − 3π). With
  // a = pitch/2π, a tip at π/2 and N wraps the sealed pocket holds
  // h·ρ·pitch·π·(2N − 1) = 0.03 × 0.006 × 0.02 × π × 6 = 67.858 cm³.
  close(pocketVolume(scroll, 0) * 1e6, 67.8584, 1e-4);
  // The same pocket measured from the wall outlines, and its twin.
  close(measuredVolume(scroll, 0) / pocketVolume(scroll, 0), 1, 1e-7);
  close(measuredVolume(scroll, 2, true) / pocketVolume(scroll, 2), 1, 1e-7);
  // It stays sealed for N − 1.5 = 2 turns and opens at 2φ_tip + 3π = 4π
  // against 12π when sealed, so the built-in volume ratio is N − 0.5 = 3.
  close(sealedTravel(scroll), 4 * Math.PI, 1e-12);
  close(volumeRatio(scroll), 3, 1e-12);
  // Volume falls linearly, so it halves three quarters of the way there:
  // 12π − 2θ = 6π at θ = 3π, which is 540° of shaft.
  close(
    pocketVolume(scroll, 3 * Math.PI) / pocketVolume(scroll, 0),
    0.5,
    1e-12,
  );
  close(
    measuredVolume(scroll, 3 * Math.PI) / measuredVolume(scroll, 0),
    0.5,
    1e-7,
  );
});

test("a sealed scroll pocket keeps its air", () => {
  // Isothermal ideal gas: halving the volume doubles the pressure and
  // leaves the temperature alone.
  const cool = stepSealed(scroll, 1, 0, 3 * Math.PI);
  close(cool.pressureRatio, 2, 1e-7);
  close(cool.temperatureRatio, 1, 1e-12);
  // Adiabatic: the same halving gives 2^1.4 = 2.6390 in pressure and
  // 2^0.4 = 1.3195 in temperature.
  const hot = stepSealed(scroll, 1.4, 0, 3 * Math.PI);
  close(hot.pressureRatio, 2 ** 1.4, 1e-6);
  close(hot.temperatureRatio, 2 ** 0.4, 1e-6);
  // Mass is p·V/(R·T) in both cases.
  for (const r of [cool, hot])
    close((r.pressureRatio * r.volumeRatio) / r.temperatureRatio, 1, 1e-7);
});

test("the scroll's built-in pressure sets its best delivery pressure", () => {
  const duty = { inlet_Pa: 1e5, inlet_K: 293.15, line_Pa: 8e5, rpm: 3000 };
  const out = scrollPerformance(scroll, duty);
  // A volume ratio of 3 gives 3 bar isothermal and 3^1.4 = 4.6555 bar
  // adiabatic, at 293.15 × 3^0.4 = 454.92 K.
  close(out.builtIsothermal_Pa, 3e5, 1e-6);
  close(out.built_Pa, 4.65554e5, 1);
  close(out.opening_K, 454.92, 0.01);
  // m = p·V/(R·T) = 1e5 × 67.858e-6 / (287.05 × 293.15) = 80.64 mg.
  close(out.mass_kg * 1e6, 80.64, 0.01);
  // Two pockets seal per turn: 2 × 67.858 cm³ × 3,000 /min = 407.15 L/min.
  close(out.flow_m3_s * 60000, 407.15, 0.01);
  // Isothermal power is p·Q·ln(8) = 1e5 × 6.7858e-3 m³/s × 2.0794 = 1,411 W.
  close(out.isothermal_W, 1411.1, 0.1);
  // Ideal adiabatic power is 3.5·p·Q·(8^(2/7) − 1) = 1,927 W.
  close(out.adiabatic_W, 3.5 * 1e5 * 6.78584e-3 * (8 ** (2 / 7) - 1), 0.1);
  // The scroll matches it only when the line sits at the built-in
  // pressure. Either side of that it needs more.
  const matched = scrollPerformance(scroll, { ...duty, line_Pa: out.built_Pa });
  close(matched.indicated_W / matched.adiabatic_W, 1, 1e-12);
  for (const line_Pa of [2e5, 3e5, 6e5, 8e5, 12e5]) {
    const r = scrollPerformance(scroll, { ...duty, line_Pa });
    assert.ok(r.indicated_W > r.adiabatic_W, String(line_Pa));
    assert.ok(r.adiabatic_W > r.isothermal_W, String(line_Pa));
  }
});
