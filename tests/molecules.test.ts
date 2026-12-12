import test from "node:test";
import assert from "node:assert/strict";
import {
  gasSample,
  species,
  speedDensity,
  fractionBelow,
  distribution,
  R,
} from "../src/sim/molecules";

const near = (a: number, b: number, tol = 1e-6) =>
  assert.ok(Math.abs(a - b) < tol, a + " vs " + b);
test("NIST standard gas heat capacities at 1000 K and fit range", () => {
  for (const [i, reference] of [41.266, 54.305, 32.692].entries())
    near(gasSample(i, 1000).cp, reference, 0.002);
  assert.throws(() => gasSample(4, 620));
  assert.throws(() => gasSample(0, 499));
  assert.throws(() => gasSample(1, 1200.5));
  assert.throws(() => gasSample(1, NaN));
});
test("Shomate enthalpy and standard entropy derivatives recover Cp", () => {
  for (const i of species.keys())
    for (const t of [501, 800, 1199]) {
      const a = gasSample(i, t - 0.01),
        b = gasSample(i, t + 0.01),
        x = gasSample(i, t);
      near(x.cp, (1000 * (b.enthalpy - a.enthalpy)) / 0.02);
      near(x.cp, (t * (b.entropy - a.entropy)) / 0.02);
      near(x.cp - x.cv, R);
      assert.ok(x.cv > 0 && x.gamma > 1);
    }
});
test("Maxwell distribution normalizes and recovers both tabulated moments", () => {
  for (const i of species.keys())
    for (const t of [500, 1200]) {
      const x = gasSample(i, t);
      let area = 0,
        mean = 0,
        square = 0;
      for (let v = 0; v < 9000; v += 2) {
        const w = 2 * speedDensity(x.mode, v);
        area += w;
        mean += w * v;
        square += w * v * v;
      }
      near(area, 1);
      near(mean, x.mean);
      near(Math.sqrt(square), x.rms);
      assert.ok(x.mode < x.mean && x.mean < x.rms);
      near((x.mass * x.rms ** 2) / 2e6, x.translation);
    }
  assert.ok(gasSample(0, 500).mean > gasSample(1, 500).mean);
  assert.equal(distribution(800).length, 201);
});
test("cumulative probabilities match integrated gas speed densities through the tail", () => {
  for (const T of [500, 850, 1200])
    for (const gas of species.keys()) {
      const u = gasSample(gas, T).mode;
      near(fractionBelow(u, -1), 0);
      near(fractionBelow(u, u), 0.42759329552912, 1e-12);
      let area = 0;
      for (let v = 0; v <= 4000; v++) {
        if (v % 20 === 0) near(fractionBelow(u, v), area, 1e-10);
        area +=
          (speedDensity(u, v) +
            4 * speedDensity(u, v + 0.5) +
            speedDensity(u, v + 1)) /
          6;
      }
      near(fractionBelow(u, 10 * u), 1);
    }
});
