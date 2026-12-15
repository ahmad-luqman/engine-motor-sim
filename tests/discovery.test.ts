import assert from "node:assert/strict";
import test from "node:test";
import {
  analysisName,
  guideTarget,
  guides,
  isAnalysis,
  machineTools,
  startGuide,
  toolTargets,
  type GuideId,
} from "../src/sim/activities";
import { initial } from "../src/sim/bench";
import { defaults, getMachine, machines } from "../src/sim/catalog";
import { discovery } from "../src/sim/discovery";
import { decodeExperiment, encodeExperiment } from "../src/sim/experiment";
import { experiments } from "../src/sim/registry";
import { benches } from "../src/sim/workshop";

const browse = discovery(benches);
test("guide labels match the live setup or example that each lesson actually opens", () => {
  for (const machine of machines) {
    const params = defaults(machine);
    const frame = initial(machine, params);
    for (const id of Object.keys(guides) as GuideId[]) {
      const label = guideTarget(id, machine);
      const e = startGuide(id, { machine, params, frame });
      const restored = decodeExperiment(encodeExperiment(e));
      assert.equal(restored.a.id, label.machine.id);
      assert.equal(label.here, id !== "firing" && experiments(machine)[id]);
      if (id === "firing") assert.equal(restored.b?.id, "i4");
      else assert.equal(restored.lab, id);
    }
    assert.deepEqual(
      params,
      defaults(machine),
      "launch leaves current settings alone",
    );
  }
});

test("a guide carries live values only for compatible machines", () => {
  const machine = getMachine("v6");
  const params = { ...defaults(machine), throttle: 35 };
  const frame = initial(machine, params, { rpm: 2810 });
  frame.body.temp = 174;
  const setup = { machine, params, frame };
  const balance = startGuide("balance", setup);
  assert.equal(balance.rpm, 2810);
  assert.equal(balance.a.p.throttle, 35);
  const road = startGuide("road", setup);
  assert.equal(road.road?.wall, 174);
  assert.equal(road.a.p.throttle, 100);
  assert.equal(params.throttle, 35);
  assert.deepEqual(startGuide("drive", setup), startGuide("drive"));
});

const titles = (result: ReturnType<typeof browse>) =>
  result.sections.flatMap((section) =>
    section.items.map((entry) =>
      "item" in entry ? entry.item.name : entry.name,
    ),
  );
test("the library finds names, questions, historic labels and exercises from both entrances", () => {
  for (const mode of ["Machines", "Experiments"] as const) {
    const search = (q: string) => browse(mode, q, "All", "", getMachine("i4"));
    assert.deepEqual(titles(search("neutral buoyancy")), [
      "Research submersible",
    ]);
    assert.deepEqual(titles(search("diesel ship")), ["Two-stroke ship diesel"]);
    assert.equal(titles(search("train"))[0], getMachine("steam").name);
    assert.equal(titles(search("road load"))[0], "Road load");
    assert.equal(titles(search("dyno"))[0], "Dynamometer");
    assert.equal(titles(search("solar lab"))[0], "Solar lab");
    assert.equal(search("nothing matches this").count, 0);
    for (const item of [
      ...machines,
      ...benches,
      ...Object.values(guides),
      ...toolTargets(),
    ])
      assert.equal(titles(search(item.name))[0], item.name, item.name);
  }
});

test("related questions are promoted without duplicating any Workshop bench", () => {
  const inline = getMachine("i4");
  const pump = benches.find((b) => b.id === "centrifugal-pump")!;
  for (const current of [inline, pump, undefined]) {
    const workshop = browse("Experiments", "", "Workshop", "", current);
    const questions = workshop.sections.filter(
      (section) => section.kind === "questions",
    );
    const items = questions.flatMap((group) => group.items);
    assert.equal(workshop.count, benches.length);
    assert.deepEqual(
      items.map((b) => b.id).sort(),
      benches.map((b) => b.id).sort(),
    );
    if (current === inline)
      assert.ok(questions[0].items.every((b) => b.related === "i4"));
    if (current === pump) assert.equal(items[0].id, "pump-calibration");
  }
  const all = browse("Experiments", "", "All", "", pump);
  assert.equal(titles(all)[0], "Pump calibration");
});

test("current machine tools follow the same capabilities as the inspector", () => {
  for (const [id, title] of [
    ["hall", "Solar lab"],
    ["liquid", "Gas lab"],
    ["steam", "Steam cycle"],
    ["newcomen", "Steam cycle"],
    ["dc", "Air gap field"],
    ["jet", "Gas flow analysis"],
  ]) {
    const names = machineTools(getMachine(id));
    assert.ok(names.includes(title as (typeof names)[number]));
    assert.ok(!names.includes("Compare your own cuts"));
  }
  assert.ok(machineTools(getMachine("v8")).includes("Compare your own cuts"));
});

test("every tool always opens a compatible machine and uses the live one when possible", () => {
  for (const current of [...machines, undefined]) {
    const live = current ? machineTools(current) : [];
    for (const { machine, name, here } of toolTargets(current)) {
      assert.ok(machineTools(machine).includes(name), machine.id + " " + name);
      if (isAnalysis(name)) assert.equal(analysisName(machine), name);
      assert.equal(here, live.includes(name));
      if (here) assert.equal(machine, current);
    }
  }
});

test("experiment filters partition the same catalog from every workspace", () => {
  for (const current of [...machines, ...benches, undefined]) {
    const all = browse("Experiments", "", "All", "", current);
    const parts = (["Guided", "Workshop", "Tools"] as const).flatMap((filter) =>
      titles(browse("Experiments", "", filter, "", current)),
    );
    assert.equal(all.count, parts.length);
    assert.equal(new Set(parts).size, all.count);
    assert.deepEqual(titles(all).sort(), parts.sort());
    assert.equal(
      all.groups.slice(1).reduce((n, g) => n + g.count, 0),
      all.count,
    );
  }
});
