import type { Knock } from "./knock";
export const rad = Math.PI / 180,
  rpmRad = Math.PI / 30;
export const clamp = (v: number, lo = 0, hi = 1) =>
  Math.max(lo, Math.min(v, hi));
export const mod = (x: number, n: number) => ((x % n) + n) % n;
export type Sample = {
  angle: number;
  volume: number;
  pressure: number;
  temp: number;
  burn: number;
};
export type Reading = [string, number, string];
export type Exhaust = {
  co2: number;
  water: number;
  oxygen: number;
  nitrogen: number;
  unburned: number;
};
export type Stream = {
  ambient: number;
  intakeT: number;
  outletT: number;
  intakeP: number;
  outletP: number;
  air: number;
  out: number;
  bypass?: number;
  bypassT?: number;
  bypassVelocity?: number;
  velocity?: number;
  gasCp?: number;
};
export type Field = {
  drive?: import("./pmDrive").PMDrive;
  flux: number;
  emf: number;
  frequency: number;
  excitation: number;
  reactance: number;
  resistance: number;
  fieldRPM: number;
  slip: number;
};
export type Result = {
  steam?: import("./steam").SteamState;
  space?: import("./space").SpaceState;
  stream?: Stream;
  field?: Field;
  exhaust?: Exhaust;
  stations?: { label: string; pressure: number; temp: number }[];
  rpm: number;
  torque: number;
  power: number;
  efficiency: number;
  input: number;
  fuel: number;
  thrust: number;
  heat: number;
  current: number;
  cycle: Sample[];
  knock?: Knock;
  cylinders?: Sample[][];
  details: Reading[];
  warning: string;
};
export function result(
  rpm: number,
  torque: number,
  input: number,
  details: Reading[],
  extra: Partial<Result> = {},
): Result {
  const power = torque * rpm * rpmRad;
  return {
    rpm,
    torque,
    power,
    input,
    efficiency: input > 0 ? Math.max(0, power / input) : 0,
    fuel: 0,
    heat: 0,
    current: 0,
    cycle: [],
    details,
    thrust: 0,
    warning: "",
    ...extra,
  };
}
