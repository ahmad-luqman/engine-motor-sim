import { strict as assert } from "node:assert";
import test from "node:test";
import {
  carbonDioxide,
  heliumGas,
  recuperate,
} from "../src/sim/workshop/realGas";
import { co2Cycle, heliumCycle } from "../src/sim/workshop/brayton";
import { supercriticalCO2 } from "../src/sim/workshop/benches/supercritical-co2";
import { realHelium } from "../src/sim/workshop/benches/real-helium";
import { benchDefaults } from "../src/sim/workshop/types";

function close(x: number, ref: number, tol: number) {
  assert.ok(Math.abs(x - ref) < tol, `${x} ≠ ${ref} within ${tol}`);
}

// See docs/REAL-GAS.md for both NIST Chemistry WebBook queries.
test("tabulated isobars reproduce NIST states across the CO₂ cp peak and at cryogenic temperatures", () => {
  for (const [s, rho, h, cp] of [
    [carbonDioxide(8).at(305), 656.766, 295.306, 7.31251],
    [carbonDioxide(8).at(308), 436.241, 347.56, 33.3358],
    [carbonDioxide(8).at(311), 306.715, 390.207, 7.21425],
    [heliumGas(1).at(10), 61.0556, 40.8484, 7.59919],
    [heliumGas(1).at(20), 24.2536, 103.631, 5.69006],
    [heliumGas(1).at(50), 9.42617, 265.221, 5.26949],
  ] as const) {
    close(s.rho / rho, 1, 1e-4);
    close(s.h, h, 0.0015);
    close(s.cp / cp, 1, 5e-4);
  }
});
test("all isobar intervals are invertible in h and s and reject extrapolation", () => {
  for (const curve of [
    ...[8, 12, 14, 16, 18, 20, 22, 24, 26, 28].map(carbonDioxide),
    ...[0.25, 0.4, 0.5, 0.625, 1].map(heliumGas),
  ]) {
    const ts = curve.temperatures;
    for (let i = 1; i < ts.length; i++) {
      for (const x of [0, 0.37, 0.85, 1]) {
        const T = ts[i - 1] + x * (ts[i] - ts[i - 1]);
        const state = curve.at(T);
        assert.ok(state.rho > 0 && state.cp > 0);
        close(curve.fromH(state.h).T, T, 1e-7);
        close(curve.fromS(state.s).T, T, 1e-7);
      }
    }
    assert.throws(() => curve.at(ts[0] - 0.01), /range/);
    assert.throws(() => curve.at(ts.at(-1)! + 0.01), /range/);
    assert.throws(() => curve.fromS(NaN), /range/);
  }
  assert.throws(() => heliumGas(0.6), /pressure/);
  assert.throws(() => carbonDioxide(7.2), /pressure/);
});
test("CO₂ exchanger checks the internal pinch even when both ends have temperature headroom", () => {
  const hot = carbonDioxide(8),
    cold = carbonDioxide(20);
  const H = hot.at(850),
    C = cold.at(305);
  const r = recuperate(hot, cold, H, C, 1);
  close(r.pinchT, 324.59, 0.03);
  close(r.q, 681.787, 0.002);
  assert.ok(r.hotOut.T > C.T && r.coldOut.T < H.T);
  close(hot.at(r.pinchT).cp, cold.at(r.pinchT).cp, 1e-9);
  for (let i = 0; i <= 1000; i++) {
    const q = (r.q * i) / 1000;
    assert.ok(hot.fromH(r.hotOut.h + q).T >= cold.fromH(C.h + q).T - 1e-8);
  }
  assert.equal(recuperate(hot, cold, H, C, 0).q, 0);
  assert.equal(recuperate(hot, cold, hot.at(305), cold.at(330), 1).max, 0);
  assert.throws(() => recuperate(hot, cold, H, C, 1.1), /effectiveness/);
});
// Independent evaluations of the equations of state with CoolProp HEOS,
// using h/s flashes and a dense temperature search for the exchanger limit.
test("six cycle cases match direct property flashes, with closed energy balances", () => {
  for (const [high, inlet, hot, net, q] of [
    [20, 308, 900, 106.510686, 431.679128],
    [28, 305, 650, 87.492621, 187.617459],
    [12, 350, 1050, 47.142844, 605.993947],
  ]) {
    const r = co2Cycle({ high, inlet, hot, comp: 85, turb: 90, eff: 85 });
    close(r.net, net, 0.002);
    close(r.hx.q, q, 0.002);
    close(r.heat, r.net + r.rejected, 1e-7);
    const open = co2Cycle({ high, inlet, hot, comp: 85, turb: 90, eff: 0 });
    assert.equal(open.net, r.net);
    close(open.heat - r.heat, r.hx.q, 1e-7);
  }
  for (const [pressure, cold, cooling, net] of [
    [0.5, 20, 5.645592, 684.629665],
    [0.25, 15, 12.961651, 1606.41188],
    [0.625, 100, 57.323401, 389.878774],
  ]) {
    const r = heliumCycle({
      ratio: 1 / pressure,
      flow: 1,
      cold,
      comp: 70,
      turb: 75,
      eff: 99,
    });
    close(r.cooling, cooling, 0.002);
    close(r.net, net, 0.003);
    close(r.heat, r.net + r.cooling, 1e-7);
  }
});
test("negative output and heat lift remain signed and carry warnings", () => {
  const co2 = supercriticalCO2.solve({
    ...benchDefaults(supercriticalCO2),
    inlet: 355,
    high: 28,
    hot: 650,
    comp: 65,
    turb: 70,
  });
  assert.ok(co2.warning && co2.readings[0].value < 0);
  const he = realHelium.solve({ ...benchDefaults(realHelium), eff: 85 });
  assert.ok(he.warning && he.readings[0].value < 0);
  assert.equal(he.readings.at(-1)?.value, 0);
});
test("all corners of the cycle controls stay on the property tables", () => {
  for (const bench of [realHelium, supercriticalCO2]) {
    const controls = bench.controls.flatMap((group) => group.items);
    for (let i = 0; i < 2 ** controls.length; i++) {
      const p = Object.fromEntries(
        controls.map((c, j) => [c.key, (i >> j) & 1 ? c.max : c.min]),
      );
      for (const check of bench.checks(p))
        assert.ok(check.pass, JSON.stringify(p) + " " + check.detail);
    }
  }
});
