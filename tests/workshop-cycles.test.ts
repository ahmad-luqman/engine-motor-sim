import test from "node:test";
import { strict as assert } from "node:assert";
import { verifyBench } from "./workshopHarness";
import { cycles } from "../src/sim/workshop/slices/cycles";
import { benchDefaults, type Bench } from "../src/sim/workshop/types";
import {
  microturbine,
  microturbineAmbient_K,
  microturbineStack_K,
  simpleBrayton,
} from "../src/sim/workshop/benches/recuperated-microturbine";
import {
  ambient_K as acousticAmbient_K,
  cosDegrees,
  cycleAverage,
  heliumR,
  loopWork,
  thermoacoustic,
} from "../src/sim/workshop/benches/thermoacoustic-engine";
import {
  heatPump,
  saturationPressure,
} from "../src/sim/workshop/benches/heat-pump";
import { boiling, singlePhase } from "../src/sim/water";
import {
  coolingAt,
  cryocooler,
  heliumCp,
  noLoadTemperature,
  turbineRatio,
} from "../src/sim/workshop/benches/cryocooler";

const close = (a: number, b: number, relative = 1e-9) =>
  assert.ok(
    Math.abs(a - b) <= relative * Math.max(1, Math.abs(a), Math.abs(b)),
    a + " vs " + b,
  );

for (const b of cycles) verifyBench(b);

// The page lets every control move at once, so each bench must also hold
// with all of its controls at their limits together.
function everyCorner(b: Bench) {
  test(`${b.id} stays finite and keeps its checks in every corner`, () => {
    const items = b.controls.flatMap((s) => s.items);
    for (let bits = 0; bits < 2 ** items.length; bits++) {
      const p = benchDefaults(b);
      items.forEach((c, i) => (p[c.key] = bits & (1 << i) ? c.max : c.min));
      const at = `${b.id} at ${JSON.stringify(p)}`;
      for (const r of b.solve(p).readings)
        assert.ok(Number.isFinite(r.value), `${at}: ${r.label}`);
      for (const c of b.checks(p))
        assert.ok(c.pass, `${at}: ${c.claim} — ${c.detail}`);
      for (const plot of b.plots(p))
        for (const l of plot.lines)
          for (const v of l.points)
            assert.ok(Number.isFinite(v.y), `${at}: ${l.label} at ${v.x}`);
      assert.ok(b.draw(p, 0.37).length > 3, at);
    }
  });
}
for (const b of cycles) everyCorner(b);

const air_cp = 3.5 * 287.05; // J/(kg K), γ = 1.4

test("the microturbine reproduces the ideal Brayton closed forms", () => {
  // Choose r = 2^1.75 so the isentropic temperature ratio r^(2/7) is √2,
  // and fire to four times the inlet temperature.
  const ideal = {
    ratio: 2 ** 1.75,
    inlet_K: 4 * microturbineAmbient_K,
    flow: 1,
    compressor: 1,
    turbine: 1,
    generator: 1,
    effectiveness: 1,
    loss: 0,
    bypass: true,
  };
  // Simple ideal cycle: 1 − 1/x = 1 − 1/√2.
  const simple = microturbine(ideal);
  close(simple.shaft_W / simple.fuel_W, 1 - Math.SQRT1_2);
  close(simpleBrayton(Math.SQRT2, 4, 1, 1), 1 - Math.SQRT1_2);
  // Perfect recuperation: 1 − x·T1/T3 = 1 − √2/4.
  const recuperated = microturbine({ ...ideal, bypass: false });
  close(recuperated.shaft_W / recuperated.fuel_W, 1 - Math.SQRT2 / 4);
  // The same shaft work from less than half the fuel.
  close(recuperated.shaft_W, simple.shaft_W);
  assert.ok(recuperated.fuel_W < 0.5 * simple.fuel_W);
});

test("the microturbine matches a hand-worked recuperated cycle", () => {
  // x = √2, T1 = 288.15 K, T3 = 1,200 K, 80 % compressor, 90 % turbine.
  // T2 = 288.15·(1 + 0.414214/0.8)          = 437.3445 K
  // T4 = 1200·(1 − 0.9·(1 − 0.707107))      = 883.6753 K
  // 80 % effectiveness moves 0.8·(T4 − T2)  = 357.0646 K
  // Combustor inlet 794.4092 K, exhaust to heat recovery 526.6107 K.
  const setup = {
    ratio: 2 ** 1.75,
    inlet_K: 1200,
    flow: 1,
    compressor: 0.8,
    turbine: 0.9,
    generator: 0.95,
    effectiveness: 0.8,
    loss: 0,
    bypass: false,
  };
  const r = microturbine(setup);
  assert.equal(r.discharge_K.toFixed(4), "437.3445");
  assert.equal(r.exhaust_K.toFixed(4), "883.6753");
  assert.equal(r.burner_K.toFixed(4), "794.4092");
  assert.equal(r.leaving_K.toFixed(4), "526.6107");
  // With cp = 1004.675 J/(kg K) and 1 kg/s:
  // fuel  = cp·(1200 − 794.4092)                    = 407,487 W
  // shaft = cp·((1200 − 883.6753) − (437.3445 − 288.15)) = 167,911 W
  // heat  = cp·(526.6107 − 360.9278)                = 166,457 W
  // stack = cp·(360.9278 − 288.15)                  =  73,118 W
  assert.equal(r.fuel_W.toFixed(0), "407487");
  assert.equal(r.shaft_W.toFixed(0), "167911");
  assert.equal(r.useful_W.toFixed(0), "166457");
  assert.equal(r.stack_W.toFixed(0), "73118");
  close(r.electric_W, 0.95 * r.shaft_W);
  close(r.fuel_W, r.electric_W + r.generatorLoss_W + r.useful_W + r.stack_W);
  close(microturbineStack_K, 360.92777777777775);

  // Bypassed: fuel = cp·(1200 − 437.3445) = 766,221 W and the whole
  // turbine exhaust above the stack is useful, cp·(883.6753 − 360.9278).
  const b = microturbine({ ...setup, bypass: true });
  assert.equal(b.fuel_W.toFixed(0), "766221");
  assert.equal(b.useful_W.toFixed(0), "525191");
  close(b.shaft_W, r.shaft_W);
  // The recuperator's duty is exactly the fuel saved and the heat given up.
  close(b.fuel_W - r.fuel_W, air_cp * 357.0646209473697, 1e-9);
  close(b.useful_W - r.useful_W, b.fuel_W - r.fuel_W);
});

test("the microturbine handles pressure loss, a cool exhaust and a stalled shaft", () => {
  const base = {
    ratio: 3.5,
    inlet_K: 1173.15,
    flow: 0.3,
    compressor: 0.79,
    turbine: 0.85,
    generator: 0.9,
    effectiveness: 0.85,
    loss: 0.03,
    bypass: false,
  };
  // Pressure loss costs power. Bypassing recovers the exhaust-side share.
  const lossless = microturbine({ ...base, loss: 0 });
  const through = microturbine(base);
  const around = microturbine({ ...base, bypass: true });
  assert.ok(through.electric_W < around.electric_W);
  assert.ok(around.electric_W < lossless.electric_W);
  close(through.expansion, 3.5 * 0.97 ** 2);
  close(around.expansion, 3.5 * 0.97);
  // The recuperator raises efficiency and lowers the heat left over.
  assert.ok(through.electrical > 1.5 * around.electrical);
  assert.ok(through.useful_W < around.useful_W);

  // Ideal machines at x = 2 fired to 3·T1: T2 = 2·T1 = 576.3 K and
  // T4 = 3·T1/2 = 432.2 K. The exhaust is the cooler stream, so the
  // recuperator moves nothing and the simple ideal efficiency 1 − 1/2 holds.
  const cool = microturbine({
    ...base,
    ratio: 2 ** 3.5,
    inlet_K: 3 * microturbineAmbient_K,
    compressor: 1,
    turbine: 1,
    loss: 0,
  });
  close(cool.discharge_K, 2 * microturbineAmbient_K);
  close(cool.exhaust_K, 1.5 * microturbineAmbient_K);
  assert.equal(cool.preheat_W, 0);
  close(cool.shaft_W / cool.fuel_W, 0.5);

  // Poor machines at a high ratio cannot sustain themselves. The generator
  // motors, and the energy balance still closes.
  const stalled = microturbine({
    ...base,
    ratio: 8,
    inlet_K: 973.15,
    compressor: 0.6,
    turbine: 0.65,
  });
  assert.ok(stalled.shaft_W < 0 && stalled.electric_W < stalled.shaft_W);
  close(
    stalled.fuel_W,
    stalled.electric_W +
      stalled.generatorLoss_W +
      stalled.useful_W +
      stalled.stack_W,
  );

  // Unit pressure ratio and zero flow stay finite.
  const flat = microturbine({ ...base, ratio: 1, loss: 0 });
  assert.equal(flat.shaft_W, 0);
  const still = microturbine({ ...base, flow: 0 });
  for (const v of Object.values(still)) assert.ok(Number.isFinite(v));
  assert.equal(still.electrical, 0);
});

test("the thermoacoustic engine carries ½|p||U|·cos φ and nothing at 90°", () => {
  // |p| = 5 % of 20 bar = 100 kPa and |U| = 2 L/s give ½|p||U| = 100 W.
  // A bore of √(4·0.002/π) m = 50.4627 mm has an area of 0.002 m², so the
  // velocity amplitude is 1 m/s and at 50 Hz the displacement amplitude is
  // 1/(2π·50) m = 3.1831 mm. The hot end is at twice the ambient temperature.
  const base = {
    mean_Pa: 20e5,
    drive: 0.05,
    flow: 0.002,
    phase_deg: 60,
    freq_Hz: 50,
    hot_K: 2 * acousticAmbient_K,
    bore_m: Math.sqrt((4 * 0.002) / Math.PI),
    alternator: 0.8,
  };
  const r = thermoacoustic(base);
  close(r.pressure_Pa, 1e5);
  close(r.apparent_W, 100);
  close(r.cold_W, 50); // cos 60° = ½
  close(r.velocity, 1);
  assert.equal((1000 * r.stroke_m).toFixed(4), "3.1831");
  close(r.work_J, 1); // 50 W ÷ 50 Hz
  // Th/Tc = 2 doubles the power: 100 W out, 50 W gained, half of the
  // 100 W of heat, which is the Carnot fraction 1 − 1/2.
  close(r.hot_W, 100);
  close(r.gain_W, 50);
  close(r.heatIn_W - r.heatOut_W, r.gain_W);
  close(r.gain_W / r.heatIn_W, 0.5);
  close(r.carnot, 0.5);
  // The alternator keeps 80 % of the gain and loses the rest.
  close(r.electric_W, 40);
  close(r.alternatorLoss_W, 10);
  // sin 60° of the 100 W sloshes without being delivered.
  close(r.reactive_W, 100 * Math.sin(Math.PI / 3));

  // In phase, in quadrature and opposed: 100 W, exactly 0 and −100 W.
  close(thermoacoustic({ ...base, phase_deg: 0 }).cold_W, 100);
  assert.equal(thermoacoustic({ ...base, phase_deg: 90 }).cold_W, 0);
  assert.equal(thermoacoustic({ ...base, phase_deg: -90 }).gain_W, 0);
  assert.equal(cosDegrees(270), 0);
  const reversed = thermoacoustic({ ...base, phase_deg: 180 });
  close(reversed.cold_W, -100);
  // As a heat pump it absorbs 100 W of sound to deliver 200 W at the hot
  // end: a coefficient of performance of 2 = Th/(Th − Tc). The driver
  // draws 100 W ÷ 0.8 = 125 W.
  close(reversed.gain_W, -100);
  close(reversed.heatIn_W, -200);
  close(reversed.electric_W, -125);
  close(reversed.alternatorLoss_W, 25);
});

test("numerical integrals of the sound wave agree with the phasor closed forms", () => {
  // Cycle average of p′U by sampling, against ½|p||U|·cos φ.
  assert.ok(Math.abs(cycleAverage(1e5, 0.002, 90)) < 1e-10);
  assert.ok(Math.abs(cycleAverage(1e5, 0.002, -90)) < 1e-10);
  close(cycleAverage(1e5, 0.002, 60), 50);
  close(cycleAverage(1e5, 0.002, 180), -100);
  // Loop area ∮p′dV = π·|p|·(|U|/ω)·cos φ. At 50 Hz and 60° that is
  // π·1e5·(0.002/(100π))·½ = 1 J. A 720-gon falls short by (2π/720)²/6.
  const area = loopWork(1e5, 0.002, 60, 50);
  assert.ok(Math.abs(area - 1) < 2e-5 && area < 1, String(area));
  assert.ok(Math.abs(loopWork(1e5, 0.002, 90, 50)) < 1e-12);
  close(loopWork(1e5, 0.002, 120, 50), -area);
  assert.equal(loopWork(1e5, 0.002, 60, 0), 0);

  // Helium at 30 bar and 300.15 K: ρ = p/(RT) = 3e6/(2077.264·300.15)
  // = 4.8116 kg/m³ and c = √(5/3·2077.264·300.15) = 1019.39 m/s.
  assert.equal(heliumR.toFixed(3), "2077.264");
  const gas = thermoacoustic({
    mean_Pa: 30e5,
    drive: 0.05,
    flow: 0,
    phase_deg: 0,
    freq_Hz: 0,
    hot_K: 600,
    bore_m: 0,
    alternator: 0.8,
  });
  assert.equal(gas.density.toFixed(4), "4.8116");
  assert.equal(gas.sound.toFixed(2), "1019.39");
  // No flow, no frequency and no bore still give finite results.
  for (const v of Object.values(gas)) assert.ok(Number.isFinite(v));
  assert.equal(gas.cold_W, 0);
});

test("the heat pump reproduces the DOE vapour recompression table", () => {
  // US DOE Steam Tip Sheet 11, "Energy Required for Steam Recompression":
  // compressor work in Btu per lb of steam produced, for adiabatic
  // compression at 75 % efficiency with 80 °F water sprayed in to remove
  // the superheat. Fetched from
  // https://www.energy.gov/sites/prod/files/2014/05/f16/steam11_waste_steam.pdf
  const published: [number, number[]][] = [
    [0, [17.8, 33.2, 46.8, 58.8, 69.6]],
    [15, [18.6, 34.7, 48.7, 61.2, 72.6]],
  ];
  const psi = 6894.757, // Pa
    btu_lb = 2326, // J/kg
    spray_K = (80 - 32) / 1.8 + 273.15;
  const produced = (gauge: number, ratio: number) => {
    // The sheet adds 14.7 psi to gauge pressure in its own example.
    const inlet = (gauge + 14.7) * psi;
    const r = heatPump({
      evaporating_K: boiling(inlet),
      condensing_K: boiling(ratio * inlet),
      stages: 1,
      compressor: 0.75,
      heating_W: 1,
    });
    close(r.low.P, inlet, 1e-9);
    close(r.high.P, ratio * inlet, 1e-9);
    // Spray y kg of water per kg compressed until the mixture is
    // saturated: h2 + y·hw = (1 + y)·hg.
    const water = singlePhase(1, r.high.P, spray_K).h;
    const y = (r.discharge.h - r.high.vapor.h) / (r.high.vapor.h - water);
    assert.ok(y > 0 && y < 0.1);
    return r.work / (1 + y) / btu_lb;
  };
  for (const [gauge, row] of published)
    row.forEach((value, i) => {
      const ours = produced(gauge, 1.2 + 0.2 * i);
      assert.ok(
        Math.abs(ours - value) < 0.15,
        `${gauge} psig at ${1.2 + 0.2 * i}: ${ours} vs ${value}`,
      );
    });
  // The sheet's example interpolates 63.5 Btu/lb at a ratio of 1.84.
  assert.ok(Math.abs(produced(15, 1.84) - 63.5) < 0.5);
});

test("the heat pump obeys the energy balance and the Carnot limit", () => {
  // Between 10 °C and 40 °C the Carnot values are 313.15/30 = 10.4383 for
  // heating and 283.15/30 = 9.4383 for cooling.
  const base = {
    evaporating_K: 283.15,
    condensing_K: 313.15,
    stages: 1,
    compressor: 0.75,
    heating_W: 100e3,
  };
  const r = heatPump(base);
  assert.equal(r.carnotHeating.toFixed(4), "10.4383");
  assert.equal(r.carnotCooling.toFixed(4), "9.4383");
  close(r.copHeating, r.copCooling + 1);
  assert.ok(r.copHeating < r.carnotHeating && r.copHeating > 5);
  close(r.power_W + r.cooling_W, 100e3);
  close(r.flow * r.heat, 100e3);
  close(r.suction, r.flow * r.low.vapor.v);
  // The valve is isenthalpic and leaves a little vapour.
  close(r.flash.h, r.high.liquid.h);
  assert.ok(r.quality > 0.03 && r.quality < 0.08, String(r.quality));

  // A perfect compressor adds no entropy, and its work is three quarters
  // of the 75 % machine's by the definition of isentropic efficiency.
  const ideal = heatPump({ ...base, compressor: 1 });
  assert.ok(Math.abs(ideal.entropy.compressor) < 1e-6);
  assert.ok(ideal.isentropicDrift < 1e-6);
  close(ideal.work, 0.75 * r.work);
  assert.ok(ideal.copHeating < ideal.carnotHeating);

  // At about 1 kPa water vapour is close to an ideal gas, so the
  // isentropic work should be near cp·T1·((P2/P1)^(R/cp) − 1) with
  // R = 461.526 J/(kg K) and cp taken at the compressor inlet.
  const small = heatPump({ ...base, condensing_K: 293.15, compressor: 1 });
  const cp = singlePhase(2, small.low.P, 283.15).cp;
  const estimate = cp * 283.15 * (small.ratio ** (461.526 / cp) - 1);
  assert.ok(Math.abs(small.work / estimate - 1) < 0.02, `${small.work}`);

  // Intercooling to the sink lowers the work and the discharge temperature.
  const two = heatPump({ ...base, stages: 2 }),
    three = heatPump({ ...base, stages: 3 });
  assert.ok(three.work < two.work && two.work < r.work);
  assert.ok(three.discharge.T < two.discharge.T);
  assert.ok(two.discharge.T < r.discharge.T);
  close(three.stageRatio ** 3, r.ratio);
  close(three.heat, three.cooling + three.work);
  assert.ok(three.intercooling > 0 && r.intercooling === 0);
});

test("the heat pump stays inside the water property range", () => {
  // IF97 Table 36 gives 372.755919 K at 0.1 MPa (asserted in water.test.ts).
  close(saturationPressure(372.755919), 1e5, 1e-7);
  for (const T of [278.15, 300, 363.15, 423.15])
    close(boiling(saturationPressure(T)), T, 1e-12);
  assert.throws(() => saturationPressure(273), /saturation range/);
  assert.throws(() => saturationPressure(630), /saturation range/);
  // The hottest corner of the controls: 5 °C lifted 60 K in one stage at
  // 50 % efficiency. The vapour isobar search ends at 1073.15 K.
  const hot = heatPump({
    evaporating_K: 278.15,
    condensing_K: 338.15,
    stages: 1,
    compressor: 0.5,
    heating_W: 500e3,
  });
  assert.ok(hot.discharge.T > 900 && hot.discharge.T < 1073.15);
  // Evaporation at 5 °C is 0.87 kPa, above the 611.213 Pa floor.
  assert.ok(hot.low.P > 611.213 && hot.low.P < 900);
  // No lift means no work. The ratios are reported as zero, not divided.
  const level = {
    evaporating_K: 300,
    condensing_K: 300,
    stages: 2,
    compressor: 0.75,
    heating_W: 1000,
  };
  const flat = heatPump(level);
  assert.equal(flat.work, 0);
  assert.equal(flat.copHeating, 0);
  assert.equal(flat.carnotHeating, 0);
  assert.equal(flat.quality, 0);
  assert.throws(
    () => heatPump({ ...level, condensing_K: 330, compressor: 0 }),
    /efficiency/,
  );
});

test("the cryocooler matches a hand-worked reverse-Brayton cycle", () => {
  // A pressure ratio of 2^2.5 makes the isentropic temperature ratio
  // r^(2/5) exactly 2. With ideal machines the turbine halves its inlet
  // temperature. Helium: cp = 2.5·2077.264 = 5193.16 J/(kg K), so 1 g/s
  // carries C = 5.19316 W/K.
  const base = {
    ratio: 2 ** 2.5,
    reject_K: 300,
    flow: 0.001,
    compressor: 1,
    turbine: 1,
    effectiveness: 0.9,
    loss: 0,
    load_W: 0,
  };
  assert.equal(heliumCp.toFixed(2), "5193.16");
  const C = 0.001 * heliumCp;
  close(turbineRatio(base), 0.5);
  // No-load temperature τ(1 − ε)T3/(1 − τε):
  // 90 %: 0.5·0.1·300/0.55   = 27.2727 K
  // 95 %: 0.5·0.05·300/0.525 = 14.2857 K
  // 80 %: 0.5·0.2·300/0.6    = 50 K
  //  0 %: 0.5·300            = 150 K, a bare expansion from ambient
  close(noLoadTemperature(base), 300 / 11);
  close(noLoadTemperature({ ...base, effectiveness: 0.95 }), 100 / 7);
  close(noLoadTemperature({ ...base, effectiveness: 0.8 }), 50);
  close(noLoadTemperature({ ...base, effectiveness: 0 }), 150);
  close(cryocooler(base).T6, 300 / 11);
  assert.ok(Math.abs(coolingAt(base, 300 / 11)) < 1e-9);

  // A load of 10 K × C warms the cold end by 10/0.55 = 18.18 K to
  // 45.4545 K. Then T4 = 300 − 0.9·254.5455 = 70.9091 K, T5 = 35.4545 K,
  // T1 = 45.4545 + 229.0909 = 274.5455 K and T2 = 2·T1 = 549.0909 K.
  const r = cryocooler({ ...base, load_W: 10 * C });
  close(r.T6, 500 / 11);
  close(r.T4, 780 / 11);
  close(r.T5, 390 / 11);
  close(r.T1, 3020 / 11);
  close(r.T2, 6040 / 11);
  close(r.cooling_W, 10 * C);
  // Compressor C·274.5455, turbine C·35.4545, rejected C·249.0909.
  close(r.compressor_W, (C * 3020) / 11);
  close(r.turbine_W, (C * 390) / 11);
  close(r.rejected_W, (C * 2740) / 11);
  close(r.compressor_W - r.turbine_W, r.rejected_W - r.cooling_W);
  // The recuperator passes C·229.09 K, 23 times the cooling power, and
  // the tenth it fails to pass costs C·25.4545 K of the turbine's
  // C·35.4545 K.
  close(r.exchanged_W, (C * 2520) / 11);
  close(r.shortfall_W, (C * 280) / 11);
  close(r.turbine_W - r.shortfall_W, r.cooling_W);
  // COP = 10/(274.5455 − 35.4545) = 0.041825 and Carnot =
  // 45.4545/254.5455 = 0.178571.
  assert.equal(r.cop.toFixed(6), "0.041825");
  assert.equal(r.carnot.toFixed(6), "0.178571");
});

test("the cryocooler shows why recuperator ineffectiveness is costly", () => {
  const base = {
    ratio: 2,
    reject_K: 300,
    flow: 0.001,
    compressor: 0.7,
    turbine: 0.75,
    effectiveness: 0.95,
    loss: 0.01,
    load_W: 5,
  };
  // Pressure loss in both passes comes out of the expansion ratio.
  close(turbineRatio(base), 1 - 0.75 * (1 - (2 * 0.99 ** 2) ** -0.4));
  // Each lost point of effectiveness raises the no-load temperature.
  const idle = [0.99, 0.97, 0.95, 0.9].map((effectiveness) =>
    noLoadTemperature({ ...base, effectiveness }),
  );
  assert.ok(idle[0] < 15 && idle[3] > 90, idle.join());
  for (let i = 1; i < idle.length; i++) assert.ok(idle[i] > idle[i - 1]);
  // Holding 80 K, going from 99 % to 95 % lets four more points of
  // C·(300 − 80) through to the cold end: 5.19316·220·0.04 = 45.70 W.
  // The turbine inlet warms by the same amount and the turbine turns the
  // fraction 1 − τ of that into extra work, so cooling falls by
  // τ·45.70 W. Here τ = 1 − 0.75·(1 − 1.9602^−0.4) = 0.82298, giving
  // 37.61 W, more than half of the cooling available at 99 %.
  const C = 0.001 * heliumCp;
  const good = coolingAt({ ...base, effectiveness: 0.99 }, 80),
    poor = coolingAt(base, 80);
  assert.equal((0.04 * 220 * C).toFixed(2), "45.70");
  assert.equal(turbineRatio(base).toFixed(5), "0.82298");
  assert.equal((good - poor).toFixed(2), "37.61");
  assert.ok(poor > 0 && good > 2 * poor, `${good} ${poor}`);

  // A perfect recuperator on ideal machines: COP = T6/(x·T3 − T6).
  const perfect = {
    ...base,
    compressor: 1,
    turbine: 1,
    effectiveness: 1,
    loss: 0,
  };
  const ideal = cryocooler({ ...perfect, load_W: coolingAt(perfect, 80) });
  close(ideal.T6, 80);
  close(ideal.cop, 80 / (2 ** 0.4 * 300 - 80));
  assert.ok(ideal.cop < ideal.carnot);
  close(ideal.carnot, 80 / 220);

  // More load than the cycle can lift leaves the cold end above ambient,
  // and no COP is reported.
  const swamped = cryocooler({ ...base, effectiveness: 0.8, load_W: 500 });
  assert.ok(swamped.T6 > 300 && !swamped.refrigerating);
  assert.equal(swamped.cop, 0);
  assert.equal(swamped.carnot, 0);
  // No flow and a perfect unloaded recuperator stay finite.
  for (const odd of [
    cryocooler({ ...base, flow: 0 }),
    cryocooler({ ...perfect, load_W: 0 }),
  ])
    for (const v of [...Object.values(odd.entropy), odd.T6, odd.cop])
      assert.ok(Number.isFinite(v));
});
