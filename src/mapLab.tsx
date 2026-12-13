import { useMemo, useState } from "react";
import { ArrowUpRight, Download, Grid3x3, Link2, Route, X } from "lucide-react";
import { getMachine } from "./sim/catalog";
import { preset, type Experiment } from "./sim/experiment";
import {
  mapHeight,
  mapWidth,
  mapDefinition,
  quantities,
  type Metric,
} from "./sim/mapSpec";
import {
  mapTable,
  sensitivity,
  type MapCell,
  type OperatingMap,
} from "./sim/maps";
import { roadDefaults } from "./sim/roadPlan";
import { roadExplanation, type RoadRun } from "./sim/road";
import { clamp } from "./sim/common";
import { Measurements } from "./measurements";
import { MapPlot, numberText } from "./mapPlot";
import { Range } from "./range";
import { useBatch } from "./useBatch";
import { Adjustment, csv, fmt } from "./widgets";

export type MapSettings = Pick<
  Experiment,
  "cell" | "metric" | "projection" | "winding"
>;
export function mapSettings({
  cell,
  metric,
  projection,
  winding,
}: Experiment): MapSettings {
  return { cell, metric, projection, winding };
}
type Props = {
  input: Experiment;
  change: (values: MapSettings) => void;
  open: (e: Experiment) => void;
  exit: () => void;
  share: () => void;
};
function chosenPoint(
  input: Experiment,
  grid: OperatingMap,
  c: MapCell,
): Experiment {
  const m = getMachine(input.a.id),
    { x, y } = grid.def;
  const p = { ...input.a.p, [y.key]: c.y };
  if (x.key !== "rpm") p[x.key] = c.x;
  return {
    ...preset(m, p),
    rpm: x.key === "rpm" ? c.x : undefined,
    winding: grid.winding,
    view: input.view,
    angle: input.angle,
    overlay: input.overlay,
  };
}

function DriveSummary({
  run,
  select,
  xMax,
}: {
  run: RoadRun;
  select: (index: number) => void;
  xMax: number;
}) {
  const bands = useMemo(() => {
    const bands = Array(12).fill(0) as number[];
    for (let i = 1; i < run.rows.length; i++) {
      const a = run.rows[i - 1],
        b = run.rows[i];
      const index = Math.floor(((a.rpm + b.rpm) * 6) / xMax);
      bands[clamp(index, 0, 11)] += b.fuel_g - a.fuel_g;
    }
    return bands;
  }, [run, xMax]);
  if (run.status !== "complete")
    return (
      <p className="notice">Road overlay · {roadExplanation[run.status]}</p>
    );
  const max = Math.max(...bands);
  return (
    <div className="fuelBands">
      <h3>Fuel by speed band · {fmt(run.rows.at(-1)!.fuel_g, 2)} g total</h3>
      <p>
        Each interval adds its fuel to the band containing its mean rpm. Select
        a band to probe a nearby grid point.
      </p>
      {bands.map((fuel, i) => {
        if (fuel === 0) return null;
        const from = (xMax * i) / 12,
          to = (xMax * (i + 1)) / 12;
        return (
          <button
            key={i}
            onClick={() => {
              const nearest = run.rows.reduce((a, b) =>
                Math.abs(a.rpm - (from + to) / 2) <
                Math.abs(b.rpm - (from + to) / 2)
                  ? a
                  : b,
              );
              select(
                Math.round((nearest.rpm / xMax) * (mapWidth - 1)) +
                  mapWidth * Math.round(nearest.throttle_pct / 5),
              );
            }}
          >
            <span>
              {fmt(from, 0)}–{fmt(to, 0)} rpm
            </span>
            <span>
              <i style={{ width: (fuel / max) * 100 + "%" }} />
            </span>
            <b>{fmt(fuel, 2)} g</b>
          </button>
        );
      })}
    </div>
  );
}

function Inspector({
  input,
  grid,
  index,
  metric,
  change,
  open,
}: Pick<Props, "input" | "change" | "open"> & {
  grid: OperatingMap;
  index: number;
  metric: Metric;
}) {
  const c = grid.cells[index];
  const { x, y } = grid.def;
  const column = index % mapWidth,
    row = Math.floor(index / mapWidth);
  const motor = grid.winding !== undefined;
  const value = c.values[metric];
  const ambiguous = input.projection && !c.unique;
  const trial = sensitivity(
    getMachine(input.a.id),
    input.a.p,
    c,
    metric,
    grid.winding,
  );
  return (
    <>
      <section>
        <div className="row">
          <b>{x.label}</b>
          <output>
            {x.key === "rpm" ? fmt(c.x, 2) + " rpm" : fmt(c.x, 6)}
          </output>
        </div>
        <Range
          aria-label="Map speed"
          aria-valuetext={String(c.x) + " " + x.unit}
          min={0}
          max={mapWidth - 1}
          value={column}
          onChange={(ev) => change({ cell: row * mapWidth + +ev.target.value })}
        />
        <div className="row">
          <b>{y.label}</b>
          <output>
            {fmt(c.y, 0)} {y.unit}
          </output>
        </div>
        <Range
          aria-label={"Map " + y.label}
          aria-valuetext={String(c.y) + " " + y.unit}
          min={0}
          max={mapHeight - 1}
          value={row}
          onChange={(ev) =>
            change({ cell: column + mapWidth * +ev.target.value })
          }
        />
        <div className="cellResult">
          {quantities[metric].label}
          <strong>
            {value == null
              ? "Unavailable"
              : numberText(value) + " " + quantities[metric].unit}
          </strong>
          {value == null && <p>{c.reason}</p>}
          {ambiguous && (
            <p>
              Hidden in the projection. Several commands can give this torque.
            </p>
          )}
        </div>
        {c.torque !== null && (
          <div className="row">
            Shaft torque <b>{fmt(c.torque, 2)} N·m</b>
          </div>
        )}
        {grid.def.metrics
          .filter((k) => k !== metric && c.values[k] != null)
          .map((k) => (
            <div className="row" key={k}>
              {quantities[k].label}
              <b>
                {numberText(c.values[k]!)} {quantities[k].unit}
              </b>
            </div>
          ))}
        <button
          className="primary"
          onClick={() => open(chosenPoint(input, grid, c))}
        >
          Open point on bench <ArrowUpRight />
        </button>
        <p>
          {motor
            ? "The shaft starts at the selected winding temperature. Winding heat evolves when you press Play."
            : x.key === "mach"
              ? "Mach and altitude are imposed. Zero flight power at rest can coincide with positive net thrust."
              : "The selected speed is imposed. The brake has no effect on this map."}
        </p>
      </section>
      <section>
        <h3>Local sensitivity</h3>
        <p>
          Vary only {trial.label.toLowerCase()} at this point. Values are model
          predictions.
        </p>
        {trial.samples.map((sample) => (
          <div className="row" key={sample.value}>
            {sample.value} {trial.unit}
            <b>
              {sample.output === null
                ? "—"
                : numberText(sample.output) + " " + quantities[metric].unit}
            </b>
          </div>
        ))}
      </section>
    </>
  );
}

export function MapLab({ input, change, open, exit, share }: Props) {
  const { id, p } = input.a,
    m = getMachine(id);
  const { road, winding } = input;
  const job = useMemo(
    () => ({ kind: "map" as const, id, p, winding, road }),
    [id, p, winding, road],
  );
  const { result, status } = useBatch(job);
  const [lines, toggle] = useState(true);
  const def = mapDefinition(m),
    { x, y } = def;
  const metric = input.metric ?? def.metrics[0];
  const index =
    input.cell ??
    Math.round((x.key === "rpm" ? 0.5 : p.mach / x.max) * (mapWidth - 1)) +
      mapWidth *
        clamp(Math.round((p[y.key] - y.min) / y.step), 0, mapHeight - 1);
  const torque = input.projection === "torque";
  const select = (cell: number) => change({ cell });
  return (
    <>
      <div className="page trialPage mapPage">
        <div className="pageTop">
          <button
            className="text"
            title="Download map CSV"
            disabled={!result}
            onClick={() => result && csv(mapTable(result.grid), id + "-map")}
          >
            <Download />
            Map CSV
          </button>
        </div>
        <div className="pageBody">
          <h1>
            <Grid3x3 />
            Operating map
          </h1>
          <p>
            Model predictions · 121 speeds × 21 {y.label.toLowerCase()} settings
            {m.kind === "pmsm" &&
              " · " + (winding ?? p.ambient) + "°C windings"}
            {m.kind === "turbofan" && " · " + p.throttle + "% throttle"}
          </p>
          <div className="chartControls">
            <select
              aria-label="Map quantity"
              value={metric}
              onChange={(ev) => change({ metric: ev.target.value as Metric })}
            >
              {def.metrics.map((k) => (
                <option key={k} value={k}>
                  {quantities[k].label}
                </option>
              ))}
            </select>
            <div className="pills">
              {def.projection && (
                <button
                  className={torque ? "selected" : ""}
                  aria-pressed={torque}
                  onClick={() =>
                    change({ projection: torque ? undefined : "torque" })
                  }
                >
                  Torque axis
                </button>
              )}
              {!torque && (
                <button
                  aria-pressed={lines}
                  className={lines ? "selected" : ""}
                  onClick={() => toggle(!lines)}
                >
                  Contours
                </button>
              )}
            </div>
          </div>
          {status}
          {result && (
            <>
              <Measurements
                key={metric}
                m={m}
                p={p}
                winding={result.grid.winding}
                metric={metric}
                torque={torque}
              >
                {(observations) => (
                  <>
                    <MapPlot
                      observations={observations}
                      grid={result.grid}
                      index={index}
                      select={select}
                      metric={metric}
                      torque={torque}
                      lines={lines}
                      drive={result.drive}
                    />
                    <p>
                      Pick a sample on the grid, or move the two sliders. Open
                      the selected point on the bench to inspect it in 3D.
                    </p>
                    {result.drive && (
                      <DriveSummary
                        run={result.drive}
                        select={select}
                        xMax={x.max}
                      />
                    )}
                    {m.kind === "marine" && (
                      <p>
                        Net power deducts feed-pump work from gross shaft
                        output. Steam use is a mass rate.
                      </p>
                    )}
                  </>
                )}
              </Measurements>
            </>
          )}
        </div>
      </div>
      <aside className="labSide mapSide">
        <div className="panelTitle">
          <h2>Selected cell</h2>
          <button className="text" title="Leave map" onClick={exit}>
            <X />
          </button>
        </div>
        <div className="scroll">
          {m.kind === "pmsm" && (
            <section>
              <Adjustment
                c={{
                  key: "winding",
                  label: "Winding temperature",
                  value: 25,
                  min: -30,
                  max: 220,
                  unit: "°C",
                  step: 1,
                }}
                v={winding ?? p.ambient}
                change={(winding) => change({ winding })}
              />
            </section>
          )}
          {result && (
            <Inspector
              grid={result.grid}
              input={input}
              index={index}
              metric={metric}
              change={change}
              open={open}
            />
          )}
        </div>
        <div className="save">
          <button onClick={share}>
            <Link2 />
            Share
          </button>
          {def.projection && m.kind !== "pmsm" && (
            <button
              onClick={() =>
                open({
                  ...preset(m, road ? p : { ...p, throttle: 100 }),
                  lab: "road",
                  road: road ?? roadDefaults(p.ambient),
                })
              }
            >
              <Route />
              Road load
            </button>
          )}
        </div>
      </aside>
    </>
  );
}
