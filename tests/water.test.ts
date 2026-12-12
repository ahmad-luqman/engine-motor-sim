import assert from "node:assert/strict";
import test from "node:test";
import {
  singlePhase,
  boiling,
  saturation,
  wet,
  atPressure,
} from "../src/sim/water";
function check(x: number, y: number, tol = 6e-9) {
  assert.ok(Math.abs(x / y - 1) < tol, x + " vs " + y);
}
// All six verification points in Tables 5 and 15, using Pa and J.
test("IF97 liquid and vapor properties match the published check states", () => {
  for (const [region, T, MPa, v, h, s, cp] of [
    [1, 300, 3, 0.00100215168, 115331.273, 392.294792, 4173.01218],
    [1, 300, 80, 0.000971180894, 184142.828, 368.563852, 4010.08987],
    [1, 500, 3, 0.001202418, 975542.239, 2580.41912, 4655.80682],
    [2, 300, 0.0035, 39.4913866, 2549911.45, 8522.38967, 1913.00162],
    [2, 700, 0.0035, 92.3015898, 3335683.75, 10174.9996, 2081.41274],
    [2, 700, 30, 0.00542946619, 2631494.74, 5175.40298, 10350.5092],
  ] as const) {
    const a = singlePhase(region, MPa * 1e6, T);
    check(a.v, v);
    check(a.h, h);
    check(a.s, s);
    check(a.cp, cp);
  }
});
test("saturation temperature follows IF97 Table 36", () => {
  check(boiling(1e5), 372.755919);
  check(boiling(1e6), 453.035632);
  check(boiling(1e7), 584.149488);
  assert.throws(() => boiling(400));
  assert.throws(() => saturation(18e6));
});
test("pressure-enthalpy and pressure-entropy inversion recover phase and temperature", () => {
  for (const P of [1e4, 1e5, 1e6, 6e6]) {
    const a = saturation(P);
    for (const key of ["h", "s"] as const) {
      for (const x of [0.13, 0.5, 0.98]) {
        const b = atPressure(a, key, wet(a, x)[key]);
        check(b.quality!, x);
        check(b.T, a.T);
      }
      for (const region of [1, 2] as const) {
        const T = region === 1 ? a.T - 15 : a.T + 125;
        const b = atPressure(a, key, singlePhase(region, P, T)[key]);
        check(b.T, T);
        assert.equal(b.quality, undefined);
      }
    }
  }
});
