import {
  getMachine,
  controls,
  piston,
  type Machine,
  type Params,
} from "./catalog";
export type Configuration = { id: string; p: Params };
export type Setup = Configuration & { name: string };

export function machineById(id: string) {
  const m = getMachine(id);
  if (m.id !== id)
    throw Error("Unknown machine or invalid firing order: " + id);
  return m;
}

// Keep links, portable setups and CLI overrides on the same control grid.
export function validateParams(m: Machine, p: Params, legacy = false): Params {
  const valid: Params = {};
  for (const s of controls(m)) {
    for (const c of s.items) {
      const optional =
        legacy &&
        (s.title === "Materials" ||
          s.title === "Gas exchange" ||
          c.key === "weakening");
      const v = optional && !Object.hasOwn(p, c.key) ? c.value : p[c.key];
      // A map may return a Mach between hundredths or a continuous
      // cruise throttle between the manual slider's whole percentages.
      const sample =
        (c.key === "throttle" &&
          (m.kind === "petrol" || m.kind === "diesel")) ||
        (m.kind === "turbofan" &&
          c.key === "mach" &&
          Math.abs((120 * v) / c.max - Math.round((120 * v) / c.max)) < 1e-9);
      if (
        !Number.isFinite(v) ||
        v < c.min ||
        v > c.max ||
        (!sample &&
          Math.abs((v - c.min) / c.step - Math.round((v - c.min) / c.step)) >
            1e-7)
      )
        throw Error(
          `${c.key}=${v} is invalid. Use ${c.min}–${c.max}${c.unit ? " " + c.unit : ""} in steps of ${c.step}.`,
        );
      valid[c.key] = v;
    }
  }
  if (piston(m) && Object.hasOwn(p, "cut")) {
    if (!Number.isInteger(p.cut) || p.cut < 0 || p.cut >= 1 << m.n)
      throw Error(
        `cut must be an integer mask from 0 to ${(1 << m.n) - 1} for ${m.n} cylinders.`,
      );
    valid.cut = p.cut;
  }
  for (const key of Object.keys(p))
    if (!Object.hasOwn(valid, key))
      throw Error("Unknown parameter " + key + " for " + m.id);
  return valid;
}

export function parseSetup(value: unknown): Setup | undefined {
  if (!value || typeof value !== "object") return;
  const { name, id, p } = value as Setup;
  if (
    typeof name !== "string" ||
    !name.trim() ||
    name.length > 50 ||
    typeof id !== "string" ||
    !p ||
    typeof p !== "object" ||
    Array.isArray(p)
  )
    return;
  try {
    return {
      name: name.trim(),
      id,
      p: validateParams(machineById(id), p, true),
    };
  } catch {
    return;
  }
}

export function numeric(key: string, value: string) {
  if (
    !/^-?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value) ||
    !Number.isFinite(+value)
  )
    throw Error("Expected a numeric value for " + key);
  return +value;
}
