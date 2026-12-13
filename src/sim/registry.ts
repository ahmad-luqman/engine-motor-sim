import {
  aviation,
  controls,
  electric,
  gasLab,
  piston,
  space,
  steamEngine,
  type Machine,
  type Params,
} from "./catalog";

export type AxisKey = "rpm" | "mach" | "rate" | "sampleTemp" | "distance";
export type Axis = {
  key: AxisKey;
  label: string;
  unit: string;
  min: number;
  max: number;
};
export function operatingAxis(m: Machine): Axis {
  const key = aviation(m)
    ? "mach"
    : m.kind === "newcomen"
      ? "rate"
      : space(m)
        ? gasLab(m)
          ? "sampleTemp"
          : "distance"
        : "rpm";
  if (key === "rpm")
    return { key, label: "Shaft speed", unit: "rpm", min: 0, max: m.limit };
  const { label, unit, min, max } = controls(m)
    .flatMap((s) => s.items)
    .find((c) => c.key === key)!;
  return { key, label, unit: key === "mach" ? "Mach" : unit, min, max };
}

export const sweepPoints = 121;
export function sweepAxis(m: Machine) {
  const { min, max } = operatingAxis(m);
  return Array.from(
    { length: sweepPoints },
    (_, i) => min + ((max - min) * i) / (sweepPoints - 1),
  );
}
export function operatingPoint(m: Machine, p: Params, rpm: number) {
  if (aviation(m)) return p.mach;
  if (m.kind === "newcomen") return p.rate;
  if (space(m)) return gasLab(m) ? p.sampleTemp : p.distance;
  return rpm;
}

export function experiments(m: Machine) {
  const shaft = !aviation(m) && !space(m) && m.kind !== "newcomen";
  const firing = shaft && piston(m);
  return {
    shaft,
    firing,
    balance: firing,
    drive: m.kind === "pmsm",
    road: firing,
    map:
      firing ||
      m.kind === "pmsm" ||
      m.kind === "turbofan" ||
      m.kind === "marine",
  };
}

export const views = ["Cutaway", "Assembled", "Exploded"] as const;
export type View = (typeof views)[number];
export function overlays(m: Machine) {
  return [
    "Studio",
    steamEngine(m)
      ? "Steam flow"
      : space(m)
        ? "Particles"
        : electric(m)
          ? "Field"
          : m.kind === "stirling"
            ? "Gas flow"
            : "Airflow",
    "Thermal",
  ] as const;
}
export type Overlay = ReturnType<typeof overlays>[number];
export const periodDegrees = (m: Machine) =>
  m.kind === "rotary"
    ? 1080
    : piston(m) || m.kind === "turbofan" || m.kind === "turboprop"
      ? 720
      : 360;
