import test from "node:test";
import assert from "node:assert/strict";
import { getMachine, defaults, displacement } from "../src/sim/catalog";
import {
  position,
  burn,
  chemistry,
  combustion,
  stirling,
} from "../src/sim/thermal";
import { motor } from "../src/sim/electric";
const close = (x: number, y: number, tol = 1e-6) =>
  assert.ok(Math.abs(x - y) < tol, x + " ≠ " + y);
const m = getMachine("i4"),
  p = defaults(m);
test("exact dead centers and displacement", () => {
  close(position(180, 86, 145), 86);
  close(position(360, 86, 145), 0);
  close(displacement(m, p), 1.99823, 0.0001);
});
test("oxygen demand and mass balance including rich residual fuel", () => {
  for (const fuel of [0, 1, 2, 3]) {
    const mix = chemistry(m, { ...p, fuel, lambda: 0.8 });
    close(mix.co2 + mix.water, 0.8 * (1 + (mix.oxygen * 31.998) / mix.molar));
  }
  close(chemistry(m, { ...p, fuel: 3 }).stoich, 34.06, 0.05);
});
test("Wiebe endpoints and motored compression", () => {
  close(burn(338, 340, 40), 0);
  close(burn(380, 340, 40), 1);
  const { cycle, torque } = combustion(m, { ...p, throttle: 0 }, 3000);
  close(cycle[360].pressure / cycle[180].pressure, p.cr ** 1.32);
  close(cycle[540].pressure, cycle[180].pressure);
  assert.ok(torque < 0);
});
test("work agrees with direct loop integral and converges under refinement", () => {
  const a = combustion(m, p, 3200),
    b = combustion(m, p, 3200, 0.25);
  const area = b.cycle.reduce((sum, v, i, arr) => {
    const prev = arr[i - 1] ?? v;
    return sum + 0.5 * (prev.pressure + v.pressure) * (v.volume - prev.volume);
  }, 0);
  close(area, b.details[2][1], 0.1);
  close(a.torque / b.torque, 1, 0.01);
});
test("ideal regenerator approaches Carnot before friction", () => {
  const s = getMachine("alpha"),
    q: Record<string, number> = { ...defaults(s), regen: 100 };
  const r = stirling(s, q, 1000);
  close(r.details[0][1] / r.details[1][1], 1 - q.cold / q.hot, 0.0001);
});
test("DC and PMSM steady power balance", () => {
  for (const id of ["dc", "pmsm", "bldc", "induction"]) {
    const machine = getMachine(id),
      r = motor(machine, defaults(machine), 1100, 25);
    const drag = r.details.find(([name]) => name === "Mechanical loss")![1];
    close(r.input, r.power + r.heat + drag);
  }
});
test("induction torque reverses through synchronous speed", () => {
  const ac = getMachine("induction"),
    q = defaults(ac);
  close(motor(ac, q, 1500, 20).current, 0);
  assert.ok(motor(ac, q, 1550, 20).power < 0);
});

import { cycleTrace } from "../src/sim/traces";
test("cutout keeps pumping and friction while removing the selected pulse", () => {
  const full = combustion(m, p, 3200),
    q = { ...p, cut: 1 };
  const cut = combustion(m, q, 3200),
    all = combustion(m, { ...q, cut: 15 }, 3200);
  close(cut.input / full.input, 0.75);
  close(cut.torque, 0.75 * full.torque + 0.25 * all.torque);
  assert.equal(cut.cycle[410].burn, 0);
  assert.ok(cut.cylinders![2][410].burn > 0.95);
  assert.ok(all.torque < 0);
  const trace = cycleTrace(m, q, cut);
  close(
    trace.reduce((sum, row) => sum + row.torque, 0) / trace.length,
    cut.torque,
  );
  assert.ok(trace[405].torque < trace[585].torque);
});

import { advance, initial } from "../src/sim/bench";
test("a low-inertia, boosted V12 settles instead of alternating between stops", () => {
  const machine = getMachine("v12"),
    q = {
      ...defaults(machine),
      inertia: 0.005,
      throttle: 100,
      load: 50,
      stroke: 130,
      bore: 135,
      boost: 1.5,
    };
  const f = advance(machine, q, initial(machine, q), 0.3, 1);
  assert.ok(f.r.rpm > 1000 && f.r.rpm < 1.1 * machine.limit);
  close(f.r.torque, f.load, 0.1);
});
test("high slip stiffness cannot launch the rotor past synchronous speed", () => {
  const machine = getMachine("induction"),
    q = {
      ...defaults(machine),
      inertia: 0.005,
      throttle: 100,
      load: 50,
      freq: 20,
      pairs: 5,
      voltage: 480,
      rotorR: 0.15,
    };
  const f = advance(machine, q, initial(machine, q), 0.05, 1);
  assert.ok(f.r.rpm < 240 && f.r.rpm > 239);
});
test("disabling every cylinder allows the crankshaft to stop", () => {
  const q = { ...p, cut: 15 };
  close(advance(m, q, initial(m, q), 5, 1).r.rpm, 0);
});

import { products } from "../src/sim/thermal";
test("wet exhaust mass balance spans lean, rich, oxygenated and hydrogen fuels", () => {
  for (const fuel of [0, 1, 2, 3, 4]) {
    const mix = chemistry(m, { ...p, fuel });
    for (const lambda of [0.7, 1, 1.5]) {
      const air = mix.stoich * lambda;
      const gas = products(mix, air, 1);
      close(
        Object.values(gas).reduce((a, b) => a + b, 0),
        air + 1,
      );
      if (lambda < 1) close(gas.oxygen, 0);
      else close(gas.unburned, 0);
      if (fuel === 3) close(gas.co2, 0);
    }
  }
});
test("cutout air mixes with the exhaust after burning", () => {
  const rich = { ...p, lambda: 0.85 };
  const lit = combustion(m, rich, 3000).exhaust!,
    cut = combustion(m, { ...rich, cut: 1 }, 3000).exhaust!;
  close(lit.oxygen, 0);
  assert.ok(cut.oxygen > 0);
  close(cut.unburned, 0.75 * lit.unburned);
});
