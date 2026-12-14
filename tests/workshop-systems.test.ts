import test from "node:test";
import { strict as assert } from "node:assert";
import { verifyBench } from "./workshopHarness";
import {
  benchDefaults,
  type Bench,
  type Params,
} from "../src/sim/workshop/types";
import {
  breakerGap_V,
  friction_W,
  generatorPoint,
  inductionAt,
  phase_V,
  powerAngle,
  pullOut,
  terminal,
  turbineGenerator,
  turbineShaft,
} from "../src/sim/workshop/benches/turbine-generator";

import {
  batteryCurrent,
  driveCycle,
  hybridAssistRegen,
  pmAt,
  pmDeliver,
  roadLoad_N,
} from "../src/sim/workshop/benches/hybrid-assist-regen";

import {
  air,
  bottoming,
  combinedCycle,
  gasTurbine,
  hrsg,
  plant,
  waterAt,
} from "../src/sim/workshop/benches/combined-cycle";
import { saturation, singlePhase, wet } from "../src/sim/water";

import {
  branches,
  energyExergy,
  plantFlows,
} from "../src/sim/workshop/benches/energy-exergy";

import {
  batteryOrbit,
  cooled_K,
  eclipseBySearch,
  equilibrium_K,
  orbit,
  panelOrbit,
  propagate,
  satelliteEclipse,
  shadowed,
} from "../src/sim/workshop/benches/satellite-eclipse";
import { sun } from "../src/sim/space";

import {
  explanations,
  judge,
  measure,
  mysteryFault,
  predict,
  quantities,
  separability,
} from "../src/sim/workshop/benches/mystery-fault";

const reading = (b: Bench, p: Params, label: string) => {
  const found = b.solve(p).readings.find((r) => r.label === label);
  assert.ok(found, label);
  return found.value;
};

// The harness moves one control at a time from the defaults. This repeats
// its finite and physics checks from another starting point, such as an
// open breaker, so a second state is covered as well.
function verifyFrom(b: Bench, name: string, overrides: Params) {
  test(`${b.id} keeps its checks from ${name}`, () => {
    const base = { ...benchDefaults(b), ...overrides };
    const cases: Params[] = [base];
    for (const c of b.controls.flatMap((s) => s.items))
      for (const v of [c.min, c.max]) cases.push({ ...base, [c.key]: v });
    for (const p of cases) {
      const at = `${b.id} at ${JSON.stringify(p)}`;
      for (const r of b.solve(p).readings)
        assert.ok(Number.isFinite(r.value), `${at}: ${r.label}`);
      for (const plot of b.plots(p))
        for (const l of plot.lines)
          for (const v of l.points) assert.ok(Number.isFinite(v.y), at);
      for (const phase of [0, 0.37, 0.999])
        for (const s of b.draw(p, phase))
          assert.doesNotMatch(JSON.stringify(s), /NaN|null/, at);
      for (const c of b.checks(p))
        assert.ok(c.pass, `${at}: ${c.claim} — ${c.detail}`);
    }
  });
}

verifyBench(turbineGenerator);
verifyFrom(turbineGenerator, "an open breaker", { breaker: 1 });
verifyFrom(turbineGenerator, "weak excitation at full steam", {
  excite: 50,
  flow: 1.6,
});

test("the synchronous generator follows the power-angle law and closes its balance", () => {
  // 3·V² = 6,600² V², so with E = V, X = 30 Ω and no resistance the
  // export is 6,600² / 30 · sin δ = 1,452 kW · sin δ. At 30° that is 726 kW.
  assert.ok(Math.abs(terminal(1, Math.PI / 6, 0, 30).export_W - 726e3) < 1e-6);
  // At E = V the machine also absorbs 3V²(1 − cos δ)/X of reactive power.
  assert.ok(
    Math.abs(
      terminal(1, Math.PI / 6, 0, 30).reactive_var +
        1452e3 * (1 - Math.cos(Math.PI / 6)),
    ) < 1e-6,
  );
  // Lossless pull-out is at 90° and equals 3·E·V / X = 1.5 × 1,452 kW.
  const limit = pullOut(1.5, 0, 30);
  assert.ok(Math.abs(limit.angle - Math.PI / 2) < 1e-12);
  assert.ok(Math.abs(limit.airgap_W - 2178e3) < 1e-6);
  assert.ok(Math.abs(powerAngle(1, 726e3, 0, 30)! - Math.PI / 6) < 1e-12);
  assert.equal(powerAngle(1, 1500e3, 0, 30), null);

  // Friction and windage is 0.08 N·m·s × (100π rad/s)² = 7,895.68 W, and
  // core loss is 9 kW at 100% excitation. 500 kW on the shaft leaves
  // 483,104.32 W for the air gap, less copper loss, at the terminals.
  assert.equal(friction_W(100 * Math.PI).toFixed(2), "7895.68");
  const point = generatorPoint(1, 500e3);
  assert.ok(point.inStep);
  assert.ok(Math.abs(point.airgap_W - 483104.3165) < 1e-3);
  assert.ok(
    Math.abs(point.export_W + point.copper_W + 9000 + 7895.6835 - 500e3) < 1e-3,
  );
  assert.ok(point.copper_W > 0 && point.export_W < 483104);
  // Half the excitation cannot hold 1 MW, so the breaker trips.
  const tripped = generatorPoint(0.5, 1000e3);
  assert.equal(tripped.inStep, false);
  assert.equal(tripped.export_W, 0);
  assert.ok(Math.abs(tripped.surplus_W - (1000e3 - 7895.6835 - 2250)) < 1e-3);
});

test("the turbine and induction comparisons reuse the documented solver values", () => {
  // docs/STEAM.md: 822.63 kW net of the feed pump at 3,240 rpm and 1 kg/s,
  // and 27.052% of boiler heat.
  const rated = turbineShaft(1, 12, 3240);
  const pump_W = 3876.2; // feed pump at the defaults, from the same solver
  assert.ok(Math.abs(rated.shaft_W - pump_W - 822.63e3) < 20);
  assert.equal(
    ((100 * (rated.shaft_W - pump_W)) / rated.boiler_W).toFixed(2),
    "27.05",
  );
  // Shaft power is linear in steam flow and zero at standstill.
  assert.ok(
    Math.abs(
      turbineShaft(0.5, 12, 3000).shaft_W * 2 -
        turbineShaft(1, 12, 3000).shaft_W,
    ) < 1e-6,
  );
  assert.equal(turbineShaft(1, 12, 0).shaft_W, 0);
  // docs: the induction preset makes 33.44 N·m at 1,440 rpm. Mirrored
  // above its 1,500 rpm synchronous speed it returns power to the supply.
  assert.equal(inductionAt(1440).torque_Nm.toFixed(2), "33.44");
  assert.ok(inductionAt(1440).input_W > 0 && inductionAt(1560).input_W < 0);
  assert.ok(Math.abs(inductionAt(1560).slip + 0.04) < 1e-12);
});

test("synchronising readings follow from speed and phase mismatch", () => {
  // Matched voltages 60° apart leave one phase voltage across the pole:
  // 2·V·sin 30° = V = 6,600/√3 = 3,810.51 V. In phase there is none.
  assert.ok(Math.abs(breakerGap_V(1, Math.PI / 3) - phase_V) < 1e-9);
  assert.equal(phase_V.toFixed(2), "3810.51");
  assert.equal(breakerGap_V(1, 0), 0);
  // In antiphase with 20% over-excitation the gap is 2.2 V.
  assert.ok(Math.abs(breakerGap_V(1.2, Math.PI) - 2.2 * phase_V) < 1e-9);
  // 6 rpm above 3,000 rpm on a two-pole machine is 0.1 Hz, or 36°/s.
  const open = { ...benchDefaults(turbineGenerator), breaker: 1 };
  assert.ok(
    Math.abs(reading(turbineGenerator, open, "Slip frequency") - 0.1) < 1e-12,
  );
  assert.ok(
    Math.abs(reading(turbineGenerator, open, "Phase drift") - 36) < 1e-9,
  );
  assert.equal(reading(turbineGenerator, open, "Terminal export"), 0);
  // ½·J·(ω² − ωs²) with J = 26 kg·m², at 3,006 against 3,000 rpm:
  // 13 × (π/30)² × (3,006² − 3,000²) = 5,137.3 J.
  assert.ok(
    Math.abs(
      reading(turbineGenerator, open, "Kinetic energy to remove") - 5.1373,
    ) < 1e-3,
  );
  assert.match(turbineGenerator.solve(open).warning ?? "", /closing window/);
  assert.equal(
    turbineGenerator.solve({ ...open, offset: 0, angle: 0 }).warning,
    undefined,
  );
});

verifyBench(hybridAssistRegen);
verifyFrom(hybridAssistRegen, "a heavy car driven hard", {
  mass: 2200,
  accel: 2.5,
  cruise: 90,
});
verifyFrom(hybridAssistRegen, "friction brakes only", { regen: 0, hold: 0 });

test("the PM motor, battery and road load match hand calculations", () => {
  // Torque is 1.5 × pole pairs × flux linkage × q-axis current:
  // 1.5 × 4 × 0.072 Wb × 280 A = 120.96 N·m, and the mirror when reversed.
  assert.ok(Math.abs(pmAt(100, 0).torque_Nm - 120.96) < 1e-9);
  assert.ok(Math.abs(pmAt(-100, 0).torque_Nm + 120.96) < 1e-9);
  // At 3,000 rpm and −140 A: electromagnetic torque −60.48 N·m, drag
  // 0.012 × 100π = 3.77 N·m, so −64.25 N·m at the shaft. Winding loss is
  // 1.5 × 140² × 0.04 Ω × (1 + 0.00393 × 5 K) = 1,199.11 W, and the
  // electrical power is −60.48 × 100π + 1,199.11 = −17,801.2 W.
  const braking = pmAt(-50, 3000);
  assert.equal(braking.torque_Nm.toFixed(2), "-64.25");
  assert.equal(braking.copper_W.toFixed(2), "1199.11");
  assert.equal(braking.input_W.toFixed(1), "-17801.2");
  assert.ok(braking.phase_V < braking.limit_V);
  const limited = pmAt(-100, 6000);
  assert.equal(limited.command_pct.toFixed(2), "-72.65");
  assert.ok(Math.abs(limited.phase_V - limited.limit_V) < 1e-8);
  assert.deepEqual(pmDeliver(-500, 6000), limited);
  // A request beyond the current limit is clamped, and at a crawl the
  // motor coasts instead of spending battery power on braking.
  assert.ok(Math.abs(pmDeliver(-500, 3000).command_pct + 100) < 1e-12);
  assert.equal(pmDeliver(-100, 20).command_pct, 0);
  assert.ok(pmDeliver(-100, 20).input_W === 0);

  // (400 − 0.1·I)·I = 10 kW gives I = (400 − √156,000)/0.2 = 25.158 A.
  const amps = batteryCurrent(10e3, 0.1);
  assert.equal(amps.toFixed(3), "25.158");
  assert.ok(Math.abs((400 - 0.1 * amps) * amps - 10e3) < 1e-9);
  assert.equal(batteryCurrent(10e3, 0), 25);
  assert.ok(batteryCurrent(-10e3, 0.1) < 0 && batteryCurrent(-10e3, 0.1) > -25);
  // 0.01 × 1,400 kg × 9.80665 + ½ × 1.2 × 0.65 × 20² = 137.29 + 156 N.
  assert.equal(roadLoad_N(1400, 20).toFixed(2), "293.29");
  assert.equal(roadLoad_N(1400, 0), 0);
});

test("the drive cycle closes its energy balance and regeneration returns part of the kinetic energy", () => {
  // ½ × 1,400 kg × (60/3.6 m/s)² = 194,444 J = 54.01 Wh.
  const p = benchDefaults(hybridAssistRegen);
  assert.equal(
    reading(hybridAssistRegen, p, "Kinetic energy when braking starts").toFixed(
      2,
    ),
    "54.01",
  );
  // 12 m/s reached at 1 m/s², held 10 s and shed at 1.5 m/s² covers
  // 72 + 120 + 48 = 240 m in 12 + 10 + 8 = 30 s.
  const cycle = {
    mass_kg: 1400,
    cruise_m_s: 12,
    accel_m_s2: 1,
    decel_m_s2: 1.5,
    hold_s: 10,
    share: 1,
    resistance_ohm: 0.15,
    capacity_Wh: 1500,
  };
  const regen = driveCycle(cycle),
    friction = driveCycle({ ...cycle, share: 0 });
  assert.ok(Math.abs(regen.distance_m - 240) < 1e-9);
  assert.ok(Math.abs(regen.duration_s - 30) < 1e-9);
  assert.equal(regen.endSpeed, 0);
  assert.ok(Math.abs(regen.kinetic_J - 100800) < 1e-6); // ½ × 1,400 × 12²
  for (const run of [regen, friction]) {
    const losses = run.copper_J + run.drag_J + run.inverter_J + run.battery_J;
    assert.ok(Math.abs(run.net_J - run.wheel_J - losses) < 1e-6);
    assert.ok(
      Math.abs(run.wheel_J - run.road_J - run.friction_J) < 1e-6,
      "wheel work",
    );
    // Charge counted in coulombs agrees with energy at 400 V.
    assert.ok(Math.abs(run.charge_C * 400 - run.net_J) < 1e-6);
  }
  assert.equal(friction.returned_J, 0);
  assert.ok(regen.brakingReturn_J > 0.3 * regen.kinetic_J);
  assert.ok(regen.brakingReturn_J < regen.kinetic_J);
  assert.ok(regen.net_J < friction.net_J);
  // With friction brakes the kinetic energy not taken by the road or by
  // motor drag while slowing is all brake heat, so it stays below ½mv².
  assert.ok(friction.friction_J < 100800 && friction.friction_J > 80000);
  // A coarser time step leaves the balance closed and the totals close.
  const coarse = driveCycle(cycle, 150);
  assert.ok(Math.abs(coarse.net_J / regen.net_J - 1) < 0.01);
});

verifyBench(combinedCycle);
verifyFrom(combinedCycle, "a cool exhaust and high steam pressure", {
  tit: 1100,
  pr: 24,
  psteam: 120,
});
verifyFrom(combinedCycle, "a poor gas turbine", { etac: 70, etat: 75 });

test("the air-standard gas turbine matches the textbook closed forms", () => {
  // With ideal components the efficiency is 1 − r^(−(γ−1)/γ). For r = 16
  // and γ = 1.4: 16^(2/7) = 2.2082, so η = 1 − 1/2.2082 = 0.5471, and the
  // compressor outlet is 288.15 K × 2.2082 = 636.3 K.
  const ideal = gasTurbine({
    ratio: 16,
    inlet_K: 1500,
    compressor: 1,
    turbine: 1,
  });
  assert.equal(ideal.efficiency.toFixed(4), "0.5471");
  assert.equal(ideal.T2.toFixed(1), "636.3");
  assert.equal(ideal.T4.toFixed(1), (1500 / 2.2082).toFixed(1));
  // Defaults: T2 = 288.15 × (1 + 1.2082/0.86) = 692.97 K and
  // T4 = 1,500 × (1 − 0.9 × (1 − 1/2.2082)) = 761.4 K. Per kilogram the
  // net work is 1.005 × (1,500 − 761.4 − 692.97 + 288.15) = 335.5 kJ and
  // the heat added 1.005 × (1,500 − 692.97) = 811.1 kJ, so η = 41.4%.
  const real = gasTurbine({
    ratio: 16,
    inlet_K: 1500,
    compressor: 0.86,
    turbine: 0.9,
  });
  assert.equal(real.T2.toFixed(1), "693.0");
  assert.equal(real.T4.toFixed(1), "761.4");
  assert.equal((real.net_W / air.flow_kg_s / 1000).toFixed(1), "335.5");
  assert.equal(real.efficiency.toFixed(3), "0.414");
  assert.ok(Math.abs(real.fuel_W - real.net_W - real.exhaust_W) < 1e-6);
  // A pressure ratio of one does no work and leaves the gas at T3.
  const idle = gasTurbine({
    ratio: 1,
    inlet_K: 1500,
    compressor: 0.86,
    turbine: 0.9,
  });
  assert.equal(idle.net_W, 0);
  assert.equal(idle.T4, 1500);
});

test("steam generation is set by the pinch, the stack limit or neither", () => {
  const setup = {
    pressure_Pa: 60e5,
    condenser_Pa: 8000,
    pinch_K: 10,
    stack_K: 363.15,
    turbine: 0.85,
  };
  const C = 50 * 1005; // W/K
  // Pinch limited: the gas above the pinch supplies evaporation and
  // superheat, m = C (T4 − Tsat − ΔT) / (h_steam − h_f), from IF97 directly.
  const high = saturation(60e5);
  const steamOut = singlePhase(2, 60e5, 761.4 - hrsg.approach_K);
  const expected = (C * (761.4 - high.T - 10)) / (steamOut.h - wet(high, 0).h);
  const b = bottoming(setup, 761.4, C);
  assert.equal(b.limit, "pinch");
  assert.ok(Math.abs(b.flow - expected) < 1e-9);
  assert.ok(Math.abs(b.pinch_K - 10) < 1e-9);
  assert.ok(Math.abs(b.hotEnd_K - 25) < 1e-9);
  assert.ok(Math.abs(b.gasAt(b.pumped.h) - b.stack_K) < 1e-9);
  assert.ok(b.stack_K > 363.15);
  // The first law on the water side: recovered heat is net work plus
  // condenser heat.
  assert.ok(Math.abs(b.recovered_W - b.net_W - b.condenser_W) < 1e-6);
  // A low steam pressure leaves the pinch slack and the stack limit holds.
  const low = bottoming(
    { ...setup, pressure_Pa: 10e5, stack_K: 453.15 },
    761.4,
    C,
  );
  assert.equal(low.limit, "stack");
  assert.ok(Math.abs(low.stack_K - 453.15) < 1e-9);
  assert.ok(low.pinch_K > 10);
  // An exhaust within the pinch of saturation raises no steam at all.
  const cold = bottoming(setup, high.T + 9, C);
  assert.equal(cold.flow, 0);
  assert.equal(cold.net_W, 0);
  assert.ok(Math.abs(cold.stack_K - (high.T + 9)) < 1e-12);
  // The steam temperature is capped at 565 °C under a very hot exhaust.
  assert.equal(bottoming(setup, 1000, C).steam.T, 838.15);
  // The gas never comes within the pinch of the water below the drum.
  for (let i = 0; i <= 50; i++) {
    const h = b.pumped.h + ((b.liquid.h - b.pumped.h) * i) / 50;
    assert.ok(b.gasAt(h) - waterAt(b, h) >= 10 - 1e-6);
  }
});

test("combined efficiency emerges from the balances", () => {
  const gas = { ratio: 16, inlet_K: 1500, compressor: 0.86, turbine: 0.9 };
  const steam = {
    pressure_Pa: 60e5,
    condenser_Pa: 8000,
    pinch_K: 10,
    stack_K: 363.15,
    turbine: 0.85,
  };
  const p = plant(gas, steam);
  const product =
    p.gas.efficiency + (1 - p.gas.efficiency) * p.recovery * p.steam.efficiency;
  assert.ok(Math.abs(p.efficiency - product) < 1e-12);
  // Above the gas turbine alone, below Carnot between 1,500 K and 288.15 K
  // (1 − 288.15/1,500 = 80.8%).
  assert.ok(p.efficiency > p.gas.efficiency + 0.1);
  assert.ok(p.efficiency < 1 - 288.15 / 1500);
  assert.ok(p.recovery > 0.5 && p.recovery < 1);
  // A wider pinch or a hotter stack limit can only lose work.
  assert.ok(plant(gas, { ...steam, pinch_K: 40 }).net_W < p.net_W);
  assert.ok(plant(gas, { ...steam, stack_K: 473.15 }).net_W < p.net_W);
  assert.equal(
    reading(combinedCycle, benchDefaults(combinedCycle), "Combined efficiency"),
    100 * p.efficiency,
  );
});

verifyBench(energyExergy);
verifyFrom(energyExergy, "the exergy view off design", {
  view: 1,
  speed: 600,
  superheat: 0,
});
verifyFrom(energyExergy, "a hot environment and a cool source", {
  view: 1,
  t0: 35,
  source: 600,
  backP: 6,
  boiler: 65,
  superheat: 290,
});

test("the steam plant's energy and exergy balances match the documented point", () => {
  const rated = {
    flow_kg_s: 1,
    boiler_bar: 30,
    superheat_K: 175,
    condenser_kPa: 12,
    expansion_pct: 83,
    rpm: 3240,
    environment_K: 293.15,
    source_K: 1473.15,
  };
  const f = plantFlows(rated);
  // docs/STEAM.md: 822.63 kW net of the feed pump and 27.052% of boiler
  // heat at 3,240 rpm and 1 kg/s.
  assert.equal((f.net_W / 1000).toFixed(2), "822.63");
  assert.equal((100 * f.firstLaw).toFixed(3), "27.052");
  // Carnot between 1,473.15 K and 293.15 K is 1 − 293.15/1,473.15 = 80.10%,
  // so the second-law efficiency is 27.052/80.101 = 33.77% and the heat's
  // exergy is 80.10% of the boiler heat.
  assert.equal((100 * f.carnot).toFixed(2), "80.10");
  assert.equal((100 * f.secondLaw).toFixed(2), "33.77");
  assert.ok(Math.abs(f.heat_X - 0.801005 * f.boiler_W) < 1e-6 * f.boiler_W);
  // The turbine keeps 97% of the enthalpy drop, so bearings take 3/97 of
  // the shaft work.
  assert.ok(Math.abs(f.bearing_W - (3 / 97) * f.shaft_W) < 1e-6);
  assert.ok(Math.abs(f.residual_W) < 1e-6);
  assert.ok(Math.abs(f.residual_X) < 1e-6);
  // The condenser takes most of the energy but little of the exergy.
  assert.ok(f.condenser_W > 0.7 * f.boiler_W);
  assert.ok(f.destroyed.condenser < 0.1 * f.heat_X);
  assert.ok(f.destroyed.boiler > f.destroyed.turbine);

  // A hotter source changes only the boiler's destruction, by
  // T0·Q·(1/TH − 1/TH′).
  const hotter = plantFlows({ ...rated, source_K: 1873.15 });
  assert.ok(
    Math.abs(
      hotter.destroyed.boiler -
        f.destroyed.boiler -
        293.15 * f.boiler_W * (1 / 1473.15 - 1 / 1873.15),
    ) < 1e-6,
  );
  assert.equal(hotter.destroyed.turbine, f.destroyed.turbine);
  assert.equal(hotter.destroyed.condenser, f.destroyed.condenser);
  assert.equal(hotter.net_W, f.net_W);

  // A reversible expansion at the design speed destroys nothing in the
  // turbine, and a stalled rotor sends every watt to the condenser.
  const ideal = plantFlows({ ...rated, expansion_pct: 100 });
  assert.ok(Math.abs(ideal.destroyed.turbine) < 1e-6 * ideal.boiler_W);
  const stalled = plantFlows({ ...rated, rpm: 0 });
  assert.equal(stalled.shaft_W, 0);
  assert.ok(
    Math.abs(stalled.condenser_W - stalled.boiler_W - stalled.pump_W) < 1e-6,
  );

  // Both diagrams close: what enters equals what peels off plus the work.
  for (const exergy of [false, true]) {
    const d = branches(f, exergy);
    const entering = d.input.reduce((a, b) => a + b.watts, 0);
    const leaving = d.lost.reduce((a, b) => a + b.watts, d.output.watts);
    assert.ok(Math.abs(entering - leaving) < 1e-6, String(exergy));
  }
  assert.ok(
    Math.abs(
      reading(energyExergy, benchDefaults(energyExergy), "Gross shaft work") -
        f.shaft_W / 1000,
    ) < 1e-12,
  );
});

verifyBench(satelliteEclipse);
verifyFrom(satelliteEclipse, "a small array and a heavy load", {
  area: 1,
  load: 1500,
  cap: 100,
});
verifyFrom(satelliteEclipse, "a thin hot panel in a high orbit", {
  alt: 2000,
  mass: 1,
  absorb: 95,
  eff: 15,
});

test("the orbit and its cylindrical shadow match closed forms", () => {
  // 500 km: r = 6,871 km, T = 2π√(r³/μ) = 2π√(3.2438e20/3.986e14) =
  // 5,668 s = 94.47 min. The shadow spans asin(6,371/6,871)/π = 37.78% of
  // it, which is 35.69 min.
  const leo = orbit(500e3);
  assert.equal((leo.period_s / 60).toFixed(2), "94.47");
  assert.equal((100 * leo.fraction).toFixed(2), "37.78");
  assert.equal((leo.eclipse_s / 60).toFixed(2), "35.69");
  assert.ok(Math.abs(eclipseBySearch(500e3) - leo.fraction) < 1e-12);
  // Skimming the surface half the orbit is dark. Kepler's third law: an
  // orbit of four times the radius takes 4^1.5 = 8 times as long.
  assert.ok(Math.abs(orbit(0).fraction - 0.5) < 1e-12);
  assert.ok(
    Math.abs(orbit(4 * leo.radius - 6.371e6).period_s / leo.period_s - 8) <
      1e-9,
  );
  assert.equal(shadowed(500e3, 0), false);
  assert.equal(shadowed(500e3, Math.PI), true);
  assert.equal(shadowed(500e3, Math.PI / 2), false);
  // Integrating Newtonian gravity for one period closes the circle, and
  // for half a period lands on the far side, a diameter away.
  assert.ok(propagate(500e3, leo.period_s) < 1);
  assert.ok(Math.abs(propagate(500e3, leo.period_s / 2) - 2 * leo.radius) < 1);
});

test("the panel follows the radiative balance in sunlight and shadow", () => {
  // Absorbed and not converted: 1,361 × (0.90 − 0.28) = 843.82 W/m².
  // Two faces at ε = 0.85 balance it at
  // T = (843.82 / (2 × 0.85 × 5.670374e-8))^¼ = 305.9 K.
  const heat = sun * (0.9 - 0.28);
  assert.equal(heat.toFixed(2), "843.82");
  assert.equal(equilibrium_K(heat, 0.85).toFixed(1), "305.9");
  // Halving the emitting power needs 2^¼ times the temperature.
  assert.ok(
    Math.abs(
      equilibrium_K(heat, 0.425) / equilibrium_K(heat, 0.85) - 2 ** 0.25,
    ) < 1e-6,
  );
  const leo = orbit(500e3);
  const panel = panelOrbit({
    heat_W_m2: heat,
    emissivity: 0.85,
    capacity_J_m2K: 3000,
    period_s: leo.period_s,
    fraction: leo.fraction,
  });
  assert.ok(Math.abs(panel.closing_K - panel.exit_K) < 1e-6);
  assert.ok(panel.entry_K <= panel.equilibrium_K);
  // In shadow, c·dT/dt = −2εσT⁴ integrates to 1/T³ = 1/T0³ + 6εσt/c.
  assert.ok(
    Math.abs(
      panel.exit_K - cooled_K(panel.entry_K, leo.eclipse_s, 0.85, 3000),
    ) < 1e-3,
  );
  assert.equal(cooled_K(300, 0, 0.85, 3000).toFixed(6), "300.000000");
  // A panel ten times heavier swings less and never reaches equilibrium.
  const heavy = panelOrbit({
    heat_W_m2: heat,
    emissivity: 0.85,
    capacity_J_m2K: 30000,
    period_s: leo.period_s,
    fraction: leo.fraction,
  });
  assert.ok(heavy.exit_K > panel.exit_K + 50);
  assert.ok(heavy.entry_K < panel.entry_K);
});

test("the battery carries the load through the eclipse and returns to full", () => {
  const leo = orbit(500e3);
  // docs/SPACE.md: the default array gives 1,143.24 W to the thruster at
  // 75% allocation, so all of it is 1,361 × 4 × 0.28 = 1,524.32 W.
  const p = benchDefaults(satelliteEclipse);
  assert.equal(
    reading(satelliteEclipse, p, "Array power in sunlight").toFixed(2),
    "1524.32",
  );
  const setup = {
    array_W: 1524.32,
    load_W: 600,
    capacity_J: 500 * 3600,
    oneWay: Math.sqrt(0.9),
    period_s: leo.period_s,
    fraction: leo.fraction,
  };
  const b = batteryOrbit(setup);
  // 600 W for 35.69 min is 356.9 Wh at the load and 356.9/√0.9 = 376.2 Wh
  // from the cells, leaving 123.8 Wh of 500 Wh, or 24.8%.
  assert.equal((b.drain_J / 3600).toFixed(1), "376.2");
  assert.equal(((100 * b.lowest_J) / setup.capacity_J).toFixed(1), "24.8");
  assert.ok(Math.abs(b.end_J - b.start_J) < 1e-6);
  assert.equal(b.start_J, setup.capacity_J);
  assert.equal(b.shed_J, 0);
  // Refilling takes 376.2 Wh / (√0.9 × 924.32 W) = 25.74 min of sunlight.
  assert.equal((b.charging_s / 60).toFixed(2), "25.74");
  assert.ok(
    Math.abs(b.generated_J - b.load_J - b.chargeLoss_J - b.dischargeLoss_J) <
      1e-6,
  );
  // A lossless battery wastes nothing: the array supplies exactly the load.
  const ideal = batteryOrbit({ ...setup, oneWay: 1 });
  assert.ok(Math.abs(ideal.generated_J - 600 * leo.period_s) < 1e-6);
  assert.equal(ideal.chargeLoss_J + ideal.dischargeLoss_J, 0);
  // Too small a battery runs flat. The orbit is still periodic and the
  // unserved energy is counted as shed load.
  const small = batteryOrbit({ ...setup, capacity_J: 100 * 3600 });
  assert.ok(small.shed_J > 0);
  assert.equal(small.lowest_J, 0);
  assert.ok(Math.abs(small.end_J - small.start_J) < 1e-6);
  assert.ok(Math.abs(small.load_J + small.shed_J - 600 * leo.period_s) < 1e-6);
  // Started half full, one orbit ends higher: only the periodic state repeats.
  assert.ok(batteryOrbit(setup, 250 * 3600).end_J > 250 * 3600);
});

verifyBench(mysteryFault);
for (const [name, at] of [
  ["a slow, light test point", { speed: 1200, throttle: 20 }],
  ["case B with a diagnosis", { case: 1, diag: 3, ev1: 5, ev2: 6 }],
  [
    "case D at part throttle",
    { case: 3, diag: 1, ev1: 3, ev2: 4, throttle: 40 },
  ],
] as const)
  verifyFrom(mysteryFault, name, at);

test("the fault symptoms match the documented engine and closed forms", () => {
  // docs/PHYSICS.md: the default inline-four at 3,600 rpm admits 45.63 g/s
  // of air and exhausts 48.66 g/s at 776.55 °C. The 3.03 g/s difference
  // is fuel, 10.9 kg/h.
  const stock = measure(0, 3600, 65);
  assert.equal(stock.ports_C[0].toFixed(2), "776.55");
  assert.equal(stock.values[1].toFixed(1), "10.9");
  assert.equal(stock.values[3], 0);
  assert.ok(stock.values[4] < 1e-9);
  // One cylinder of four without fuel burns three quarters as much and
  // its port falls to the 37 °C intake temperature of the same document.
  const cut = measure(1, 3600, 65);
  assert.ok(Math.abs(cut.values[1] - 0.75 * stock.values[1]) < 1e-12);
  assert.equal(cut.ports_C[2].toFixed(0), "37");
  assert.equal(cut.ports_C[0], stock.ports_C[0]);
  assert.ok(cut.values[4] > 50);
  // Restriction: 18 kPa more loss at rated flow × (4,800/7,200)² at full
  // throttle is 8.00 kPa. At 2,400 rpm and half throttle it is
  // 18 × (1/3)² × 0.5² × (0.2 + 0.4) = 0.30 kPa.
  const drop = (rpm: number, throttle: number) =>
    measure(0, rpm, throttle).values[2] - measure(2, rpm, throttle).values[2];
  assert.equal(drop(4800, 100).toFixed(4), "8.0000");
  assert.equal(drop(2400, 50).toFixed(4), "0.3000");
  // Oil cooling changes nothing the gas sees.
  const warm = measure(3, 3600, 65);
  assert.deepEqual(warm.values.slice(0, 5), stock.values.slice(0, 5));
  assert.ok(warm.values[5] > stock.values[5] + 50);
  assert.ok(warm.values[6] < stock.values[6]);
});

test("evidence is judged by computed signatures, not by the case label", () => {
  const fast = predict(4800, 100);
  // Lower, unchanged or higher than healthy, in the order of `quantities`:
  // torque, fuel, intake pressure, port spread, half order, crown, oil heat.
  assert.deepEqual(fast.marks, [
    [0, 0, 0, 0, 0, 0, 0],
    [-1, -1, 0, 1, 1, 0, 0],
    [-1, -1, -1, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 1, -1],
  ]);
  const found = separability(fast);
  assert.deepEqual(found[1].pair, [0, 3]);
  assert.deepEqual(found[2].pair, [0, 2]);
  assert.deepEqual(found[3].pair, [5, 6]);
  assert.equal(found[0].deviating.length, 0);

  // Torque and fuel both fall with a restriction, but they fall with a
  // dead cylinder too, so they cannot tell the two apart.
  const weak = judge(fast, 2, 2, 0, 1);
  assert.equal(weak.matches, true);
  assert.equal(weak.deviating, 2);
  assert.equal(weak.ruledOut, 2);
  assert.equal(weak.sufficient, false);
  const strong = judge(fast, 2, 2, 2, 0);
  assert.equal(strong.ruledOut, 3);
  assert.equal(strong.sufficient, true);
  // The same measurement twice is one piece of evidence.
  assert.equal(judge(fast, 2, 2, 2, 2).sufficient, false);
  // A wrong diagnosis never holds, whatever the evidence.
  for (let a = 0; a < quantities.length; a++)
    for (let b = 0; b < quantities.length; b++) {
      assert.equal(judge(fast, 2, 1, a, b).matches, false);
      assert.equal(judge(fast, 2, 1, a, b).sufficient, false);
    }
  // A healthy engine is shown by two quiet measurements that every fault
  // would have moved between them.
  assert.equal(judge(fast, 0, 0, 0, 5).sufficient, true);
  assert.equal(judge(fast, 0, 0, 0, 1).sufficient, false);
  // Every fault can be pinned by some pair, and by no single quantity twice.
  for (const kind of [1, 2, 3]) {
    const [a, b] = found[kind].pair!;
    assert.equal(judge(fast, kind, kind, a, b).sufficient, true);
  }

  // At 1,200 rpm and 20% throttle the restriction costs 0.02 kPa and no
  // instrument here resolves it, so no evidence can support it.
  const slow = predict(1200, 20);
  assert.deepEqual(slow.marks[2], [0, 0, 0, 0, 0, 0, 0]);
  assert.equal(judge(slow, 2, 2, 2, 0).sufficient, false);
  assert.equal(separability(slow)[2].pair, undefined);

  // Nothing the learner sees before choosing names the fault.
  const p = benchDefaults(mysteryFault);
  const shown = JSON.stringify([
    mysteryFault.solve(p),
    [0, 1, 2, 3].map((k) => mysteryFault.draw({ ...p, case: k }, 0.3)),
    mysteryFault.controls[0],
    mysteryFault
      .plots(p)
      .map((plot) => [plot.title, plot.lines.map((l) => l.label)]),
  ]).toLowerCase();
  for (const name of explanations.slice(1))
    assert.ok(!shown.includes(name.toLowerCase()), name);
  // The checks describe every fault, so they read the same for every case
  // and cannot tell the learner which one is under test.
  const claims = (k: number) =>
    JSON.stringify(mysteryFault.checks({ ...p, case: k }).slice(0, 5));
  for (const k of [1, 2, 3]) assert.equal(claims(k), claims(0));
  assert.equal(
    reading(mysteryFault, p, "Diagnosis matches the hidden case"),
    0,
  );
  assert.equal(
    reading(
      mysteryFault,
      { ...p, diag: 2, ev1: 2, ev2: 0 },
      "Other explanations the evidence rules out",
    ),
    3,
  );
});
