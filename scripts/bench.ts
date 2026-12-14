import { readFileSync, statSync } from "node:fs";
import {
  getMachine,
  machines,
  defaults,
  controls,
  space,
  gasLab,
  piston,
  electric,
  combustionEngine,
} from "../src/sim/catalog";
import { advance, evaluate, initial, sweep } from "../src/sim/bench";
import { annulus, fieldTable } from "../src/sim/field";
import { compareAtPoint, materialTable } from "../src/sim/soak";
import { flowTable } from "../src/sim/flowLab";
import { cycleTrace } from "../src/sim/traces";
import { body, stock } from "../src/sim/materials";
import { sample } from "../src/sim/recorder";
import { heatingTable, steamTrace } from "../src/sim/steam";
import { pumpTrace, pumpTable } from "../src/sim/newcomen";
import { spaceTable } from "../src/sim/space";
import { distribution } from "../src/sim/molecules";
import { validateParams } from "../src/sim/setup";
import {
  checkSpeed,
  parseSaved,
  decodeExperiment,
  encodeExperiment,
  numeric,
  preset,
  type Experiment,
} from "../src/sim/experiment";
import { experiments, operatingPoint } from "../src/sim/registry";
import { checkCrown, comparisonRatio } from "../src/sim/roadPlan";
import {
  roadRun,
  roadExplanation,
  roadIndex,
  roadPoint,
} from "../src/sim/road";
import { mapTable, operatingMap } from "../src/sim/maps";
import {
  compareMeasurements,
  maxMeasurementBytes,
} from "../src/sim/measurements";
import { checkWinding, mapDefinition, mapSetup } from "../src/sim/mapSpec";
import { driveSweep } from "../src/sim/driveSweep";
import { balance } from "../src/sim/balance";
import { noWeights, checkedWeight } from "../src/sim/counterweight";
import {
  benches,
  benchGroups,
  benchById,
  benchReport,
  decodeLab,
  encodeLab,
  encodeVessel,
  isLabLink,
  plotTable,
  validateBench,
} from "../src/sim/workshop";
import { benchDefaults } from "../src/sim/workshop/types";
import {
  firingRun,
  firingComparison,
  firingReport,
  firingTable,
} from "../src/sim/firing";

// Piping a long table to a short reader such as head is intentional.
process.stdout.on("error", (e: NodeJS.ErrnoException) => {
  if (e.code === "EPIPE") process.exit(0);
  throw e;
});
function fail(message: string): never {
  console.error(message);
  process.exit(1);
}
function csv(rows: object[]) {
  console.log(Object.keys(rows[0]).join(","));
  for (const row of rows) console.log(Object.values(row).join(","));
}
// Workshop benches share the preset commands. A bench has its own controls,
// so nothing here passes through the machine catalog.
function workshop(command: string, target: string, args: string[]) {
  const at = target.indexOf("#");
  const link = at >= 0 && isLabLink(target.slice(at)) ? target.slice(at) : "";
  const saved = link ? decodeLab(link) : undefined;
  const bench = saved?.bench ?? benchById(target);
  if (!bench) return false;
  const p = saved?.p ?? benchDefaults(bench);
  let plot = 1;
  const seen = new Set<string>();
  for (const arg of args) {
    const [key, value, extra] = arg.split("=");
    if (!key || !value || extra !== undefined)
      fail("Expected a key=value argument");
    if (seen.has(key)) fail("Duplicate key " + key);
    seen.add(key);
    if (key === "plot" && command === "sweep") plot = numeric(key, value);
    else if (Object.hasOwn(p, key)) p[key] = numeric(key, value);
    else fail("Unknown parameter " + key);
  }
  validateBench(bench, p);
  switch (command) {
    case "point":
      console.log(JSON.stringify(benchReport(bench, p), null, 2));
      break;
    case "sweep": {
      const plots = bench.plots(p);
      if (!Number.isInteger(plot) || plot < 1 || plot > plots.length)
        fail("Choose plot=1 to " + plots.length + ".");
      csv(plotTable(plots[plot - 1]));
      break;
    }
    case "controls":
      console.table(
        bench.controls.flatMap((g) =>
          g.items.map((c) => ({
            ...c,
            value: p[c.key],
            options:
              c.options?.map((name, i) => i + "=" + name).join(" · ") ?? "",
          })),
        ),
      );
      break;
    case "link":
      console.log(
        saved?.fleet || saved?.view
          ? encodeVessel(
              benchGroups.marine,
              bench.id,
              { ...saved.fleet, ...p },
              saved.view === "3d",
              saved.embed,
            )
          : encodeLab(bench, p, saved?.embed),
      );
      break;
    default:
      fail("Workshop benches support point, sweep, controls and link.");
  }
  return true;
}
function main() {
  const [command = "list", target = "i4", ...args] = process.argv.slice(2);
  if (command === "list") {
    console.table(machines.map(({ id, name, group }) => ({ id, name, group })));
    console.log(
      "npm run --silent bench -- point|sweep|cycle|run|flow|soak|field|boiling|molecules|controls|link|orders|compare|balance|road|map|validate|drive ID_OR_FILE_OR_LINK [key=value ...]",
    );
    console.table(
      benches.map(({ id, name, family }) => ({ id, name, family })),
    );
    console.log(
      "npm run --silent bench -- point|sweep|controls|link WORKSHOP_ID_OR_LINK [key=value ...] [plot=N]",
    );
    process.exit();
  }
  if (workshop(command, target, args)) return;
  const saved = target.endsWith(".json")
    ? parseSaved(JSON.parse(readFileSync(target, "utf8")))
    : undefined;
  const link =
    saved?.link ??
    (target.includes("#") ? target.slice(target.indexOf("#")) : undefined);
  const shared = link ? decodeExperiment(link) : undefined;
  const setup = shared?.a ?? saved;
  const machine = getMachine(setup?.id ?? target);
  if (!setup && machine.id !== target) fail("Unknown machine or invalid setup");
  const p = setup?.p ?? defaults(machine);
  const seen = new Set<string>();
  const entries = args.map((arg) => {
    const [key, value, extra] = arg.split("=");
    if (!key || !value || extra !== undefined)
      fail("Expected a key=value argument");
    if (seen.has(key)) fail("Duplicate key " + key);
    seen.add(key);
    return [key, value] as const;
  });
  const road = command === "road";
  // Feed the same fragment through the browser parser, including independently
  // defaulted b.* parameters and the shared crank cursor.
  if (
    road ||
    command === "link" ||
    command === "compare" ||
    (command === "cycle" && (shared?.b || seen.has("compare")))
  ) {
    const e: Experiment = shared ?? preset(machine, p);
    const [id, base] = encodeExperiment(e).split("?");
    const query = new URLSearchParams(base);
    let side = "A";
    if (road && !e.b) {
      // The locked gear determines speed. A saved map or held setup can
      // supply the engine without importing its cursor or dynamometer.
      if (e.crown !== undefined) query.set("wall", String(e.crown));
      for (const key of [
        "rpm",
        "start",
        "crown",
        "cwMass",
        "cwRadius",
        "pinMass",
        "cell",
        "at",
        "metric",
        "projection",
      ])
        query.delete(key);
    }
    for (const [key, value] of entries) {
      if (road && key === "side") {
        if (value !== "A" && value !== "B")
          fail("Use side=A or side=B for a road comparison.");
        side = value;
        continue;
      }
      if (key === "v" || key === "d")
        fail("Version fields are assigned by TorqueLab.");
      query.set(key, value);
    }
    if (road) query.set("lab", "road");
    if (query.get("lab") === "road" && !setup && !seen.has("throttle"))
      query.set("throttle", "100");
    const input = decodeExperiment(id + "?" + query);
    if (road) {
      const run = { plan: input.road!, initial: input.a.p };
      const reference = input.reference ?? {
        initial: run.initial,
        plan: { ...run.plan, ratio: comparisonRatio(run.plan.ratio) },
      };
      const { plan, initial } = side === "B" ? reference : run;
      const result = roadRun(machine, initial, plan);
      if (result.status !== "complete") fail(roadExplanation[result.status]);
      return csv(result.rows);
    }
    if (command === "link") return console.log(encodeExperiment(input));
    if (!input.b || input.rpm === undefined)
      fail("Specify compare=ID and rpm, or use a comparison link.");
    const result = firingComparison(input.a, input.b, input.rpm);
    if (command === "cycle") return csv(firingTable(result));
    return console.log(JSON.stringify(firingReport(input, result), null, 2));
  }
  if (command === "controls") {
    console.table(
      controls(machine).flatMap((g) =>
        g.items.map((c) => ({
          ...c,
          value: p[c.key],
          options:
            c.options?.map((name, i) => i + "=" + name).join(" · ") ?? "",
        })),
      ),
    );
    process.exit();
  }
  let measurements: string | undefined;
  let metric: string | undefined = shared?.metric;
  let winding = shared?.winding;
  const weights = { ...(shared?.weights ?? noWeights) };
  let crown = shared?.crown;
  let rpm = shared?.rpm;
  if (shared?.lab === "map" && command === "point") {
    if (shared.at !== undefined && shared.road) {
      const run = roadRun(machine, p, shared.road);
      if (!run.rows.length) fail(roadExplanation[run.status]);
      const selected = roadPoint(p, run.rows[roadIndex(run, shared.at)]);
      Object.assign(p, selected.p);
      rpm = selected.rpm;
      crown = selected.crown;
    } else {
      const selected = mapSetup(machine, p, shared.cell);
      Object.assign(p, selected.p);
      rpm = selected.rpm;
    }
  }
  let x = rpm ?? shared?.start ?? machine.limit * 0.5;
  let seconds = 180,
    chamber = 1,
    depth = 50,
    phase = 0;
  for (const [key, value] of entries) {
    if (command === "validate" && key === "measurements") {
      measurements = value;
      continue;
    }
    if (command === "validate" && key === "metric") {
      metric = value;
      continue;
    }
    const v = numeric(key, value);
    if (
      command === "balance" &&
      (key === "pinMass" || key === "cwMass" || key === "cwRadius")
    ) {
      weights[key] = checkedWeight(key, v);
      continue;
    }
    if (
      key === "rpm" &&
      experiments(machine).shaft &&
      [
        "point",
        "cycle",
        "soak",
        "flow",
        "orders",
        "run",
        "field",
        "balance",
        "drive",
      ].includes(command)
    ) {
      x = rpm = checkSpeed(machine, v);
    } else if (
      key === "crown" &&
      experiments(machine).road &&
      ["point", "run", "soak"].includes(command)
    ) {
      crown = checkCrown(v);
    } else if (
      key === "winding" &&
      ["point", "map", "run", "validate", "drive", "sweep", "soak"].includes(
        command,
      )
    ) {
      winding = checkWinding(machine, v);
    } else if (
      command === "flow" &&
      key === "chamber" &&
      combustionEngine(machine)
    ) {
      const count = machine.n * (machine.kind === "rotary" ? 3 : 1);
      if (!Number.isInteger(+v) || +v < 1 || +v > count)
        fail("Chamber must be an integer from 1 to " + count);
      chamber = +v;
    } else if (
      command === "cycle" &&
      key === "stage" &&
      machine.kind === "marine"
    ) {
      if (!Number.isInteger(+v) || +v < 1 || +v > 3)
        fail("Stage must be 1, 2 or 3");
      chamber = +v;
    } else if (command === "soak" && key === "seconds") {
      if (+v < 1 || +v > 600) fail("Soak duration must be 1–600 seconds");
      seconds = +v;
    } else if (command === "field" && key === "depth") {
      if (+v < 0 || +v > 100)
        fail("Gap depth must be 0–100 percent from the rotor");
      depth = +v;
    } else if (
      command === "field" &&
      key === "phase" &&
      machine.kind !== "dc"
    ) {
      if (+v < 0 || +v > 360)
        fail("Field phase must be 0–360 mechanical degrees");
      phase = +v;
    } else if (Object.hasOwn(p, key) || (key === "cut" && piston(machine)))
      p[key] = +v;
    else fail("Unknown parameter " + key);
  }
  validateParams(machine, p);
  x = operatingPoint(machine, p, x);
  switch (command) {
    case "drive": {
      csv(driveSweep(machine, p, winding, rpm));
      break;
    }
    case "validate": {
      if (!measurements) fail("Supply measurements=path.csv.");
      const { metrics } = mapDefinition(machine);
      const quantity =
        metric === undefined ? metrics[0] : metrics.find((k) => k === metric);
      if (!quantity) fail("Choose one of " + metrics.join(", ") + ".");
      if (statSync(measurements).size > maxMeasurementBytes)
        fail("Use a CSV up to 1 MiB.");
      const report = compareMeasurements(
        machine,
        p,
        quantity,
        readFileSync(measurements, "utf8"),
        winding,
      );
      console.log(JSON.stringify(report, null, 2));
      break;
    }
    case "map": {
      csv(mapTable(operatingMap(machine, p, winding)));
      break;
    }
    case "balance": {
      csv(balance(machine, p, x, weights).rows);
      break;
    }
    case "orders": {
      csv(firingRun({ id: machine.id, p }, x).summary.orders);
      break;
    }
    case "boiling": {
      const s = initial(machine, p).r.steam;
      if (!s) fail("A steam engine is required");
      csv(heatingTable(s).rows);
      break;
    }
    case "molecules": {
      if (!gasLab(machine)) fail("A reference gas sample is required");
      csv(distribution(p.sampleTemp));
      break;
    }
    case "field": {
      if (!electric(machine)) fail("An electric machine is required");
      const field = annulus(machine, p, {
        r: evaluate(machine, p, x),
        fieldAngle: phase,
      });
      csv(
        fieldTable(
          field,
          field.rotor + (depth / 100) * (field.stator - field.rotor),
        ),
      );
      break;
    }
    case "flow": {
      if (electric(machine) || space(machine))
        fail("An engine with a gas circuit is required");
      csv(flowTable(machine, p, evaluate(machine, p, x), chamber - 1));
      break;
    }
    case "soak":
    case "point": {
      const r = evaluate(machine, p, x, winding);
      const { cycle, cylinders, steam, ...point } = r;
      const air = r.stream ? r.stream.ambient - 273.15 : p.ambient;
      const component = body(machine, p, r, crown ?? air, 0, winding ?? air);
      if (command === "soak") {
        csv(
          materialTable(
            compareAtPoint(machine, p, { r, body: component }, seconds),
          ),
        );
        break;
      }
      console.log(
        JSON.stringify(
          {
            id: machine.id,
            parameters: p,
            material: stock(machine, p),
            component,
            ...(steam
              ? {
                  steam: {
                    ...steam,
                    stages: steam.stages.map(
                      ({ head, rear, effort, ...stage }) => stage,
                    ),
                  },
                }
              : {}),
            ...(r.space ? { space: r.space, details: r.details } : point),
          },
          null,
          2,
        ),
      );
      break;
    }
    case "sweep": {
      const rows = sweep(machine, p, winding),
        state = initial(machine, p).r.space;
      csv(
        machine.kind === "newcomen"
          ? pumpTable(rows)
          : state
            ? spaceTable(state, rows)
            : rows,
      );
      break;
    }
    case "cycle": {
      const r = evaluate(machine, p, x);
      const rows = r.steam?.mine
        ? pumpTrace(r.steam.mine)
        : r.steam
          ? steamTrace(machine, p, r.rpm, r.torque, chamber - 1)
          : cycleTrace(machine, p, r);
      if (!rows.length) fail("This machine has no thermodynamic chamber loop");
      csv(rows);
      break;
    }
    case "run": {
      let f = initial(machine, p, {
        rpm,
        start: rpm === undefined ? shared?.start : undefined,
        angle: shared?.angle,
        winding,
        crown,
      });
      const rows = [sample(f, p)];
      for (let i = 0; i < 100; i++) {
        f = advance(machine, p, f, 0.05, 1);
        rows.push(sample(f, p));
      }
      csv(
        f.r.steam?.mine
          ? pumpTable(rows, true)
          : f.r.space
            ? spaceTable(f.r.space, rows, true)
            : rows,
      );
      break;
    }
    default:
      fail("Unknown command");
  }
}
try {
  main();
} catch (err) {
  fail(err instanceof Error ? err.message : String(err));
}
