import test from "node:test";
import assert from "node:assert/strict";
import { getMachine, defaults } from "../src/sim/catalog";
import { roadDefaults } from "../src/sim/roadPlan";
import { roadRun, roadIndex, roadPoint } from "../src/sim/road";
import {
  decodeExperiment,
  encodeExperiment,
  preset,
} from "../src/sim/experiment";
import { initial, advance } from "../src/sim/bench";
const m = getMachine("i4"),
  p = { ...defaults(m), throttle: 100 };
const near = (actual: number, target: number, tolerance: number) =>
  assert.ok(
    Math.abs(actual - target) <= tolerance,
    actual + " differs from " + target,
  );
test("all rolling starts match the time, fuel and distance checks and close the energy balance", () => {
  for (const [grade, ratio, seconds, metres, grams] of [
    [0, 5, 7.33, 122.6, 21.92],
    [0, 8, 5.05, 85.6, 23.62],
    [4, 5, 9.76, 163.4, 29.22],
    [4, 8, 6.04, 102.8, 28.32],
  ]) {
    const run = roadRun(m, p, { ...roadDefaults(), ratio, grade });
    assert.equal(run.status, "complete");
    const f = run.rows.at(-1)!;
    near(f.speed_kmh, 80, 1e-7);
    near(f.time_s, seconds, 0.01);
    near(f.fuel_g, grams, 0.02);
    near(f.distance_m, metres, 0.1);
    near(f.elevation_m, metres * Math.sin(Math.atan(grade / 100)), 0.01);
    assert.ok(f.transmission_J > 0 && f.vehicle_J > 0 && f.shaft_J > 0);
    for (const row of run.rows) {
      near(row.residual_J, 0, 1e-6);
      near(row.transferred_J, row.vehicle_J + row.road_J, 1e-6);
    }
  }
});
test("equal-distance trips cruise at the target to the same endpoint", () => {
  for (const ratio of [5, 8]) {
    const run = roadRun(m, p, {
      ...roadDefaults(),
      ratio,
      grade: 4,
      trip: 300,
    });
    const f = run.rows.at(-1)!;
    assert.equal(run.status, "complete");
    near(f.speed_kmh, 80, 1e-7);
    near(f.distance_m, 300, 1e-7);
    near(f.residual_J, 0, 1e-5);
    assert.ok(f.throttle_pct < 100);
  }
});
test("unreachable pulls and speed limits do not invent an arrival", () => {
  assert.equal(
    roadRun(m, p, { ...roadDefaults(), ratio: 12 }).status,
    "speed limit",
  );
  assert.equal(
    roadRun(m, { ...p, cut: 15 }, roadDefaults()).status,
    "unreachable",
  );
  assert.equal(
    roadRun(m, p, { ...roadDefaults(), ratio: 3, grade: 20 }).status,
    "unreachable",
  );
  assert.equal(
    roadRun(m, p, { ...roadDefaults(), trip: 100 }).status,
    "short trip",
  );
  assert.throws(() => roadRun(getMachine("prop"), p, roadDefaults()));
});

test("a replay is independent of frame rate and can branch from one warm piston", () => {
  const plan = {
    ...roadDefaults(175),
    grade: 4,
    edits: [
      { time_s: 1.237, throttle_pct: 70, cooling_W_m2K: 320 },
      { time_s: 2.5, throttle_pct: 100, cooling_W_m2K: 440 },
    ],
  };
  const e = { ...preset(m, p), lab: "road" as const, road: plan };
  const replay = decodeExperiment(encodeExperiment(e));
  assert.deepEqual(replay, e);
  const a = roadRun(m, p, plan);
  assert.equal(a.applied, 2);
  const t = a.rows[roadIndex(a, 1.237)];
  near(t.time_s, 1.237, 1e-12);
  assert.equal(t.throttle_pct, 70);
  assert.equal(a.rows[0].crown_C, 175);
  const b = roadRun(m, p, {
    ...plan,
    edits: plan.edits.map((edit) => ({ ...edit, cooling_W_m2K: 1900 })),
  });
  assert.equal(a.rows[0].crown_C, b.rows[0].crown_C);
  assert.ok(a.rows.at(-1)!.crown_C > b.rows.at(-1)!.crown_C);
  near(a.rows.at(-1)!.fuel_g, b.rows.at(-1)!.fuel_g, 1e-12);
  const play = (hz: number) => {
    const run = roadRun(m, replay.a.p, replay.road!);
    const frames = [];
    for (let i = 0; i <= hz * 20; i++) {
      const row = run.rows[roadIndex(run, i / hz)];
      if (i % hz === 0) frames.push(row);
    }
    return frames;
  };
  assert.deepEqual(play(15), play(120));
});
test("pinned runs restore independent controls, edits and temperatures on the road and map", () => {
  const trial = {
    ...preset(m, { ...p, ambient: 35, boost: 1.2 }),
    road: { ...roadDefaults(175), ratio: 8, grade: 4 },
    reference: {
      initial: { ...defaults(m), cooling: 600, cut: 1 },
      plan: {
        ...roadDefaults(125),
        trip: 300,
        edits: [
          { time_s: 2, throttle_pct: 100, cooling_W_m2K: 900 },
          { time_s: 4.5, throttle_pct: 85, cooling_W_m2K: 460 },
        ],
      },
    },
  };
  for (const lab of ["road", "map"] as const) {
    const e = { ...trial, lab };
    assert.deepEqual(decodeExperiment(encodeExperiment(e)), e);
  }
  const fresh = decodeExperiment("#i4?v=1&d=1&lab=road&ambient=35&ref.ratio=8");
  assert.equal(fresh.road!.wall, 35);
  assert.equal(fresh.reference!.plan.wall, defaults(m).ambient);
  assert.throws(() => encodeExperiment({ ...trial, road: undefined }));
  assert.throws(() => decodeExperiment("#i4?v=1&d=1&ref.ratio=5"));
});
test("drive samples reopen at the same rpm, fractional cruise throttle and bulk piston temperature", () => {
  const road = {
    ...roadDefaults(175),
    grade: 4,
    trip: 300,
    edits: [{ time_s: 2.135, throttle_pct: 95, cooling_W_m2K: 560 }],
  };
  const run = roadRun(m, p, road);
  assert.equal(run.status, "complete");
  assert.ok(!Number.isInteger(run.rows.at(-1)!.throttle_pct));
  for (const at of [0, 2.135, 5, 60]) {
    const map = { ...preset(m, p), lab: "map" as const, road, at };
    assert.deepEqual(decodeExperiment(encodeExperiment(map)), map);
    const sample = run.rows[roadIndex(run, at)];
    const point = roadPoint(p, sample);
    const bench = { ...preset(m, point.p), rpm: point.rpm, crown: point.crown };
    const saved = decodeExperiment(encodeExperiment(bench));
    const f = initial(m, saved.a.p, saved);
    assert.equal(saved.a.p.throttle, sample.throttle_pct);
    assert.equal(saved.a.p.cooling, sample.cooling_W_m2K);
    assert.equal(f.r.rpm, sample.rpm);
    near(f.r.torque, sample.torque_Nm, 1e-9);
    near(f.body.temp, sample.crown_C, 1e-9);
    for (const piston of f.pistons!) near(piston.temp, sample.crown_C, 1e-9);
  }
});
test("a brief fuel lift permits back-driving with nonnegative transmission loss", () => {
  const r = roadRun(m, p, {
    ...roadDefaults(),
    edits: [
      { time_s: 0.4, throttle_pct: 0, cooling_W_m2K: 740 },
      { time_s: 1.15, throttle_pct: 100, cooling_W_m2K: 740 },
    ],
  });
  assert.equal(r.status, "complete");
  assert.ok(r.rows.some((row) => row.wheel_N < 0));
  for (const [i, row] of r.rows.entries()) {
    if (i) assert.ok(row.transmission_J >= r.rows[i - 1].transmission_J);
    near(row.residual_J, 0, 1e-6);
  }
});
test("the default brake and the dynamometer expose shaft energy independently of visualization speed", () => {
  const start = initial(m, p);
  const a = advance(m, p, start, 0.3, 1 / 128),
    b = advance(m, p, start, 0.3, 1);
  assert.ok(a.shaft!.transferred_J > 0);
  assert.deepEqual(a.shaft, b.shaft);
  near(a.shaft!.reflected_kg_m2, 0, 1e-12);
  near(a.shaft!.opposing_Nm, a.load, 1e-12);
  const held = advance(m, p, initial(m, p, { rpm: 3600 }), 0.4, 1);
  near(held.shaft!.transferred_J, held.r.power * 0.4, 1e-9);
});
test("reject invalid road inputs, mixed operating modes and unordered records", () => {
  const start = "#i4?v=1&d=1&lab=road&";
  for (const key of [
    "grade=22",
    "ratio=0",
    "trip=10",
    "edits=2:50:800,1:50:740",
    "edits=1:99:0",
    "rpm=3600",
    "start=1000",
    "wall=NaN",
    "ref.cooling=740",
    "ref.ratio=8&ref.ratio=5",
    "ref.ratio=8&ref.boost=120",
    "ref.ratio=8&ref.rpm=3000",
    "ref.ratio=8&ref.edits=2:75:740,1:30:520",
  ])
    assert.throws(() => decodeExperiment(start + key));
  assert.throws(() => decodeExperiment("#i4?v=1&d=1&ratio=3"));
  assert.throws(() => decodeExperiment("#fan?v=1&d=1&lab=road"));
  for (const options of [
    "at=0",
    "lab=map&at=5",
    "lab=map&ratio=8&at=-0.001",
    "lab=map&ratio=5&at=2&cell=35",
    "lab=road&at=2",
    "crown=2600",
    "throttle=100.1",
    "crown=170&compare=i4&rpm=3200",
  ])
    assert.throws(() => decodeExperiment("#i4?v=1&d=1&" + options));
  assert.throws(() => decodeExperiment("#fan?v=1&d=1&crown=120"));
  assert.throws(() => decodeExperiment("#fan?v=1&d=1&throttle=50.5"));
});
test("a road simulation also checks its reflected mass against direct longitudinal forces", () => {
  const r = roadRun(m, p, roadDefaults());
  const s = r.rows[0];
  const k = 5 / 0.31;
  near(s.reflected_kg_m2, 1400 / (k * k * 0.93), 1e-10);
  near(s.opposing_Nm, s.road_N / (k * 0.93), 1e-9);
  near(s.speed_rad_s, (k * 40) / 3.6, 1e-10);
});
