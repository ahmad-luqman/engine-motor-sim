import type { driveSweep } from "./driveSweep";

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
  if (rpm < base * 1.05 || !row.controlled) return { base, ready: false };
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
