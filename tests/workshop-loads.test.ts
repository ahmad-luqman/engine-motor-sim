import test from "node:test";
import { strict as assert } from "node:assert";
import { evaluate } from "../src/sim/bench";
import { balance } from "../src/sim/balance";
import { defaults, getMachine } from "../src/sim/catalog";
import { rpmRad } from "../src/sim/common";
import { reciprocatingMass } from "../src/sim/materials";
import { roadRun } from "../src/sim/road";
import { roadDefaults } from "../src/sim/roadPlan";
import { loads } from "../src/sim/workshop/slices/loads";
import { benchDefaults } from "../src/sim/workshop/types";
import {
  driveline,
  engineAt,
  engineInertia,
  firingShare,
  floor_rad_s,
  gripLimit_N,
  launchRun,
  overallRatios,
  roadLoad_N,
  rollingPull,
  shiftCost_s,
  standingStart,
  target_m_s,
  weight_N,
  type LaunchSetup,
} from "../src/sim/workshop/benches/standing-start";
import {
  engineMounts,
  engines,
  forced,
  gyration_m,
  halfSpan_m,
  harmonic,
  marchForced,
  mountState,
  peakSpeed_rpm,
  pitchScale,
  shaking,
  speedGrid,
} from "../src/sim/workshop/benches/engine-mounts";
import {
  bottom_rpm,
  bsfc_g_kWh,
  economy,
  economyLine,
  enginePoint,
  feasibleSpeeds,
  fullTorque,
  heldSpeed,
  peakPower,
  tableEconomy,
  tablePoint,
  throttleFor,
  throttleNodes,
  top_rpm,
} from "../src/sim/workshop/benches/economy-line";
import { verifyBench } from "./workshopHarness";

for (const b of loads) verifyBench(b);

const close = (actual: number, expected: number, tolerance: number) =>
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `${actual} is not within ${tolerance} of ${expected}`,
  );

const i4 = getMachine("i4");
const preset = defaults(i4);
const fullThrottle = { ...preset, throttle: 100 };

test("the load benches keep their published order", () => {
  assert.deepEqual(
    loads.map((b) => b.id),
    ["standing-start", "engine-mounts", "economy-line", "wheelspin"],
  );
  assert.equal(loads[0], standingStart);
  assert.equal(loads[1], engineMounts);
  assert.equal(loads[2], economyLine);
});

// ---------------------------------------------------------------- standing

const launch = (over: Partial<LaunchSetup> = {}): LaunchSetup => ({
  ratios: overallRatios,
  launch_rad_s: 3000 * rpmRad,
  slip_Nm: 220,
  grip_N: gripLimit_N(0.6, 0.55),
  shift_rad_s: 6000 * rpmRad,
  shift_s: 0.3,
  start_m_s: 0,
  target_m_s,
  limit_s: 60,
  ...over,
});

test("the standing start uses the road model's car and the engine model's torque", () => {
  // Weight 1,400 kg × 9.80665 m/s² = 13,729.31 N.
  close(weight_N, 13729.31, 0.005);
  // Rolling resistance 0.012 × 13,729.31 = 164.75 N at rest.
  close(roadLoad_N(0), 164.75, 0.005);
  // At 100 km/h = 27.7778 m/s, drag is ½ × 1.18 × 0.65 × 771.605 = 295.91 N,
  // so the road load is 164.75 + 295.91 = 460.66 N.
  close(roadLoad_N(100 / 3.6), 460.66, 0.01);
  // Dry asphalt at 0.9 with 55% of the weight driven: 0.9 × 0.55 × 13,729.31
  // = 6,796.0 N. Wet at 0.6: 4,530.7 N.
  close(gripLimit_N(0.9, 0.55), 6796.0, 0.05);
  close(gripLimit_N(0.6, 0.55), 4530.7, 0.05);
  // Shaft inertia as the road model takes it: the preset's 0.22 kg·m² plus
  // ½ × 4 pistons × m × (stroke/2)² with a 43 mm crank radius.
  close(
    engineInertia,
    0.22 + 2 * reciprocatingMass(i4, preset) * 0.043 ** 2,
    1e-12,
  );
  // The table reproduces the engine at a node and stays close between nodes.
  const node = evaluate(i4, fullThrottle, 3000),
    between = evaluate(i4, fullThrottle, 3050);
  close(engineAt(3000 * rpmRad).fired, node.torque, 1e-9);
  close(engineAt(3000 * rpmRad).fuel, node.fuel, 1e-12);
  close(engineAt(3050 * rpmRad).fired, between.torque, 0.02);
  // Fuel cut to all four cylinders leaves a negative motoring torque and no
  // fuel. Two of four firing gives a firing share of one half.
  const motored = evaluate(i4, { ...fullThrottle, cut: 15 }, 3000),
    two = evaluate(i4, { ...fullThrottle, cut: 3 }, 3000);
  assert.ok(motored.torque < 0, "a motored engine absorbs torque");
  assert.equal(motored.fuel, 0);
  close(engineAt(3000 * rpmRad).motored, motored.torque, 1e-9);
  close(firingShare(engineAt(3000 * rpmRad), two.torque), 0.5, 1e-9);
  close(two.fuel, node.fuel / 2, 1e-12);
  // Every fired torque stays below the 220 N·m default clutch torque, so
  // a default launch pulls the engine speed down.
  for (let rpm = 0; rpm <= 7200; rpm += 100)
    assert.ok(engineAt(rpm * rpmRad).fired < 170, "peak torque at " + rpm);
});

test("a locked gear accelerates as the road model's formula says, and grip caps it", () => {
  // Ratio 8 at 15 m/s: k = 8 / 0.31 = 25.80645 rad/m, so the engine turns at
  // 387.097 rad/s. a = (η k τ − R) / (m + η J k²) with η = 0.93.
  const s = launch({ grip_N: Infinity });
  const v = 15,
    k = 8 / 0.31,
    y = [v, 0, k * v, 0, 0, 0, 0, 0, 0];
  const torque = engineAt(k * v).fired;
  // Road load 164.75 + ½ × 1.18 × 0.65 × 225 = 251.04 N.
  const road = roadLoad_N(v);
  close(road, 251.04, 0.01);
  const a = (0.93 * k * torque - road) / (1400 + 0.93 * engineInertia * k * k);
  const free = driveline(s, "locked", 1, y);
  close(free.rates[0], a, 1e-9);
  // Wheel force is what accelerates the car plus the road load.
  close(free.force, 1400 * a + road, 1e-6);
  close(free.rates[2], k * a, 1e-9);
  assert.equal(free.gripped, false);
  // With a 2,000 N limit the car gets (2,000 − 251.04) / 1,400 = 1.2493 m/s²
  // and the engine is trimmed to 2,000 / (0.93 k) + J k a.
  const capped = driveline(launch({ grip_N: 2000 }), "locked", 1, y);
  close(capped.rates[0], 1.2493, 1e-4);
  close(capped.force, 2000, 1e-9);
  close(
    capped.torque,
    2000 / (0.93 * k) + engineInertia * k * capped.rates[0],
    1e-9,
  );
  assert.equal(capped.gripped, true);
  assert.ok(capped.torque < torque, "the engine is trimmed below full torque");
  // Fuel falls with the firing share.
  close(
    capped.rates[3],
    firingShare(engineAt(k * v), capped.torque) * engineAt(k * v).fuel,
    1e-15,
  );
  // An open clutch leaves the car coasting at −R / m = −0.17932 m/s².
  close(driveline(s, "open", 1, y).rates[0], -0.17932, 1e-5);
});

test("with the engine held at launch speed the clutch takes half of its work", () => {
  // A 3,000 N grip limit in first gear (k = 13 / 0.31 = 41.9355 rad/m) lets
  // the clutch pass 3,000 / (0.93 × 41.9355) = 76.92 N·m. That is less than
  // engine torque, so fuel is cut to hold 3,000 rpm = 314.159 rad/s.
  const s = launch({
    ratios: [13],
    grip_N: 3000,
    slip_Nm: 400,
    target_m_s: 10,
  });
  const run = launchRun(s);
  const k = 13 / 0.31,
    clutch = 3000 / (0.93 * k);
  close(clutch, 76.92, 0.005);
  // The clutch locks at 314.159 / 41.9355 = 7.4915 m/s. Without drag the
  // car gains (3,000 − 164.75) / 1,400 = 2.0252 m/s², taking 3.699 s. With
  // the 21.5 N of drag it meets at 7.49 m/s applied throughout, 3.728 s.
  assert.ok(
    run.launchSlip_s > 3.699 && run.launchSlip_s < 3.728,
    "lock time " + run.launchSlip_s,
  );
  close(run.lock_rad_s, 3000 * rpmRad, 1e-6);
  const lock = run.samples.find((q) => q.mode === "locked")!;
  close(lock.v, 7.4915, 1e-3);
  // Heat = ∫ T (ω − k v) dt = T (ω t − k x) exactly.
  close(
    lock.heat,
    clutch * (3000 * rpmRad * run.launchSlip_s - k * lock.x),
    1e-3 * lock.heat,
  );
  // Speed rises almost in a straight line, so k x ≈ ω t / 2 and the heat is
  // close to the work passed on to the gearbox: about 76.92 × 314.159 × 3.71
  // / 2 = 44.8 kJ.
  close(lock.heat, clutch * k * lock.x, 0.005 * lock.heat);
  close(lock.heat / 1000, 44.8, 0.3);
  assert.ok(run.reached, "10 m/s is reached");
  close(run.residual_J, 0, 1e-5 * run.crank_J);
});

test("a hard clutch drags the engine down to its floor and no further", () => {
  // 400 N·m against at most 166 N·m of engine torque, with ample grip.
  const run = launchRun(
    launch({ grip_N: Infinity, slip_Nm: 400, launch_rad_s: 1500 * rpmRad }),
  );
  close(run.lock_rad_s, floor_rad_s, 1e-9);
  assert.ok(
    run.samples.every((q) => q.w >= floor_rad_s - 1e-9),
    "the engine never falls below 1,000 rpm",
  );
  assert.ok(
    run.samples.some((q) => q.mode === "held"),
    "the clutch is eased at the floor",
  );
  // 1,000 rpm in first gear is 104.72 / 41.9355 = 2.497 m/s.
  close(run.samples.find((q) => q.mode === "locked")!.v, 2.497, 1e-3);
});

test("the standing start closes its energy account and respects the grip limit", () => {
  for (const s of [
    launch(),
    launch({ grip_N: gripLimit_N(0.9, 0.55) }),
    launch({ grip_N: gripLimit_N(0.2, 0.4), slip_Nm: 60 }),
    launch({ shift_s: 0, launch_rad_s: 6000 * rpmRad, slip_Nm: 400 }),
    launch({ shift_rad_s: 4000 * rpmRad, shift_s: 1 }),
  ]) {
    const run = launchRun(s);
    assert.ok(run.reached, "100 km/h is reached");
    // Final kinetic energy ½ × 1,400 × 27.7778² = 540.12 kJ.
    close(run.car_J, 540123, 1);
    close(run.residual_J, 0, 1e-5 * run.crank_J);
    assert.ok(run.peak_N <= s.grip_N * (1 + 1e-9), "peak force " + run.peak_N);
    assert.ok(run.heat_J > 0 && run.fuel_kg > 0, "heat and fuel are positive");
  }
  // On the wet default the launch reaches the limit of 4,530.7 N.
  close(launchRun(launch()).peak_N, 4530.7, 0.05);
  // A 300 N limit cannot overcome drag beyond √((300 − 164.75) / 0.3835) =
  // 18.78 m/s, so 100 km/h is never reached. The run stops at its time limit
  // and the energy account still closes.
  const stuck = launchRun(launch({ grip_N: 300 }));
  assert.equal(stuck.reached, false);
  close(stuck.time_s, 60, 1e-9);
  assert.ok(
    stuck.speed_m_s > 0 && stuck.speed_m_s < 18.78,
    "speed " + stuck.speed_m_s,
  );
  close(stuck.residual_J, 0, 1e-5 * stuck.crank_J);
});

test("gear changes come where the ratios put them and cost more than their own time", () => {
  // 100 km/h is 27.78 m/s. Second gear (k = 25.806) reaches it at 6,845 rpm,
  // third (k = 16.129) at 4,278 rpm. So a 7,000 rpm shift point needs one
  // change, 6,000 rpm two and 4,000 rpm three.
  const count = (rpm: number) =>
    launchRun(launch({ shift_rad_s: rpm * rpmRad })).shifts.length;
  assert.equal(count(7000), 1);
  assert.equal(count(6000), 2);
  assert.equal(count(4000), 3);
  const time = (shift_s: number) => launchRun(launch({ shift_s })).time_s;
  const none = time(0),
    usual = time(0.3),
    slow = time(0.5);
  // Two shifts of 0.3 s cost at least 0.6 s, and less than twice that.
  assert.ok(usual - none > 0.6 && usual - none < 1.2, "cost " + (usual - none));
  assert.ok(slow > usual, "a slower shift is slower overall");
  // A worked value of the first-order cost: coasting at 0.2 m/s², engine
  // falling at 140 rad/s², k = 25.8, gap closing at −1,200 rad/s², 3.5 m/s²
  // while slipping and 2.2 m/s² once locked, for 0.05 s more.
  // Gap rate while open = 25.8 × 0.2 − 140 = −134.84 rad/s².
  // Re-lock change = −0.05 × −134.84 / −1,200 = −0.005618 s.
  // Cost = 0.05 − 0.005618 + (0.2 × 0.05 + 3.5 × 0.005618) / 2.2 = 0.057866 s.
  close(
    shiftCost_s(
      {
        start_s: 0,
        engage_s: 0,
        lock_s: 0,
        coast: 0.2,
        spin: 140,
        k: 25.8,
        closing: -1200,
        slipAccel: 3.5,
        lockedAccel: 2.2,
      },
      0.05,
    ),
    0.057866,
    1e-6,
  );
  // The same estimate from a real run's shifts, against two full runs.
  const base = launchRun(launch()),
    longer = launchRun(launch({ shift_s: 0.35 }));
  const expected = base.shifts.reduce((t, q) => t + shiftCost_s(q, 0.05), 0);
  close(longer.time_s - base.time_s, expected, 0.05 * expected);
});

test("one locked ratio from 40 to 80 km/h reproduces the road model", () => {
  for (const [ratio, seconds, grams] of [
    [8, 5.05, 23.62],
    [5, 7.33, 21.92],
  ]) {
    const pull = rollingPull(ratio);
    const rows = roadRun(i4, fullThrottle, {
      ...roadDefaults(preset.ambient),
      ratio,
    }).rows;
    const road = rows.at(-1)!;
    // Against the road solver itself, far inside the roadmap's 1%.
    close(pull.time_s, road.time_s, 0.001 * road.time_s);
    close(pull.fuel_kg * 1000, road.fuel_g, 0.001 * road.fuel_g);
    close(pull.distance_m, road.distance_m, 0.001 * road.distance_m);
    close(pull.crank_J, road.work_J, 0.001 * road.work_J);
    // Against the roadmap's table for a level road.
    close(pull.time_s, seconds, 0.01 * seconds);
    close(pull.fuel_kg * 1000, grams, 0.01 * grams);
    assert.equal(pull.shifts.length, 0);
    close(pull.heat_J, 0, 0);
    close(pull.residual_J, 0, 1e-6 * pull.crank_J);
  }
});

test("the standing-start readings itemise the default launch", () => {
  const out = standingStart.solve(benchDefaults(standingStart));
  const read = (label: string) =>
    out.readings.find((r) => r.label === label)!.value;
  const run = launchRun(launch());
  close(read("0–100 km/h time"), run.time_s, 1e-12);
  assert.equal(read("Gear changes"), 2);
  // All three costs show on the wet default.
  assert.ok(read("Launch with the clutch slipping") > 1, "slip time");
  assert.ok(read("Time lost to the grip limit") > 0.3, "grip cost");
  assert.ok(read("Time lost to the shift time") > 0.6, "shift cost");
  close(read("Vehicle kinetic energy"), 540.12, 0.01);
  assert.equal(out.warning, undefined);
});

// ------------------------------------------------------------------ mounts

test("the mount bench takes its shaking from the balance solver", () => {
  // The documented figures at 3,600 rpm: 2,382.72 N of second-order force on
  // either crank, and no first-order force.
  const stock = shaking(0),
    straight = shaking(1);
  close(stock.force[1].amplitude, 2382.72, 0.005);
  close(straight.force[1].amplitude, 2382.72, 0.005);
  assert.equal(stock.force[0].amplitude, 0);
  assert.equal(stock.moment[0].amplitude, 0);
  assert.equal(stock.moment[1].amplitude, 0);
  // The 1-2-3-4 crank rocks with 2 m r ω² × pitch: 2 × 0.321315 kg × 0.043 m
  // × (376.991 rad/s)² × 0.10363 m = 406.98 N·m.
  const mass = reciprocatingMass(i4, preset);
  close(mass, 0.321315, 1e-6);
  close(2 * mass * 0.043 * (3600 * rpmRad) ** 2 * 0.10363, 406.98, 0.01);
  close(straight.moment[0].amplitude, 406.98, 0.01);
  close(
    straight.moment[0].amplitude,
    balance(engines[1], preset, 3600).peak.primaryMoment,
    1e-9,
  );
  // The projection recovers a known harmonic: 3 cos(2θ − 0.5) + 5 cos θ.
  const wave = Array.from(
    { length: 720 },
    (_, i) =>
      3 * Math.cos((2 * i * Math.PI) / 180 - 0.5) +
      5 * Math.cos((i * Math.PI) / 180),
  );
  close(harmonic(wave, 2).amplitude, 3, 1e-12);
  close(harmonic(wave, 2).phase, 0.5, 1e-12);
  close(harmonic(wave, 1).amplitude, 5, 1e-12);
});

test("the forced response matches hand values", () => {
  // 150 kg on 12 Hz mounts: k = 150 × (2π × 12)² = 852,734 N/m.
  const natural = 2 * Math.PI * 12;
  close(150 * natural ** 2, 852734, 1);
  // Second order at 3,600 rpm is 120 Hz, so r = 10. With ζ = 0.1 the dynamic
  // term is √(99² + 2²) = 99.0202.
  // X = 2,382.72 / 852,734 / 99.0202 = 28.219 µm.
  const now = forced(2382.72, 150, natural, 0.1, 2 * Math.PI * 120);
  close(now.ratio, 10, 1e-12);
  close(now.amplitude * 1e6, 28.219, 0.001);
  // Transmissibility √(1 + 2²) / 99.0202 = 0.022582, so 53.81 N gets through.
  close(now.transmissibility, 0.022582, 1e-6);
  close(now.transmitted, 53.81, 0.005);
  // At resonance X = (F / k) / 2ζ and the phase lag is a quarter turn.
  const tuned = forced(100, 150, natural, 0.1, natural);
  close(tuned.amplitude, 100 / 852734 / 0.2, 1e-9);
  close(tuned.lag, Math.PI / 2, 1e-12);
  // At √2 × the natural frequency the transmissibility is 1 at any damping.
  for (const zeta of [0.02, 0.3, 0.8])
    close(
      forced(1, 150, natural, zeta, Math.SQRT2 * natural).transmissibility,
      1,
      1e-12,
    );
  // Far above resonance the block floats: X → F / (m Ω²). At r = 100,
  // 1 N on 150 kg at 1,200 Hz gives 1 / (150 × 7,539.82²) = 1.1727e-10 m.
  close(
    forced(1, 150, natural, 0.1, 100 * natural).amplitude,
    1.1727e-10,
    2e-14,
  );
  // A static force deflects the mounts by F / k.
  close(forced(100, 150, natural, 0.1, 0).amplitude, 100 / 852734, 1e-10);
  // The displacement peak sits at ωn / √(1 − 2ζ²): 360 rpm / √0.98 = 363.65
  // rpm for the second order on 12 Hz mounts. Past ζ = 0.707 there is none.
  close(peakSpeed_rpm(12, 0.1, 2), 363.65, 0.005);
  assert.equal(peakSpeed_rpm(12, 0.8, 2), Infinity);
});

test("the block's bounce and rocking follow the mounts", () => {
  const s = { order: 0, mass_kg: 150, natural_Hz: 12, zeta: 0.1 };
  const now = mountState(s, 3600);
  close(now.peak.x * 1e6, 28.219, 0.001);
  close(now.peak.body, 53.81, 0.005);
  assert.equal(now.peak.theta, 0);
  // Half the speed, a quarter of the force: 2,382.72 / 4 = 595.68 N.
  close(mountState(s, 1800).orders[1].force_N, 595.68, 0.005);
  // The sweep holds the peak. Its height is the free-block amplitude
  // 2,382.72 / (150 × 753.98²) = 27.942 µm, divided by 2ζ√(1 − ζ²) = 0.19900.
  const grid = speedGrid(s);
  assert.ok(grid.length >= 41, "enough points");
  assert.ok(
    grid.every((n, i) => i === 0 || n > grid[i - 1]),
    "speeds increase",
  );
  assert.ok(
    grid.some((n) => Math.abs(n - 363.65) < 0.005),
    "the peak speed is on the grid",
  );
  const top = Math.max(...grid.map((n) => mountState(s, n).peak.x));
  close(top * 1e6, 27.942 / 0.199, 0.05);
  // The 1-2-3-4 crank at 2,700 rpm on 40 Hz mounts. The moment is 406.98 ×
  // 0.75² = 228.93 N·m. Rocking stiffness k a² = 150 × (2π × 40)² × 0.25² =
  // 592,176 N·m/rad, so the static angle is 3.8659e-4 rad. The rocking mode
  // is at 40 × 0.25 / 0.22 = 45.4545 Hz with ζ = 0.113636, and the forcing
  // at 45 Hz gives r = 0.99. The dynamic term is √(0.0199² + 0.225²) =
  // 0.225878, so the angle is 1.7115e-3 rad and the mounts travel 427.9 µm.
  close(pitchScale, 0.25 / 0.22, 1e-12);
  close(halfSpan_m ** 2 * 150 * (2 * Math.PI * 40) ** 2, 592176, 1);
  const rocking = mountState({ ...s, order: 1, natural_Hz: 40 }, 2700);
  close(rocking.orders[0].moment_Nm, 228.93, 0.01);
  close(rocking.orders[0].pitch.ratio, 0.99, 1e-9);
  close(rocking.peak.theta, 1.7115e-3, 2e-7);
  close(rocking.peak.theta * halfSpan_m * 1e6, 427.9, 0.05);
  assert.ok(gyration_m > 0 && gyration_m < halfSpan_m, "assumed geometry");
  // Force and displacement at a crank angle add up order by order.
  const live = now.at(0.3);
  close(
    live.force,
    2382.72 * Math.cos(2 * 0.3 - shaking(0).force[1].phase),
    0.01,
  );
});

test("a time march agrees with the forced-response formula", () => {
  // m = 1 kg, ωn = 10 rad/s, ζ = 0.1, F = 1 N at Ω = 20 rad/s: k = 100 N/m,
  // r = 2, X = 0.01 / √(3² + 0.4²) = 0.01 / 3.02655 = 3.30409e-3 m.
  const march = marchForced(1, 1, 10, 0.1, 20);
  close(forced(1, 1, 10, 0.1, 20).amplitude, 3.30409e-3, 1e-8);
  close(march.amplitude, 3.30409e-3, 1e-5);
  // Per cycle the dampers take π c Ω X² = π × 2 × 20 × 1.09170e-5 = 1.3719e-3 J
  // and the force supplies the same.
  close(march.heat_J, 1.3719e-3, 2e-6);
  close(march.work_J, march.heat_J, 2e-6);
});

// ----------------------------------------------------------------- economy

test("the economy bench reads the engine model and its table honestly", () => {
  // 1 g/s into 10 kW is 3,600 g/h ÷ 10 kW = 360 g/kWh.
  close(bsfc_g_kWh(1e-3, 10e3), 360, 1e-9);
  assert.equal(top_rpm, 7200);
  assert.equal(bottom_rpm, 600);
  // One node sits on the lean corner of the engine model at 100/14 %.
  assert.ok(throttleNodes.includes(100 / 14), "corner node");
  // A direct point is the engine model's own.
  const direct = evaluate(i4, { ...preset, throttle: 40 }, 3000);
  const point = enginePoint(3000, 40);
  assert.equal(point.torque, direct.torque);
  assert.equal(point.fuel_kg_s, direct.fuel);
  close(point.power_W, direct.torque * 3000 * rpmRad, 1e-9);
  // The table is exact at a node and within 0.5% of full torque between.
  close(tablePoint(3000, 40).torque, direct.torque, 1e-9);
  for (const [rpm, throttle] of [
    [1100, 7],
    [2500, 33],
    [4700, 65],
    [6900, 97],
  ]) {
    const exact = enginePoint(rpm, throttle);
    close(
      tablePoint(rpm, throttle).torque,
      exact.torque,
      0.005 * fullTorque(rpm),
    );
    close(
      tablePoint(rpm, throttle).fuel_kg_s,
      exact.fuel_kg_s,
      0.005 * enginePoint(rpm, 100).fuel_kg_s,
    );
  }
  // Solving for the throttle returns the throttle that made the torque.
  close(throttleFor(3000, direct.torque)!.throttle, 40, 1e-6);
  close(throttleFor(5200, enginePoint(5200, 6).torque)!.throttle, 6, 1e-6);
  assert.equal(throttleFor(3000, fullTorque(3000) + 0.01), undefined);
  assert.equal(
    throttleFor(3000, enginePoint(3000, 0).torque - 0.01),
    undefined,
  );
  assert.equal(throttleFor(3000, fullTorque(3000))!.throttle, 100);
  // Full-throttle power peaks between 5,000 and 5,500 rpm.
  const peak = peakPower();
  assert.ok(peak.rpm > 5000 && peak.rpm < 5500, "peak at " + peak.rpm);
  for (const rpm of [peak.rpm - 50, peak.rpm + 50, 5000, 5500])
    assert.ok(
      enginePoint(rpm, 100).power_W <= peak.power_W,
      "no more power at " + rpm,
    );
});

test("the least-fuel speed rests on the lowest speed that can deliver the power", () => {
  const demand = { power_W: 20e3, minimum_rpm: 800, reserve: 0 };
  // The edge is where full-throttle power equals the demand.
  const range = feasibleSpeeds(demand)!;
  close(fullTorque(range.low) * range.low * rpmRad, 20e3, 0.02);
  assert.ok(range.low > 1000 && range.low < 1500, "edge at " + range.low);
  assert.equal(range.high, 7200);
  const result = economy(demand);
  assert.ok(result.ok, "20 kW is reachable");
  if (!result.ok) return;
  close(result.best.rpm, range.low, 1e-9);
  assert.equal(result.active, "full-throttle torque");
  close(result.best.torque * result.best.rpm * rpmRad, 20e3, 0.02);
  close(result.best.throttle, 100, 1e-3);
  // In this model fuel flow at fixed power rises with speed along the curve.
  assert.ok(
    result.curve.every(
      (q, i) => i === 0 || q.fuel_kg_s > result.curve[i - 1].fuel_kg_s,
    ),
    "fuel rises with speed",
  );
  // A brute-force scan every 50 rpm, with its own bisection on throttle,
  // finds nothing better.
  for (let rpm = 800; rpm <= 7200; rpm += 50) {
    const torque = 20e3 / (rpm * rpmRad);
    if (torque > fullTorque(rpm)) continue;
    let low = 0,
      high = 100;
    for (let i = 0; i < 40; i++) {
      const mid = (low + high) / 2;
      if (enginePoint(rpm, mid).torque < torque) low = mid;
      else high = mid;
    }
    assert.ok(
      enginePoint(rpm, high).fuel_kg_s >= result.best.fuel_kg_s,
      "no better at " + rpm,
    );
  }
  // 20 kW at 3,000 rpm takes 20,000 / 314.159 = 63.662 N·m.
  const held = heldSpeed(demand, 3000);
  assert.ok(held.ok, "3,000 rpm can deliver 20 kW");
  if (!held.ok) return;
  close(held.needed, 63.662, 0.001);
  close(held.point.torque, held.needed, 1e-6);
  assert.ok(
    held.point.fuel_kg_s > 1.2 * result.best.fuel_kg_s,
    "the wrong gear costs over 20%",
  );
  // The table's economy line lands on the same speed within 1%.
  close(tableEconomy(demand)!.rpm, result.best.rpm, 0.01 * result.best.rpm);
});

test("each limit on the search takes hold when it should", () => {
  // A 2,000 rpm minimum holds the 20 kW point there, at 20,000 / 209.440 =
  // 95.493 N·m.
  const floored = economy({ power_W: 20e3, minimum_rpm: 2000, reserve: 0 });
  assert.ok(floored.ok, "reachable");
  if (!floored.ok) return;
  assert.equal(floored.active, "the minimum speed");
  close(floored.best.rpm, 2000, 1e-9);
  close(floored.best.torque, 95.493, 0.001);
  // A 10% reserve holds the point at 90% of full-throttle torque.
  const reserved = economy({ power_W: 20e3, minimum_rpm: 800, reserve: 0.1 });
  assert.ok(reserved.ok, "reachable");
  if (!reserved.ok) return;
  assert.equal(reserved.active, "the torque reserve");
  close(reserved.best.torque, 0.9 * fullTorque(reserved.best.rpm), 0.01);
  // High demands lose the top of the speed range as well as the bottom.
  const high = feasibleSpeeds({ power_W: 60e3, minimum_rpm: 800, reserve: 0 })!;
  assert.ok(high.low > 3300 && high.low < 3600, "low edge " + high.low);
  assert.ok(high.high > 6600 && high.high < 6900, "high edge " + high.high);
  // 80 kW is beyond the engine. No point is returned, and the reason names
  // the demand and what is available.
  const beyond = economy({ power_W: 80e3, minimum_rpm: 800, reserve: 0 });
  assert.equal(beyond.ok, false);
  if (beyond.ok) return;
  assert.match(beyond.reason, /No engine speed delivers 80 kW/);
  assert.match(beyond.reason, /most available is 7\d\.\d kW/);
  assert.equal(
    feasibleSpeeds({ power_W: 80e3, minimum_rpm: 800, reserve: 0 }),
    undefined,
  );
  assert.equal(
    tableEconomy({ power_W: 80e3, minimum_rpm: 800, reserve: 0 }),
    undefined,
  );
  // A fixed gear that cannot deliver is reported with the torque it lacks:
  // 40 kW at 2,000 rpm would take 40,000 / 209.440 = 190.99 N·m.
  const short = heldSpeed(
    { power_W: 40e3, minimum_rpm: 800, reserve: 0 },
    2000,
  );
  assert.equal(short.ok, false);
  close(short.needed, 190.99, 0.005);
  assert.ok(short.available < 170, "full torque is below 170 N·m");
  // One below the minimum speed is refused for that reason.
  const low = heldSpeed({ power_W: 10e3, minimum_rpm: 1500, reserve: 0 }, 1000);
  assert.equal(low.ok, false);
  if (low.ok) return;
  assert.match(low.reason, /below the minimum speed/);
});

test("the economy readings change with what can be reached", () => {
  const base = benchDefaults(economyLine);
  const labels = (p: typeof base) =>
    economyLine.solve(p).readings.map((r) => r.label);
  assert.ok(
    labels(base).includes("Extra fuel at the fixed-gear speed"),
    "penalty",
  );
  assert.ok(labels(base).includes("Extra fuel 500 rpm faster"), "faster side");
  // The best point rests on a limit, so 500 rpm slower is not offered.
  assert.ok(!labels(base).includes("Extra fuel 500 rpm slower"), "slower side");
  assert.equal(economyLine.solve(base).warning, undefined);
  // Unreachable: no optimum readings, and a reason.
  const beyond = economyLine.solve({ ...base, power: 80 });
  assert.ok(
    !beyond.readings.some((r) => /Least-fuel/.test(r.label)),
    "no optimum",
  );
  assert.match(beyond.warning!, /No engine speed delivers 80 kW/);
  assert.ok(beyond.readings.length >= 6, "still six readings");
  // A fixed gear that cannot deliver gets torques in place of a penalty.
  const short = economyLine.solve({ ...base, power: 40, gear: 2000 });
  assert.ok(
    !short.readings.some(
      (r) => r.label === "Extra fuel at the fixed-gear speed",
    ),
    "no penalty",
  );
  assert.match(short.warning!, /cannot deliver 40 kW/);
});
