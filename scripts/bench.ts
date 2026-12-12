import { readFileSync } from "node:fs";
import {
  getMachine,
  machines,
  defaults,
  controls,
  aviation,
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
import { spaceAxis, spaceTable } from "../src/sim/space";
import { distribution } from "../src/sim/molecules";
import { parseSetup } from "../src/sim/setup";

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
const [command = "list", target = "i4", ...args] = process.argv.slice(2);
if (command === "list") {
  console.table(machines.map(({ id, name, group }) => ({ id, name, group })));
  console.log(
    "npm run --silent bench -- point|sweep|cycle|run|flow|soak|field|boiling|molecules|controls ID_OR_FILE [key=value ...]",
  );
  process.exit();
}
const setup = target.endsWith(".json")
  ? parseSetup(JSON.parse(readFileSync(target, "utf8")))
  : undefined;
const machine = getMachine(setup?.id ?? target);
if (!setup && machine.id !== target) fail("Unknown machine or invalid setup");
const p = setup?.p ?? defaults(machine);
if (command === "controls") {
  console.table(
    controls(machine).flatMap((g) =>
      g.items.map((c) => ({
        ...c,
        value: p[c.key],
        options: c.options?.map((name, i) => i + "=" + name).join(" · ") ?? "",
      })),
    ),
  );
  process.exit();
}
let x = aviation(machine) ? p.mach : machine.limit * 0.5;
let seconds = 180,
  chamber = 1,
  depth = 50,
  phase = 0;
for (const arg of args) {
  const [key, v, extra] = arg.split("=");
  if (extra !== undefined || !v?.trim() || !Number.isFinite(+v))
    fail("Expected a numeric key=value argument");
  if (
    key === "rpm" &&
    machine.kind !== "newcomen" &&
    !aviation(machine) &&
    !space(machine) &&
    ["point", "cycle", "soak", "flow"].includes(command)
  ) {
    if (+v < 0 || +v > machine.limit) fail("RPM is outside the sweep");
    x = +v;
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
  } else if (command === "field" && key === "phase" && machine.kind !== "dc") {
    if (+v < 0 || +v > 360)
      fail("Field phase must be 0–360 mechanical degrees");
    phase = +v;
  } else if (Object.hasOwn(p, key) || (key === "cut" && piston(machine)))
    p[key] = +v;
  else fail("Unknown parameter " + key);
}
if (!parseSetup({ id: machine.id, p, name: "bench" }))
  fail("Out of range or off-step parameter. See controls.");
if (machine.kind === "newcomen") x = p.rate;
if (aviation(machine)) x = p.mach;
if (space(machine)) x = spaceAxis(machine, p).value;
switch (command) {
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
    const r = evaluate(machine, p, x);
    const { cycle, cylinders, steam, ...point } = r;
    const air = r.stream ? r.stream.ambient - 273.15 : p.ambient;
    const component = body(machine, p, r, air, 0, air);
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
    const rows = sweep(machine, p),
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
    let f = initial(machine, p);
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
