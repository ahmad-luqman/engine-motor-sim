// Public headless entry point. Keep the v1 wire format separate from the
// mutable frame, geometry and presentation types used by the application.
import { evaluate } from "./bench";
import {
  controls,
  defaults,
  machines,
  piston,
  type Machine,
  type Params,
  type Section,
} from "./catalog";
import {
  checkSpeed,
  encodeExperiment,
  preset,
  solverRevision,
} from "./experiment";
import { operatingAxis, operatingPoint } from "./registry";
import { machineById, validateParams } from "./setup";
import { benchById, benches, encodeLab, validateBench } from "./workshop";
import { benchDefaults, type Bench } from "./workshop/types";

type Inputs = { id: string; parameters?: Readonly<Record<string, number>> };
export type SolverRequest = { version: 1 } & (
  | { action: "list" }
  | { action: "describe"; id: string }
  | ({ action: "point" } & Inputs)
  | ({ action: "sweep"; control: string; values: readonly number[] } & Inputs)
);
type ModelInfo = {
  id: string;
  name: string;
  kind: "preset" | "workshop";
  family: string;
};
type InputSpec = {
  key: string;
  label: string;
  section: string;
  unit: string;
  min: number;
  max: number;
  step: number | null;
  default: number;
  options: string[];
};
type Quantity = { value: number; unit: string };
export type SolverPoint = {
  id: string;
  kind: ModelInfo["kind"];
  parameters: Params;
  link: string;
  readings: Record<string, Quantity>;
  details: ({ label: string } & Quantity)[];
  warning: string;
  checks: { claim: string; pass: boolean; detail: string }[];
};
export type SolverResponse = { version: 1; solver: string } & (
  | { action: "list"; models: ModelInfo[] }
  | {
      action: "describe";
      model: ModelInfo;
      controls: InputSpec[];
      axis: string | null;
    }
  | { action: "point"; point: SolverPoint }
  | { action: "sweep"; control: string; points: SolverPoint[] }
);

type Model = Machine | Bench;
function info(m: Model): ModelInfo {
  return {
    id: m.id,
    name: m.name,
    kind: "solve" in m ? "workshop" : "preset",
    family: "solve" in m ? m.family : m.group,
  };
}
function describe(m: Model) {
  const sections: Section[] = "solve" in m ? m.controls : controls(m);
  const specs: InputSpec[] = sections.flatMap(({ title, items }) =>
    items.map((c) => ({
      section: title,
      key: c.key,
      label: c.label,
      unit: c.unit,
      min: c.min,
      max: c.max,
      step: c.step,
      default: c.value,
      options: [...(c.options ?? [])],
    })),
  );
  const axis = "solve" in m ? null : operatingAxis(m);
  if (!("solve" in m)) {
    if (axis?.key === "rpm")
      specs.unshift({
        key: "rpm",
        label: axis.label,
        section: "Operating point",
        unit: axis.unit,
        min: axis.min,
        max: axis.max,
        step: null,
        default: m.limit / 2,
        options: [],
      });
    if (piston(m))
      specs.push({
        key: "cut",
        label: "Cylinder cut mask",
        section: "Operating point",
        unit: "",
        min: 0,
        max: (1 << m.n) - 1,
        step: 1,
        default: 0,
        options: [],
      });
  }
  return { model: info(m), controls: specs, axis: axis?.key ?? null };
}

function quantity(value: number, unit: string): Quantity {
  if (!Number.isFinite(value))
    throw Error("Solver returned a non-finite reading.");
  return { value, unit };
}
function point(model: Model, overrides: Params): SolverPoint {
  const { id } = model;
  if ("solve" in model) {
    const p = validateBench(model, { ...benchDefaults(model), ...overrides });
    const output = model.solve(p);
    return {
      id,
      kind: "workshop",
      parameters: p,
      link: encodeLab(model, p),
      readings: Object.fromEntries(
        output.readings.map((r) => [r.label, quantity(r.value, r.unit)]),
      ),
      details: [],
      warning: output.warning ?? "",
      checks: model.checks(p),
    };
  }
  const { rpm, ...rest } = overrides;
  const shaft = operatingAxis(model).key === "rpm";
  const speed =
    shaft || rpm !== undefined
      ? checkSpeed(model, rpm ?? model.limit / 2)
      : undefined;
  const p = validateParams(model, {
    ...defaults(model),
    ...(piston(model) ? { cut: 0 } : {}),
    ...rest,
  });
  const x = operatingPoint(model, p, speed ?? 0);
  const r = evaluate(model, p, x);
  return {
    id,
    kind: "preset",
    parameters: speed === undefined ? p : { ...p, rpm: speed },
    link: encodeExperiment({ ...preset(model, p), rpm: speed }),
    readings: {
      rpm: quantity(r.rpm, "rpm"),
      torque: quantity(r.torque, "N·m"),
      power: quantity(r.power, "W"),
      efficiency: quantity(r.efficiency, "1"),
      input: quantity(r.input, "W"),
      fuel: quantity(r.fuel, "kg/s"),
      thrust: quantity(r.thrust, "N"),
      heat: quantity(r.heat, "W"),
      current: quantity(r.current, "A"),
    },
    details: r.details.map(([label, value, unit]) => ({
      label,
      ...quantity(value, unit),
    })),
    warning: r.warning,
    checks: [],
  };
}

function keys(input: object, allowed: string[]) {
  for (const key of Object.keys(input))
    if (!allowed.includes(key))
      throw Error("Unknown request field " + key + ".");
}
function record(input: unknown): input is Record<string, unknown> {
  return !!input && typeof input === "object" && !Array.isArray(input);
}

// Validate external JSON at runtime as well as typed requests. Sweeps are
// batches of independent steady points in caller order, with no hidden
// integration state. Every returned link reopens that point in the UI.
export function solve<T extends SolverRequest>(
  input: T,
): Extract<SolverResponse, { action: T["action"] }>;
export function solve(input: SolverRequest): SolverResponse {
  if (!record(input) || input.version !== 1)
    throw Error("Expected solver version 1.");
  const { action } = input;
  const base = ["action", "version"];
  if (action === "list") {
    keys(input, base);
    return {
      version: 1,
      solver: solverRevision,
      action,
      models: [...machines, ...benches].map(info),
    };
  }
  if (action !== "describe" && action !== "point" && action !== "sweep")
    throw Error("Unknown solver action.");
  if (typeof input.id !== "string" || !input.id)
    throw Error("Expected a model id.");
  const model = benchById(input.id) ?? machineById(input.id);
  if (action === "describe") {
    keys(input, [...base, "id"]);
    return { version: 1, solver: solverRevision, action, ...describe(model) };
  }
  const p = input.parameters === undefined ? {} : input.parameters;
  if (!record(p) || !Object.values(p).every(Number.isFinite))
    throw Error("Expected a map of finite numeric parameters.");
  const fields = [...base, "id", "parameters"];
  if (action === "point") {
    keys(input, fields);
    return {
      version: 1,
      solver: solverRevision,
      action,
      point: point(model, p),
    };
  }
  keys(input, [...fields, "control", "values"]);
  const { control, values } = input;
  if (typeof control !== "string" || !control)
    throw Error("Expected a sweep control.");
  if (Object.hasOwn(p, control))
    throw Error("Supply " + control + " only in sweep values.");
  if (
    !Array.isArray(values) ||
    !values.length ||
    !Array.from(values).every(Number.isFinite)
  )
    throw Error("Expected a nonempty array of finite sweep values.");
  const points = values.map((value, index) => {
    try {
      return point(model, { ...p, [control]: value });
    } catch (error) {
      throw Error(
        "Sample " +
          (index + 1) +
          ": " +
          (error instanceof Error ? error.message : String(error)),
      );
    }
  });
  return { version: 1, solver: solverRevision, action, control, points };
}
