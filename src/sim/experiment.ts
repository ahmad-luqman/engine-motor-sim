import {
  checkedWeight,
  noWeights,
  weightControls,
  type Weights,
} from "./counterweight";
import {
  checkWinding,
  mapDefinition,
  mapHeight,
  mapWidth,
  type Metric,
} from "./mapSpec";
import {
  checkCrown,
  readRoad,
  vehicle,
  writeRoad,
  type RoadInput,
  type RoadPlan,
} from "./roadPlan";
export { numeric } from "./setup";
import { defaults, type Machine, type Params } from "./catalog";
import { defaultsV1 } from "./defaultsV1";
import {
  experiments,
  overlays,
  periodDegrees,
  views,
  type View,
  type Overlay,
} from "./registry";
import {
  machineById,
  numeric,
  parseSetup,
  validateParams,
  type Configuration,
} from "./setup";

export const solverRevision = "torquelab-1";
export type Experiment = {
  a: Configuration;
  b?: Configuration;
  active?: "b";
  weights?: Weights;
  dual?: 1; // paired 3D firing comparison
  lab?: "balance" | "road" | "map" | "drive";
  winding?: number;
  crown?: number; // mean crown temperature at bench start, °C
  cell?: number;
  at?: number; // elapsed seconds on a road overlay
  metric?: Metric;
  projection?: "torque";
  road?: RoadPlan;
  reference?: RoadInput;
  rpm?: number; // imposed mean speed
  start?: number; // freely accelerating initial speed
  angle: number;
  view: View;
  overlay: Overlay;
};

export function preset(m: Machine, p = defaults(m)): Experiment {
  return {
    a: { id: m.id, p },
    angle: (m.kind === "newcomen" ? 246 : 438) % periodDegrees(m),
    view: "Cutaway",
    overlay: "Studio",
  };
}

export function checkSpeed(m: Machine, rpm: number, start = false) {
  if (!experiments(m).shaft)
    throw Error(m.name + " does not use an imposed shaft speed.");
  const max = m.limit * (start ? 1.2 : 1);
  if (!Number.isFinite(rpm) || rpm < 0 || rpm > max)
    throw Error(`Speed for ${m.name} must be 0–${max} rpm.`);
  return rpm;
}

function choice<T extends string>(
  key: string,
  value: string,
  options: readonly T[],
): T {
  const option = options.find((v) => value === v);
  if (!option) throw Error(`Invalid ${key}. Choose ${options.join(", ")}.`);
  return option;
}

// Keep the URL fragment local. The server only sees the application path.
export function decodeExperiment(fragment: string): Experiment {
  const hash = fragment.replace(/^#/, "");
  if (hash.length > 4096) throw Error("Experiment link is too long.");
  const at = hash.indexOf("?");
  if (at < 0) return preset(machineById(hash || "i4"));
  const m = machineById(hash.slice(0, at));
  const query = new URLSearchParams(hash.slice(at + 1));
  const keys = new Set<string>();
  for (const [key, value] of query) {
    if (keys.has(key)) throw Error("Duplicate key " + key);
    if (!key || !value) throw Error("Missing experiment key or value.");
    keys.add(key);
  }
  if (query.get("v") !== "1")
    throw Error("Unsupported or missing experiment version.");
  if (query.get("d") !== "1")
    throw Error("Unsupported or missing defaults version.");
  const other = query.has("compare")
    ? machineById(query.get("compare")!)
    : undefined;
  const a = defaultsV1(m),
    b = other && defaultsV1(other);
  const e = preset(m, a);
  if (other && b) {
    if (
      !experiments(m).firing ||
      !experiments(other).firing ||
      !query.has("rpm")
    )
      throw Error(
        "Firing comparisons require two four-stroke bench engines and an imposed rpm.",
      );
    e.b = { id: other.id, p: b };
  }
  // Vehicle options belong only to the road experiment. Remove recognized
  // keys before validating machine controls so stray options fail closed.
  if (
    query.get("lab") === "road" ||
    (query.get("lab") === "map" && query.has("ratio") && experiments(m).road)
  ) {
    const readPlan = (fields: URLSearchParams) =>
      readRoad(
        fields,
        fields.has("ambient")
          ? numeric("ambient", fields.get("ambient")!)
          : a.ambient,
      );
    e.road = readPlan(query);
    // A pinned trial is an independent snapshot of the same machine.
    // Reconstruct it from versioned defaults, never from edited A values.
    const ref = new URLSearchParams();
    for (const [key, value] of Array.from(query))
      if (key.startsWith("ref.")) {
        ref.set(key.slice(4), value);
        query.delete(key);
      }
    if (ref.size) {
      if (!ref.has("ratio"))
        throw Error("A pinned road reference needs ref.ratio.");
      const plan = readPlan(ref),
        initial = defaultsV1(m);
      for (const [key, value] of ref) {
        if (!Object.hasOwn(initial, key) && key !== "cut")
          throw Error("Unknown road reference control " + key);
        initial[key] = numeric("ref." + key, value);
      }
      e.reference = { initial: validateParams(m, initial), plan };
    }
  }
  for (const [key, value] of query) {
    switch (key) {
      case "v":
      case "d":
      case "compare":
        break;
      case "pinMass":
      case "cwMass":
      case "cwRadius":
        if (query.get("lab") !== "balance")
          throw Error(key + " requires the balance experiment.");
        e.weights ??= { ...noWeights };
        e.weights[key] = checkedWeight(key, numeric(key, value));
        break;
      case "dual":
        if (!b || value !== "1")
          throw Error("Dual 3D requires a comparison and dual=1.");
        e.dual = 1;
        break;
      case "active":
        if (!b || value !== "b")
          throw Error("Select B only with a comparison.");
        e.active = "b";
        break;
      case "lab":
        if (other) throw Error("A comparison cannot open a second experiment.");
        e.lab = choice(key, value, [
          "balance",
          "road",
          "map",
          "drive",
        ] as const);
        if (!experiments(m)[e.lab])
          throw Error("This machine does not support " + e.lab + ".");
        if (e.lab === "drive" && !query.has("rpm"))
          throw Error("Field weakening requires an imposed rpm.");
        if (e.lab === "balance" && !query.has("rpm"))
          throw Error("Balance requires an imposed rpm.");
        if (e.lab === "map" && (query.has("rpm") || query.has("start")))
          throw Error("Choose a map cell instead of a shaft speed.");
        if (e.lab === "road" && (query.has("rpm") || query.has("start")))
          throw Error("The road test derives rpm from speed and gear.");
        break;
      case "winding":
        e.winding = checkWinding(m, numeric(key, value));
        break;
      case "crown":
        if (!experiments(m).road || other || query.has("lab"))
          throw Error(
            "Initial crown temperature requires a single four-stroke bench engine.",
          );
        e.crown = checkCrown(numeric(key, value));
        break;
      case "at":
        if (!e.road || query.get("lab") !== "map" || query.has("cell"))
          throw Error(
            "Select a drive time on a road map instead of a grid cell.",
          );
        e.at = numeric(key, value);
        if (e.at < 0 || e.at > vehicle.maxTime_s)
          throw Error("Drive time must be between 0 and 60 seconds.");
        break;
      case "metric":
      case "cell":
      case "projection": {
        if (query.get("lab") !== "map") throw Error(key + " requires a map.");
        const def = mapDefinition(m);
        if (key === "metric") e.metric = choice(key, value, def.metrics);
        if (key === "projection") {
          if (value !== "torque" || !def.projection)
            throw Error("No torque projection on this map.");
          e.projection = "torque";
        }
        if (key === "cell") {
          e.cell = numeric(key, value);
          if (
            !Number.isInteger(e.cell) ||
            e.cell < 0 ||
            e.cell >= mapWidth * mapHeight
          )
            throw Error("Invalid map cell.");
        }
        break;
      }
      case "angle":
        e.angle = numeric(key, value);
        if (
          !Number.isInteger(e.angle) ||
          e.angle < 0 ||
          e.angle >= periodDegrees(m)
        )
          throw Error(
            `Angle must be a whole degree from 0 to ${periodDegrees(m) - 1}°.`,
          );
        break;
      case "view":
        e.view = choice(key, value, views);
        break;
      case "overlay":
        e.overlay = choice(key, value, overlays(m));
        break;
      case "rpm":
        e.rpm = checkSpeed(m, numeric(key, value));
        if (other) checkSpeed(other, e.rpm);
        break;
      case "start":
        if (query.has("rpm"))
          throw Error("Choose either a free start or imposed rpm.");
        e.start = checkSpeed(m, numeric(key, value), true);
        break;
      default: {
        const target = key.startsWith("b.") ? b : a;
        const name = key.startsWith("b.") ? key.slice(2) : key;
        if (!target || (!Object.hasOwn(target, name) && name !== "cut"))
          throw Error("Unknown parameter " + key);
        target[name] = numeric(key, value);
      }
    }
  }
  validateParams(m, a);
  if (other && b) validateParams(other, b);
  return e;
}

export function encodeExperiment(e: Experiment) {
  const query = new URLSearchParams({ v: "1", d: "1" });
  function write({ id, p }: Configuration, prefix = "") {
    const m = machineById(id);
    const base: Params = defaultsV1(m);
    for (const [key, value] of Object.entries(validateParams(m, p)))
      if (value !== base[key]) query.set(prefix + key, String(value));
  }
  write(e.a);
  if (e.b) {
    query.set("compare", e.b.id);
    write(e.b, "b.");
  }
  for (const key of [
    "active",
    "dual",
    "lab",
    "cell",
    "at",
    "metric",
    "projection",
    "winding",
    "crown",
    "rpm",
    "start",
    "angle",
    "view",
    "overlay",
  ] as const)
    if (e[key] !== undefined) query.set(key, String(e[key]));
  if (e.weights)
    for (const { key } of weightControls)
      query.set(key, String(e.weights[key]));
  if (e.road) writeRoad(query, e.road);
  if (e.reference) {
    if (!e.road) throw Error("A pinned reference needs a road test.");
    write({ id: e.a.id, p: e.reference.initial }, "ref.");
    writeRoad(query, e.reference.plan, "ref.");
  }
  const fragment = "#" + e.a.id + "?" + query;
  decodeExperiment(fragment);
  return fragment;
}

export const firingExample =
  "#i4?v=1&d=1&cut=3&compare=i4&b.cut=9&rpm=3600&angle=405&view=Cutaway&overlay=Studio";

export type SavedExperiment = import("./setup").Setup & {
  link?: string;
  solver?: string;
};
export function parseSaved(value: unknown): SavedExperiment | undefined {
  const setup = parseSetup(value);
  if (!setup) return;
  const { link, solver } = value as SavedExperiment;
  if (solver !== undefined && solver !== solverRevision) return;
  if (link === undefined) return setup;
  if (typeof link !== "string" || !link.startsWith("#") || !link.includes("?"))
    return;
  try {
    const { a } = decodeExperiment(link);
    if (
      setup.id !== a.id ||
      Object.keys({ ...setup.p, ...a.p }).some((k) => setup.p[k] !== a.p[k])
    )
      return;
    return { ...setup, link, ...(solver && { solver }) };
  } catch {
    return;
  }
}
