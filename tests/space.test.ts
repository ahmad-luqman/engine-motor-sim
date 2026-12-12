import assert from "node:assert/strict";
import test from "node:test";
import { initial, advance, sweep, retune } from "../src/sim/bench";
import {
  machines,
  space,
  gasLab,
  defaults,
  getMachine,
  type Params,
} from "../src/sim/catalog";
import {
  sun,
  charge,
  lightSpeed,
  spaceTable,
  xenonMass,
} from "../src/sim/space";
import { compareAtPoint } from "../src/sim/soak";
import { sample } from "../src/sim/recorder";

const near = (x: number, y: number, tol = 1e-8) =>
  assert.ok(
    Math.abs(x - y) <= tol * Math.max(Math.abs(y), 1e-14),
    x + " vs " + y,
  );
const point = (id: string, overrides: Params = {}) => {
  const m = getMachine(id);
  return initial(m, { ...defaults(m), ...overrides }).r.space!;
};
test("space presets keep atmospheric intake, rotors and airbreathing channels out of the solver", () => {
  for (const m of machines.filter(space)) {
    const p = defaults(m),
      f = initial(m, p);
    assert.equal(f.r.stream, undefined);
    assert.equal(f.r.rpm + f.load, 0);
    const s = f.r.space!;
    assert.equal(s.flux, sun);
    const rows = spaceTable(s, sweep(m, p));
    assert.equal(rows.length, 121);
    for (const row of rows) {
      assert.ok(Object.values(row).every(Number.isFinite));
      assert.ok(!("torque" in row));
    }
    const history = spaceTable(s, [sample(f, p)], true)[0];
    near(history.solid_C!, p.ambient);
    if (gasLab(m)) {
      near(rows[0].sample_K!, 500);
      near(rows[120].sample_K!, 1200);
      const changed = retune(m, { ...p, sampleTemp: 1000 }, f);
      const next = changed.r.space!;
      assert.ok(next.type === "gas" && next.T === 1000);
      assert.equal(changed.time, f.time);
      assert.equal(changed.body.temp, f.body.temp);
    } else {
      near(rows[0].distance_AU!, 0.5);
      near(rows[120].distance_AU!, 3.5);
    }
  }
});
test("solar-electric beam conserves both charge and energy under the ideal assumptions", () => {
  for (const id of ["ion", "hall"]) {
    const a = point(id),
      b = point(id, { distance: 2 }),
      off = point(id, { fraction: 0 });
    assert.ok(a.type === "beam" && b.type === "beam" && off.type === "beam");
    near(a.input, 4 * b.input);
    near(a.force, 4 * b.force);
    near(a.beamCurrent, charge * a.ionRate);
    near(a.output, a.beamCurrent * a.voltage);
    near(a.output, (a.flow * a.ionSpeed ** 2) / 2);
    near(a.force, a.ionSpeed * xenonMass * a.ionRate);
    assert.equal(off.force + off.flow + off.beamCurrent, 0);
  }
});
test("specular photons double face-on force and leave no tangential impulse", () => {
  const a = point("sail", { tilt: 0, reflect: 0 });
  const b = point("sail", { tilt: 0, reflect: 100 });
  const c = point("sail", { tilt: 60, reflect: 100 });
  const d = point("sail", { tilt: 60, reflect: 0 });
  assert.ok(
    a.type === "sail" &&
      b.type === "sail" &&
      c.type === "sail" &&
      d.type === "sail",
  );
  near(a.force, a.incident / lightSpeed);
  near(b.force, 2 * a.force);
  near(c.normal, b.normal / 4);
  near(c.tangential, 0);
  near(d.force, a.force / 2);
  near(d.tangential, d.force * Math.sin(Math.PI / 3));
  near(c.reflected + c.absorbed, c.incident);
});
test("radiating panel obeys Stefan–Boltzmann scaling and material comparison matches live integration", () => {
  const m = getMachine("solid"),
    p = defaults(m),
    f = initial(m, p);
  const far = initial(m, { ...p, distance: 2 });
  near(f.body.heatIn, 4 * far.body.heatIn);
  near(
    (f.body.equilibrium + 273.15) ** 4 - 81,
    4 * ((far.body.equilibrium + 273.15) ** 4 - 81),
  );
  const trials = compareAtPoint(m, p, f, 180);
  const next = advance(m, p, f, 180, 1);
  near(trials[0].rows.at(-1)!.temp, next.body.temp);
  assert.notEqual(trials[1].rows[120].temp, trials[0].rows[120].temp);
  near(advance(m, p, f, 15000, 1).body.temp, f.body.equilibrium);
});
