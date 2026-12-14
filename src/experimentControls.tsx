import { useState } from "react";
import {
  ArrowUpRight,
  Axis3d,
  Check,
  Copy,
  FlaskConical,
  Gauge,
  Grid3x3,
  Link2,
  Save,
  Route,
  Ship,
  Waves,
  Zap,
} from "lucide-react";
import { getMachine, type Machine, type Params } from "./sim/catalog";
import { experiments, type Overlay, type View } from "./sim/registry";
import {
  decodeExperiment,
  firingExample,
  preset,
  solverRevision,
  type Experiment,
  type SavedExperiment,
} from "./sim/experiment";
import { nearestMapCell } from "./sim/mapSpec";
import { roadDefaults } from "./sim/roadPlan";
import { labPrefix } from "./sim/workshop/link";
import type { Frame } from "./sim/bench";
import type { Configuration } from "./sim/setup";
import { Adjustment, fmt } from "./widgets";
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
  const url = new URL(fragment, window.location.href).href;
  const [status, setStatus] = useState("");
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
      <label>
        Experiment link
        <input readOnly value={url} onFocus={(ev) => ev.target.select()} />
      </label>
      <button
        className="primary"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(url);
            setStatus("Copied");
          } catch {
            setStatus("Select the link and copy it from the text box.");
          }
        }}
      >
        {status === "Copied" ? <Check /> : <Copy />}Copy link
      </button>
      <div role="status">{status}</div>
      <button className="text" onClick={save}>
        <Save />
        Save experiment locally
      </button>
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

export function ExperimentMenu({
  m,
  p,
  frame,
  saved,
  open,
  share,
}: {
  m: Machine;
  p: Params;
  frame: Frame;
  saved: SavedExperiment[];
  open: (e: Experiment) => void;
  share: () => void;
}) {
  const options = saved.filter((s) => experiments(getMachine(s.id)).firing);
  const [index, select] = useState(-1);
  const other = options[index];
  const speed = Math.min(
    m.limit,
    other ? getMachine(other.id).limit : m.limit,
    frame.heldRpm ?? Math.round(frame.r.rpm),
  );
  const available = experiments(m);
  return (
    <div className="experimentMenu">
      <button
        className="mission"
        onClick={() => open(decodeExperiment(firingExample))}
      >
        <Waves />
        <span>
          <b>Firing patterns</b>Which engine fires unevenly? Compare two
          inline-fours with identical dyno curves at 3,600 rpm.
        </span>
        <ArrowUpRight />
      </button>
      <button
        className="mission"
        onClick={() =>
          open({
            ...(available.balance ? preset(m, p) : preset(getMachine("i4"))),
            lab: "balance",
            rpm: available.balance ? (frame.heldRpm ?? 3600) : 3600,
            angle: 0,
          })
        }
      >
        <Axis3d />
        <span>
          <b>Engine balance</b>Inspect shaking forces and rocking moments on{" "}
          {available.balance ? m.name : "Inline-4"}. Change the firing order and
          crank layout.
        </span>
        <ArrowUpRight />
      </button>
      <button
        className="mission"
        onClick={() => {
          const base = available.road ? preset(m, p) : preset(getMachine("i4"));
          open({
            ...base,
            a: { ...base.a, p: { ...base.a.p, throttle: 100 } },
            lab: "road",
            road: roadDefaults(
              available.road ? frame.body.temp : base.a.p.ambient,
            ),
          });
        }}
      >
        <Route />
        <span>
          <b>Road load</b>Run {available.road ? m.name : "Inline-4"} from 40 to
          80 km/h. Compare two locked gears on the flat and uphill.
        </span>
        <ArrowUpRight />
      </button>
      <button
        className="mission"
        onClick={() => {
          const base = available.map ? preset(m, p) : preset(getMachine("i4"));
          open({
            ...base,
            lab: "map",
            cell: available.map
              ? nearestMapCell(m, p, frame.heldRpm)
              : undefined,
            winding:
              m.kind === "pmsm"
                ? Math.max(-30, Math.min(220, Math.round(frame.temp)))
                : undefined,
          });
        }}
      >
        <Grid3x3 />
        <span>
          <b>Operating map</b>Explore {available.map ? m.name : "Inline-4"}{" "}
          across 2,541 operating points. Inspect a prediction or open it on the
          bench.
        </span>
        <ArrowUpRight />
      </button>
      <button
        className="mission"
        onClick={() => {
          const base = available.drive
            ? preset(m, p)
            : preset(getMachine("pmsm"));
          open({
            ...base,
            a: { ...base.a, p: { ...base.a.p, weakening: 1 } },
            lab: "drive",
            rpm: available.drive ? (frame.heldRpm ?? 8000) : 8000,
            overlay: "Field",
            winding: available.drive
              ? Math.max(-30, Math.min(220, Math.round(frame.temp)))
              : base.a.p.ambient,
          });
        }}
      >
        <Zap />
        <span>
          <b>Field weakening</b>Drag the PM synchronous motor through its
          voltage limit. See how much torque remains at high speed.
        </span>
        <ArrowUpRight />
      </button>
      <a className="mission" href={labPrefix + "/ship-diesel"}>
        <Ship />
        <span>
          <b>Marine collection</b>Compare a ship diesel and a nuclear-electric
          drive on the same hull, or trim a research submersible.
        </span>
        <ArrowUpRight />
      </a>
      <a className="mission" href={labPrefix}>
        <FlaskConical />
        <span>
          <b>Workshop</b>Try bench experiments beyond the 3D presets, from pumps
          and linkages to drives and power cycles.
        </span>
        <ArrowUpRight />
      </a>
      {available.firing && (
        <div className="pairBuilder">
          <h3>Compare your own cuts</h3>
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
            Use {m.name} as A. Both runs start at {fmt(speed, 0)} rpm. Change
            the fuel cuts on either run.
          </p>
          <button
            className="primary"
            onClick={() =>
              open({
                a: { id: m.id, p },
                b: other
                  ? { id: other.id, p: other.p }
                  : { id: m.id, p: { ...p } },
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
      )}
      <button className="text" onClick={share}>
        <Link2 />
        Share current experiment
      </button>
    </div>
  );
}
