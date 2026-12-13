import test from "node:test";
import { strict as assert } from "node:assert";
import { evaluate } from "../src/sim/bench";
import { defaults, getMachine } from "../src/sim/catalog";
import { physics } from "../src/sim/workshop/slices/physics";
import {
  airCp,
  ambient_K,
  ambient_Pa,
  boostAt_Pa,
  boostRun,
  compressorPower_W,
  compressorRise_K,
  enginePoint,
  engineTable,
  exhaustCp,
  lookup,
  nozzleFlow_kg_s,
  speedFor_rad_s,
  tailpipe_Pa,
  turbinePower_W,
  type TurboSetup,
} from "../src/sim/workshop/benches/boost-response";
import {
  integrateTrace,
  swept_m3,
  travel,
  valveCycle,
  volumeAt,
  type ValveSetup,
} from "../src/sim/workshop/benches/valve-timing";
import {
  burnerFuel_kg_s,
  lowestThrottle,
  scheduledCoreFlow_kg_s,
  shaftPowers,
  spoolFraction,
  spoolRun,
  spoolState,
  steadyPoint,
  throttleFor,
  thrustFromEnergy,
  thrustFromPressure,
  type FanStations,
} from "../src/sim/workshop/benches/spool-response";
import { verifyBench } from "./workshopHarness";

for (const b of physics) verifyBench(b);

const close = (actual: number, expected: number, tolerance: number) =>
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `${actual} is not within ${tolerance} of ${expected}`,
  );

test("the boost bench's compressor, rotor, nozzle and turbine match hand values", () => {
  // The inline-four preset breathes air at 1.01 bar and 25 °C.
  assert.equal(ambient_Pa, 101000);
  close(ambient_K, 298.15, 1e-12);
  // cp = 3.5 × 287 = 1,004.5 J/kg·K.
  close(airCp, 1004.5, 1e-9);

  // Pressure ratio 1.8: 1.8^(2/7) = exp(0.587787 × 2/7) = 1.182864.
  // Isentropic rise 298.15 × 0.182864 = 54.52 K, and 54.52 / 0.74 = 73.68 K.
  close(compressorRise_K(298.15, 1.8, 1), 54.52, 0.01);
  close(compressorRise_K(298.15, 1.8), 73.68, 0.01);
  assert.equal(compressorRise_K(298.15, 1), 0);
  // 0.1 kg/s × 1,004.5 J/kg·K × 73.68 K = 7,401 W. Boost 0.8 × 101,000 Pa.
  close(compressorPower_W(0.1, 80800), 7401, 1.5);
  assert.equal(compressorPower_W(0, 80800), 0);

  // Euler work 0.85 U² = 1,004.5 × 73.68 = 74,009 J/kg gives U = 295.07 m/s,
  // and 295.07 m/s ÷ 0.026 m = 11,349 rad/s.
  close(speedFor_rad_s(80800), 11349, 2);
  close(boostAt_Pa(speedFor_rad_s(80800)), 80800, 1e-6);
  assert.equal(boostAt_Pa(0), 0);

  // Choked nozzle at γ = 1.32: √γ (2/(γ+1))^((γ+1)/(2(γ−1))) =
  // 1.148913 × 0.862069^3.625 = 0.670853. With 3 cm², 300 kPa and 1,000 K,
  // 3e-4 × 3e5 × 0.670853 ÷ √(287 × 1,000) = 0.11270 kg/s.
  close(nozzleFlow_kg_s(3e-4, 300e3, 100e3, 1000), 0.1127, 1e-5);
  // Below the critical pressure ratio of 0.542 the flow no longer rises.
  assert.equal(
    nozzleFlow_kg_s(3e-4, 300e3, 100e3, 1000),
    nozzleFlow_kg_s(3e-4, 300e3, 20e3, 1000),
  );
  assert.equal(nozzleFlow_kg_s(3e-4, 100e3, 100e3, 1000), 0);
  assert.equal(nozzleFlow_kg_s(3e-4, 90e3, 100e3, 1000), 0);

  // cp = 1.32 × 287 ÷ 0.32 = 1,183.875 J/kg·K. Expanding 0.1 kg/s at 1,000 K
  // through a pressure ratio of 2 at 65%: 1 − 0.5^(0.32/1.32) = 0.154677,
  // so 0.65 × 0.1 × 1,183.875 × 1,000 × 0.154677 = 11,903 W.
  close(exhaustCp, 1183.875, 1e-9);
  close(turbinePower_W(0.1, 1000, 200e3, 100e3, 0.65), 11903, 1);
  assert.equal(turbinePower_W(0.1, 1000, 100e3, 100e3, 0.65), 0);
});

test("the boost bench drives the existing inline-four without changing it", () => {
  const m = getMachine("i4"),
    p = defaults(m);
  const low = tailpipe_Pa(2500);
  // Tailpipe: 1.035 × 101,000 + 10 kPa × (2,500/7,200)² = 105,741 Pa.
  close(low, 105741, 1);
  // With no boost and the tailpipe pressure the wrapper is the preset itself.
  const plain = enginePoint(2500, 100, 0, low, p.intercooler);
  const direct = evaluate(m, { ...p, throttle: 100 }, 2500);
  close(plain.torque, direct.torque, 1e-9);
  close(plain.air, direct.stream!.air, 1e-12);

  // The engine sees the turbine inlet pressure that was asked for, and the
  // charge heating matches the compressor formula with the cooler off.
  const raised = enginePoint(2500, 100, 60e3, low + 50e3, 0);
  close(raised.exhaust_Pa, low + 50e3, 1e-6);
  close(
    raised.intake_K - ambient_K - p.intakeRise,
    compressorRise_K(ambient_K, 1 + 60e3 / ambient_Pa),
    1e-9,
  );
  // Pumping loss: Δp × Vd ÷ 4π with Vd = π × 0.086³ m³ for the square
  // 86 mm four, so 50 kPa × 0.086³ ÷ 4 = 7.9507 N·m.
  const same = enginePoint(2500, 100, 60e3, low, 0);
  close(same.torque - raised.torque, 7.9507, 1e-3);
  close(same.air, raised.air, 1e-12);

  // The interpolation table stays close to direct calls between its nodes.
  const table = engineTable(2500, 100, 60, 80e3);
  for (const [boost, exhaust] of [
    [30e3, 130e3],
    [55e3, 180e3],
    [77e3, 250e3],
  ]) {
    const a = lookup(table, boost, exhaust),
      b = enginePoint(2500, 100, boost, exhaust, 60);
    close(a.torque, b.torque, 0.002 * b.torque);
    close(a.air, b.air, 0.001 * b.air);
    close(a.exhaust_K, b.exhaust_K, 0.005 * b.exhaust_K);
  }
});

test("the turbocharger lags the supercharger and its rotor energy balances", () => {
  const setup: TurboSetup = {
    rpm: 2000,
    from: 20,
    to: 100,
    target_Pa: 80e3,
    intercooler: 60,
    area_m2: 3e-4,
    inertia: 2e-5,
    turbineEfficiency: 0.65,
  };
  const run = boostRun(setup);
  const crank = (2000 * Math.PI) / 30;
  // The supercharger pays for its compressor at the crank.
  const blown = enginePoint(2000, 100, 80e3, tailpipe_Pa(2000), 60);
  close(
    run.after.supercharged,
    blown.torque - compressorPower_W(blown.air, 80e3) / crank,
    1e-9,
  );
  assert.ok(run.after.supercharged > run.after.plain.torque);
  assert.ok(run.after.supercharged < blown.torque);

  // The wastegate holds the target, so the rotor ends at the speed the Euler
  // relation gives for 0.8 bar, with ½ J ω² of kinetic energy.
  const omega = speedFor_rad_s(80e3);
  assert.equal(run.final.gate, "regulating");
  close(run.final.omega, omega, 1e-6 * omega);
  close(run.kinetic_J, 0.5 * 2e-5 * omega ** 2, 1e-6);
  close(run.final.turbine_W, run.final.compressor_W, 1e-3);
  // At the step the turbo has little boost. It ends with the same manifold
  // pressure as the supercharger, less the torque its back pressure costs.
  assert.ok(run.first.torque < run.after.supercharged - 50);
  assert.ok(run.lag_s > 0.3 && run.lag_s < 5, String(run.lag_s));
  close(
    blown.torque - run.final.torque,
    ((run.final.exhaust_Pa - tailpipe_Pa(2000)) * 0.086 ** 3) / 4,
    0.05,
  );

  const kinetic =
    0.5 * 2e-5 * (run.final.omega ** 2 - run.up.samples[0].omega ** 2);
  close(run.up.work, kinetic, 0.002 * kinetic);

  // J ω dω/dt = P(ω), so doubling the inertia doubles every time on the path.
  const heavy = boostRun({ ...setup, inertia: 4e-5 });
  close(heavy.lag_s / run.lag_s, 2, 1e-6);

  // With no boost target the three engines are the same engine.
  const none = boostRun({ ...setup, target_Pa: 0 });
  close(none.after.supercharged, none.after.plain.torque, 1e-9);
  close(none.final.torque, none.after.plain.torque, 0.05);
  assert.equal(none.final.gate, "open");
});

test("the valve bench reduces to the ideal Otto cycle at bottom dead centre", () => {
  const base: ValveSetup = {
    ratio: 8,
    ivc_deg: 0,
    evo_deg: 0,
    intake_Pa: 100e3,
    exhaust_Pa: 100e3,
    heat_J_kg: 1e6,
  };
  const c = valveCycle(base);
  // One cylinder of the 86 mm square four: π/4 × 0.086³ = 4.99558e-4 m³.
  close(swept_m3, 4.99558e-4, 1e-9);
  // 8^0.4 = 2^1.2 = 2.297397, so η = 1 − 1/2.297397 = 0.564725.
  close(c.closedEfficiency, 0.564725, 1e-6);
  // Equal port pressures leave no pumping work.
  close(c.exchange, 0, 1e-9);
  close(c.efficiency, 0.564725, 1e-6);
  // Corners: T2 = 300 × 2.297397 = 689.22 K. Heat of 1 MJ/kg over
  // cv = 287/0.4 = 717.5 J/kg·K adds 1,393.73 K, so T3 = 2,082.95 K and
  // T4 = 2,082.95 / 2.297397 = 906.66 K.
  close(c.temperatures[1], 689.22, 0.01);
  close(c.temperatures[2], 2082.95, 0.01);
  close(c.temperatures[3], 906.66, 0.01);
  // p2 = 100 kPa × 8^1.4 = 100 × 16 × 2^0.2 = 1,837.92 kPa.
  close(c.pressures[1], 1837.92e3, 10);
  close(c.pressures[2], (1837.92e3 * 2082.95) / 689.22, 100);
  // Trapped air: 100 kPa × Vd × 8/7 ÷ (287 × 300 K) = 663.10 mg.
  close(c.trapped * 1e6, 663.1, 0.01);
  assert.equal(c.pushed, 0);

  // Throttled to 50 kPa against 100 kPa the pumping loop is a rectangle:
  // (50 − 100) kPa × 4.99558e-4 m³ = −24.978 J.
  const throttled = valveCycle({ ...base, intake_Pa: 50e3 });
  close(throttled.exchange, -24.978, 1e-3);
  close(throttled.closedEfficiency, 0.564725, 1e-6);
  close(throttled.trapped, c.trapped / 2, 1e-12);

  // No heat leaves only the pumping loop, and nothing divides by zero.
  const cold = valveCycle({ ...base, intake_Pa: 50e3, heat_J_kg: 0 });
  close(cold.net, -24.978, 1e-3);
  assert.equal(cold.efficiency, 0);
});

test("late intake closing and early exhaust opening change the cycle as derived", () => {
  const base: ValveSetup = {
    ratio: 10.5,
    ivc_deg: 0,
    evo_deg: 0,
    intake_Pa: 100e3,
    exhaust_Pa: 100e3,
    heat_J_kg: 2e6,
  };
  // Slider-crank travel 90° from bottom dead centre with r = 43 mm and
  // L = 145 mm: (43 + 145 − √(145² − 43²)) / 86 = (188 − 138.4774) / 86
  // = 0.575844. It is the same on the way up and on the way down.
  close(travel(270), 0.575844, 1e-6);
  close(travel(450), travel(270), 1e-12);
  assert.equal(travel(0), 0);
  close(travel(180), 1, 1e-12);
  // Effective ratio there: 1 + 0.575844 × 9.5 = 6.47052.
  const late = valveCycle({ ...base, ivc_deg: 90 });
  close(late.compression, 6.47052, 1e-5);
  close(late.expansion, 10.5, 1e-12);
  // Trapped mass follows volume at closing: 6.47052 / 10.5 = 0.61624.
  const full = valveCycle(base);
  close(late.trapped / full.trapped, 0.61624, 1e-5);
  close(late.pushed + late.trapped, full.trapped, 1e-12);
  // Compression to 6.47052 and expansion over 10.5:
  // T2 = 300 × 6.47052^0.4 = 633.13 K, T3 = T2 + 2e6/717.5 = 3,420.59 K,
  // T4 = T3 × 10.5^−0.4 = 3,420.59 × 0.390413 = 1,335.44 K, and
  // η = 1 − (T4 − T1)/(T3 − T2) = 1 − 1,035.44/2,787.46 = 0.62854.
  close(late.closedEfficiency, 0.62854, 2e-5);
  // The Otto value at the geometric ratio is 1 − 0.390413 = 0.60959.
  close(full.closedEfficiency, 0.60959, 1e-5);
  assert.ok(late.closed < full.closed);
  // Pushing charge back costs intake pressure × the volume given up:
  // 100 kPa × (1 − 0.575844) × 4.99558e-4 m³ = 21.189 J. The intake and
  // exhaust strokes cancel at equal port pressures, so that is all of the
  // work done while a valve is open.
  close(late.segments.pushBack, -21.189, 1e-3);
  close(late.exchange, -21.189, 1e-3);

  // Heat is 2 MJ/kg × 0.61624 × 641.28 mg = 790.37 J, so net efficiency is
  // 0.62854 − 21.189/790.37 = 0.60173. Late closing costs charge and a
  // little efficiency against the Otto cycle at the geometric ratio.
  close(late.heat, 790.37, 0.02);
  close(late.efficiency, 0.60173, 3e-5);
  assert.ok(late.efficiency < full.efficiency);
  // Throttling to the same charge needs 61.624 kPa and pays
  // (61.624 − 100) kPa × 4.99558e-4 m³ = −19.171 J of pumping, leaving
  // 0.60959 − 19.171/790.37 = 0.58533. Late closing is the cheaper way to
  // run at part load.
  const throttled = valveCycle({ ...base, intake_Pa: 61624 });
  close(throttled.trapped, late.trapped, 1e-5 * late.trapped);
  close(throttled.exchange, -19.171, 2e-3);
  close(throttled.efficiency, 0.58533, 3e-5);

  // Opening the exhaust 90° early: T2 = 300/0.390413 = 768.42 K,
  // T3 = 3,555.87 K, T4 = 3,555.87/6.47052^0.4 = 1,684.89 K, and
  // η = 1 − 1,384.89/2,787.46 = 0.50317.
  const early = valveCycle({ ...base, evo_deg: 90 });
  close(early.expansion, 6.47052, 1e-5);
  close(early.trapped, full.trapped, 1e-15);
  close(early.closedEfficiency, 0.50317, 2e-5);
  // From opening to bottom dead centre the piston is pushed by exhaust
  // pressure only, over the same 21.189 J of p × ΔV.
  close(early.segments.afterOpening, 21.189, 1e-3);
  close(early.exchange, 21.189, 1e-3);

  // The trapezoid integral of p dV converges on the closed forms at second
  // order: halving the step quarters the error.
  const setup = { ...base, ivc_deg: 37, evo_deg: 53, exhaust_Pa: 140e3 };
  const exact = valveCycle(setup);
  const coarse = integrateTrace(setup, 1).net - exact.net,
    fine = integrateTrace(setup, 0.5).net - exact.net;
  assert.ok(Math.abs(fine) < 2e-4 * exact.net, String(fine));
  close(coarse / fine, 4, 0.2);
  close(
    integrateTrace(setup).exchange,
    100e3 * (volumeAt(setup, 217) - exact.clearance) -
      140e3 * (volumeAt(setup, 487) - exact.clearance),
    1e-9,
  );
});

test("the spool bench recomputes thrust, shaft power and fuel from made-up stations", () => {
  // The steady model's schedule: 0.32 + 0.68 √throttle.
  assert.equal(spoolFraction(100), 1);
  close(spoolFraction(25), 0.66, 1e-12);
  close(throttleFor(0.66), 25, 1e-9);
  assert.equal(spoolFraction(0), 0.32);
  assert.equal(throttleFor(0.2), 0);

  const s: FanStations = {
    speed: 200,
    ambient_Pa: 30e3,
    air: 20,
    fuel: 0.5,
    bypass: 180,
    gasCp: 1100,
    diffuser: { pressure: 40e3, temp: 250 },
    fan: { pressure: 45e3, temp: 280 },
    compressor: { pressure: 1e6, temp: 750 },
    burner: { pressure: 0.95e6, temp: 1500 },
    turbine: { pressure: 60e3, temp: 800 },
    coreExit: { pressure: 30e3, temp: 600 },
    bypassExit_K: 230,
  };
  // Energy route: Ve = √(2 × 1,100 × (800 − 600)) = 663.32 m/s and
  // Vf = √(2 × 1,004.675 × (280 − 230)) = 316.97 m/s. Then
  // 20.5 × 663.32 + 180 × 316.97 − 200 × 200 = 13,598 + 57,054 − 40,000 N.
  const energy = thrustFromEnergy(s);
  close(energy.coreJet, 663.32, 0.01);
  close(energy.fanJet, 316.97, 0.01);
  close(energy.ram, 40000, 1e-9);
  close(energy.net, 30652, 1);
  // Pressure route: the core expands 60 → 30 kPa with R/cp = 287.05/1,100,
  // so 1 − 0.5^0.260955 = 0.165465 and
  // Ve = √(2 × 0.96 × 1,100 × 800 × 0.165465) = 528.74 m/s. The fan expands
  // 45 → 30 kPa: 1 − (2/3)^(2/7) = 0.109388 and
  // Vf = √(2 × 0.97 × 1,004.675 × 280 × 0.109388) = 244.33 m/s.
  const pressure = thrustFromPressure(s);
  close(pressure.coreJet, 528.74, 0.02);
  close(pressure.fanJet, 244.33, 0.02);
  close(pressure.net, 20.5 * 528.74 + 180 * 244.33 - 40000, 5);
  // A nozzle with no pressure ratio makes no jet.
  assert.equal(
    thrustFromPressure({ ...s, turbine: { pressure: 30e3, temp: 800 } })
      .coreJet,
    0,
  );

  // Shaft: 1,004.675 × (20 × 500 + 180 × 30) = 15,471,995 W absorbed and
  // 20.5 × 1,100 × 700 = 15,785,000 W delivered.
  const shaft = shaftPowers(s);
  close(shaft.compressor_W, 15471995, 1);
  close(shaft.turbine_W, 15785000, 1e-6);
  // Burner: 20 × (1,100 × 1,500 − 1,004.675 × 750) ÷
  // (0.99 × 43e6 − 1,100 × 1,500) = 17,929,875 ÷ 40,920,000 = 0.43817 kg/s.
  close(burnerFuel_kg_s(s), 0.43817, 1e-5);
  // Corrected flow: 58 kg/s at sea-level standard conditions, and half the
  // pressure at four times the temperature gives 58 × 0.5 ÷ 2 = 14.5 kg/s.
  const standard = { pressure: 101325, temp: 288.15 };
  close(scheduledCoreFlow_kg_s({ ...s, diffuser: standard }, 1), 58, 1e-9);
  close(
    scheduledCoreFlow_kg_s(
      { ...s, diffuser: { pressure: 50662.5, temp: 1152.6 } },
      1,
    ),
    14.5,
    1e-9,
  );
});

test("the spool bench reads the existing turbofan at static and at cruise", () => {
  // docs/PHYSICS.md: at Mach 0.78 and 10,500 m the default turbofan has a
  // 246.66 K diffuser, a 640.63 K core exit, a 225.36 K bypass exit and
  // admits 21.00 and 189.02 kg/s.
  const p = defaults(getMachine("fan"));
  const cruise = steadyPoint({ alt_m: 10500, mach: 0.78 }, p.throttle);
  assert.ok(cruise.valid);
  close(cruise.stations.diffuser.temp, 246.66, 0.005);
  close(cruise.stations.coreExit.temp, 640.63, 0.005);
  close(cruise.stations.bypassExit_K, 225.36, 0.005);
  close(cruise.stations.air, 21.0, 0.005);
  close(cruise.stations.bypass, 189.02, 0.005);
  // ISA: 288.15 − 6.5 × 10.5 = 219.9 K, a = √(1.4 × 287.05 × 219.9) =
  // 297.27 m/s, so V = 0.78 × 297.27 = 231.87 m/s and ram drag is
  // 210.02 kg/s × 231.87 m/s = 48.70 kN.
  close(cruise.speed, 231.87, 0.01);
  close(thrustFromEnergy(cruise.stations).ram, 48700, 10);
  const direct = evaluate(getMachine("fan"), p, 0.78);
  assert.equal(cruise.thrust, direct.thrust);
  for (const route of [thrustFromEnergy, thrustFromPressure])
    close(route(cruise.stations).net, direct.thrust, 1e-6);
  close(0.99 * cruise.turbine_W, cruise.compressor_W, 1e-3);
  close(burnerFuel_kg_s(cruise.stations), direct.fuel, 1e-9);

  // Standing still there is no ram drag. The steady model has no operating
  // point at the preset's 85% throttle, and one at full throttle.
  const ground = { alt_m: 0, mach: 0 };
  assert.equal(steadyPoint(ground, p.throttle).valid, false);
  assert.equal(steadyPoint(ground, p.throttle).thrust, 0);
  const full = steadyPoint(ground, 100);
  assert.ok(full.valid);
  assert.equal(full.speed, 0);
  assert.equal(thrustFromEnergy(full.stations).ram, 0);
  close(thrustFromPressure(full.stations).net, full.thrust, 1e-6);
  close(full.stations.diffuser.temp, 288.15, 1e-9);
  const floor = lowestThrottle(ground);
  assert.ok(floor > 85 && floor < 90, String(floor));
  assert.ok(steadyPoint(ground, floor).valid);
  assert.equal(steadyPoint(ground, floor - 0.01).valid, false);
  // At sea level and Mach 0.78 the model has no operating point at all.
  assert.equal(lowestThrottle({ alt_m: 0, mach: 0.78 }), 101);
  assert.equal(
    spoolRun({ alt_m: 0, mach: 0.78, from: 50, to: 100, inertia: 60 }).valid,
    false,
  );
});

test("the spool follows the power imbalance to the steady model's speed", () => {
  const flight = { alt_m: 10500, mach: 0.78 };
  // On the steady line the transient rule adds nothing.
  const balanced = spoolState(flight, spoolFraction(70), 70)!;
  const steady = steadyPoint(flight, 70);
  close(balanced.net_W, 0, 1e-6 * balanced.compressor_W);
  close(balanced.thrust, steady.thrust, 1e-6);
  // Full throttle puts the burner at the 1,650 K limit whatever the speed,
  // so the turbine out-runs the compressor until the spool catches up.
  const stepped = spoolState(flight, spoolFraction(50), 100)!;
  close(stepped.burner_K, 1650, 1e-9);
  assert.ok(stepped.net_W > 0);
  assert.ok(stepped.thrust > steadyPoint(flight, 50).thrust);
  assert.equal(
    stepped.fanThrust,
    spoolState(flight, spoolFraction(50), 50)!.fanThrust,
  );

  const run = spoolRun({ ...flight, from: 50, to: 100, inertia: 60 });
  assert.ok(run.valid);
  // 11,500 rpm is 1,204.28 rad/s, so the spool holds ½ × 60 × 1,204.28² =
  // 43.508 MJ at full speed. It starts at 0.32 + 0.68 √0.5 = 0.80083 of
  // that speed, so it gains 43.508 × (1 − 0.80083²) = 15.605 MJ.
  close(run.first.fraction, 0.80083, 1e-5);
  close(run.gained_J, 15.605e6, 0.003e6);
  close(run.up.work, run.gained_J, 1e-4 * run.gained_J);
  close(run.final.fraction, 1, 1e-3);
  close(run.final.thrust, steadyPoint(flight, 100).thrust, 20);
  // The speed never falls back and never passes its target.
  for (let i = 1; i < run.up.samples.length; i++)
    assert.ok(
      run.up.samples[i].fraction >= run.up.samples[i - 1].fraction &&
        run.up.samples[i].fraction <= 1,
    );
  // The core answers at once and the fan stream waits for the spool.
  assert.ok(run.first.thrust > run.before.thrust);
  assert.equal(run.first.fanThrust, run.before.fanThrust);
  assert.ok(run.settle_s > 2 && run.settle_s < 20, String(run.settle_s));
  // J ω dω/dt = P(ω), so doubling the inertia doubles the settling time.
  const heavy = spoolRun({ ...flight, from: 50, to: 100, inertia: 120 });
  assert.ok(heavy.valid);
  close(heavy.settle_s / run.settle_s, 2, 1e-9);
  // Returning the throttle brings the spool back towards where it started.
  close(run.down.samples.at(-1)!.fraction, run.first.fraction, 2e-3);

  // Standing still the step is confined to the range that exists.
  const ground = spoolRun({
    alt_m: 0,
    mach: 0,
    from: 50,
    to: 100,
    inertia: 60,
  });
  assert.ok(ground.valid && ground.clamped);
  assert.equal(ground.from, ground.floor);
  assert.equal(ground.to, 100);
});
