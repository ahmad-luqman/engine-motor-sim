import { contours } from "../src/sim/contours";
import { strict as assert } from "node:assert";
import test from "node:test";
import { defaults, getMachine } from "../src/sim/catalog";
import { operatingMap, mapTable, sensitivity } from "../src/sim/maps";
import { mapWidth, nearestMapCell, mapSetup } from "../src/sim/mapSpec";
import {
  decodeExperiment,
  encodeExperiment,
  preset,
} from "../src/sim/experiment";
import { initial, sweep } from "../src/sim/bench";
test("the full inline-four map masks 273 cells, preserving zero and negative power", () => {
  const m = getMachine("i4"),
    p = defaults(m);
  const map = operatingMap(m, p);
  const rows = mapTable(map);
  assert.equal(rows.length, 2541);
  assert.equal(rows.filter((row) => row.bsfc_g_kWh === null).length, 273);
  assert.ok(
    rows.every((row) =>
      row.power_kW! > 0 ? row.bsfc_g_kWh! > 0 : !!row.unavailable,
    ),
  );
  const line = sweep(m, p);
  line.forEach((pt, i) => {
    const c = map.cells[13 * mapWidth + i];
    assert.equal(c.x, pt.x);
    assert.equal(c.torque, pt.torque);
    assert.equal(c.values.power_kW, pt.power);
  });
  assert.equal(
    sensitivity(m, p, map.cells[13 * mapWidth + 60], "bsfc_g_kWh").samples
      .length,
    2,
  );
  const disabled = operatingMap(m, { ...p, cut: 15 });
  assert.ok(disabled.cells.every((c) => c.values.bsfc_g_kWh === null));
  assert.throws(() => operatingMap(getMachine("prop"), p));
});
test("torque projections omit plateaus and preserve the stated winding temperature", () => {
  const m = getMachine("pmsm"),
    p = defaults(m);
  const hot = operatingMap(m, p, 110);
  const cool = operatingMap(m, p, 20);
  assert.equal(hot.winding, 110);
  assert.ok(hot.cells.some((c) => c.unique));
  assert.ok(hot.cells.some((c) => !c.unique));
  const index = 60 + 10 * mapWidth;
  assert.ok(
    hot.cells[index].values.efficiency_pct! <
      cool.cells[index].values.efficiency_pct!,
  );
  const held = initial(m, { ...p, throttle: 50 }, { rpm: 6250, winding: 110 });
  assert.equal(held.r.torque, hot.cells[index].torque);
  assert.equal(held.body.temp, 110);
});
test("a turbofan has useful static thrust, and marine net output excludes the feed pump", () => {
  const fan = getMachine("fan"),
    marine = getMachine("marine");
  const f = operatingMap(fan, defaults(fan)),
    steam = operatingMap(marine, defaults(marine));
  assert.ok(Math.abs(f.cells[0].values.thrust_N! - 128386) < 1);
  assert.equal(f.cells[0].reason, "");
  // A severe inlet loss can still leave too little total pressure.
  const losses = operatingMap(fan, { ...defaults(fan), recovery: 65 });
  assert.equal(losses.cells[0].values.thrust_N, null);
  assert.match(losses.cells[0].reason, /Insufficient/);
  assert.equal(f.cells[2 * mapWidth].x, 0);
  assert.ok(f.cells[2 * mapWidth].values.thrust_N! > 0);
  assert.ok(losses.cells.some((c) => c.values.thrust_N !== null));
  assert.equal(f.def.x.key, "mach");
  const e = preset(fan);
  e.a.p.mach = f.cells[1].x;
  assert.deepEqual(decodeExperiment(encodeExperiment(e)), e);
  const r = steam.cells[1270].values;
  assert.ok(Math.abs(r.power_kW! - r.pump_kW! - r.net_kW!) < 1e-10);
  assert.equal(steam.cells.at(-1)!.y, 80);
});
test("map links validate cell, supported projections and machine-specific quantities", () => {
  const hash =
    "#pmsm?v=1&d=1&lab=map&metric=efficiency_pct&projection=torque&cell=1250&winding=90";
  const e = decodeExperiment(hash);
  assert.equal(e.cell, 1250);
  assert.deepEqual(decodeExperiment(encodeExperiment(e)), e);
  for (const change of [
    "cell=2541",
    "cell=0.5",
    "metric=steam_kg_s",
    "winding=230",
    "projection=power",
    "rpm=30",
  ])
    assert.throws(() => decodeExperiment("#pmsm?v=1&d=1&lab=map&" + change));
});

test("contours stop before empty cells and never join opposite sides of a hole", () => {
  const values = [0, 0, null, 0, 0, 2, 2, 2, 2, 2];
  assert.deepEqual(contours(values, 5, 1), [
    [
      { x: 1, y: 0.5 },
      { x: 0, y: 0.5 },
    ],
    [
      { x: 4, y: 0.5 },
      { x: 3, y: 0.5 },
    ],
  ]);
  assert.equal(contours([0, 2, 2, 0], 2, 1).length, 2);
  assert.deepEqual(contours([null, null, null, null], 2, 0), []);
});

test("default and explicit map cursors select exactly the same points as the grid", () => {
  for (const id of ["fan", "marine", "pmsm", "i4"]) {
    const m = getMachine(id),
      p = defaults(m);
    const grid = operatingMap(m, p),
      { x, y } = grid.def;
    const index = nearestMapCell(m, p);
    assert.deepEqual(mapSetup(m, p), mapSetup(m, p, index));
    for (const i of [0, index, 1332, 2540]) {
      const c = grid.cells[i],
        s = mapSetup(m, p, i);
      assert.equal(s.rpm ?? s.p[x.key], c.x);
      assert.equal(s.p[y.key], c.y);
      assert.equal(nearestMapCell(m, s.p, s.rpm), i);
    }
    assert.deepEqual(p, defaults(m));
  }
});
