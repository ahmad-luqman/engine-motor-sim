import { useState } from "react";
import { Gauge } from "lucide-react";
import { getMachine, type Machine, type Params } from "./sim/catalog";
import { experiments, type Overlay, type View } from "./sim/registry";
import {
  decodeExperiment,
  solverRevision,
  type Experiment,
  type SavedExperiment,
} from "./sim/experiment";
import type { Frame } from "./sim/bench";
import type { Configuration } from "./sim/setup";
import { Adjustment, fmt } from "./widgets";
import { ShareActions } from "./setups";
import "./experiments.css";

export function readLocation() {
  try {
    return { experiment: decodeExperiment(location.hash), error: "" };
  } catch (err) {
    return {
      experiment: decodeExperiment("#i4"),
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
export function activeRun(e: Experiment) {
  return e.active === "b" ? e.b! : e.a;
}
export type Pair = { other: Configuration; second: boolean; dual?: 1 };
export const pairFor = (e: Experiment): Pair | undefined =>
  e.b
    ? {
        other: e.active === "b" ? e.a : e.b,
        second: e.active === "b",
        dual: e.dual,
      }
    : undefined;

export function snapshotExperiment(
  m: Machine,
  p: Params,
  f: Frame,
  view: View,
  overlay: Overlay,
  pair?: Pair,
): Experiment {
  const current = { id: m.id, p };
  const angle = Math.floor(f.angle);
  return {
    a: pair?.second ? pair.other : current,
    ...(pair && { b: pair.second ? current : pair.other }),
    ...(pair?.dual && { dual: pair.dual }),
    ...(pair?.second && { active: "b" as const }),
    ...(f.heldRpm !== undefined
      ? { rpm: f.heldRpm }
      : experiments(m).shaft && { start: f.r.rpm }),
    angle,
    view,
    overlay,
  };
}

export function ShaftControl({
  m,
  rpm,
  speed,
  set,
  limit = m.limit,
}: {
  m: Machine;
  rpm?: number;
  speed: number;
  set: (rpm?: number) => void;
  limit?: number;
}) {
  return (
    <div className="shaftControl">
      <div className="switchPanel">
        <button aria-pressed={rpm === undefined} onClick={() => set()}>
          Free shaft
        </button>
        <button
          aria-pressed={rpm !== undefined}
          onClick={() => set(Math.min(limit, Math.round(speed)))}
        >
          <Gauge />
          Hold speed
        </button>
      </div>
      {rpm !== undefined && (
        <>
          <Adjustment
            c={{
              key: "rpm",
              label: "Imposed speed",
              value: rpm,
              min: 0,
              max: limit,
              step: 1,
              unit: "rpm",
            }}
            v={rpm}
            change={set}
          />
          <p>
            The dyno holds mean speed and replaces the brake. Heat still evolves
            during playback.
          </p>
        </>
      )}
    </div>
  );
}

export function ShareExperiment({
  fragment,
  save,
}: {
  fragment: string;
  save: () => void;
}) {
  const e = decodeExperiment(fragment);
  return (
    <div className="shareExperiment">
      <h3>
        {getMachine(e.a.id).name}
        {e.b && " · A / B"}{" "}
        {e.rpm !== undefined && "· " + fmt(e.rpm, 1) + " rpm"}
      </h3>
      <p>
        {e.view} · {e.overlay} · {e.angle}° ·{" "}
        {e.lab === "drive"
          ? "Field weakening"
          : e.lab === "map"
            ? "Operating map"
            : e.road
              ? "Road load"
              : e.rpm !== undefined
                ? "Imposed speed"
                : e.start !== undefined
                  ? "Free shaft"
                  : "Prescribed conditions"}
      </p>
      {e.winding !== undefined && (
        <p>Initial winding temperature · {fmt(e.winding, 1)} °C</p>
      )}
      {e.crown !== undefined && (
        <p>Initial temperature for each piston · {fmt(e.crown, 2)} °C</p>
      )}
      <ShareActions fragment={fragment} save={save} />
      <p>
        {e.lab === "map"
          ? "Restores map settings and any road overlay. Imported measurements stay in this browser."
          : e.road
            ? "Restores the road test, initial crown temperature and timed inputs" +
              (e.reference ? " for A and the pinned B trial." : " for run A.")
            : "Opens paused and muted with the selected controls and angle. History starts fresh."}{" "}
        Solver {solverRevision}.
      </p>
    </div>
  );
}

export function CompareCuts({
  m,
  p,
  frame,
  saved,
  open,
}: {
  m: Machine;
  p: Params;
  frame: Frame;
  saved: SavedExperiment[];
  open: (e: Experiment) => void;
}) {
  const options = saved.filter((s) => experiments(getMachine(s.id)).firing);
  const [index, select] = useState(-1);
  const other = options[index];
  const speed = Math.min(
    m.limit,
    other ? getMachine(other.id).limit : m.limit,
    frame.heldRpm ?? Math.round(frame.r.rpm),
  );
  return (
    <div className="pairBuilder">
      <label className="option">
        Run B
        <select
          aria-label="Firing comparison reference"
          value={index}
          onChange={(e) => select(+e.target.value)}
        >
          <option value={-1}>Copy current setup</option>
          {options.map((s, i) => (
            <option key={i} value={i}>
              {s.name}
            </option>
          ))}
        </select>
      </label>
      <p>
        Use {m.name} as A. Both runs start at {fmt(speed, 0)} rpm. Change the
        fuel cuts on either run.
      </p>
      <button
        className="primary"
        onClick={() =>
          open({
            a: { id: m.id, p },
            b: other ? { id: other.id, p: other.p } : { id: m.id, p: { ...p } },
            rpm: speed,
            angle: Math.floor(frame.angle),
            view: "Cutaway",
            overlay: "Studio",
          })
        }
      >
        Compare firing patterns
      </button>
    </div>
  );
}
