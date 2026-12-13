import test from "node:test";
import { strict as assert } from "node:assert";
import { defaults, getMachine, machines } from "../src/sim/catalog";
import { position, stirling } from "../src/sim/thermal";
import { pistons } from "../src/sim/workshop/slices/pistons";
import { benchDefaults } from "../src/sim/workshop/types";
import {
  airStandard,
  displacementScavenging,
  mixedCylinder,
  mixingScavenging,
  openHeight,
  portEvent_deg,
  portOpens_deg,
  trappedRatio,
  trappingEfficiency,
  twoStroke,
} from "../src/sim/workshop/benches/two-stroke";
import {
  column,
  columnExtreme,
  effectiveStroke,
  exhaustEvent_deg,
  firstOrderResidual,
  gasWork,
  inertia,
  opposedPiston,
  residual,
  timing,
  travelCurvature,
  travelCurvatureNumeric,
  type OpposedSetup,
} from "../src/sim/workshop/benches/opposed-piston";
import {
  heatInput,
  layouts,
  regeneratorTemperature,
  rhombic,
  rhombicStroke,
  schmidtClosed,
  schmidtCycle,
  sinusoidal,
  sinusoidalTerms,
  spaces,
  stirlingLinkages,
  type Charge,
} from "../src/sim/workshop/benches/stirling-linkages";
import {
  bounce_Pa,
  compression_Pa,
  cycle,
  equilibrium,
  freeOscillation_Hz,
  freePiston,
  springFrequency_Hz,
  steady,
  type FreePiston,
} from "../src/sim/workshop/benches/free-piston";
import { verifyBench } from "./workshopHarness";

for (const b of pistons) verifyBench(b);

const close = (a: number, b: number, tolerance: number, note = "") =>
  assert.ok(Math.abs(a - b) <= tolerance, `${note} ${a} against ${b}`);
const reading = (
  b: (typeof pistons)[number],
  label: string,
  p = benchDefaults(b),
) => {
  const found = b.solve(p).readings.find((r) => r.label === label);
  assert.ok(found, label);
  return found.value;
};

test("piston benches keep clear of preset ids and visit every option", () => {
  for (const b of pistons) {
    assert.ok(!machines.some((m) => m.id === b.id), b.id);
    // The shared harness only takes a choice to its two ends.
    for (const c of b.controls.flatMap((s) => s.items))
      for (const option of c.options?.keys() ?? []) {
        const p = { ...benchDefaults(b), [c.key]: option };
        for (const r of b.solve(p).readings)
          assert.ok(Number.isFinite(r.value), `${b.id} ${c.key}=${option}`);
        for (const made of b.checks(p))
          assert.ok(made.pass, `${b.id} ${c.key}=${option}: ${made.claim}`);
        assert.ok(b.draw(p, 0.3).length > 3, "b.draw(p, 0.3).length > 3");
        assert.ok(b.plots(p).length >= 1, "b.plots(p).length >= 1");
      }
  }
});

test("two-stroke port timing follows the slider-crank triangle", () => {
  // Stroke 70 mm, rod 140 mm, port 30% of stroke (21 mm). The crown uncovers
  // it 49 mm below TDC, where the wrist pin is y = 35 + 140 − 49 = 126 mm
  // from the crank centre. Cosine rule:
  // cos θ = (126² + 35² − 140²) / (2 · 126 · 35) = −2499 / 8820 = −0.283333,
  // so θ = 106.459° and closure is 360° − θ = 253.541°.
  close(portOpens_deg(70, 140, 21), 106.459, 5e-4);
  close(portEvent_deg(70, 140, 21, false), 106.459, 5e-4);
  close(portEvent_deg(70, 140, 21, true), 253.541, 5e-4);
  close(reading(twoStroke, "Exhaust opens"), 106.459, 5e-4);
  close(position(106.4592, 70, 140), 49, 1e-4);

  // A very long rod gives simple harmonic motion, x = (S/2)(1 − cos θ).
  // A port a quarter of the stroke tall opens at x = 0.75 S, cos θ = −0.5,
  // θ = 120°. A port half the stroke tall opens at exactly 90°.
  close(portOpens_deg(1, 1e6, 0.25), 120, 1e-4);
  close(portOpens_deg(1, 1e6, 0.5), 90, 1e-4);
  // A short rod moves the piston faster near TDC, so the port opens sooner.
  assert.ok(
    portOpens_deg(70, 105, 21) < portOpens_deg(70, 210, 21),
    "portOpens_deg(70, 105, 21) < portOpens_deg(70, 210, 21)",
  );

  // No port never opens, and a port the full stroke tall is never covered.
  assert.equal(portOpens_deg(70, 140, 0), 180);
  assert.equal(portOpens_deg(70, 140, 70), 0);
  // At BDC the whole port is uncovered. At TDC and at the opening angle
  // none of it is.
  close(openHeight(180, 70, 140, 21), 21, 1e-12);
  assert.equal(openHeight(0, 70, 140, 21), 0);
  close(openHeight(106.459, 70, 140, 21), 0, 1e-3);
});

test("two-stroke scavenging limits and trapped compression", () => {
  // Perfect mixing: 1 − e^(−Λ). At Λ = 1 that is 1 − 1/e = 0.632121. At
  // Λ = ln 2 exactly half the burnt gas remains. At Λ = 2, 1 − e^(−2) =
  // 0.864665, of which half the delivery is 0.432332 trapping efficiency.
  close(mixingScavenging(1), 0.632121, 5e-7);
  close(mixingScavenging(Math.LN2), 0.5, 1e-12);
  close(trappingEfficiency(mixingScavenging(2), 2), 0.432332, 5e-7);
  // Perfect displacement: min(Λ, 1). At Λ = 2 half the delivery is lost.
  assert.equal(displacementScavenging(0.6), 0.6);
  assert.equal(displacementScavenging(2), 1);
  assert.equal(trappingEfficiency(displacementScavenging(2), 2), 0.5);
  // Both models keep everything in the limit of no delivery.
  assert.equal(trappingEfficiency(mixingScavenging(0), 0), 1);
  close(trappingEfficiency(mixingScavenging(1e-6), 1e-6), 1, 1e-6);

  // The numerical route reaches the same figures without the exponential.
  for (const delivery of [0.25, 1, Math.LN2, 2.5, 4]) {
    const run = mixedCylinder(70, 140, 14, delivery);
    close(run.final, 1 - Math.exp(-delivery), 1e-7, "mixing at " + delivery);
    close(run.final + run.lost, delivery, 1e-7, "mass at " + delivery);
    close(run.delivered.at(-1)!, delivery, 1e-9);
    // Charge only arrives while the transfer port is open, about BDC.
    close(run.opens + run.closes, 360, 1e-12);
  }
  assert.equal(mixedCylinder(70, 140, 0, 1).final, 0);

  // Geometric 11 : 1 with a port 30% of the stroke tall. Clearance is one
  // tenth of the swept volume, and 70% of the stroke remains after closure:
  // (0.1 + 0.7) / 0.1 = 8.
  close(trappedRatio(11, 0.3), 8, 1e-12);
  close(reading(twoStroke, "Trapped compression ratio"), 8, 1e-12);
  assert.equal(trappedRatio(11, 0), 11);
  assert.equal(trappedRatio(11, 1), 1);
  // Air-standard Otto efficiency, 1 − r^(−0.4): 8^(−0.4) = 2^(−1.2) =
  // 0.435275, so 56.47%. At 11 : 1 it is 61.68%.
  close(airStandard(8), 0.564725, 5e-7);
  close(reading(twoStroke, "Air-standard efficiency, geometric"), 61.68, 5e-3);

  // Bore and stroke 70 mm: swept 269.39 cm³, clearance 26.94 cm³, trapped
  // volume 0.8 × 269.39 = 215.51 cm³. At 1.2 kg/m³ that holds 258.6 mg,
  // which is the delivery at Λ = 1.
  close(reading(twoStroke, "Air delivered per cycle"), 258.6, 0.05);
  assert.match(
    twoStroke.solve({ ...benchDefaults(twoStroke), transfer: 30 }).warning!,
    /No blowdown/,
  );
});

const opposed: OpposedSetup = {
  stroke: 0.1,
  rod: 0.22,
  ratio: 16,
  lead: 10,
  exhaustPort: 0.025,
  intakePort: 0.025,
  exhaustMass: 2,
  intakeMass: 2,
  rpm: 3000,
};

test("opposed pistons share one volume that a crank lead shifts and shrinks", () => {
  // No lead, 16 : 1, two 100 mm strokes: the clearance column is
  // 200 / 15 = 13.333 mm and the longest column is 213.333 mm.
  const level = { ...opposed, lead: 0 };
  close(column(level, 0), 0.2 / 15, 1e-15);
  close(column(level, 180), 0.2 + 0.2 / 15, 1e-15);
  assert.equal(effectiveStroke(level), 0.2);

  // With a lead φ the extremes sit at −φ/2 and 180° − φ/2, and the swing is
  // 2 S cos(φ/2) for any rod. At φ = 60° (far beyond the slider) that is
  // 2 · 100 · cos 30° = 173.205 mm, 30° before the intake dead centre.
  for (const rod of [0.16, 0.22, 1e3]) {
    const wide = { ...opposed, rod, lead: 60 };
    const least = columnExtreme(wide, false),
      most = columnExtreme(wide, true);
    close(least.angle, -30, 1e-4);
    close(most.angle, 150, 1e-4);
    close(most.column - least.column, 0.1732051, 5e-8);
    close(effectiveStroke(wide), 0.1732051, 5e-8);
  }
  // Long rods and a 10° lead: each piston is 5° from dead centre at minimum
  // volume, so the column grows by 2 · 50 (1 − cos 5°) = 0.38053 mm and the
  // effective ratio falls from 16 to
  // (13.3333 + 0.3805 + 199.2389) / (13.3333 + 0.3805) = 15.528.
  const long = { ...opposed, rod: 1e4 };
  close(column(long, -5) - 0.2 / 15, 0.38053e-3, 2e-8);
  close(column(long, 175) / column(long, -5), 15.528, 5e-4);
  // The bench shows the same shift and a ratio below the geometric one.
  const p = benchDefaults(opposedPiston);
  assert.equal(
    reading(opposedPiston, "Minimum volume before intake dead centre"),
    5,
  );
  close(
    reading(opposedPiston, "Effective stroke of both pistons"),
    199.2389,
    5e-5,
  );
  assert.ok(
    reading(opposedPiston, "Effective compression ratio") < p.ratio,
    'reading(opposedPiston, "Effective compression ratio") < p.ratio',
  );
  assert.ok(
    reading(opposedPiston, "Trapped compression ratio") <
      reading(opposedPiston, "Effective compression ratio"),
    'reading(opposedPiston, "Trapped compression ratio") < reading(opposedPiston, "Effective compression ratio")',
  );
});

test("an exhaust crank lead makes opposed-piston port timing asymmetric", () => {
  // Long rods, ports a quarter of the stroke tall: each opens 120° after
  // its own inner dead centre and closes at 240° (cos θ = −0.5). The
  // exhaust crank is 10° ahead, so on the intake-crank scale the exhaust
  // ports open at 110° and close at 230°: first to open and first to close.
  const long = { ...opposed, rod: 1e4 };
  const t = timing(long);
  close(t.exhaustOpens, 110, 1e-3);
  close(t.exhaustCloses, 230, 1e-3);
  close(t.intakeOpens, 120, 1e-3);
  close(t.intakeCloses, 240, 1e-3);
  close(exhaustEvent_deg(long, false), 110, 1e-3);
  close(exhaustEvent_deg(long, true), 230, 1e-3);
  assert.equal(t.opens, t.exhaustOpens);
  assert.equal(t.trapped, t.intakeCloses);
  // Trapping at 240°: the intake piston has 25 mm left to its outer dead
  // centre, x = 75 mm. The exhaust piston is at 250°, x = 50 (1 − cos 250°)
  // = 67.101 mm. Over the minimum column of 13.3333 + 0.3805 mm the trapped
  // ratio is (13.3333 + 75 + 67.101) / 13.7138 = 11.334.
  close(column(long, 240) / column(long, -5), 11.334, 5e-4);

  // With no lead and equal ports the timing is symmetric, as in a simple
  // two-stroke, and the bench warns that nothing is trapped early.
  const level = timing({ ...opposed, lead: 0 });
  assert.equal(level.exhaustOpens, level.intakeOpens);
  close(level.exhaustOpens + level.exhaustCloses, 360, 1e-12);
  const p = benchDefaults(opposedPiston);
  assert.equal(opposedPiston.solve(p).warning, undefined);
  assert.match(
    opposedPiston.solve({ ...p, lead: 0, exhaust: 22 }).warning!,
    /No blowdown/,
  );
  assert.match(opposedPiston.solve({ ...p, lead: 0 }).warning!, /close last/);
});

test("opposed pistons balance each other until the cranks are phased", () => {
  // Slider-crank acceleration at dead centre is r ω² (1 ± r/l). With
  // r = 50 mm and l = 220 mm that is 50 (1 + 0.22727) = 61.364 mm per rad²
  // at the inner and −50 (1 − 0.22727) = −38.636 mm per rad² at the outer.
  close(travelCurvature(0, 0.1, 0.22), 0.0613636, 5e-8);
  close(travelCurvature(180, 0.1, 0.22), -0.0386364, 5e-8);
  for (const angle of [0, 37, 90, 180, 251])
    close(
      travelCurvatureNumeric(angle, 0.1, 0.22),
      travelCurvature(angle, 0.1, 0.22),
      1e-9,
    );
  // 2 kg at 3,000 rpm (ω = 314.159 rad/s): 2 · 98,696 · 0.0613636 = 12,113 N.
  close(inertia({ ...opposed, lead: 0 }, 0).exhaust, 12113, 1);
  for (let angle = 0; angle < 360; angle += 15)
    assert.equal(inertia({ ...opposed, lead: 0 }, angle).net, 0);

  // First-order residual with equal masses: 2 m r ω² sin(φ/2) =
  // 2 · 2 · 0.05 · 98,696 · sin 5° = 19,739.2 · 0.0871557 = 1,720.4 N.
  close(firstOrderResidual(opposed), 1720.4, 0.05);
  close(residual(opposed, true).firstOrder, 1720.4, 0.05);
  // With very long rods only that term is left: F = −2 m r ω² sin(φ/2)
  // sin(θ + φ/2), which is −1,720.4 N at θ = 85°.
  close(inertia({ ...opposed, rod: 1e4 }, 85).net, -1720.4, 0.1);
  // Unequal pistons do not balance even in phase: (3 − 2) kg · r ω² =
  // 0.05 · 98,696 = 4,934.8 N at crank frequency.
  close(
    firstOrderResidual({ ...opposed, lead: 0, exhaustMass: 3 }),
    4934.8,
    0.05,
  );
  // Inertia grows with the square of speed.
  close(
    residual({ ...opposed, rpm: 6000 }).peak,
    4 * residual(opposed).peak,
    1e-6,
  );
});

test("the leading crank takes the larger share of the gas work", () => {
  const level = gasWork({ ...opposed, lead: 0 });
  close(level.exhaust / (level.exhaust + level.intake), 0.5, 1e-12);
  // No lead, equal 25 mm ports and long rods give a symmetric cycle that
  // can be worked by hand per square metre of bore. Columns: clearance
  // 13.3333 mm, trapped and released 163.3333 mm, so r = 12.25. With
  // p₁ = 150 kPa, γ = 1.4 and pressure doubling at minimum volume:
  //   compression p₁ V₁ (r^0.4 − 1) / 0.4 = 150e3 · 0.163333 · 1.72430 / 0.4
  //   = 105.61 kJ, and expansion returns twice that.
  // Net work = 105.61 kJ.
  const simple = gasWork({ ...opposed, lead: 0, rod: 1e4 });
  close(simple.closed, 105.61e3, 10);
  close(simple.exhaust + simple.intake, simple.closed, 0.2);
  // Peak pressure 2 · 150 kPa · 12.25^1.4 = 10.01 MPa.
  close(simple.peak_Pa, 10.01e6, 0.01e6);

  let last = 0.5;
  for (const lead of [4, 8, 12, 16]) {
    const work = gasWork({ ...opposed, lead });
    close(work.exhaust + work.intake, work.closed, 1e-6 * work.closed);
    const share = work.exhaust / work.closed;
    assert.ok(share > last, `share at ${lead}° is ${share}`);
    last = share;
  }
});

const helium = 8.314462618 / 4.002602e-3; // J/(kg·K)

test("the Schmidt integrator reproduces a cycle worked by hand", () => {
  // Sinusoidal alpha, 100 cm³ per piston, no clearance, no dead volume,
  // 900 K and 300 K, and a charge with m R = 1 J/K. With V/2 = 50 cm³:
  //   s = (V/2)(1/900 + 1/300) = (V/2)(4/900)
  //   c = (V/2)√(1/900² + 1/300²) = (V/2)(√10/900)
  // Pressure ratio (s + c)/(s − c) = (4 + √10)/(4 − √10) = 8.5497.
  // Mean pressure 1 / ((V/2)(√6/900)) = 900 / (50e-6 · 2.44949) = 7.3485 MPa.
  // Work = m R (V/2)² (1/T_h − 1/T_c)(2π/c²)(1 − s/√(s² − c²))
  //      = 81,000 · (−2/900) · 2π · (1 − 4/√6) = 360π (4/√6 − 1) = 715.90 J.
  const charge: Charge = {
    swept: 100e-6,
    dead: 0,
    hot: 900,
    cold: 300,
    mass: 1 / helium,
  };
  const closed = schmidtClosed([50e-6, -50e-6, 0], [50e-6, 0, -50e-6], charge);
  close(closed.work, 715.9, 0.005);
  close(closed.ratio, 8.5497, 5e-5);
  close(closed.mean, 7.3485e6, 50);
  // Heat in and out stand in the ratio of the temperatures: 3 to 1.
  close(closed.hotWork / -closed.coldWork, 3, 1e-12);
  close(closed.work / closed.hotWork, 1 - 300 / 900, 1e-12);

  // The integrator adds an 8% clearance to each space, so take it off again.
  const bare = schmidtCycle((angle) => {
    const s = sinusoidal(0, angle);
    return { hot: s.hot - 0.08, cold: s.cold - 0.08 };
  }, charge);
  close(bare.work, 715.9, 0.005);
  close(bare.high / bare.low, 8.5497, 5e-4);
  close(bare.mean, 7.3485e6, 50);
  close(bare.hotWork / -bare.coldWork, 3, 1e-9);

  // With clearance and dead volume the two routes still agree, for the
  // sinusoidal alpha and the sinusoidal gamma.
  const real = { ...charge, dead: 60e-6, mass: 0.4e-3 };
  for (const layout of [0, 2]) {
    const terms = sinusoidalTerms(layout, real);
    const formula = schmidtClosed(terms.hot, terms.cold, real);
    const numeric = schmidtCycle((angle) => sinusoidal(layout, angle), real);
    close(numeric.work, formula.work, 1e-8 * formula.work, layouts[layout]);
    close(numeric.mean, formula.mean, 1e-8 * formula.mean);
  }

  // Equal temperatures: no work from any linkage, and the log-mean
  // regenerator temperature has the limit T. For 900 K and 300 K it is
  // 600 / ln 3 = 546.14 K.
  assert.equal(regeneratorTemperature(400, 400), 400);
  close(regeneratorTemperature(900, 300), 546.14, 0.005);
  for (const layout of [0, 1, 2]) {
    const idle = schmidtCycle(
      (angle) => spaces(layout, angle, { rod: 2, offset: 1.2 }),
      { ...real, hot: 300 },
    );
    close(idle.work, 0, 1e-6, layouts[layout]);
    // Reversing the rotation turns the engine into a heat pump.
    const forward = schmidtCycle(
        (angle) => spaces(layout, angle, { rod: 2, offset: 1.2 }),
        real,
      ),
      reverse = schmidtCycle(
        (angle) => spaces(layout, -angle, { rod: 2, offset: 1.2 }),
        real,
      );
    assert.ok(forward.work > 0, layouts[layout]);
    close(reverse.work, -forward.work, 1e-9 * forward.work);
  }
});

test("the alpha linkage agrees with the simulator's alpha Stirling preset", () => {
  // The preset fixes the mean pressure and reports the helium charge it
  // needed. Given that charge, this bench must return the preset's work.
  const machine = getMachine("alpha"),
    p = defaults(machine),
    preset = stirling(machine, p, 1200);
  const detail = (label: string) =>
    preset.details!.find((d) => d[0] === label)![1];
  const charge: Charge = {
    swept: (Math.PI * (p.bore / 1000) ** 2 * (p.stroke / 1000)) / 4,
    dead: p.dead * 1e-6,
    hot: p.hot,
    cold: p.cold,
    // The preset uses R = 8.314 J/(mol·K) and 4 g/mol.
    mass: ((detail("Helium charge") / 4) * 8.314) / helium,
  };
  const cycle = schmidtCycle(
    (angle) => spaces(0, angle, { rod: p.rod / p.stroke, offset: 1.2 }),
    charge,
  );
  close(cycle.work, detail("Cycle work"), 1e-3 * detail("Cycle work"));
  close(cycle.hotWork, detail("Expansion heat"), 1e-3 * cycle.hotWork);
  close(cycle.mean, p.charge * 1e5, 1e-3 * p.charge * 1e5);
});

test("the three Stirling layouts share swept volume and differ in the cold space", () => {
  const linkage = { rod: 2, offset: 1.2 };
  for (const layout of [0, 1, 2]) {
    let low = Infinity,
      high = -Infinity,
      gap = Infinity;
    for (let angle = 0; angle < 360; angle += 0.05) {
      const s = spaces(layout, angle, linkage);
      low = Math.min(low, s.hot);
      high = Math.max(high, s.hot);
      gap = Math.min(gap, s.cold);
    }
    // Every hot piston or displacer sweeps exactly one swept volume, from
    // an empty hot space at θ = 0, and no cold space goes negative.
    close(low, 0, 1e-6, layouts[layout]);
    close(high, 1, 1e-6, layouts[layout]);
    assert.ok(gap > -1e-12, layouts[layout]);
    close(spaces(layout, 0, linkage).hot, 0, 1e-12);
  }
  // Alpha at θ = 180°: the hot piston is at its outer dead centre and the
  // cold piston, 90° behind, is at x(90°) = 0.5 + 2 − √(4 − 0.25) = 0.56351.
  close(spaces(0, 180, linkage).hot, 1, 1e-12);
  close(spaces(0, 180, linkage).cold, 0.56351, 5e-6);
  // Gamma adds the back of the displacer to the cold side: 1 − 1 + 0.56351.
  close(spaces(2, 180, linkage).cold, 0.56351, 5e-6);
  close(spaces(2, 0, linkage).cold, 1 + position(-90, 1, 2), 1e-12);

  // Rhombic drive in crank radii. Link 4, offset 1: the yoke is
  // √(5² − 1) = 4.89898 from the crank line at one dead centre and
  // √(3² − 1) = 2.82843 at the other, a stroke of 2.07055.
  close(rhombicStroke(4, 1), 2.07055, 5e-6);
  // With no offset the links fold flat and the stroke is two radii.
  assert.equal(rhombicStroke(4, 0), 2);
  // At 90° with no offset the pin is on the axis line of the yoke end:
  // the piston yoke is 1 + 4 and the displacer yoke 1 − 4 from the cranks.
  const flat = rhombic(90, 4, 0);
  close(flat.piston, 5, 1e-12);
  close(flat.displacer, -3, 1e-12);
  // The displacer mirrors the piston: y_d(θ) = −y_p(−θ).
  for (const angle of [10, 100, 200, 300])
    close(rhombic(angle, 4, 1).displacer, -rhombic(-angle, 4, 1).piston, 1e-12);

  // In the bench, a perfect regenerator gives 1 − 320/900 = 64.44% for all
  // three layouts, and an imperfect one costs each of them efficiency.
  const p = benchDefaults(stirlingLinkages);
  for (const name of ["alpha", "beta", "gamma"]) {
    close(
      reading(stirlingLinkages, "Indicated efficiency, " + name, {
        ...p,
        regen: 100,
      }),
      64.4444,
      1e-3,
    );
    assert.ok(
      reading(stirlingLinkages, "Indicated efficiency, " + name) < 64,
      'reading(stirlingLinkages, "Indicated efficiency, " + name) < 64',
    );
  }
  close(reading(stirlingLinkages, "Carnot limit"), 64.4444, 1e-3);
  // The shortfall is cp (1 − ε) Δm ΔT: 1 mg shuttled across 580 K with no
  // regenerator costs 2.5 · 2077.3 · 1e-6 · 580 = 3.012 J.
  close(
    heatInput(
      { hotWork: 10, shuttle: 1e-6 },
      { swept: 1, dead: 0, hot: 900, cold: 320, mass: 1 },
      0,
    ),
    13.012,
    5e-4,
  );
  // The gamma's cold space never closes up, so the same charge is squeezed
  // less and does less work than in the alpha.
  assert.ok(
    reading(stirlingLinkages, "Work per cycle, gamma") <
      0.6 * reading(stirlingLinkages, "Work per cycle, alpha"),
    'reading(stirlingLinkages, "Work per cycle, gamma") < 0.6 * reading(stirlingLinkages, "Work per cycle, alpha")',
  );
  assert.ok(
    reading(stirlingLinkages, "Pressure ratio, gamma") <
      reading(stirlingLinkages, "Pressure ratio, alpha"),
    'reading(stirlingLinkages, "Pressure ratio, gamma") < reading(stirlingLinkages, "Pressure ratio, alpha")',
  );
  assert.match(
    stirlingLinkages.solve({ ...p, hot: 350, cold: 350 }).warning!,
    /No temperature difference/,
  );
  close(
    reading(stirlingLinkages, "Work per cycle, beta", {
      ...p,
      hot: 350,
      cold: 350,
    }),
    0,
    1e-6,
  );
});

const free: FreePiston = {
  mass: 2.5,
  area: (Math.PI * 0.07 ** 2) / 4,
  port: 0.08,
  bounceLength: 0.1,
  bouncePressure: 3e5,
  fuel: 400,
  load: 60,
  friction: 12,
};

test("a free piston swings on its gas springs at the hand-worked frequency", () => {
  // Choose the bounce chamber so the balance point is easy: 80 mm long
  // and at 1.2 bar · 2^1.4 when the crown is at the ports. The two
  // pressures are then equal where (port/x)/2 = L / (L + port − x), which
  // gives x = port (L + port) / (2L + port) = 80 · 160 / 240 = 53.333 mm.
  // There p = 1.2 bar · 1.5^1.4 = 2.11694 bar and the bounce chamber is
  // 106.667 mm long. Stiffness γ p A (1/x + 1/x_b) = 1.4 · 211,694 ·
  // 3.84845e-3 · (18.75 + 9.375) = 32,079 N/m, so with 2.5 kg
  // f = √(32,079 / 2.5) / 2π = 18.028 Hz.
  const tuned = {
    ...free,
    bounceLength: 0.08,
    bouncePressure: 120e3 * 2 ** 1.4,
  };
  close(equilibrium(tuned), 0.0533333, 5e-8);
  close(compression_Pa(tuned, equilibrium(tuned)), 211694, 1);
  close(bounce_Pa(tuned, equilibrium(tuned)), 211694, 1);
  close(springFrequency_Hz(tuned), 18.028, 5e-4);
  // The integrated swing agrees, and departs as the amplitude grows
  // because the gas springs stiffen.
  close(freeOscillation_Hz(tuned), 18.028, 1e-3);
  assert.ok(
    freeOscillation_Hz(tuned, 0.3) > 18.1,
    "freeOscillation_Hz(tuned, 0.3) > 18.1",
  );
  // Four times the mass halves the frequency.
  close(
    springFrequency_Hz({ ...tuned, mass: 10 }),
    springFrequency_Hz(tuned) / 2,
    1e-9,
  );
  close(
    reading(freePiston, "Gas-spring frequency with no fuel or load"),
    springFrequency_Hz(free),
    1e-9,
  );
});

test("a free piston's turning points follow from the energy balance", () => {
  // No fuel, load or friction, sent inwards from the ports at 3 m/s. The
  // piston's kinetic energy and the work of the expanding bounce gas go
  // into compressing the charge, so at the inner turning point
  //   m v²/2 + p_b0 A L (1 − (L / (L + port − x))^0.4) / 0.4
  //     = p_s A port ((port/x)^0.4 − 1) / 0.4.
  // Solve that for x here, by bisection, without the integrator.
  const quiet = { ...free, fuel: 0, load: 0, friction: 0 };
  const surplus = (x: number) =>
    (quiet.mass * 3 ** 2) / 2 +
    (quiet.area / 0.4) *
      (quiet.bouncePressure *
        quiet.bounceLength *
        (1 -
          (quiet.bounceLength / (quiet.bounceLength + quiet.port - x)) ** 0.4) -
        120e3 * quiet.port * ((quiet.port / x) ** 0.4 - 1));
  let lo = 0.001,
    hi = equilibrium(quiet);
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    if (surplus(mid) > 0) hi = mid;
    else lo = mid;
  }
  const sent = cycle(quiet, 3)!;
  close(sent.turn, lo, 1e-9);
  assert.ok(
    sent.turn < equilibrium(quiet) && sent.reach > quiet.port,
    "sent.turn < equilibrium(quiet) && sent.reach > quiet.port",
  );
  // Nothing was lost, so it comes back to the ports at 3 m/s.
  close(sent.returnSpeed, 3, 1e-7);
  close(cycle(quiet, 10)!.returnSpeed, 10, 1e-7);

  // Fired at 400 J against the default load, the steady cycle balances:
  // fuel heat = electricity + friction + rejected heat.
  const run = steady(free);
  assert.equal(run.kind, "steady");
  if (run.kind !== "steady") return;
  close(run.electric + run.friction + run.rejected, 400, 1e-5);
  close(run.kinetic, 0, 1e-6);
  close(run.returnSpeed, run.speed, 1e-9);
  // Both drag forces are proportional to speed, so they share the work in
  // the ratio of their coefficients, 60 to 12.
  close(run.electric / run.friction, 5, 1e-9);
  // Air-standard Otto relations at the ratio the piston found:
  // rejected heat Q r^(−0.4) and peak pressure
  // p_s r^1.4 + 0.4 Q r / (A · port).
  close(run.rejected, 400 * run.ratio ** -0.4, 1e-6);
  close(run.gasWork, 400 * (1 - run.ratio ** -0.4), 1e-5);
  close(
    run.peak_Pa,
    120e3 * run.ratio ** 1.4 + (0.4 * 400 * run.ratio) / (free.area * 0.08),
    1e-3,
  );
  close(reading(freePiston, "Compression ratio"), run.ratio, 1e-9);
  close(
    reading(freePiston, "Electrical power"),
    run.electric / run.period / 1000,
    1e-9,
  );
  // The cycle is timed from port closure. The burnt gas drives the piston
  // back out to the ports in less time than the compression took, and more
  // than half the period is then spent beyond the ports on the bounce gas.
  assert.ok(
    run.fired > 0 && run.opened > run.fired,
    "run.fired > 0 && run.opened > run.fired",
  );
  assert.ok(
    run.opened - run.fired < run.fired,
    "run.opened - run.fired < run.fired",
  );
  assert.ok(run.opened < run.period, "run.opened < run.period");
  assert.ok(
    run.period - run.opened > 0.5 * run.period,
    "more than half the cycle is spent with the ports open",
  );
});

test("fuel and load move a free piston's compression ratio and frequency", () => {
  const at = (change: Partial<FreePiston>) => {
    const run = steady({ ...free, ...change });
    assert.equal(run.kind, "steady");
    return run.kind === "steady"
      ? { ratio: run.ratio, hz: 1 / run.period }
      : { ratio: 0, hz: 0 };
  };
  const base = at({});
  // More fuel drives the piston deeper and faster; more load does the
  // opposite. A heavier piston carries more energy into the compression.
  assert.ok(
    at({ fuel: 450 }).ratio > 1.3 * base.ratio,
    "at({ fuel: 450 }).ratio > 1.3 * base.ratio",
  );
  assert.ok(at({ fuel: 450 }).hz > base.hz, "at({ fuel: 450 }).hz > base.hz");
  assert.ok(
    at({ fuel: 350 }).ratio < base.ratio / 1.3,
    "at({ fuel: 350 }).ratio < base.ratio / 1.3",
  );
  assert.ok(
    at({ load: 70 }).ratio < base.ratio / 1.3,
    "at({ load: 70 }).ratio < base.ratio / 1.3",
  );
  assert.ok(at({ load: 70 }).hz < base.hz, "at({ load: 70 }).hz < base.hz");
  assert.ok(
    at({ load: 50 }).ratio > 1.3 * base.ratio,
    "at({ load: 50 }).ratio > 1.3 * base.ratio",
  );
  assert.ok(
    at({ mass: 3 }).ratio > base.ratio,
    "at({ mass: 3 }).ratio > base.ratio",
  );
  // The steady cycle does not depend on how it was found: a coarse solve
  // started from a neighbour lands on the same ratio to plotting accuracy.
  const fine = steady(free),
    rough = steady(free, 0.15, 12, 1e-4);
  assert.ok(
    fine.kind === "steady" && rough.kind === "steady",
    'fine.kind === "steady" && rough.kind === "steady"',
  );
  if (fine.kind === "steady" && rough.kind === "steady")
    close(rough.ratio, fine.ratio, 2e-3 * fine.ratio);

  // The solver finds the steady cycle as a root. Marching shows it is also
  // where the engine settles: start 10% fast or slow, feed each cycle's
  // return speed into the next, and the error shrinks every cycle.
  for (const change of [{}, { load: 45 }, { fuel: 250, load: 120 }]) {
    const s = { ...free, ...change },
      run = steady(s);
    assert.equal(run.kind, "steady");
    if (run.kind !== "steady") continue;
    for (const start of [0.9, 1.1]) {
      let speed = start * run.speed,
        error = Math.abs(speed - run.speed);
      for (let i = 0; i < 80; i++) {
        speed = cycle(s, speed)!.returnSpeed;
        const now = Math.abs(speed - run.speed);
        assert.ok(
          now < error || now < 1e-9,
          `cycle ${i} from ${start}: ${now} after ${error}`,
        );
        error = now;
      }
      close(speed, run.speed, 1e-4 * run.speed, JSON.stringify(change));
    }
  }

  // Without fuel nothing sustains the motion. Without load or friction
  // every cycle adds energy and no steady cycle exists.
  assert.equal(steady({ ...free, fuel: 0 }).kind, "stalled");
  assert.equal(steady({ ...free, load: 0, friction: 0 }).kind, "runaway");
  const p = benchDefaults(freePiston);
  assert.equal(freePiston.solve(p).warning, undefined);
  assert.match(freePiston.solve({ ...p, load: 120 }).warning!, /too low/);
  assert.match(
    freePiston.solve({ ...p, load: 45 }).warning!,
    /Over-compression/,
  );
  // No slider reaches a stall, but the bench still has to describe one:
  // the piston sits where the two gas pressures balance.
  const dead = { ...p, fuel: 0 };
  assert.match(freePiston.solve(dead).warning!, /No steady cycle/);
  close(reading(freePiston, "Frequency", dead), 0, 0);
  close(
    reading(freePiston, "Compression ratio", dead),
    0.08 / equilibrium(free),
    1e-9,
  );
  for (const r of freePiston.solve(dead).readings)
    assert.ok(Number.isFinite(r.value), r.label);
  for (const made of freePiston.checks(dead))
    assert.ok(made.pass, `stalled: ${made.claim} — ${made.detail}`);
  assert.deepEqual(freePiston.draw(dead, 0.1), freePiston.draw(dead, 0.6));
  for (const plot of freePiston.plots(dead))
    for (const l of plot.lines)
      for (const q of l.points)
        assert.ok(Number.isFinite(q.y), `${plot.title} at ${q.x}`);

  // The plots draw three fuel heats against load. The middle line passes
  // through the operating point, and at every load more fuel means more
  // compression and a higher frequency.
  const [ratios, hertz] = freePiston.plots(p);
  assert.deepEqual(
    ratios.lines.map((l) => l.label),
    ["350 J", "400 J", "450 J"],
  );
  const here = ratios.lines[1].points.findIndex((q) => q.x === 60);
  close(ratios.lines[1].points[here].y, base.ratio, 2e-3 * base.ratio);
  close(hertz.lines[1].points[here].y, base.hz, 2e-3 * base.hz);
  close(ratios.lines[0].points[here].y, at({ fuel: 350 }).ratio, 0.03);
  close(hertz.lines[2].points[here].y, at({ fuel: 450 }).hz, 0.1);
  ratios.lines[1].points.forEach((q, i) => {
    const less = ratios.lines[0].points[i].y,
      more = ratios.lines[2].points[i].y;
    assert.ok(
      less < q.y && q.y <= more,
      `fuel order at ${q.x}: ${less}, ${q.y}, ${more}`,
    );
    if (i > 0)
      assert.ok(q.y < ratios.lines[1].points[i - 1].y, `ratio falls at ${q.x}`);
  });
  // A load between grid points is added to the grid.
  const off = freePiston.plots({ ...p, load: 61 })[0];
  assert.ok(
    off.lines[0].points.some((q) => q.x === 61),
    "61 N·s/m is plotted",
  );
});
