import test from "node:test";
import { strict as assert } from "node:assert";
import {
  defaults,
  getMachine,
  machines,
  combustionEngine,
} from "../src/sim/catalog";
import { initial, evaluate } from "../src/sim/bench";
import { helium, port } from "../src/sim/transport";
import { rpmRad, rad } from "../src/sim/common";

function near(x: number, y: number, tol = 1e-7) {
  assert.ok(Math.abs(x - y) <= tol, x + " vs " + y);
}
test("every cylinder and rotor conserves intake and exhaust mass over its period", () => {
  for (const m of machines.filter(combustionEngine)) {
    const p = defaults(m);
    for (const cut of m.kind === "rotary" ? [0] : [0, 5, (1 << m.n) - 1]) {
      p.cut = cut & ((1 << m.n) - 1);
      const r = initial(m, p).r;
      const period = m.kind === "rotary" ? 360 : 720;
      for (const intake of [true, false]) {
        let average = 0;
        for (let i = 0; i < m.n; i++) {
          let mean = 0;
          for (let a = 0; a < period; a += 0.25) {
            const x = port(m, p, r, a + 0.125, i, intake);
            mean += x.flow / (period * 4);
            assert.ok(x.flow >= 0 && x.progress >= 0 && x.progress <= 1);
          }
          if (intake || p.cut & (1 << i)) near(mean, r.stream!.air / m.n, 1e-7);
          average += mean;
        }
        near(average, intake ? r.stream!.air : r.stream!.out, 3e-7);
      }
    }
  }
});
test("helium transfer follows the mass derivative at both ends and sums to zero over a cycle", () => {
  const m = getMachine("alpha"),
    p = defaults(m),
    r = evaluate(m, p, 1200);
  const at = (a: number) => helium(m, p, r, a);
  let sum = 0;
  for (let i = 0; i < 360; i++) {
    const h = at(i),
      before = at(i - 0.001),
      after = at(i + 0.001),
      dt = (0.002 * rad) / (r.rpm * rpmRad);
    near(h.pressure, r.cycle[i].pressure);
    near(
      h.cold + h.hot + h.regen,
      r.details.find((v) => v[0] === "Helium charge")![1] / 1000,
      1e-12,
    );
    near(h.hotOut, (before.hot - after.hot) / dt, 1e-9);
    near(h.coldIn, (after.cold - before.cold) / dt, 1e-9);
    near(h.hotOut - h.coldIn, (after.regen - before.regen) / dt, 1e-9);
    sum += h.transfer;
  }
  near(sum, 0, 1e-11);
  near(helium(m, p, evaluate(m, p, 0), 22).transfer, 0);
});

import { chamberFlow, flowTable, stationFlow } from "../src/sim/flowLab";
import { turbine } from "../src/sim/catalog";
test("per-port diagnostics retain motored exhaust and phase across a rotor cycle", () => {
  const m = getMachine("i4"),
    p = { ...defaults(m), cut: 1 },
    r = evaluate(m, p, 3600);
  const one = chamberFlow(m, p, r, 0),
    two = chamberFlow(m, p, r, 1);
  assert.ok(
    one[0].exhaust_C < one[0].collector_C &&
      two[0].exhaust_C > two[0].collector_C,
  );
  near(one[0].pressure_bar, one[720].pressure_bar);
  const rotary = getMachine("r2"),
    q = defaults(rotary),
    r2 = evaluate(rotary, q, 3100);
  const face1 = chamberFlow(rotary, q, r2, 0),
    face3 = chamberFlow(rotary, q, r2, 2);
  near(face1[720].chamber_C, face3[0].chamber_C);
  near(face1[90].intake_g_s, face3[90].intake_g_s);
});
test("station energy accounts for burner heat, spool work, bypass and both static nozzles", () => {
  for (const m of machines.filter(turbine)) {
    const p = defaults(m),
      r = initial(m, p).r;
    const core = stationFlow(p, r);
    const at = (label: string) => core.find((x) => x.station === label)!;
    near(at("Burner").change_kW, (0.99 * r.input) / 1000);
    near(at("Core exit").change_kW, 0, 1e-6);
    near(at("Diffuser").change_kW, 0, 1e-8);
    if (m.kind !== "ramjet") {
      const fan = m.kind === "turbofan";
      const increment = fan
        ? at("Fan").change_kW + stationFlow(p, r, true)[2].change_kW
        : 0;
      near(
        at("Compressor").change_kW + increment,
        -0.99 * at("Core turbine").change_kW,
      );
      if (fan) near(stationFlow(p, r, true).at(-1)!.change_kW, 0);
      if (m.kind === "turboprop" || m.kind === "turboshaft")
        near(-at("Free turbine").change_kW * 0.98, r.power / 1000);
    }
    const stopped = evaluate(m, { ...p, throttle: 0 }, 0);
    assert.ok(
      flowTable(m, p, stopped).every(
        (x) => "energyRate_kW" in x && x.energyRate_kW === 0,
      ),
    );
  }
});
