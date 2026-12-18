import type { Balance } from "./balance";
import { offset, type Machine } from "./catalog";
import type { driveSweep } from "./driveSweep";
import type { RoadRun } from "./road";
import type { OperatingMap } from "./maps";

// Prediction lessons for the guided experiments. Each answer is computed
// from the same solver output the lab plots, so a lesson opened on a live,
// edited machine still states what that machine does.

type DriveRows = ReturnType<typeof driveSweep>;
export type DriveOutcome = "keeps" | "drops" | "opens";
export const driveChoices: { id: DriveOutcome; label: string }[] = [
  { id: "keeps", label: "Torque barely changes" },
  { id: "drops", label: "Torque falls sharply" },
  { id: "opens", label: "The drive loses control" },
];

// What switching field weakening off does at the held speed. Below about
// base speed the two controllers agree, so there is nothing to predict.
export function driveLesson(rows: DriveRows, rpm: number) {
  const row = rows.find((r) => r.rpm === rpm);
  if (!row) return;
  const base = row.base_rpm;
  // An open drive has no torque to compare: either nothing is commanded or
  // even field weakening cannot hold the voltage limit.
  if (!row.controlled)
    return {
      base,
      ready: false,
      reason: row.command_A === 0 ? ("off" as const) : ("beyond" as const),
    };
  if (rpm < base * 1.05)
    return { base, ready: false, reason: "below" as const };
  const outcome: DriveOutcome = !row.qOnly_controlled
    ? "opens"
    : row.qOnly_torque_Nm > 0.8 * row.torque_Nm
      ? "keeps"
      : "drops";
  // The lowest speed at which the q-only drive can no longer regulate.
  const dropout = rows.find((r) => r.rpm > base && !r.qOnly_controlled)?.rpm;
  return {
    base,
    ready: true,
    outcome,
    withField: row.torque_Nm,
    without: row.qOnly_torque_Nm,
    dropout,
  };
}

export type BalanceOutcome = "none" | "force" | "moment";
export const balanceChoices: { id: BalanceOutcome; label: string }[] = [
  { id: "none", label: "The mounts feel no difference" },
  { id: "force", label: "A shaking force appears" },
  { id: "moment", label: "A rocking moment appears" },
];

// Cylinder numbers that share a crank throw, from each cylinder's phase.
export function throws(m: Machine) {
  const groups = new Map<number, number[]>();
  for (let i = 0; i < m.n; i++) {
    const pin = Math.round(((offset(m, i) % 360) + 360) % 360);
    groups.set(pin, [...(groups.get(pin) ?? []), i + 1]);
  }
  return [...groups.values()];
}

// What changing to the other firing order does to the first-order
// reactions. Within a newton or newton-metre the two are the same.
export function balanceLesson(now: Balance, next: Balance) {
  const outcome: BalanceOutcome =
    next.peak.primaryForce > now.peak.primaryForce + 1
      ? "force"
      : next.peak.primaryMoment > now.peak.primaryMoment + 1
        ? "moment"
        : "none";
  return { outcome, now: now.peak, next: next.peak };
}

export type RoadOutcome = "a" | "b" | "same";
export const lessonGrade = 6;
export type Pull = { ratio: number; run: RoadRun };
export const pullDone = (x: Pull) =>
  x.run.status === "complete" && x.run.rows.length > 0;
const pull = (x: Pull) => {
  const end = x.run.rows.at(-1);
  return pullDone(x) && end
    ? {
        ratio: x.ratio,
        status: x.run.status,
        done: true as const,
        time: end.time_s,
        fuel: end.fuel_g,
        rate: end.fuel_g / end.time_s,
      }
    : { ratio: x.ratio, status: x.run.status, done: false as const };
};

// Which locked gear burns less fuel for the same 40–80 km/h pull on the
// hill. Runs are matched to the level pulls by ratio, not by position, so
// swapping the gears afterwards cannot relabel them. A gear that cannot
// finish loses; if neither finishes there is no verdict. Within 2% the
// two are called the same.
export function roadLesson(flat: [Pull, Pull], hill: Pull[]) {
  const matched = flat.map((f) => hill.find((h) => h.ratio === f.ratio));
  if (matched.some((h) => !h)) return;
  const [a, b] = matched.map((h) => pull(h!));
  const level = flat.map(pull);
  let outcome: RoadOutcome | undefined;
  if (a.done && b.done)
    outcome =
      Math.abs(a.fuel - b.fuel) < 0.02 * Math.min(a.fuel, b.fuel)
        ? "same"
        : a.fuel < b.fuel
          ? "a"
          : "b";
  else if (a.done) outcome = "a";
  else if (b.done) outcome = "b";
  // The lower gear has the larger overall ratio.
  const lower = a.ratio > b.ratio ? 0 : 1;
  return { outcome, flat: level, hill: [a, b], lower };
}

export type MapOutcome = "slow" | "fast" | "same";

// Two grid cells that make about the same power, one slow at heavy load
// and one at about 2.4 times the speed at light load. Only fuel-burning
// machines with a fuel-per-kWh map take part.
export function mapLesson(grid: OperatingMap) {
  const cells = grid.cells
    .map((c, index) => ({
      index,
      x: c.x,
      y: c.y,
      power: c.values.power_kW ?? 0,
      bsfc: c.values.bsfc_g_kWh,
    }))
    .filter((c) => c.bsfc != null && c.power > 0);
  if (!cells.length) return;
  const target = 0.3 * Math.max(...cells.map((c) => c.power));
  const near = cells.filter((c) => Math.abs(c.power - target) < 0.03 * target);
  if (near.length < 2) return;
  const lowest = Math.min(...near.map((c) => c.x));
  const slow = near
    .filter((c) => c.x === lowest)
    .reduce((a, b) =>
      Math.abs(a.power - target) <= Math.abs(b.power - target) ? a : b,
    );
  const fast = near
    .filter((c) => c.x > 1.6 * slow.x)
    .reduce<(typeof near)[number] | undefined>(
      (a, b) =>
        !a || Math.abs(b.x - 2.4 * slow.x) < Math.abs(a.x - 2.4 * slow.x)
          ? b
          : a,
      undefined,
    );
  if (!fast) return;
  const [s, f] = [slow.bsfc!, fast.bsfc!];
  const outcome: MapOutcome =
    Math.abs(s - f) < 0.03 * Math.min(s, f) ? "same" : s < f ? "slow" : "fast";
  return { target, slow, fast, outcome };
}
