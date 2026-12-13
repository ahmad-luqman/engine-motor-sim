import test from "node:test";
import { strict as assert } from "node:assert";
import { machines, getMachine } from "../src/sim/catalog";
import { propulsion } from "../src/sim/workshop/slices/propulsion";
import { validateBench } from "../src/sim/workshop/report";
import {
  benchDefaults,
  type Bench,
  type Params,
} from "../src/sim/workshop/types";
import { verifyBench } from "./workshopHarness";
import { apcSlowFlyer9x38 as prop } from "../src/sim/workshop/data/apc-sf-9x3.8";
import {
  coefficientsAt,
  commonInterval,
  heldOutErrors,
  heldOutRun,
  predict,
  propellerStand,
  publishedEfficiencyAudit,
  standPoint,
  staticAt,
} from "../src/sim/workshop/benches/propeller-stand";

import {
  axialClosedForm,
  jetFlow,
  jetPoint,
  neutralDeflector,
  waterjet,
} from "../src/sim/workshop/benches/waterjet";

import {
  bladeForce,
  bladePitch,
  cycloidalPropeller,
  inducedPower_W,
  rotorMean,
  stallAngle,
} from "../src/sim/workshop/benches/cycloidal-propeller";

import {
  flettnerRotor,
  idealLiftCoefficient,
  rotorCoefficients,
  rotorSail,
} from "../src/sim/workshop/benches/flettner-rotor";

import {
  flapCycle,
  flappingWing,
  sectionDrag,
  sectionLift,
  wingInstant,
  wingStallAngle,
} from "../src/sim/workshop/benches/flapping-wing";

import {
  altitudeHistory,
  electrodynamicTether,
  magneticForce,
  motionalEmf,
  tetherPoint,
} from "../src/sim/workshop/benches/electrodynamic-tether";

const close = (actual: number, expected: number, tolerance: number) =>
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `${actual} is not within ${tolerance} of ${expected}`,
  );

// One frame as a sorted list of shapes, so tracers that swap places at the
// end of a loop still compare equal.
const frame = (b: Bench, p: Params, phase: number) =>
  b
    .draw(p, phase)
    .map((s) =>
      JSON.stringify(s, (_, v) =>
        typeof v === "number" ? Math.round(v * 1e4) / 1e4 + 0 : v,
      ),
    )
    .sort();

// What tests/workshop.test.ts asserts for the whole registry, repeated here
// so this slice can be verified on its own.
test("propulsion benches have unique ids and stay clear of preset ids", () => {
  const ids = propulsion.map((b) => b.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const b of propulsion) {
    assert.equal(b.family, "Propulsion");
    assert.ok(!machines.some((m) => m.id === b.id), b.id);
    if (b.related) assert.equal(getMachine(b.related).id, b.related);
    const keys = b.controls.flatMap((s) => s.items.map((c) => c.key));
    assert.equal(new Set(keys).size, keys.length, b.id + " control keys");
    assert.ok(!keys.includes("v") && !keys.includes("embed"), b.id);
    assert.ok(keys.length >= 4 && keys.length <= 9, b.id + " control count");
    const p = benchDefaults(b);
    assert.deepEqual(validateBench(b, p), p);
    const readings = b.solve(p).readings.length;
    assert.ok(readings >= 6 && readings <= 14, b.id + " reading count");
    for (const plot of b.plots(p))
      assert.ok(plot.lines[0].points.length >= 41, b.id + " " + plot.title);
    assert.ok(b.draw(p, 0.3).length <= 300, b.id + " shape count");
    // The drawing loops: the last frame meets the first.
    assert.deepEqual(frame(b, p, 1), frame(b, p, 0), b.id + " loops");
    // It also moves in between.
    assert.notDeepEqual(frame(b, p, 0.37), frame(b, p, 0), b.id + " moves");
  }
});

for (const b of propulsion) verifyBench(b);

// ───────────────────────── Propeller test stand ─────────────────────────

test("the propeller data module holds the four published tables", () => {
  // Row counts and end rows as printed in the University of Illinois files.
  assert.equal(prop.low.rows.length, 15);
  assert.equal(prop.test.rows.length, 17);
  assert.equal(prop.high.rows.length, 17);
  assert.equal(prop.static.length, 16);
  assert.deepEqual(prop.low.rows[0], {
    J: 0.154,
    CT: 0.0769,
    CP: 0.0352,
    eta: 0.336,
  });
  assert.deepEqual(prop.high.rows.at(-1), {
    J: 0.53,
    CT: 0.0105,
    CP: 0.0223,
    eta: 0.25,
  });
  assert.deepEqual(prop.test.rows[7], {
    J: 0.353,
    CT: 0.0489,
    CP: 0.0306,
    eta: 0.566,
  });
  assert.deepEqual(prop.static[9], { rpm: 5041, CT: 0.1005, CP: 0.039 });
  close(prop.diameter_m, 0.2286, 1e-12); // 9 in × 25.4 mm
});

test("the propeller stand reproduces the survey's held-out prediction", () => {
  // docs/FUTURE-MACHINES.md, "Predict a wind-tunnel run".
  // The 4,017 rpm run starts at J = 0.154 and the 6,018 rpm run ends at
  // J = 0.530, so those bound the interval both references cover.
  assert.deepEqual(commonInterval, { from: 0.154, to: 0.53 });
  const run = heldOutRun();
  assert.equal(run.length, 17);
  const blank = run.filter((r) => r.predicted === null).map((r) => r.J);
  assert.deepEqual(blank, [0.119, 0.15, 0.553, 0.586, 0.607, 0.65]);

  const errors = heldOutErrors();
  assert.equal(errors.rows, 17);
  assert.equal(errors.covered.length, 11);
  assert.equal(errors.covered[0].J, 0.186);
  assert.equal(errors.covered.at(-1)!.J, 0.517);

  // The survey's table row at J = 0.353.
  const row = run.find((r) => r.J === 0.353)!;
  assert.equal(row.predicted!.CT.toFixed(5), "0.04835");
  assert.equal(row.predicted!.CP.toFixed(5), "0.03085");
  assert.equal((100 * row.predicted!.eta).toFixed(2), "55.32");
  assert.equal(row.measured.CT, 0.0489);
  assert.equal(row.measured.CP, 0.0306);
  assert.equal((100 * row.measured.eta).toFixed(1), "56.6");

  // Root mean square errors across the 11 covered rows.
  assert.equal(errors.rms.CT.toFixed(6), "0.001038");
  assert.equal(errors.rms.CP.toFixed(6), "0.000212");
  assert.equal((100 * errors.rms.eta).toFixed(2), "1.73");

  // The largest efficiency error is at the last covered point.
  assert.equal(errors.worst.J, 0.517);
  assert.equal((100 * errors.worst.predicted.eta).toFixed(2), "23.46");
  assert.equal((100 * errors.worst.measured.eta).toFixed(1), "27.5");
});

test("the propeller map interpolates and never extrapolates", () => {
  // At a reference speed the map returns that run's own row.
  const bottom = predict(4017, 0.311)!;
  close(bottom.CT, 0.0521, 1e-15);
  close(bottom.CP, 0.0312, 1e-15);
  const top = predict(6018, 0.403)!;
  close(top.CT, 0.0408, 1e-15);
  close(top.CP, 0.0294, 1e-15);
  // Halfway in rpm at J = 0.154. The 6,018 rpm run has no row there, so
  // interpolate between J = 0.153 and 0.180:
  //   CT = 0.0844 + (0.001 / 0.027)(0.0807 − 0.0844) = 0.0842630
  //   CP = 0.0380 + (0.001 / 0.027)(0.0374 − 0.0380) = 0.0379778
  // and the 4,017 rpm row is 0.0769 and 0.0352, so the means are
  //   CT = 0.0805815, CP = 0.0365889.
  const mid = predict((4017 + 6018) / 2, 0.154)!;
  close(mid.CT, 0.0805815, 5e-8);
  close(mid.CP, 0.0365889, 5e-8);
  // Blank outside the common interval and outside the measured speeds.
  assert.equal(predict(5010, 0.153), null);
  assert.equal(predict(5010, 0.531), null);
  assert.equal(predict(4016, 0.3), null);
  assert.equal(predict(6019, 0.3), null);
  assert.equal(coefficientsAt(5010, 0.6).source, "blank");
  assert.equal(standPoint(5010, 20, 1.225).thrust_N, 0);
  // The reserved run is never an input: its own rows are not reproduced.
  const held = predict(5010, 0.353)!;
  assert.notEqual(held.CT.toFixed(4), "0.0489");
});

test("the propeller stand converts coefficients to thrust and power", () => {
  // Static row at 5,041 rpm: CT = 0.1005, CP = 0.0390. With ρ = 1.225 kg/m³,
  // n = 5041 / 60 = 84.0167 rev/s and D = 0.2286 m:
  //   T = 0.1005 × 1.225 × 84.0167² × 0.2286⁴ = 2.37322 N
  //   P = 0.0390 × 1.225 × 84.0167³ × 0.2286⁵ = 17.6880 W
  close(staticAt(5041)!.CT, 0.1005, 1e-15);
  close(staticAt(5041)!.CP, 0.039, 1e-15);
  const still = standPoint(5041, 0, 1.225);
  assert.equal(still.source, "static");
  close(still.thrust_N, 2.37322, 5e-6);
  close(still.shaft_W, 17.688, 5e-5);
  // Torque × angular speed is the shaft power.
  close(still.torque_Nm * ((5041 * Math.PI) / 30), still.shaft_W, 1e-9);
  // Static thrust without useful flight power.
  assert.equal(still.useful_W, 0);
  assert.equal(still.efficiency, 0);
  // Momentum theory at rest: T_ideal = (2ρA·P²)^(1/3) = 3.15686 N with
  // A = π × 0.2286² / 4. The measured thrust is 75% of it.
  close(still.ideal_N, 3.15686, 5e-5);
  assert.ok(still.thrust_N < still.ideal_N, "still.thrust_N < still.ideal_N");

  // J = V / (n·D) = 6.7 / (83.5 × 0.2286) = 0.351004.
  const cruise = standPoint(5010, 6.7, 1.225);
  assert.equal(cruise.source, "map");
  close(cruise.J, 0.351004, 5e-7);
  close(cruise.useful_W, cruise.thrust_N * 6.7, 1e-12);
  close(cruise.efficiency, (cruise.J * cruise.CT) / cruise.CP, 1e-12);
  // Coefficients do not depend on density; thrust and power scale with it.
  const thin = standPoint(5010, 6.7, 0.98);
  close(thin.thrust_N / cruise.thrust_N, 0.98 / 1.225, 1e-12);
  close(thin.shaft_W / cruise.shaft_W, 0.98 / 1.225, 1e-12);

  // Halfway across the gap below J = 0.154 the bridge is the mean of the
  // static point and the edge of the map.
  const bridge = coefficientsAt(5010, 0.077);
  const edge = predict(5010, 0.154)!,
    rest = staticAt(5010)!;
  assert.equal(bridge.source, "bridge");
  close(bridge.c.CT, (edge.CT + rest.CT) / 2, 1e-15);
  close(bridge.c.CP, (edge.CP + rest.CP) / 2, 1e-15);
  assert.match(
    propellerStand.solve({ ...benchDefaults(propellerStand), air: 1 })
      .warning ?? "",
    /straight line/,
  );
  assert.equal(
    propellerStand.solve(benchDefaults(propellerStand)).warning,
    undefined,
  );
});

test("the propeller stand's plots and audit match the published rows", () => {
  const p = benchDefaults(propellerStand);
  const [efficiency, errors, thrust] = propellerStand.plots(p);
  // Each published row of the common interval lies on the plot grid.
  const at = (plot: typeof efficiency, line: number, x: number) =>
    plot.lines[line].points.find((v) => v.x === x)!.y;
  assert.equal(at(efficiency, 0, 0.353).toFixed(2), "55.32");
  close(at(efficiency, 1, 0.353), 56.6, 1e-9);
  assert.equal(at(efficiency, 0, 0.517).toFixed(2), "23.46");
  close(at(efficiency, 1, 0.517), 27.5, 1e-9);
  // Errors in thousandths at J = 0.353: 48.35 − 48.9 and 30.85 − 30.6.
  assert.equal(at(errors, 0, 0.353).toFixed(2), "-0.55");
  assert.equal(at(errors, 1, 0.353).toFixed(2), "0.25");
  assert.equal(efficiency.marker!.x, 0.353); // row 6 of the 11 covered
  assert.equal(efficiency.lines[0].points.length, 377); // 0.154 … 0.530
  // The thrust sweep starts at the static point and stays below the disk.
  assert.equal(
    thrust.lines[0].points[0].y,
    standPoint(5010, 0, 1.225).thrust_N,
  );
  for (const [i, v] of thrust.lines[0].points.entries())
    assert.ok(v.y <= thrust.lines[1].points[i].y, "at " + v.x + " m/s");

  // Published eta against J × CT / CP for all 15 + 17 + 17 rows. In the
  // 4,017 rpm run, J = 0.520 gives 0.520 × 0.0052 / 0.0209 = 0.1294 against
  // a published 0.128: a gap of 0.0014 inside a rounding bound of 0.0022.
  const audit = publishedEfficiencyAudit();
  assert.equal(audit.rows, 49);
  assert.ok(audit.worst.ratio < 1, JSON.stringify(audit.worst));
});

// ───────────────────────────── Marine waterjet ─────────────────────────────

const jet = {
  rpm: 2400,
  ship_m_s: 0,
  steer_rad: 0,
  deflector: 0,
  nozzle_m: 0.16,
  efficiency: 0.88,
};

test("the waterjet's pump meets its duct at the flow derived by hand", () => {
  // Nozzle area A = π × 0.16² / 4 = 0.0201062 m².
  // Duct demand per Q²: 1.03 / (2 × 9.80665 × A²) = 129.905 m/(m³/s)².
  // At rest and 2,400 rpm: Q = √((50 − 0.6) / (68 + 129.905)) = 0.499614 m³/s,
  // Vj = Q / A = 24.8488 m/s and ṁ = 1025 × Q = 512.105 kg/s.
  const rest = jetFlow(jet);
  close(rest.flow_m3_s, 0.499614, 5e-7);
  close(rest.jet_m_s, 24.8488, 5e-5);
  close(rest.flow_kg_s, 512.105, 5e-4);
  // Head 50 − 68 × Q² = 33.0262 m. Water power ρ·g·Q·H = 165.859 kW, and
  // 188.476 kW at the shaft with an 88% pump.
  close(rest.head_m, 33.0262, 5e-5);
  close(rest.hydraulic_W, 165859, 0.5);
  close(rest.shaft_W, 188476, 0.5);
  close(rest.torque_Nm * ((2400 * Math.PI) / 30), rest.shaft_W, 1e-6);
  // At 25 kn (12.8611 m/s) the intake recovers 80% of the ram head:
  // Q = √((49.4 + 0.8 × 12.8611² / 19.6133) / 197.905) = 0.532640 m³/s.
  const moving = jetFlow({ ...jet, ship_m_s: (25 * 1852) / 3600 });
  close(moving.flow_m3_s, 0.53264, 5e-7);
  close(moving.head_m, moving.demand_m, 1e-9);
  // Stopped at rest: the lift is not overcome, so nothing flows.
  const stopped = jetFlow({ ...jet, rpm: 0 });
  assert.equal(stopped.flow_m3_s, 0);
  assert.equal(stopped.shaft_W, 0);
  assert.equal(stopped.torque_Nm, 0);
});

test("the waterjet balances momentum at the inlet and every outlet", () => {
  // Raised deflector at rest: thrust is the jet momentum flux,
  // 512.105 kg/s × 24.8488 m/s = 12,725.2 N.
  const ahead = jetPoint(jet);
  close(ahead.axial_N, 12725.2, 0.05);
  assert.equal(Math.abs(ahead.side_N), 0);
  assert.equal(ahead.thrust_W, 0); // no boat speed, no thrust power
  // Neutral: (1 − f) = f × 0.85 × cos 35°, so f = 1 / 1.696279 = 0.589526.
  const f = neutralDeflector(jet);
  close(f, 0.589526, 5e-7);
  const neutral = jetPoint({ ...jet, deflector: f });
  assert.ok(
    Math.abs(neutral.axial_N) < 1e-8,
    "Math.abs(neutral.axial_N) < 1e-8",
  );
  close(neutral.shaft_W, ahead.shaft_W, 1e-9); // the pump works just as hard
  // Fully lowered: −0.85 × cos 35° × 12,725.2 = −8,860.3 N.
  close(jetPoint({ ...jet, deflector: 1 }).axial_N, -8860.27, 0.05);
  // Nozzle at 30° with the deflector raised: cos 30° ahead and half to port.
  const turned = jetPoint({ ...jet, steer_rad: Math.PI / 6 });
  close(turned.axial_N, 12725.17 * Math.cos(Math.PI / 6), 0.05);
  close(turned.side_N, 12725.17 / 2, 0.05);
  // Neutral with the nozzle turned still leaves a side force: f changes to
  // cos 30° / (cos 30° + 0.696279) and (1 − f) × sin 30° of the jet pushes.
  const spin = { ...jet, steer_rad: Math.PI / 6 };
  const g = neutralDeflector(spin);
  close(g, Math.cos(Math.PI / 6) / (Math.cos(Math.PI / 6) + 0.696279), 5e-7);
  const onTheSpot = jetPoint({ ...spin, deflector: g });
  assert.ok(
    Math.abs(onTheSpot.axial_N) < 1e-8,
    "Math.abs(onTheSpot.axial_N) < 1e-8",
  );
  close(onTheSpot.side_N, (1 - g) * 12725.17 * 0.5, 0.05);
  // The stream sum and the closed form agree away from the special cases.
  const odd = { ...jet, ship_m_s: 9, steer_rad: -0.3, deflector: 0.37 };
  close(jetPoint(odd).axial_N, axialClosedForm(odd), 1e-8);
  const flows = jetPoint(odd).streams.map((s) => s.flow_kg_s);
  close(
    flows.reduce((a, b) => a + b, 0),
    0,
    1e-9,
  );
});

test("the waterjet charges inlet momentum and keeps to the jet efficiency", () => {
  // At 25 kn: Vj = 0.532640 / A = 26.4913 m/s, so net thrust is
  // 1025 × 0.532640 × (26.4913 − 12.8611) = 7,441.5 N.
  const ship_m_s = (25 * 1852) / 3600;
  const cruise = jetPoint({ ...jet, ship_m_s });
  close(cruise.jet_m_s, 26.4913, 5e-5);
  close(cruise.axial_N, 7441.5, 0.05);
  close(cruise.gross_N - cruise.inlet_N, cruise.axial_N, 1e-8);
  // Thrust power over the kinetic energy added to the water is the ideal
  // jet efficiency 2·Vs / (Vj + Vs) = 0.653637.
  const added = 0.5 * cruise.flow_kg_s * (cruise.jet_m_s ** 2 - ship_m_s ** 2);
  close(cruise.thrust_W / added, 0.653637, 5e-7);
  assert.ok(
    cruise.thrust_W < cruise.hydraulic_W,
    "cruise.thrust_W < cruise.hydraulic_W",
  );
  assert.ok(
    cruise.hydraulic_W < cruise.shaft_W,
    "cruise.hydraulic_W < cruise.shaft_W",
  );
  // Impeller stopped at 25 kn: the ram head alone drives
  // Q = √((0.8 × 12.8611² / 19.6133 − 0.6) / 197.905) = 0.176236 m³/s,
  // which leaves slower than it arrived and drags by 739.9 N.
  const dragged = jetPoint({ ...jet, ship_m_s, rpm: 0 });
  close(dragged.flow_m3_s, 0.176236, 5e-7);
  close(dragged.axial_N, -739.88, 0.01);
  assert.equal(dragged.shaft_W, 0);
  // The bench says so at neutral.
  const p = { ...benchDefaults(waterjet), ship: 0, bucket: 59 };
  assert.match(waterjet.solve(p).warning ?? "", /Neutral/);
  assert.equal(waterjet.solve(benchDefaults(waterjet)).warning, undefined);
});

// ─────────────────────────── Cycloidal propeller ───────────────────────────

const rotor = { rpm: 60, pitch: 0.25, steer_rad: 0.4, ship_m_s: 0, blades: 5 };
const degree = Math.PI / 180;

test("the cycloidal blades follow the steering centre", () => {
  // The chord is square to the line from the blade to the steering centre,
  // so tan(pitch) = e·sin ψ / (1 − e·cos ψ) at azimuth ψ from its bearing.
  assert.equal(bladePitch(0.25, 0), 0);
  close(bladePitch(0.25, Math.PI), 0, 1e-15);
  close(bladePitch(0.25, Math.PI / 2), Math.atan(0.25), 1e-15);
  // The largest pitch is asin(e), reached where cos ψ = e: 14.4775° at 0.25.
  close(bladePitch(0.25, Math.acos(0.25)) / degree, 14.4775, 5e-5);
  close(rotorMean(rotor).peakBeta / degree, 14.4775, 1e-3);
  // In still water the flow is tangential, so the angle of attack has the
  // size of the pitch, here 9.5° of pitch 60° round from the steering centre.
  const b = bladeForce(rotor, 0.4 + Math.PI / 3);
  close(Math.abs(b.alpha), Math.abs(b.beta), 1e-12);
  // Lift is capped where (slope / 2)·sin 2α = 1.2 with slope
  // 2π × 4 / 6 = 4.18879: α = ½·asin(0.57296) = 17.478°.
  close(stallAngle / degree, 17.478, 5e-4);
  const p = benchDefaults(cycloidalPropeller);
  assert.equal(cycloidalPropeller.solve(p).warning, undefined);
  // asin(0.4) = 23.6° is past the cap.
  assert.match(
    cycloidalPropeller.solve({ ...p, pitch: 0.4 }).warning ?? "",
    /stall/,
  );
});

test("the cycloidal thrust turns with the steering centre", () => {
  const base = rotorMean(rotor);
  assert.ok(base.thrust_N > 1000, "base.thrust_N > 1000");
  // Half a turn of the steering centre reverses the thrust.
  const flipped = rotorMean({ ...rotor, steer_rad: 0.4 + Math.PI });
  close(flipped.thrust[0], -base.thrust[0], 1e-6);
  close(flipped.thrust[1], -base.thrust[1], 1e-6);
  // A quarter turn carries the thrust a quarter turn with it.
  const quarter = rotorMean({ ...rotor, steer_rad: 0.4 + Math.PI / 2 });
  close(quarter.thrust[0], -base.thrust[1], 1e-6);
  close(quarter.thrust[1], base.thrust[0], 1e-6);
  // The thrust lies 90° behind the steering centre, with or without drag.
  close(base.bearing_rad, 0.4 - Math.PI / 2, 1e-9);
  const clean = rotorMean({ ...rotor, drag: { cd0: 0, cd90: 0 } });
  close(clean.bearing_rad, 0.4 - Math.PI / 2, 1e-9);
  assert.equal(Math.abs(clean.shaft_W) < 1e-6, true); // lift alone costs nothing here
  // Small offsets: each blade lifts q·S·slope·e·sin ψ towards the axis, so
  // the mean thrust is N·q·S·slope·e / 2. At 60 rpm the blade speed is
  // 2π × 1.5 = 9.42478 m/s and q·S = ½ × 1025 × 9.42478² × 1 m² = 45,523 N;
  // with e = 0.01: 5 × 45,523 × 4.18879 × 0.005 = 4,767 N.
  const small = rotorMean({ ...rotor, pitch: 0.01 });
  close(small.thrust_N, 4767, 5);
  // Still water: thrust goes with the square of rotor speed.
  const fast = rotorMean({ ...rotor, rpm: 90 });
  close(fast.thrust_N / base.thrust_N, 2.25, 1e-9);
});

test("the cycloidal rotor's shaft power is accounted for", () => {
  // Steering centre on the axis: no lift, and every blade drags at 0.015.
  // P = N × ½ρ(ωR)³·S·CD₀ = 5 × ½ × 1025 × 9.42478³ × 1 × 0.015 = 32,178 W.
  const flat = rotorMean({ ...rotor, pitch: 0 });
  assert.ok(flat.thrust_N < 1e-6, "flat.thrust_N < 1e-6");
  close(flat.shaft_W, 32178, 1);
  close(flat.torque_Nm * 2 * Math.PI, flat.shaft_W, 1e-6); // ω = 2π rad/s
  // Under way, shaft power is thrust power plus drag dissipation.
  // Hull speed over blade speed is 1.5 / 9.42478 = 0.159, below the 0.25
  // offset, so the blades still push.
  const moving = rotorMean({ ...rotor, ship_m_s: 1.5, steer_rad: Math.PI / 2 });
  assert.ok(moving.thrust_W > 0, "moving.thrust_W > 0");
  close(moving.shaft_W, moving.thrust_W + moving.drag_W, 1e-6);
  assert.ok(
    moving.thrust_W < moving.shaft_W,
    "moving.thrust_W < moving.shaft_W",
  );
  // At 3 m/s the ratio is 0.318, past the offset: the blades meet the water
  // from the other side, the thrust reverses and the water drives the shaft.
  const overrun = rotorMean({ ...rotor, ship_m_s: 3, steer_rad: Math.PI / 2 });
  assert.ok(
    overrun.thrust[0] < 0 && overrun.shaft_W < 0,
    "overrun.thrust[0] < 0 && overrun.shaft_W < 0",
  );
  close(overrun.shaft_W, overrun.thrust_W + overrun.drag_W, 1e-6);
  // Momentum theory for 100 kN through the 3 m × 2 m swept rectangle at
  // rest: T^1.5 / √(2ρA) = 100000^1.5 / √(2 × 1025 × 6) = 285.1 kW.
  close(inducedPower_W(100000, 0), 285133, 1);
  assert.equal(inducedPower_W(-5, 0), 0);
  // Stopped rotor in still water: nothing moves, nothing is absorbed.
  const stopped = rotorMean({ ...rotor, rpm: 0 });
  assert.equal(stopped.thrust_N, 0);
  assert.equal(stopped.shaft_W, 0);
  // The blade count scales the mean in proportion.
  close(
    rotorMean({ ...rotor, blades: 6 }).thrust_N / rotorMean(rotor).thrust_N,
    1.2,
    1e-9,
  );
});

// ──────────────────────────── Flettner rotor sail ────────────────────────────

const sail = {
  wind_m_s: 12,
  angle_rad: Math.PI / 2,
  spin_rpm: 150,
  height_m: 30,
  diameter_m: 5,
  ship_m_s: (14 * 1852) / 3600,
};

test("the rotor sail's Magnus force follows the assumed coefficients", () => {
  // Surface speed 150 rpm × π/30 × 2.5 m = 39.2699 m/s, so the spin ratio
  // at 12 m/s is 3.27249. Assumed curves: CL = 12·tanh(3.27249 / 3.2) =
  // 9.25134 and CD = 0.6 + CL² / (π × 12) = 2.87027, with aspect ratio
  // 2 × 30 / 5 = 12.
  const beam = rotorSail(sail);
  close(beam.surface_m_s, 39.2699, 5e-5);
  close(beam.spinRatio, 3.27249, 5e-6);
  close(beam.CL, 9.25134, 5e-6);
  close(beam.CD, 2.87027, 5e-6);
  // ½ρV²·A = ½ × 1.225 × 12² × 150 m² = 13,230 N, so lift is 122,395 N and
  // drag 37,974 N. Wind on the starboard beam: all the lift points ahead and
  // all the drag to port.
  close(beam.lift_N, 122395, 1);
  close(beam.drag_N, 37974, 1);
  close(beam.forward_N, beam.lift_N, 1e-6);
  close(beam.side_N, beam.drag_N, 1e-6);
  // 60° off the bow: ahead = L·sin 60° − D·cos 60° = 87,011 N and
  // to port = L·cos 60° + D·sin 60° = 94,084 N.
  const close60 = rotorSail({ ...sail, angle_rad: Math.PI / 3 });
  close(close60.forward_N, 87011, 1);
  close(close60.side_N, 94084, 1);
  // Head wind: drag straight back. Following wind: drag pushes.
  close(rotorSail({ ...sail, angle_rad: 0 }).forward_N, -37974, 1);
  close(rotorSail({ ...sail, angle_rad: Math.PI }).forward_N, 37974, 1);
  // Stopped rotor: bare-cylinder drag 0.6 × 13,230 = 7,938 N and no lift.
  const stopped = rotorSail({ ...sail, spin_rpm: 0 });
  assert.equal(stopped.lift_N, 0);
  close(stopped.drag_N, 7938, 1e-6);
  assert.equal(stopped.motor_W, 0);
});

test("the rotor sail reverses with its spin and pays for its motor", () => {
  const one = rotorSail(sail),
    other = rotorSail({ ...sail, spin_rpm: -150 });
  close(other.lift_N, -one.lift_N, 1e-9);
  close(other.forward_N, -one.forward_N, 1e-6);
  close(other.drag_N, one.drag_N, 1e-9);
  // Motor: 0.007 × ½ × 1.225 × 39.2699³ × (π × 5 × 30) m² / 0.9 = 135,951 W,
  // the same either way.
  close(one.motor_W, 135951, 1);
  close(other.motor_W, one.motor_W, 1e-9);
  // It goes with the cube of spin.
  close(rotorSail({ ...sail, spin_rpm: 75 }).motor_W, one.motor_W / 8, 1e-6);
  // At 14 kn (7.20222 m/s) the push is worth 881,518 W, leaving 745,567 W.
  close(one.propulsive_W, 881518, 1);
  close(one.net_W, 745567, 1);
  // Spinning the wrong way costs the push and the motor power.
  close(other.net_W, -881518 - 135951, 2);
  // In 2 m/s of wind the same spin no longer pays.
  const light = rotorSail({ ...sail, wind_m_s: 2 });
  assert.ok(
    light.forward_N > 0 && light.net_W < 0,
    "light.forward_N > 0 && light.net_W < 0",
  );
  const p = benchDefaults(flettnerRotor);
  assert.equal(flettnerRotor.solve(p).warning, undefined);
  assert.match(flettnerRotor.solve({ ...p, wind: 2 }).warning ?? "", /motor/);
  assert.match(
    flettnerRotor.solve({ ...p, spin: -150 }).warning ?? "",
    /pushes the ship back/,
  );
  // No wind: no force, but the motor still works.
  const calm = rotorSail({ ...sail, wind_m_s: 0 });
  assert.equal(Math.hypot(calm.forward_N, calm.side_N), 0);
  close(calm.motor_W, one.motor_W, 1e-9);
});

test("the rotor sail's assumed lift sits below ideal flow", () => {
  // Summed surface pressure against Kutta–Joukowski: CL = 2π × spin ratio,
  // which is 20.5617 at 3.27249.
  close(idealLiftCoefficient(3.272492347489368), 20.5617, 5e-5);
  close(idealLiftCoefficient(1), 2 * Math.PI, 1e-12);
  close(idealLiftCoefficient(0), 0, 1e-12);
  for (const ratio of [0.1, 0.5, 1, 2, 4, 6]) {
    const { CL, CD } = rotorCoefficients(ratio, 12);
    assert.ok(CL < idealLiftCoefficient(ratio), "at " + ratio);
    // Lift is odd in spin and drag is even.
    close(rotorCoefficients(-ratio, 12).CL, -CL, 1e-15);
    close(rotorCoefficients(-ratio, 12).CD, CD, 1e-15);
  }
  // Initial slope 12 / 3.2 = 3.75 per unit spin ratio; ceiling 12.
  close(rotorCoefficients(1e-6, 12).CL / 1e-6, 3.75, 1e-6);
  close(rotorCoefficients(50, 12).CL, 12, 1e-9);
});

// ─────────────────────────── Flapping-wing aircraft ───────────────────────────

const bird = {
  speed_m_s: 5,
  frequency_Hz: 2,
  flap_rad: 20 * degree,
  leftScale: 1,
  twist_rad: 30 * degree,
  phase_rad: 90 * degree,
  incidence_rad: 6 * degree,
};

test("the flapping wing reduces to a fixed wing when it holds still", () => {
  // Assumed section: slope 2π × 8 / 10 = 5.02655 per radian for aspect
  // ratio 8, as CL = 2.51327·sin 2α capped at 1.2, so the cap is reached at
  // ½·asin(2.4 / 5.02655) = 14.26°.
  close(wingStallAngle / degree, 14.26, 5e-3);
  // At 6°: CL = 2.51327 × sin 12° = 0.522539 and
  // CD = 0.02 + 1.6 × sin² 6° = 0.0374819.
  close(sectionLift(6 * degree), 0.522539, 5e-7);
  close(sectionDrag(6 * degree), 0.0374819, 5e-8);
  assert.equal(sectionLift(40 * degree), 1.2);
  // Both wings together: ½ρV²·S = ½ × 1.225 × 5² × 0.5 m² = 7.65625 N, so
  // lift is 4.00069 N and drag 0.286971 N.
  const still = flapCycle({ ...bird, flap_rad: 0, twist_rad: 0 });
  close(still.lift_N, 4.00069, 5e-6);
  close(still.thrust_N, -0.286971, 5e-7);
  assert.equal(still.flap_W, 0);
  // The same holds with the frequency at zero, whatever the amplitude.
  const parked = flapCycle({ ...bird, frequency_Hz: 0, twist_rad: 0 });
  close(parked.thrust_N, -0.286971, 5e-7);
  // At the top of the stroke with no twist each wing is a fixed wing held
  // at 20° of dihedral: 2.00034 N normal to it, so 2.00034 × cos 20° =
  // 1.87971 N up and 2.00034 × sin 20° = 0.684158 N inwards.
  const flat = { ...bird, twist_rad: 0 };
  const left = wingInstant(flat, 1, 0.25),
    right = wingInstant(flat, -1, 0.25);
  close(left.normal_N, 2.00034, 5e-6);
  close(left.force[2], 1.87971, 5e-6);
  close(left.force[1], -0.684158, 5e-7); // y is to the left: pushed right
  close(right.force[1], 0.684158, 5e-7);
  close(left.roll_Nm + right.roll_Nm, 0, 1e-12);
});

test("mirrored flapping cancels sideways, and a weak wing does not", () => {
  const c = flapCycle(bird);
  // Each wing alone pushes sideways, yet the pair never does.
  assert.ok(c.peakSingleLateral_N > 1, "c.peakSingleLateral_N > 1");
  assert.equal(c.peakLateral_N, 0);
  close(c.roll_Nm, 0, 1e-12);
  for (const moment of [0.05, 0.3, 0.55, 0.8]) {
    const left = wingInstant(bird, 1, moment),
      right = wingInstant(bird, -1, moment);
    assert.ok(Math.abs(left.force[1]) > 0.05, "at " + moment);
    close(left.force[1] + right.force[1], 0, 1e-12);
    close(left.force[0], right.force[0], 1e-12);
    close(left.force[2], right.force[2], 1e-12);
  }
  // A left wing flapping half as far again, with the twist 30° ahead.
  const odd = { ...bird, leftScale: 1.5, phase_rad: 30 * degree };
  const uneven = flapCycle(odd);
  assert.ok(uneven.peakLateral_N > 0.1, "uneven.peakLateral_N > 0.1");
  assert.ok(
    Math.abs(uneven.lateral_N) > 1e-3,
    "Math.abs(uneven.lateral_N) > 1e-3",
  );
  assert.ok(Math.abs(uneven.roll_Nm) > 0.01, "Math.abs(uneven.roll_Nm) > 0.01");
  // Give the right wing the larger stroke instead: the mirror image.
  const traded = flapCycle({
    ...odd,
    flap_rad: 30 * degree,
    leftScale: 1 / 1.5,
  });
  close(traded.lateral_N, -uneven.lateral_N, 1e-9);
  close(traded.roll_Nm, -uneven.roll_Nm, 1e-9);
  close(traded.thrust_N, uneven.thrust_N, 1e-9);
  close(traded.lift_N, uneven.lift_N, 1e-9);
});

test("the flapping wing needs its twist timed to the stroke", () => {
  // Twist a quarter cycle ahead of the flap angle unloads the downstroke and
  // gives thrust; a quarter cycle behind loads it further and gives drag.
  const good = flapCycle(bird),
    bad = flapCycle({ ...bird, phase_rad: -90 * degree });
  assert.ok(
    good.thrust_N > 0.5 && bad.thrust_N < 0,
    "good.thrust_N > 0.5 && bad.thrust_N < 0",
  );
  assert.ok(good.flap_W < bad.flap_W, "good.flap_W < bad.flap_W");
  assert.ok(good.peakAlpha < bad.peakAlpha, "good.peakAlpha < bad.peakAlpha");
  // Work put into the stroke is thrust power plus drag dissipation.
  for (const c of [good, bad, flapCycle({ ...bird, leftScale: 0.7 })])
    close(c.flap_W, c.thrust_W + c.drag_W, 1e-9);
  close(good.thrust_W, good.thrust_N * 5, 1e-12);
  assert.ok(
    good.efficiency > 0 && good.efficiency < 1,
    "good.efficiency > 0 && good.efficiency < 1",
  );
  // A flat plate plunging without twist or incidence: upstroke and
  // downstroke cancel in lift, but both tilt the force forward.
  const plunge = flapCycle({ ...bird, twist_rad: 0, incidence_rad: 0 });
  close(plunge.lift_N, 0, 1e-12);
  assert.ok(plunge.thrust_N > 0, "plunge.thrust_N > 0");
  // The bench flags the stalled tip that case produces.
  const p = benchDefaults(flappingWing);
  assert.equal(flappingWing.solve(p).warning, undefined);
  assert.match(
    flappingWing.solve({ ...p, twist: 0 }).warning ?? "",
    /stall angle of 14\.3°/,
  );
  assert.ok(
    flappingWing.limits.some((l) => /unsteady aerodynamic data/.test(l)),
    "limits name the missing unsteady data",
  );
});

// ─────────────────────────── Electrodynamic tether ───────────────────────────

const wire = {
  boost: false,
  length_m: 10000,
  ohm_per_km: 10,
  load_ohm: 400,
  supply_A: 2,
  altitude_m: 400000,
  field_T: 25e-6,
  mass_kg: 20000,
};

test("the tether's EMF and force follow the vector products", () => {
  // Circular orbit at 400 km: r = 6,378,137 + 400,000 m and
  // v = √(3.986004418e14 / r) = 7,668.56 m/s, once round in 92.560 min.
  const t = tetherPoint(wire);
  close(t.speed, 7668.56, 5e-3);
  close(t.period_s / 60, 92.56, 5e-3);
  // EMF = v·B·L = 7,668.56 × 25e-6 T × 10,000 m = 1,917.14 V.
  close(t.emf_V, 1917.14, 5e-3);
  // A tether leaning 30° along the orbit keeps cos 30° of it; a field along
  // the velocity induces nothing.
  const v: [number, number, number] = [t.speed, 0, 0];
  close(
    motionalEmf(v, [0, 25e-6, 0], [5000, 0, 10000 * Math.cos(Math.PI / 6)]),
    1917.14 * Math.cos(Math.PI / 6),
    5e-3,
  );
  assert.equal(motionalEmf(v, [25e-6, 0, 0], [0, 0, 10000]), 0);
  // F = I·L × B: 2 A up a 10 km wire in 25 µT pushes 2 × 10,000 × 25e-6 =
  // 0.5 N against the motion. Down, it pushes 0.5 N forward. Open, nothing.
  assert.deepEqual(magneticForce(2, t.length, t.field), [-0.5, 0, 0]);
  assert.deepEqual(magneticForce(-2, t.length, t.field), [0.5, 0, 0]);
  assert.deepEqual(magneticForce(0, t.length, t.field), [0, 0, 0]);
});

test("the generating tether turns orbital energy into load power and heat", () => {
  // Tether 10 km × 10 Ω/km = 100 Ω in series with a 400 Ω load:
  // I = 1,917.14 / 500 = 3.83428 A, so the drag is
  // 3.83428 × 10,000 × 25e-6 = 0.958570 N.
  const t = tetherPoint(wire);
  close(t.tether_ohm, 100, 1e-12);
  close(t.current_A, 3.83428, 5e-6);
  close(t.track_N, -0.95857, 5e-7);
  // F·v = −7,350.85 W leaves the orbit; I²R gives 5,880.68 W in the load and
  // 1,470.17 W of heat, four fifths and one fifth.
  close(t.orbit_W, -7350.85, 5e-3);
  close(t.load_W, 5880.68, 5e-3);
  close(t.heat_W, 1470.17, 5e-3);
  close(t.load_W + t.heat_W, -t.orbit_W, 1e-9);
  close(t.efficiency, 0.8, 1e-12);
  // dr/dt = 2r·F / (m·v) = 2 × 6,778,137 × (−0.958570) / (20,000 × 7,668.56)
  // = −0.084727 m/s, or −7.3204 km a day.
  close((t.climb_m_s * 86400) / 1000, -7.3204, 5e-5);
  // Matched load: 100 Ω draws EMF² / 4R = 1,917.14² / 400 = 9,188.56 W.
  close(tetherPoint({ ...wire, load_ohm: 100 }).load_W, 9188.56, 5e-3);
  // A dead short turns everything into heat.
  const short = tetherPoint({ ...wire, load_ohm: 0 });
  assert.equal(short.load_W, 0);
  close(short.heat_W, -short.orbit_W, 1e-9);
});

test("the boosting tether buys altitude with supplied current", () => {
  // 2 A driven down the wire: 0.5 N of thrust and F·v = 0.5 × 7,668.56 =
  // 3,834.28 W into the orbit. The supply must overcome the EMF and the
  // tether's 200 V drop: 2,117.14 V, 4,234.28 W, of which 400 W is heat.
  const t = tetherPoint({ ...wire, boost: true });
  close(t.current_A, -2, 1e-12);
  close(t.track_N, 0.5, 1e-12);
  close(t.orbit_W, 3834.28, 5e-3);
  close(t.supply_V, 2117.14, 5e-3);
  close(t.supply_W, 4234.28, 5e-3);
  close(t.heat_W, 400, 1e-9);
  close(t.supply_W, t.orbit_W + t.heat_W, 1e-9);
  close(t.efficiency, 0.905533, 5e-7);
  // 2r·F / (m·v) = +0.044194 m/s, or +3.8184 km a day.
  close((t.climb_m_s * 86400) / 1000, 3.8184, 5e-5);
  // No current: no force, no power, no climb.
  const idle = tetherPoint({ ...wire, boost: true, supply_A: 0 });
  assert.equal(idle.track_N, 0);
  assert.equal(idle.supply_W, 0);
  assert.equal(idle.climb_m_s, 0);
});

test("the tether's orbit spirals the way the energy flows", () => {
  const down = altitudeHistory(wire, 10, 41),
    up = altitudeHistory({ ...wire, boost: true }, 10, 41);
  assert.equal(down.length, 41);
  assert.equal(down[0].altitude_km, 400);
  close(down[1].day, 0.25, 1e-12);
  close(down.at(-1)!.day, 10, 1e-12);
  // A quarter of a day at −7.3204 km a day is −1.83 km, a little more as the
  // field strengthens lower down.
  close(down[1].altitude_km, 400 - 1.83, 0.02);
  close(up[1].altitude_km, 400 + 3.8184 / 4, 0.02);
  for (let i = 1; i < 41; i++) {
    assert.ok(down[i].altitude_km < down[i - 1].altitude_km, "sinks at " + i);
    assert.ok(up[i].altitude_km > up[i - 1].altitude_km, "climbs at " + i);
  }
  // A 1,000 kg satellite sinks twenty times faster and reaches the 200 km
  // floor inside the plot, and the bench warns of it.
  const light = altitudeHistory({ ...wire, mass_kg: 1000 }, 10, 41);
  close(light.at(-1)!.altitude_km, 200, 1e-9);
  const p = benchDefaults(electrodynamicTether);
  assert.equal(electrodynamicTether.solve(p).warning, undefined);
  assert.match(
    electrodynamicTether.solve({ ...p, mass: 1000 }).warning ?? "",
    /sinks to 200 km within 1\.\d days/,
  );
});

test("the boosting tether passes its checks at every control's limits", () => {
  // The shared harness moves one control at a time from the defaults, where
  // the tether generates. Repeat the excursions with the supply connected.
  const base = { ...benchDefaults(electrodynamicTether), mode: 1 };
  for (const item of electrodynamicTether.controls.flatMap((s) => s.items)) {
    if (item.key === "mode") continue;
    for (const value of [item.min, item.max]) {
      const p = { ...base, [item.key]: value };
      const at = `${item.key}=${value}`;
      for (const r of electrodynamicTether.solve(p).readings) {
        assert.ok(Number.isFinite(r.value), `${r.label} is finite at ${at}`);
        assert.ok(!Object.is(r.value, -0), `${r.label} is not −0 at ${at}`);
      }
      for (const c of electrodynamicTether.checks(p))
        assert.ok(c.pass, `${c.claim} at ${at}: ${c.detail}`);
      assert.ok(electrodynamicTether.draw(p, 0.3).length > 3, `draws at ${at}`);
    }
  }
});
