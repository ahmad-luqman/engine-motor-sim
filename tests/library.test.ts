import assert from "node:assert/strict";
import test from "node:test";
import { machines } from "../src/sim/catalog";
import { benchDestination, simulationLibrary } from "../src/sim/library";
import { benchGroups, benches, decodeLab } from "../src/sim/workshop";

const library = simulationLibrary(benches);
const ids = (query: string) =>
  library.search(query, "All").map(({ item }) => item.id);

test("every machine and bench has one searchable entry in its own family", () => {
  const all = [...machines, ...benches];
  assert.equal(new Set(ids("")).size, all.length);
  assert.deepEqual(
    ids(""),
    all.map((item) => item.id),
  );
  for (const item of all) {
    const original = "family" in item ? item.family : item.group;
    const family =
      original === "Electric"
        ? "Motors and drives"
        : original === "External heat"
          ? "Heat engines and cycles"
          : original;
    assert.ok(library.families.includes(family));
    for (const query of [item.id, item.name, family, original])
      assert.ok(ids(query).includes(item.id), item.id + " via " + query);
  }
});

test("3D and diagram filters overlap only on dual-view vessels", () => {
  const models = library.search("", "3D").map((e) => e.item);
  const diagrams = library.search("", "Diagram").map((e) => e.item);
  assert.deepEqual(models, [...machines, ...benchGroups.marine]);
  assert.deepEqual(diagrams, benches);
  assert.deepEqual(
    models.filter((m) => diagrams.some((d) => d.id === m.id)),
    benchGroups.marine,
  );
  for (const { item, model } of library.entries) {
    if (!("family" in item)) continue;
    const diagram = decodeLab(benchDestination(item, "Diagram"));
    assert.equal(diagram.bench?.id, item.id);
    assert.equal(diagram.view, undefined);
    const initial = decodeLab(benchDestination(item, "All"));
    assert.equal(initial.bench?.id, item.id);
    assert.equal(initial.view, model ? "3d" : undefined);
    if (model)
      assert.deepEqual(decodeLab(benchDestination(item, "3D")), initial);
  }
});

test("picker search keeps legacy aliases and accepts common spellings across both catalogs", () => {
  assert.deepEqual(ids(" train "), ["steam"]);
  assert.deepEqual(ids("airliner"), ["fan"]);
  assert.deepEqual(ids("INLINE4"), ["i4"]);
  assert.deepEqual(ids("submarine"), ["research-submersible"]);
  assert.deepEqual(ids("sea monster"), []);
  assert.deepEqual(ids("co2"), ["supercritical-co2"]);
  assert.deepEqual(ids("CO₂"), ids("co2"));
  assert.deepEqual(ids("diesel ship"), ["ship-diesel"]);
  assert.deepEqual(ids("centrifugalpump"), ["centrifugal-pump"]);
  assert.deepEqual(
    ids("workshop"),
    benches.map((b) => b.id),
  );
  assert.ok(ids("pump").includes("newcomen"));
  assert.ok(ids("pump").includes("centrifugal-pump"));
});
