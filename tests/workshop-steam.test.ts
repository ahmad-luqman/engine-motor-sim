import test from "node:test";
import { strict as assert } from "node:assert";
import { verifyBench } from "./workshopHarness";
import { defaults, getMachine } from "../src/sim/catalog";
import { steam } from "../src/sim/steam";
import { saturation, singlePhase } from "../src/sim/water";
import {
  balanceSpeed,
  engineTorque,
  governorMillLoad,
  governorTarget,
  halfFall_s,
  linearDroop_rpm,
  millLoad,
  millRun,
  restCutoff,
  settle,
  slopes,
  withinTurn,
  type MillSetup,
} from "../src/sim/workshop/benches/governor-mill-load";
import {
  hullResistance_N,
  kQ,
  kT,
  marinePropellerLoad,
  match,
  openWaterEfficiency,
  point,
  propellerTorque_Nm,
  quadraticHullAdvance,
  thrust_N,
  type ShipSetup,
} from "../src/sim/workshop/benches/marine-propeller-load";
import {
  clearanceVolume,
  diagram,
  fullCushion,
  loopWork_J,
  type CylinderSetup,
} from "../src/sim/workshop/benches/clearance-volume";
import {
  baseFiring_W,
  boilerStorage,
  drumContents,
  drumPressure_Pa,
  drumRun,
  drumSlopes,
  holdingFiring_W,
  initialState,
  pressureRate_Pa_s,
  saturated,
  slopeAfterStep_Pa_s,
  start_s,
  step_s,
  type DrumSetup,
} from "../src/sim/workshop/benches/boiler-storage";

verifyBench(governorMillLoad);
verifyBench(marinePropellerLoad);
verifyBench(clearanceVolume);
verifyBench(boilerStorage);

const close = (a: number, b: number, relative: number, label = "") =>
  assert.ok(
    Math.abs(a - b) <= relative * Math.max(Math.abs(a), Math.abs(b)),
    `${label} ${a} against ${b}`,
  );

const mill: MillSetup = {
  load_Nm: 4200,
  step_Nm: 1200,
  at_s: 10,
  constant: false,
  inertia: 2100,
  set_rpm: 30,
  gain: 6,
  lag_s: 1.5,
};

test("the governor bench reads its torque from the Watt beam preset", () => {
  const beam = getMachine("beam"),
    p = defaults(beam);
  // The preset's own point: 61% cut-off at 30 rpm. docs/STEAM.md quotes
  // 19.12 kW net of the feed pump. The shaft itself turns out 19.15 kW.
  const preset = steam(beam, p, 30).torque;
  close(engineTorque(61, 30), preset, 1e-12, "grid point");
  assert.equal(((preset * Math.PI) / 1000).toFixed(2), "19.15");
  // Between grid points, and at speeds the table never sampled.
  for (const [cutoff, rpm] of [
    [40.5, 47],
    [12.7, 22],
    [77.3, 5],
    [33.33, 61],
  ])
    close(
      engineTorque(cutoff, rpm),
      steam(beam, { ...p, cutoff }, rpm).torque,
      5e-4,
      `cut-off ${cutoff}% at ${rpm} rpm`,
    );
  // docs/STEAM.md: at 17.68 rpm the speed swings 13.92 rpm within a turn
  // on 2,100 kg·m² and 7.11 rpm on twice that.
  const slow = steam(beam, p, 17.68).torque;
  assert.equal(withinTurn(61, 17.68, slow, 2100).swing_rpm.toFixed(2), "13.92");
  assert.equal(withinTurn(61, 17.68, slow, 4200).swing_rpm.toFixed(2), "7.11");
  // ½ J (ω_max² − ω_min²) equals the work swing of the torque trace.
  const turn = withinTurn(61, 30, preset, 2100);
  close(
    0.5 * 2100 * (Math.PI / 30) ** 2 * (turn.fastest ** 2 - turn.slowest ** 2),
    turn.work_J,
    1e-9,
    "kinetic swing",
  );
});

test("without a governor the mill load sets the speed by torque balance alone", () => {
  // The preset's mechanical efficiency is 0.94 − 0.14 (rpm / 68)², so at a
  // fixed cut-off T(N) = T(30) (0.94 − 0.14 (N/68)²) / m₀.
  const m0 = 0.94 - 0.14 * (30 / 68) ** 2;
  // Mill torque proportional to speed: 4200 (0.94 − 0.14 N²/4624) / m₀ =
  // 5400 N / 30, a quadratic a N² + b N − c = 0.
  const a = (4200 * 0.14) / 4624 / m0,
    b = 5400 / 30,
    c = (4200 * 0.94) / m0;
  const expected = (-b + Math.sqrt(b * b + 4 * a * c)) / (2 * a);
  assert.equal(expected.toFixed(2), "23.60");
  close(balanceSpeed(mill, false), expected, 1e-9, "proportional mill");

  // Constant mill torque: the engine gains only 0.94 / m₀ = 1.0299 times
  // its torque by slowing to rest. A 2% step settles at
  // 68 √((0.94 − 1.02 m₀) / 0.14) = 17.24 rpm and a 4% step stalls it.
  const steady = { ...mill, constant: true };
  assert.equal((0.94 / m0).toFixed(4), "1.0299");
  close(
    balanceSpeed({ ...steady, step_Nm: 84 }, false),
    68 * Math.sqrt((0.94 - 1.02 * m0) / 0.14),
    1e-9,
    "2% step",
  );
  assert.equal(balanceSpeed({ ...steady, step_Nm: 168 }, false), 0);

  // A stalled run has spent exactly its kinetic energy: ½ × 2100 × π².
  const run = millRun({ ...steady, step_Nm: 1200 }, false);
  assert.ok(run.stall_s > steady.at_s && run.rpm.at(-1) === 0);
  close(run.kineticChange_J, -0.5 * 2100 * Math.PI ** 2, 1e-12, "kinetic");
  close(run.workIn_J - run.workOut_J, run.kineticChange_J, 1e-6, "work");

  // Inertia scales the time and nothing else: J dω/dt = f(ω).
  close(halfFall_s({ ...mill, inertia: 4200 }), 2 * halfFall_s(mill), 1e-3);
});

test("the governor's droop follows from its gain", () => {
  const rest = restCutoff(mill);
  close(engineTorque(rest, 30), 4200, 1e-9, "rest cut-off");
  // The run comes to rest where the solver's own torque meets the mill.
  const end = settle(mill, true);
  assert.ok(end.settled);
  close(end.rpm, balanceSpeed(mill, true), 1e-7, "settled speed");
  close(end.cut, governorTarget(mill, rest, end.rpm), 1e-7, "cut-off");
  close(end.cut, rest + 6 * (30 - end.rpm), 1e-7, "cut-off from the gain");
  const beam = getMachine("beam");
  close(
    steam(beam, { ...defaults(beam), cutoff: end.cut }, end.rpm).torque,
    millLoad(mill, end.rpm, true),
    5e-4,
    "solver torque at the governed point",
  );
  // The droop is far smaller than without the governor.
  assert.ok(30 - end.rpm < (30 - balanceSpeed(mill, false)) / 3);
  // Small step: droop = ΔT / (K ∂T/∂c + dT_mill/dN − ∂T/∂N).
  const small = { ...mill, step_Nm: 4.2 };
  const k = slopes(small);
  close(k.mill, 4204.2 / 30, 1e-6, "mill slope");
  close(
    30 - balanceSpeed(small, true),
    4.2 / (6 * k.cut + k.mill - k.engine),
    2e-3,
    "small-signal droop",
  );
  close(
    linearDroop_rpm(small, true),
    4.2 / (6 * k.cut + k.mill - k.engine),
    1e-12,
  );
  // Ten times the gain leaves close to a tenth of the droop.
  const stiff = 30 - balanceSpeed({ ...small, gain: 60 }, true);
  assert.ok(stiff < (30 - balanceSpeed(small, true)) / 5);
});

const ship: ShipSetup = {
  cutoff: 52,
  diameter: 2.3,
  wake: 0.2,
  deduction: 0.15,
  area: 420,
  foul: 0,
  tow_N: 0,
};

test("the assumed propeller and hull give hand-checked forces", () => {
  // KT = 0.4 (1 − J), KQ = 0.05 (1 − J / 1.25).
  close(kT(0.5), 0.2, 1e-12);
  close(kQ(0.5), 0.03, 1e-12);
  // η₀ = J KT / (2π KQ) = 0.5 × 0.2 / (2π × 0.03) = 0.5305.
  assert.equal(openWaterEfficiency(0.5).toFixed(4), "0.5305");
  assert.equal(kT(1), 0);
  assert.ok(kQ(1) > 0);
  // Bollard pull at 2 rev/s: T = 1025 × 2² × 2.3⁴ × 0.4 = 45.89 kN and
  // Q = 1025 × 2² × 2.3⁵ × 0.05 = 13.19 kN·m.
  assert.equal((thrust_N(ship, 2, 0) / 1000).toFixed(2), "45.89");
  assert.equal((propellerTorque_Nm(ship, 2, 0) / 1000).toFixed(2), "13.19");
  // Hull at 4 m/s. Viscous: ½ × 1025 × 420 × 0.0045 × 16 = 15,498 N.
  // Fn = 4 / √(9.80665 × 40) = 0.20196, so the wave coefficient is
  // 0.5 × Fn⁴ = 0.000832 and the total is 15,498 × 0.005332 / 0.0045.
  close(hullResistance_N({ ...ship, waves: false }, 4), 15498, 1e-9);
  const froude = 4 / Math.sqrt(9.80665 * 40);
  close(
    hullResistance_N(ship, 4),
    15498 * (1 + (0.5 * froude ** 4) / 0.0045),
    1e-12,
  );
  assert.equal(hullResistance_N(ship, 4).toFixed(0), "18363");
});

test("a quadratic hull recovers the cubic law and the real match does not", () => {
  // Without waves or tow, thrust balance reduces to 0.4 (1 − J) = a J² with
  // a = 420 × 0.0045 / (2 × 2.3² × 0.8² × 0.85) = 0.32838, so J = 0.6515.
  const a = (420 * 0.0045) / (2 * 2.3 ** 2 * 0.8 ** 2 * 0.85);
  const J = (-0.4 + Math.sqrt(0.16 + 1.6 * a)) / (2 * a);
  assert.equal(a.toFixed(5), "0.32838");
  assert.equal(J.toFixed(4), "0.6515");
  const plain = { ...ship, waves: false };
  close(quadraticHullAdvance(plain), J, 1e-12);
  const one = point(plain, 60),
    two = point(plain, 120);
  close(one.J, J, 1e-9, "J at 60 rpm");
  close(two.J, J, 1e-9, "J at 120 rpm");
  close(two.delivered_W, 8 * one.delivered_W, 1e-9, "cubic law");
  close(two.speed, 2 * one.speed, 1e-9, "speed in step with the shaft");
  // With wave drag the same doubling costs more than eight times.
  assert.ok(point(ship, 120).delivered_W > 8.1 * point(ship, 60).delivered_W);

  // The matched point balances both thrust and torque on the real preset.
  const now = match(ship);
  const marine = getMachine("marine");
  close(
    0.97 * steam(marine, defaults(marine), now.rpm).torque,
    now.torque,
    1e-9,
    "torque",
  );
  close(now.thrust * 0.85, hullResistance_N(ship, now.speed), 1e-9, "thrust");
  close(now.delivered_W, 2 * Math.PI * (now.rpm / 60) * now.torque, 1e-12);
  // P_E / P_D = η₀ (1 − t) / (1 − w), with (1 − 0.15) / (1 − 0.2) = 1.0625.
  close(now.propulsive, now.openWater * 1.0625, 1e-9, "propulsive");
  assert.ok(now.rpm > 100 && now.rpm < 180 && now.knots > 6 && now.knots < 11);

  // A tow beyond the bollard pull holds the ship. Thrust stays positive
  // and no useful power is delivered.
  const held = match({ ...ship, tow_N: 1e6 });
  assert.equal(held.speed, 0);
  assert.equal(held.J, 0);
  assert.equal(held.effective_W, 0);
  assert.ok(held.thrust > 0 && held.rpm < now.rpm);
  // A tow the ship can move still drops the advance ratio.
  assert.ok(match({ ...ship, tow_N: 20000 }).J < now.J - 0.1);
});

const cylinder: CylinderSetup = {
  supply_Pa: 12e5,
  back_Pa: 1e5,
  swept_m3: 0.028,
  clearance: 0.08,
  cutoff: 0.3,
  closure: 0.2,
};

test("the indicator diagram with clearance matches its segments by hand", () => {
  // V_c = 2.24 L, V₁ = 10.64 L, V₂ = 30.24 L, exhaust closes at 7.84 L.
  const d = diagram(cylinder);
  // Admission 12 bar × 8.4 L. Expansion 12 bar × 10.64 L × ln(30.24/10.64).
  close(d.admission_J, 10080, 1e-12);
  close(d.expansion_J, 12768 * Math.log(30.24 / 10.64), 1e-12);
  assert.equal(d.expansion_J.toFixed(1), "13336.8");
  // Exhaust 1 bar × 22.4 L. Compression 1 bar × 7.84 L × ln(7.84/2.24).
  close(d.exhaust_J, 2240, 1e-12);
  close(d.compression_J, 784 * Math.log(3.5), 1e-12);
  assert.equal(d.work_J.toFixed(1), "20194.6");
  assert.equal((d.mep_Pa / 1e5).toFixed(3), "7.212");
  // Release at 12 × 10.64 / 30.24 bar and compression to 7.84 / 2.24 bar.
  close(d.release_Pa, (12e5 * 10.64) / 30.24, 1e-12);
  close(d.compressed_Pa, 3.5e5, 1e-12);
  close(loopWork_J(cylinder), d.work_J, 1e-9, "numerical loop");
  // Steam per stroke: (p₁V₁ − p_b V_shut) / (p₁ v₁), v₁ from IF97.
  const v1 = saturation(12e5).vapor.v;
  close(d.steam_kg, (12768 - 784) / (12e5 * v1), 1e-12);
  assert.equal((d.steam_kg * 1000).toFixed(2), "61.17");
  // A full cushion needs the exhaust closed 0.08 × (12 − 1) of a stroke out.
  close(fullCushion(cylinder), 0.88, 1e-12);
});

test("zero clearance reduces to the textbook diagram and stays finite", () => {
  // p₁V₁(1 + ln r) − p_b V₂ = 10,080 × (1 + ln(1/0.3)) − 2,800 J.
  const tight = diagram({ ...cylinder, clearance: 0, closure: 0 });
  close(tight.work_J, 10080 * (1 + Math.log(1 / 0.3)) - 2800, 1e-12);
  assert.equal(tight.work_J.toFixed(1), "19416.0");
  close(tight.steam_kg, 0.0084 / saturation(12e5).vapor.v, 1e-12);
  // Clearance without compression: more work a stroke, but more steam for it.
  const open = diagram({ ...cylinder, closure: 0 });
  assert.ok(open.work_J > tight.work_J && open.kgPerKWh > tight.kgPerKWh);
  // No clearance but an early exhaust closure: the trapped 5.6 L reaches
  // 12 bar at 5.6 / 12 L and the rest is pushed back at 12 bar.
  const pushed = diagram({ ...cylinder, clearance: 0 });
  close(pushed.lift, 0.0056 / 12, 1e-12);
  close(pushed.compression_J, 560 * Math.log(12), 1e-12);
  close(pushed.return_J, 560, 1e-12);
  assert.equal(pushed.compressed_Pa, 12e5);
  close(loopWork_J({ ...cylinder, clearance: 0 }), pushed.work_J, 1e-9);
  // Full-stroke admission: (p₁ − p_b) V_s = 11 bar × 28 L for any clearance.
  for (const clearance of [0, 0.08, 0.2])
    close(
      diagram({ ...cylinder, clearance, cutoff: 1, closure: 0 }).work_J,
      30800,
      1e-12,
    );
  // Compression exactly to supply pressure: only the swept admission
  // volume is drawn, 8.4 L at v₁.
  const cushioned = diagram({ ...cylinder, closure: 0.88 });
  close(cushioned.compressed_Pa, 12e5, 1e-12);
  close(cushioned.steam_kg, 0.0084 / saturation(12e5).vapor.v, 1e-9);
});

const drum: DrumSetup = {
  volume_m3: 6,
  fill: 0.7,
  set_Pa: 12e5,
  base_kg_s: 0.35,
  extra_kg_s: 0.25,
  peak_s: 240,
  reserve: 0.3,
  lag_s: 30,
  held: false,
};

test("the drum starts in balance with IF97 properties", () => {
  const w = saturated(12e5);
  // 4.2 m³ of water at v_f and 1.8 m³ of steam at v_g.
  const [mass, energy, firing] = initialState(drum);
  close(mass, 4.2 / w.vf + 1.8 / w.vg, 1e-12);
  assert.equal(mass.toFixed(0), "3700");
  const contents = drumContents(w, mass, 6);
  close(contents.level, 0.7, 1e-12);
  close(contents.energy_J, energy, 1e-12);
  // Firing = 0.35 kg/s × (h_g at 12 bar − h of water at 80 °C), which IF97
  // gives as 2,783.77 − 335.87 = 2,447.90 kJ/kg.
  const rise = saturation(12e5).vapor.h - singlePhase(1, 12e5, 353.15).h;
  assert.equal((rise / 1000).toFixed(1), "2447.9");
  close(firing, 0.35 * rise, 1e-12);
  close(baseFiring_W(drum), 0.35 * rise, 1e-12);
  close(holdingFiring_W(drum), 0.35 * rise, 1e-5, "holding firing");
  // Pressure is recovered from mass and energy at another state.
  const other = drumContents(saturated(10e5), mass, 6).energy_J;
  close(drumPressure_Pa(mass, other, 6, 12e5).p, 10e5, 1e-9, "inverse");
});

test("the pressure falls at the rate the saturated energy balance gives", () => {
  const [mass, , firing] = initialState(drum);
  // (∂U/∂p) against a plain difference of two equilibrium states.
  const k = drumSlopes(12e5, mass, 6);
  const span =
    drumContents(saturated(12.01e5), mass, 6).energy_J -
    drumContents(saturated(11.99e5), mass, 6).energy_J;
  close(k.perPa, span / 2000, 1e-5, "storage per pascal");
  // Feed follows the steam, so only energy changes:
  // dp/dt = −0.25 kg/s × 2,447.9 kJ/kg / (∂U/∂p) = −0.585 bar/min.
  const rise = saturation(12e5).vapor.h - singlePhase(1, 12e5, 353.15).h;
  const rate = pressureRate_Pa_s(drum, 12e5, mass, firing, 0.6);
  close(rate, (-0.25 * rise) / k.perPa, 1e-9);
  assert.equal(((-rate * 60) / 1e5).toFixed(3), "0.585");
  close(slopeAfterStep_Pa_s(drum, initialState(drum)), rate, 1e-4, "marched");
  // Nothing moves before the step.
  assert.ok(Math.abs(pressureRate_Pa_s(drum, 12e5, mass, firing, 0.35)) < 1e-9);
});

test("the store carries the peak and the books balance", () => {
  const run = drumRun(drum);
  const first = start_s / step_s,
    last = (start_s + drum.peak_s) / step_s;
  const s = run.samples;
  assert.equal(s[first].time, 60);
  assert.equal(s[first].p, 12e5);
  // 0.6 kg/s for 240 s.
  close(s[last].steam_kg - s[first].steam_kg, 144, 1e-12);
  // Heat to raise 144 kg lies between the enthalpy rise at the lowest and
  // at the set pressure. Store plus fire supply it.
  const lowest = Math.min(...s.map((v) => v.p));
  assert.ok(lowest < 11e5 && lowest > 9e5, String(lowest));
  const hfw = singlePhase(1, 12e5, 353.15).h;
  const supplied =
    s[first].energy - s[last].energy + s[last].fired_J - s[first].fired_J;
  assert.ok(supplied <= 144 * (saturated(12e5).hg - hfw) * (1 + 1e-6));
  assert.ok(supplied >= 144 * (saturated(lowest).hg - hfw) * (1 - 1e-6));
  // The fire alone cannot do it: at most 1.3 × base for 240 s.
  assert.ok(s[last].fired_J - s[first].fired_J <= 1.3 * run.base * 240);
  assert.ok(s[first].energy - s[last].energy > 0.2 * supplied);
  // The pressure is back at the set point by the end.
  close(s.at(-1)!.p, 12e5, 1e-6, "recovered");
  close(s[last].energy - s[0].energy, s[last].energyIn_J, 1e-5, "energy");
  assert.ok(
    Math.abs(s.at(-1)!.energy - s[0].energy - s.at(-1)!.energyIn_J) <
      1e-5 * run.fired_J,
  );

  // Holding the feed at base leaves 0.25 kg/s × 240 s less water in the
  // drum, and spares the pressure.
  const held = drumRun({ ...drum, held: true });
  close(held.samples[last].mass - held.samples[0].mass, -60, 1e-9);
  close(held.samples[last].massIn_kg, -60, 1e-9);
  assert.ok(Math.min(...held.samples.map((v) => v.p)) > lowest);
  // With no extra demand nothing moves at all.
  const quiet = drumRun({ ...drum, extra_kg_s: 0 });
  assert.ok(quiet.samples.every((v) => Math.abs(v.p - 12e5) < 1e-3));
});
