import test from "node:test";
import { strict as assert } from "node:assert";
import {
  benchReport,
  plotTable,
  validateBench,
} from "../src/sim/workshop/report";
import {
  benchDefaults,
  families,
  type Bench,
  type Params,
  type Shape,
} from "../src/sim/workshop/types";

// Each control is taken to both ends of its range while the others stay
// at their defaults. A bench must stay finite and keep its physics checks.
function settings(b: Bench) {
  const base = benchDefaults(b);
  const cases: [string, Params][] = [["defaults", base]];
  for (const c of b.controls.flatMap((s) => s.items))
    for (const v of [c.min, c.max])
      if (v !== c.value) cases.push([`${c.key}=${v}`, { ...base, [c.key]: v }]);
  return cases;
}

function coordinates(s: Shape) {
  if (s.type === "path") return s.points.flat();
  if (s.type === "circle") return [...s.at, s.r];
  if (s.type === "arrow") return [...s.from, ...s.to];
  return [...s.at, s.size ?? 5];
}

// The contract every bench must meet. Import this from a slice's own test
// file to verify benches without loading the whole registry.
export function verifyBench(b: Bench) {
  test(`${b.id} stays finite and passes its checks across each control`, () => {
    assert.match(b.id, /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/);
    assert.ok(families.includes(b.family), b.id);
    assert.match(b.source.url, /^https:\/\//);
    assert.ok(b.question.endsWith("?"), b.id + " asks a question");
    assert.ok(b.limits.length >= 2, b.id + " states its limits");
    for (const [name, p] of settings(b)) {
      const at = `${b.id} at ${name}`;
      validateBench(b, p);
      const { readings } = b.solve(p);
      assert.ok(readings.length >= 3, at);
      for (const r of readings)
        assert.ok(Number.isFinite(r.value), `${at}: ${r.label}`);
      const plots = b.plots(p);
      assert.ok(plots.length >= 1 && plots.length <= 3, at);
      for (const plot of plots) {
        const xs = plot.lines[0].points.map((v) => v.x);
        assert.ok(xs.length >= 2 && xs.at(-1)! > xs[0], `${at}: ${plot.title}`);
        // Labels become CSV column headers.
        assert.doesNotMatch(
          [plot.axis, plot.unit, ...plot.lines.map((l) => l.label)].join(""),
          /,/,
          `${at}: ${plot.title} has a comma in a label`,
        );
        for (const l of plot.lines) {
          assert.equal(l.points.length, xs.length, `${at}: ${l.label}`);
          l.points.forEach((v, i) => {
            assert.equal(v.x, xs[i], `${at}: ${l.label} shares the x grid`);
            assert.ok(Number.isFinite(v.y), `${at}: ${l.label} at ${v.x}`);
          });
        }
        if (plot.marker) assert.ok(Number.isFinite(plot.marker.x), at);
        assert.ok(plotTable(plot).length === xs.length);
      }
      for (const phase of [0, 0.25, 0.5, 0.999]) {
        const shapes = b.draw(p, phase);
        assert.ok(shapes.length > 3, at);
        for (const s of shapes)
          for (const v of coordinates(s))
            assert.ok(Math.abs(v) <= 130, `${at}: ${s.type} at phase ${phase}`);
      }
      const checks = b.checks(p);
      assert.ok(checks.length >= 2, at);
      for (const c of checks)
        assert.ok(c.pass, `${at}: ${c.claim} — ${c.detail}`);
      assert.doesNotMatch(
        JSON.stringify(benchReport(b, p)),
        /NaN|Infinity|undefined/,
        at,
      );
    }
  });
}
