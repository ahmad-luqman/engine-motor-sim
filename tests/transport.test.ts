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
