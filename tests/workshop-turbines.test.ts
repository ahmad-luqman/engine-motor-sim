import test from "node:test";
import { strict as assert } from "node:assert";
import {
  francisAtFlow,
  francisPoint,
  francisTurbine,
  zeroWhirlFlow,
  zeroWhirlGate,
} from "../src/sim/workshop/benches/francis-turbine";
import {
  camAngle_deg,
  kaplanPoint,
  kaplanTurbine,
  zeroWhirlAngle_deg,
} from "../src/sim/workshop/benches/kaplan-turbine";
import {
  peltonPoint,
  peltonWheel,
} from "../src/sim/workshop/benches/pelton-wheel";
import {
  crossflowPoint,
  crossflowTurbine,
  peltonAt,
} from "../src/sim/workshop/benches/crossflow-turbine";
import {
  aerofoil,
  axialAt,
  driveAngle,
  wellsBlade,
  wellsCycle,
  wellsTurbine,
} from "../src/sim/workshop/benches/wells-turbine";
import {
  actuatorDisk,
  betz,
  inductionFor,
  ratedWind,
  rotorCp,
  rotorPoint,
  windTurbine,
} from "../src/sim/workshop/benches/wind-turbine";
import { verifyBench } from "./workshopHarness";

const g = 9.80665;
const close = (a: number, b: number, relative = 1e-9) =>
  assert.ok(
    Math.abs(a - b) <= relative * Math.max(1, Math.abs(b)),
    `${a} ≠ ${b}`,
  );

verifyBench(peltonWheel);
verifyBench(crossflowTurbine);
verifyBench(francisTurbine);
verifyBench(kaplanTurbine);
verifyBench(windTurbine);
verifyBench(wellsTurbine);

test("the Pelton wheel turns a 60 m/s jet into the hand-worked shaft power", () => {
  // Pick the head that gives a loss-free jet of exactly 60 m/s:
  // H = V²/2g = 3600 / 19.6133 = 183.549 m.
  const base = {
    head_m: 60 ** 2 / (2 * g),
    jet_mm: 100,
    nozzle: 1,
    ratio: 0.5,
    exit_deg: 15,
    friction: 0.9,
    pitch_m: 1.2,
  };
  const r = peltonPoint(base);
  // Flow = π/4 · 0.1² · 60 = 0.471239 m³/s, so 471.239 kg/s.
  close(r.jet, 60);
  close(r.flow_m3s, 0.47123889803846897);
  // Bucket at 30 m/s meets the jet at 30 m/s and returns it at 27 m/s,
  // 15° off the reversed jet. Whirl out = 30 − 27·cos 15° = 3.9200 m/s.
  assert.equal(r.whirlOut.toFixed(4), "3.9200");
  assert.equal(r.sideOut.toFixed(4), "6.9881"); // 27·sin 15°
  // Force = 471.239 · (60 − 3.9200) = 26,427 N. Power = force · 30 m/s.
  assert.equal(r.force_N.toFixed(0), "26427");
  assert.equal((r.shaft_W / 1000).toFixed(1), "792.8");
  // Efficiency = (1 + 0.9·cos 15°)/2 = 0.93467.
  assert.equal(r.efficiency.toFixed(5), "0.93467");
  // Torque on a 0.6 m radius, and 30 m/s there is 477.46 rpm.
  close(r.torque_Nm, r.force_N * 0.6);
  assert.equal(r.rpm.toFixed(2), "477.46");
  // Friction: ½·471.239·(30² − 27²) = 40.29 kW.
  assert.equal((r.friction_W / 1000).toFixed(2), "40.29");
  // Leaving water: ½·471.239·(3.92² + 6.9881²) = 15.13 kW.
  assert.equal((r.exit_W / 1000).toFixed(2), "15.13");
  close(r.input_W, r.shaft_W + r.nozzle_W + r.friction_W + r.exit_W);

  // A nozzle coefficient of 0.97 leaves 1 − 0.97² = 5.91 % in the nozzle.
  const lossy = peltonPoint({ ...base, nozzle: 0.97 });
  close(lossy.nozzle_W / lossy.input_W, 1 - 0.97 ** 2);
  close(lossy.jet, 58.2);

  // Standstill: all force, no work. Force = ṁ·V·(1 + k·cos β).
  const stall = peltonPoint({ ...base, ratio: 0 });
  assert.equal(stall.shaft_W, 0);
  close(stall.force_N, stall.mass * 60 * (1 + 0.9 * Math.cos(Math.PI / 12)));
  // At and beyond the jet speed the bucket is never struck.
  for (const ratio of [1, 1.2, 2]) {
    const fast = peltonPoint({ ...base, ratio });
    assert.equal(fast.torque_Nm, 0);
    assert.equal(fast.friction_W, 0);
    close(fast.exit_W, (fast.mass * 60 ** 2) / 2);
  }
});

test("the cross-flow runner splits a 20 m/s jet between two passes", () => {
  // A loss-free nozzle at H = 20²/2g gives 20 m/s. 0.5 m³/s is 500 kg/s,
  // so the jet carries ½·500·400 = 100 kW.
  const base = {
    head_m: 20 ** 2 / (2 * g),
    flow_m3s: 0.5,
    nozzle: 1,
    ratio: 0.5,
    attack_deg: 20,
    inner: 0.6,
    friction: 0.9,
    diameter_m: 0.5,
  };
  const r = crossflowPoint(base);
  close(r.input_W, 100_000);
  // Whirl in = 20·cos 20° = 18.7939 m/s. Rim 10 m/s, inner rim 6 m/s.
  // Pass 1 = 500·(10·18.7939 − 6²) = 75,969 W.
  assert.equal(r.first_W.toFixed(0), "75969");
  // Whirl out = 10 − 0.9·(18.7939 − 10) = 2.0855 m/s.
  // Pass 2 = 500·(6² − 10·2.0855) = 7,572 W.
  assert.equal(r.whirlOut.toFixed(4), "2.0855");
  assert.equal(r.second_W.toFixed(0), "7572");
  // Both = 500·10·8.7939·(1 + 0.9) = 83,542 W, counted on one 500 kg/s.
  assert.equal(r.shaft_W.toFixed(0), "83542");
  close(r.shaft_W, 500 * 10 * (20 * Math.cos(Math.PI / 9) - 10) * 1.9);
  // Relative entry speed² = 8.7939² + (20·sin 20°)² = 124.123 m²/s².
  // Friction = ½·500·124.123·(1 − 0.81) = 5,896 W.
  assert.equal(r.friction_W.toFixed(0), "5896");
  // Leaving = ½·500·(2.0855² + (0.9·6.8404)²) = 10,563 W.
  assert.equal(r.exit_W.toFixed(0), "10563");
  close(r.input_W, r.shaft_W + r.nozzle_W + r.friction_W + r.exit_W);
  // Smooth entry: tan β = 6.8404 / 8.7939, so β = 37.88°.
  assert.equal(r.blade_deg.toFixed(2), "37.88");
  // Inner rim: w² = 124.123 − 10² + 6² = 60.123, so w = 7.754 m/s.
  assert.equal(r.relativeInner.toFixed(3), "7.754");
  // 0.5 m diameter at 10 m/s is 40 rad/s = 381.97 rpm.
  assert.equal(r.rpm.toFixed(2), "381.97");
  close(r.torque_Nm * 40, r.shaft_W);

  // Best speed is cos 20° / 2 = 0.4698, where η = ½·1.9·cos²20° = 0.83887
  // and smooth entry needs tan β = 2·tan 20°, β = 36.05°.
  const best = crossflowPoint({ ...base, ratio: Math.cos(Math.PI / 9) / 2 });
  assert.equal(best.efficiency.toFixed(5), "0.83887");
  assert.equal(best.blade_deg.toFixed(2), "36.05");
  assert.ok(best.shaft_W > r.shaft_W);
  // The jet's whirl speed is the runaway speed.
  close(crossflowPoint({ ...base, ratio: Math.cos(Math.PI / 9) }).shaft_W, 0);
  assert.ok(crossflowPoint({ ...base, ratio: 0.99 }).shaft_W < 0);
  // The stream stops reaching the centre where 1 − 2x·cos α + (0.6x)² = 0,
  // x = 0.6014.
  assert.ok(crossflowPoint({ ...base, ratio: 0.6 }).crosses);
  assert.ok(!crossflowPoint({ ...base, ratio: 0.61 }).crosses);

  // The Pelton comparison passes the same flow: d = √(4·0.5 / (π·20)) and
  // η = ½·(1 + 0.9·cos 15°) = 0.93467 at half the jet speed.
  const pelton = peltonAt(base, 0.5);
  close(pelton.flow_m3s, 0.5);
  close(pelton.input_W, r.input_W);
  assert.equal(pelton.efficiency.toFixed(5), "0.93467");
});

test("the Francis runner follows Euler's equation through its triangles", () => {
  // Assumed runner: inlet r 0.6 m × 0.15 m wide, outlet r 0.35 m × 0.25 m.
  // A₁ = 2π·0.6·0.15 = 0.565487 m², A₂ = 2π·0.35·0.25 = 0.549779 m².
  // 300 rpm is 31.4159 rad/s, so u₁ = 18.8496 and u₂ = 10.9956 m/s.
  const base = {
    head_m: 40,
    rpm: 300,
    gate_deg: 30,
    blade_deg: 45,
    passage: 0,
    draft: 1,
  };
  // A 45° outlet blade leaves no whirl when the radial speed equals u₂:
  // Q = 10.9956 · 0.549779 = 6.04513 m³/s.
  const design = zeroWhirlFlow(base);
  assert.equal(design.toFixed(5), "6.04513");
  const r = francisAtFlow(base, design);
  assert.ok(Math.abs(r.whirl2) < 1e-12);
  // Inlet: radial 6.04513 / 0.565487 = 10.6901 m/s, whirl = 10.6901 / tan 30°
  // = 18.5159 m/s. Euler work = 18.8496 · 18.5159 = 349.016 J/kg.
  assert.equal(r.whirl1.toFixed(4), "18.5159");
  assert.equal(r.euler.toFixed(3), "349.016");
  close(r.eulerFromSpeeds, r.euler);
  // Torque = 6045.13 kg/s · 0.6 m · 18.5159 m/s = 67,158.5 N·m.
  assert.equal(r.torque_Nm.toFixed(1), "67158.5");
  close(r.shaft_W, r.mass * r.euler);

  // At a fixed 40 m head with no passage or draft-tube loss,
  // Q² = (gH − (u₁² − u₂²)/2) / ((a² + c²)/2), with a = 1/(A₁·tan 30°)
  // = 3.06294 and c = 1/A₂ = 1.81891: Q² = 275.064 / 6.34502, Q = 6.58417.
  const point = francisPoint(base);
  assert.equal(point.flow_m3s.toFixed(5), "6.58417");
  // More than the design flow, so the outlet whirl turns negative:
  // 10.9956 − 6.58417 / 0.549779 = −0.9805 m/s.
  assert.equal(point.whirl2.toFixed(4), "-0.9805");
  close(
    point.input_W,
    point.shaft_W +
      point.shock_W +
      point.swirl_W +
      point.draft_W +
      point.passage_W,
  );
  // Closing the gate to the zero-whirl angle brings the flow back to design.
  const gate = zeroWhirlGate(base);
  assert.ok(gate > 20 && gate < 30, String(gate));
  close(francisPoint({ ...base, gate_deg: gate }).flow_m3s, design, 1e-9);

  // Assumed losses: K gains 0.5/A₂² and 0.1·(a² + 1/A₁²), giving
  // K = 7.79757 and Q = √(275.064 / 7.79757) = 5.93933 m³/s.
  const lossy = francisPoint({ ...base, passage: 0.1, draft: 0.5 });
  assert.equal(lossy.flow_m3s.toFixed(5), "5.93933");
  assert.ok(lossy.efficiency < point.efficiency);

  // The runner's centrifugal field holds back (u₁² − u₂²)/2g = 11.951 m.
  assert.equal(francisPoint({ ...base, head_m: 11.9 }).flow_m3s, 0);
  assert.ok(francisPoint({ ...base, head_m: 12 }).flow_m3s > 0);
  // Held still, the runner makes torque but no power.
  const still = francisPoint({ ...base, rpm: 0 });
  assert.equal(still.shaft_W, 0);
  assert.ok(still.torque_Nm > 0 && still.whirl2 < 0);
});

test("the Kaplan runner balances the head at its mean radius", () => {
  // Assumed runner: tip radius 1.5 m, hub radius 0.6 m, so the annulus is
  // π·(1.5² − 0.6²) = 5.93761 m² and the mean radius 1.05 m.
  // 200 rpm gives u = 20.9440 · 1.05 = 21.9911 m/s. 40 m³/s gives an axial
  // speed of 40 / 5.93761 = 6.73672 m/s.
  const base = {
    head_m: 15,
    flow_m3s: 40,
    rpm: 200,
    blade_deg: 45,
    camber_deg: 0,
    profile: 0,
  };
  const r = kaplanPoint(base);
  assert.equal(r.u.toFixed(4), "21.9911");
  assert.equal(r.axial.toFixed(5), "6.73672");
  // A flat 45° blade: outlet whirl = u − axial = 15.2544 m/s, and the same
  // whirl would enter without shock. Outlet whirl head = 116.349 J/kg.
  // Draft tube keeps 15% of 6.73672²/2 = 3.404 J/kg. gH = 147.100 J/kg.
  // Head balance: ½·(15.2544 − Vw₁)² + u·(Vw₁ − 15.2544) + 116.349 + 3.404
  // = 147.100, so Vw₁ = −6.7367 + √538.305 = 16.4647 m/s.
  assert.equal(r.whirl2.toFixed(4), "15.2544");
  assert.equal(r.whirl1.toFixed(4), "16.4647");
  // Euler work = 21.9911 · (16.4647 − 15.2544) = 26.615 J/kg, 18.09% of gH.
  assert.equal(r.euler.toFixed(3), "26.615");
  assert.equal(r.efficiency.toFixed(4), "0.1809");
  close(r.eulerFromSpeeds, r.euler);
  close(r.input_W, r.shaft_W + r.shock_W + r.swirl_W + r.profile_W + r.draft_W);

  // No outlet whirl needs tan β = 6.73672 / 21.9911, β = 17.03°.
  const clean_deg = zeroWhirlAngle_deg(base);
  assert.equal(clean_deg.toFixed(2), "17.03");
  // With that angle, no blade friction and the camber that meets the inlet
  // flow, only the draft-tube loss remains: η = 1 − 3.40375 / 147.100.
  // Inlet whirl = (147.100 − 3.404) / 21.9911 = 6.5343 m/s, so the nose
  // angle is atan(6.73672 / (21.9911 − 6.5343)) = 23.55°.
  const whirl = (9.80665 * 15 - 0.15 * (r.axial ** 2 / 2)) / r.u;
  const nose_deg = (Math.atan2(r.axial, r.u - whirl) * 180) / Math.PI;
  assert.equal(nose_deg.toFixed(2), "23.55");
  const matched = kaplanPoint({
    ...base,
    blade_deg: clean_deg,
    camber_deg: nose_deg - clean_deg,
  });
  close(matched.whirl2, 0, 1e-9);
  close(matched.whirl1, whirl);
  assert.equal(matched.efficiency.toFixed(5), "0.97686");
  assert.ok(matched.shock_W < 1e-6);

  // On cam against a propeller fixed at 17°, with the default losses.
  const real = { ...base, blade_deg: 17, camber_deg: 6, profile: 0.04 };
  const cam_deg = camAngle_deg(real);
  assert.ok(cam_deg > 17 && cam_deg < 18.5, String(cam_deg));
  for (const flow_m3s of [15, 25, 40, 55, 65]) {
    const at = { ...real, flow_m3s };
    const cam = kaplanPoint({ ...at, blade_deg: camAngle_deg(at) });
    assert.ok(cam.efficiency >= kaplanPoint(at).efficiency);
    assert.ok(cam.efficiency > 0.8, String(cam.efficiency));
  }
  const half = { ...real, flow_m3s: 20 };
  assert.ok(kaplanPoint(half).efficiency < 0.6);
  // Flat blades cannot pass 70 m³/s at 15 m: the losses exceed the head.
  const choked = kaplanPoint({ ...real, flow_m3s: 70 });
  assert.equal(choked.attainable, false);
  assert.equal(choked.shaft_W, 0);
  assert.equal(choked.efficiency, 0);
});

test("the actuator disk reaches the Betz limit at one third induction", () => {
  // 10 m/s through 1,000 m² of 1.2 kg/m³ air carries ½·1.2·1000·10³ = 600 kW.
  const best = actuatorDisk(10, 1 / 3, 1.2, 1000);
  close(best.windPower_W, 600_000);
  // The air passes the disk at 6.667 m/s and ends at 3.333 m/s, so the
  // stream tube carries 1.2·1000·6.667 = 8,000 kg/s.
  close(best.disk, 20 / 3);
  close(best.wake, 10 / 3);
  close(best.mass, 8000);
  // Thrust = 8000·(10 − 3.333) = 53,333 N, which is Ct = 8/9 of 60 kN.
  close(best.thrust_N, 160_000 / 3);
  close(best.ct, 8 / 9);
  // Pressure step = ½·1.2·(100 − 11.111) = 53.33 Pa over 1,000 m².
  close(best.pressureStep_Pa, 160 / 3);
  close(best.pressureThrust_N, best.thrust_N);
  // Power = ½·8000·(100 − 11.111) = 355,556 W = 16/27 of 600 kW.
  close(best.power_W, 3_200_000 / 9);
  close(best.thrustPower_W, best.power_W);
  close(best.cp, 16 / 27);
  assert.equal(betz, 16 / 27);
  // Continuity: 8,000 kg/s needs 666.7 m² at 10 m/s far upstream and
  // 2,000 m² at 3.333 m/s in the wake, twice the disk.
  close(best.upstreamArea_m2, 2000 / 3);
  close(best.wakeArea_m2, 2000);

  // a = 1/4: Cp = 4·¼·(¾)² = 0.5625 and Ct = 4·¼·¾ = 0.75.
  const light = actuatorDisk(10, 0.25, 1.2, 1000);
  close(light.cp, 0.5625);
  close(light.ct, 0.75);
  // a = 1/2: the wake stops. Cp = 0.5, Ct = 1 and no finite wake area.
  const heavy = actuatorDisk(10, 0.5, 1.2, 1000);
  close(heavy.cp, 0.5);
  close(heavy.ct, 1);
  assert.equal(heavy.wake, 0);
  assert.equal(heavy.wakeArea_m2, 0);
  for (let a = 0; a <= 0.5; a += 0.001)
    assert.ok(actuatorDisk(7, a, 1.1, 50).cp <= betz + 1e-12);
  close(inductionFor(0.5625), 0.25);
  close(inductionFor(16 / 27), 1 / 3, 1e-7);
  assert.ok(inductionFor(0) < 1e-12);
});

test("the assumed rotor curve caps a 100 m rotor at its rating", () => {
  // The assumed parabola: Cp = peak·x·(2 − x) with x = λ / λ_best.
  assert.equal(rotorCp(7, 7, 0.45), 0.45);
  close(rotorCp(3.5, 7, 0.45), 0.45 * 0.5 * 1.5);
  assert.equal(rotorCp(0, 7, 0.45), 0);
  assert.equal(rotorCp(14, 7, 0.45), 0);
  assert.equal(rotorCp(16, 7, 0.45), 0);

  const base = {
    wind: 9,
    density: 1.225,
    diameter_m: 100,
    tsr: 7,
    best: 7,
    peak: 0.45,
    rated_W: 3_000_000,
  };
  // Swept area π·50² = 7,853.98 m². Wind power = ½·1.225·7853.98·9³
  // = 3,506,901 W, so the rotor takes 0.45 of it: 1,578,105 W.
  const r = rotorPoint(base);
  assert.equal(r.windPower_W.toFixed(0), "3506901");
  assert.equal(r.power_W.toFixed(0), "1578105");
  assert.equal(r.limited, false);
  // Tip speed 7·9 = 63 m/s on a 50 m radius is 1.26 rad/s = 12.03 rpm.
  assert.equal(r.rpm.toFixed(2), "12.03");
  close(r.torque_Nm, r.power_W / 1.26);
  // The ideal disk that takes Cp = 0.45 has 4a(1 − a)² = 0.45.
  close(4 * r.induction * (1 - r.induction) ** 2, 0.45);
  assert.ok(r.induction < 1 / 3);

  // Rating reached where 0.45·½·1.225·7853.98·V³ = 3 MW: V = ∛1385.84
  // = 11.149 m/s.
  assert.equal(ratedWind(base).toFixed(3), "11.149");
  // At 15 m/s the free power would be (15/9)³ times larger, 7.31 MW, so the
  // rotor is held at 3 MW and Cp falls to 3 / 16.236 = 0.1848.
  const windy = rotorPoint({ ...base, wind: 15 });
  assert.equal(windy.limited, true);
  assert.equal(windy.power_W, 3_000_000);
  assert.equal(windy.cp.toFixed(4), "0.1848");
  assert.ok(windy.disk.ct < r.disk.ct);
  // Parked: no power, but the assumed curve still gives starting torque
  // Cq = 2·0.45/7 on ½ρAV²R.
  const parked = rotorPoint({ ...base, tsr: 0 });
  assert.equal(parked.power_W, 0);
  close(
    parked.torque_Nm,
    ((2 * 0.45) / 7) * 0.5 * 1.225 * (Math.PI * 2500) * 81 * 50,
  );
});

test("the Wells blade pulls forwards for either direction of air flow", () => {
  // Assumed section: cl = 5.7·α below stall, cd = cd0 + 0.02·cl².
  // At α = 0.1 rad with cd0 = 0.01: cl = 0.57, cd = 0.01 + 0.02·0.3249.
  const up = aerofoil(0.1, 0.2, 0.01),
    down = aerofoil(-0.1, 0.2, 0.01);
  close(up.cl, 0.57);
  close(up.cd, 0.016498);
  close(down.cl, -0.57);
  close(down.cd, up.cd);
  // Past a 0.2 rad stall the chord-normal force holds its stall value,
  // 1.14·cos 0.2 + 0.035992·sin 0.2 = 1.12443, and the forward suction
  // 1.14·sin 0.2 − 0.035992·cos 0.2 = 0.19121 decays over 3° towards −cd0.
  // At 0.3 rad it keeps e^(−0.1/0.05236) = 0.14810: 0.19121·0.14810
  // − 0.01·0.85190 = 0.01980. Turned back into wind axes:
  // cl = 1.12443·cos 0.3 + 0.01980·sin 0.3 = 1.08006,
  // cd = 1.12443·sin 0.3 − 0.01980·cos 0.3 = 0.31337.
  const stalled = aerofoil(0.3, 0.2, 0.01);
  assert.equal(stalled.cl.toFixed(4), "1.0801");
  assert.equal(stalled.cd.toFixed(4), "0.3134");
  // Still odd in lift and even in drag past stall.
  close(aerofoil(-0.3, 0.2, 0.01).cl, -stalled.cl);
  close(aerofoil(-0.3, 0.2, 0.01).cd, stalled.cd);
  // Continuous at the stall angle.
  close(aerofoil(0.2 + 1e-9, 0.2, 0.01).cl, 1.14, 1e-6);
  assert.ok(stalled.stalled && !up.stalled);

  // Assumed rotor: annulus π·(0.6² − 0.36²) = 0.723823 m², mean radius
  // 0.48 m. 1,000 rpm gives a blade speed of 104.720 · 0.48 = 50.2655 m/s.
  const base = {
    amplitude_m: 0.8,
    period_s: 8,
    ratio: 15,
    rpm: 1000,
    solidity: 0.5,
    stall_deg: (0.2 * 180) / Math.PI,
    cd0: 0.01,
  };
  const blade = ((1000 * Math.PI) / 30) * 0.48;
  // Air at blade·tan 0.1 = 5.04337 m/s meets the blade at α = 0.1 rad and
  // W = 50.2655 / cos 0.1 = 50.5179 m/s. ½ρW² = 1531.23 Pa on half the
  // annulus, 0.361911 m², is 554.170 N per unit coefficient.
  const out = wellsBlade(base, blade * Math.tan(0.1));
  close(out.alpha, 0.1);
  assert.equal(out.relative.toFixed(4), "50.5179");
  // Lift 554.170·0.57 = 315.877 N, drag 554.170·0.016498 = 9.1427 N.
  assert.equal(out.lift_N.toFixed(3), "315.877");
  assert.equal(out.drag_N.toFixed(4), "9.1427");
  // Forward pull = 315.877·sin 0.1 − 9.1427·cos 0.1 = 22.438 N, so the
  // torque is 22.438 · 0.48 = 10.770 N·m.
  assert.equal(out.tangential_N.toFixed(3), "22.438");
  assert.equal(out.torque_Nm.toFixed(3), "10.770");
  // Along the duct: 315.877·cos 0.1 + 9.1427·sin 0.1 = 315.212 N over
  // 0.723823 m² is a 435.48 Pa pressure drop.
  assert.equal(out.pressureDrop_Pa.toFixed(2), "435.48");
  // Efficiency = (1 − ε·cot α)/(1 + ε·tan α) with ε = 0.016498/0.57: 0.70947.
  assert.equal((out.shaft_W / out.pneumatic_W).toFixed(5), "0.70947");
  close(out.pneumatic_W, out.shaft_W + out.dragLoss_W);

  // Reverse the air: the pressure drop and lift reverse, the torque does not.
  const back = wellsBlade(base, -blade * Math.tan(0.1));
  close(back.alpha, -0.1);
  close(back.torque_Nm, out.torque_Nm);
  close(back.pressureDrop_Pa, -out.pressureDrop_Pa);
  close(back.lift_N, -out.lift_N);
  // With no air flow only drag acts: 0.6·50.2655²·0.361911·0.01 = 5.4865 N
  // against rotation.
  assert.equal(wellsBlade(base, 0).tangential_N.toFixed(4), "-5.4865");
  // Lift first beats drag where 5.7·α·sin α = (0.01 + 0.02·(5.7α)²)·cos α,
  // close to α = √(0.01 / (5.7 − 0.65)) = 0.0445 rad.
  const drive = driveAngle(base);
  assert.ok(Math.abs(drive - 0.0445) < 2e-4, String(drive));
  assert.ok(wellsBlade(base, blade * Math.tan(drive * 0.9)).torque_Nm < 0);
  assert.ok(wellsBlade(base, blade * Math.tan(drive * 1.1)).torque_Nm > 0);

  // Column: peak surface speed 0.8·2π/8 = 0.62832 m/s, 15 times faster in
  // the duct: 9.4248 m/s out, then the same back half a wave later.
  close(axialAt(base, 0), 9.42477796076938);
  close(axialAt(base, 0.5), -9.42477796076938);
  assert.ok(Math.abs(axialAt(base, 0.25)) < 1e-12);
  const cycle = wellsCycle(base);
  // Each stroke moves 2·0.8 m · 15·0.723823 m² = 17.3717 m³ of air.
  close(cycle.stroke_m3, 2 * 0.8 * 15 * 0.7238229473870883, 1e-4);
  close(cycle.outWork_J, cycle.backWork_J);
  close(cycle.pneumatic_W, cycle.shaft_W + cycle.dragLoss_W);
  assert.ok(cycle.efficiency > 0 && cycle.efficiency < 1);
  assert.equal(cycle.stalledShare, 0);
  // Still water: no air power, and the rotor loses 5.4865 N · 50.2655 m/s.
  const calm = wellsCycle({ ...base, amplitude_m: 0 });
  assert.equal(calm.pneumatic_W, 0);
  assert.equal(calm.shaft_W.toFixed(1), "-275.8");
  // A swing of 2 m drives the peak angle past stall.
  assert.ok(wellsCycle({ ...base, amplitude_m: 2 }).stalledShare > 0);
});
