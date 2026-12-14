import { strict as assert } from "node:assert";
import { test } from "node:test";
import { spawnSync } from "node:child_process";
import { solve, type SolverRequest } from "../src/sim/api";
import { machines } from "../src/sim/catalog";
import { decodeExperiment } from "../src/sim/experiment";
import { benches, decodeLab } from "../src/sim/workshop";

const point = (id: string, parameters?: Record<string, number>) =>
  solve({ version: 1, action: "point", id, parameters }).point;
const describe = (id: string) => solve({ version: 1, action: "describe", id });

test("solver v1 discovers all models and shares control defaults with its point requests", () => {
  const { models } = solve({ version: 1, action: "list" });
  assert.deepEqual(
    models.map((m) => m.id),
    [...machines, ...benches].map((m) => m.id),
  );
  for (const m of models) {
    const d = describe(m.id),
      p = point(m.id);
    assert.deepEqual(d.model, m);
    assert.equal(p.kind, m.kind);
    assert.equal(new Set(d.controls.map((c) => c.key)).size, d.controls.length);
    assert.deepEqual(
      p.parameters,
      Object.fromEntries(d.controls.map((c) => [c.key, c.default])),
      m.id,
    );
    assert.ok(
      p.checks.every((c) => c.pass),
      m.id,
    );
    assert.ok(Object.keys(p.readings).length >= 3);
    assert.ok(
      Object.values(p.readings).every(
        (r) => Number.isFinite(r.value) && typeof r.unit === "string",
      ),
    );
    if (m.kind === "workshop") {
      const { bench, p: restored } = decodeLab(p.link);
      assert.equal(bench?.id, m.id);
      assert.deepEqual(restored, p.parameters);
      assert.equal(
        Object.keys(p.readings).length,
        bench!.solve(restored).readings.length,
        m.id,
      );
    } else {
      const { a, rpm } = decodeExperiment(p.link);
      assert.equal(a.id, m.id);
      assert.deepEqual(
        rpm === undefined ? a.p : { ...a.p, rpm },
        p.parameters,
        m.id,
      );
    }
    assert.deepEqual(point(m.id, p.parameters), p);
  }
});
test("advertised endpoints survive the solver, JSON and versioned share links", () => {
  for (const { id } of solve({ version: 1, action: "list" }).models) {
    for (const { key, min, max } of describe(id).controls) {
      for (const value of [min, max]) {
        const p = point(id, { [key]: value });
        assert.ok(
          p.checks.every((c) => c.pass),
          id + " " + key + "=" + value,
        );
        const saved = JSON.parse(JSON.stringify(p));
        assert.ok(
          Object.values(saved.readings as typeof p.readings).every((q) =>
            Number.isFinite(q.value),
          ),
        );
        if (p.kind === "workshop") {
          const lab = decodeLab(saved.link);
          assert.deepEqual(lab.p, p.parameters);
          assert.equal(
            Object.keys(p.readings).length,
            lab.bench!.solve(lab.p).readings.length,
          );
        } else {
          const { a, rpm } = decodeExperiment(saved.link);
          assert.deepEqual(
            rpm === undefined ? a.p : { ...a.p, rpm },
            p.parameters,
          );
        }
      }
    }
  }
});

test("a governed propeller uses Mach and the pump uses cycles per minute", () => {
  for (const [id, key] of [
    ["prop", "mach"],
    ["newcomen", "rate"],
    ["sail", "distance"],
    ["i4", "rpm"],
  ]) {
    assert.equal(describe(id).axis, key);
    if (key !== "rpm")
      assert.throws(() => point(id, { rpm: 0 }), /shaft speed/);
  }
  const p = point("i4", { cut: 3, rpm: 3600 });
  assert.equal(p.readings.torque.unit, "N·m");
  assert.equal(p.readings.torque.value.toFixed(2), "40.81");
  assert.equal(p.readings.power.unit, "W");
  assert.equal(p.readings.fuel.unit, "kg/s");
  assert.equal(p.readings.efficiency.unit, "1");
  assert.equal(p.readings.rpm.value, 3600);
  assert.equal(
    point("custom-inline-petrol-0-1.3.4.2", { rpm: 2000 }).readings.rpm.value,
    2000,
  );
});
test("both ship drives give the same speed and shaft power at the shared setting", () => {
  const p = { rpm: 90, pitch: 90 };
  const diesel = point("ship-diesel", p),
    electric = point("nuclear-electric-ship", p);
  for (const key of ["Ship speed", "Shaft power", "Propeller thrust"]) {
    assert.deepEqual(diesel.readings[key], electric.readings[key]);
  }
  assert.equal(diesel.readings["Ship speed"].value.toFixed(3), "11.604");
  assert.equal(diesel.readings["Ship speed"].unit, "kn");
  assert.equal(electric.readings["Shaft power"].unit, "MW");
  assert.ok(point("nuclear-electric-ship", { heat: 10 }).warning);
});
test("sweeps keep input order and duplicates and return independent points", () => {
  const id = "research-submersible",
    parameters = Object.freeze({ density: 1025 });
  const values = Object.freeze([700, 600, 700, 800]);
  const { points } = solve({
    version: 1,
    action: "sweep",
    id,
    parameters,
    control: "ballast",
    values,
  });
  assert.deepEqual(
    points,
    values.map((ballast) => point(id, { ...parameters, ballast })),
  );
  assert.equal(points[0].readings["Hover power"].value, 0);
  assert.equal(
    points[1].readings["Survey endurance"].value.toFixed(2),
    "16.47",
  );
  points[0].parameters.ballast = 50;
  assert.equal(points[2].parameters.ballast, 700);
  const shaft = solve({
    version: 1,
    action: "sweep",
    id: "pmsm",
    control: "rpm",
    values: [0, 1200],
  });
  assert.deepEqual(
    shaft.points.map((p) => p.readings.rpm.value),
    [0, 1200],
  );
});
test("invalid requests fail before a partial sweep can be returned", () => {
  const bad = (input: unknown) => solve(input as SolverRequest);
  for (const input of [
    null,
    {},
    [],
    { version: 2, action: "list" },
    { version: 1, action: "get" },
    { version: 1, action: "list", id: "i4" },
    { version: 1, action: "point", id: "i4", parameters: null },
    { version: 1, action: "point", id: "i4", parameters: { rpm: "5" } },
  ])
    assert.throws(() => bad(input));
  assert.throws(() => point("typo"), /Unknown/);
  assert.throws(() => point("ship-diesel", { unknown: 10 }), /Unknown/);
  assert.throws(() => point("i4", { ambient: NaN }), /finite/);
  assert.throws(() => point("i4", { cut: 16 }), /mask/);
  assert.throws(() => point("i4", { rpm: -10 }), /Speed/);
  const sweep = {
    version: 1,
    action: "sweep",
    id: "centrifugal-pump",
    control: "speed",
    values: [1080, 1085],
  } as const;
  assert.throws(() => solve(sweep), /Sample 2.*steps of 10/);
  assert.throws(
    () => solve({ ...sweep, parameters: { speed: 1080 } }),
    /only in sweep/,
  );
  for (const values of [[], [Infinity], new Array<number>(2)])
    assert.throws(() => solve({ ...sweep, values }), /finite/);
});
test("JSON adapter accepts one argument or stdin and keeps errors off stdout", () => {
  const run = (args: string[], input = "") =>
    spawnSync(
      process.execPath,
      ["--import", "tsx", "scripts/solver.ts", ...args],
      { encoding: "utf8", input },
    );
  const req = JSON.stringify({
    version: 1,
    action: "point",
    id: "ship-diesel",
  });
  const arg = run([req]),
    stdin = run([], req);
  assert.equal(arg.status, 0);
  assert.equal(stdin.status, 0);
  assert.equal(stdin.stdout, arg.stdout);
  assert.deepEqual(JSON.parse(arg.stdout).point, point("ship-diesel"));
  const invalid = run([], JSON.stringify({ version: 42, action: "list" }));
  assert.equal(invalid.status, 1);
  assert.equal(invalid.stdout, "");
  assert.match(JSON.parse(invalid.stderr).error, /version 1/);
});
