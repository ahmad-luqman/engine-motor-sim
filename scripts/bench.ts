import { readFileSync } from "node:fs";
import {
  getMachine,
  machines,
  defaults,
  controls,
  aviation,
  piston,
} from "../src/sim/catalog";
import { advance, evaluate, initial, sweep } from "../src/sim/bench";
import { cycleTrace } from "../src/sim/traces";
import { body, stock } from "../src/sim/materials";
import { sample } from "../src/sim/recorder";
import { parseSetup } from "../src/sim/setup";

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
    "npm run --silent bench -- point|sweep|cycle|run|controls ID_OR_FILE [key=value ...]",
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
      g.items.map((c) => ({ ...c, value: p[c.key] })),
    ),
  );
  process.exit();
}
let x = aviation(machine) ? p.mach : machine.limit * 0.5;
for (const arg of args) {
  const [key, v] = arg.split("=");
  if (!v || !Number.isFinite(+v)) fail("Expected a numeric key=value argument");
  if (
    key === "rpm" &&
    !aviation(machine) &&
    ["point", "cycle"].includes(command)
  ) {
    if (+v < 0 || +v > machine.limit) fail("RPM is outside the sweep");
    x = +v;
  } else if (Object.hasOwn(p, key) || (key === "cut" && piston(machine)))
    p[key] = +v;
  else fail("Unknown parameter " + key);
}
if (!parseSetup({ id: machine.id, p, name: "bench" }))
  fail("Out of range or off-step parameter. See controls.");
if (aviation(machine)) x = p.mach;
switch (command) {
  case "point": {
    const r = evaluate(machine, p, x);
    const { cycle, cylinders, ...point } = r;
    const air = r.stream ? r.stream.ambient - 273.15 : p.ambient;
    const component = body(machine, p, r, air, 0, air);
    console.log(
      JSON.stringify(
        {
          id: machine.id,
          parameters: p,
          material: stock(machine, p),
          component,
          ...point,
        },
        null,
        2,
      ),
    );
    break;
  }
  case "sweep":
    csv(sweep(machine, p));
    break;
  case "cycle": {
    const rows = cycleTrace(machine, p, evaluate(machine, p, x));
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
    csv(rows);
    break;
  }
  default:
    fail("Unknown command");
}
