import { PumpPanel, PumpStroke } from "./pumpLab";
import { Range } from "./range";
import { useMemo, useState } from "react";
import {
  ArrowUpRight,
  ChevronRight,
  Download,
  Waves,
  ScanLine,
} from "lucide-react";
import { controls, type Machine, type Params } from "./sim/catalog";
import type { Frame } from "./sim/bench";
import { mod } from "./sim/common";
import {
  heatingTable,
  steamTable,
  steamTrace,
  type SteamState,
} from "./sim/steam";
import { flywheel } from "./sim/flywheel";
import { saturation } from "./sim/water";
import { steamStory, steamPhase, type SteamInspect } from "./steamData";
import { fmt, csv, colors, precision } from "./widgets";
import { Plot } from "./pages";
import { Instrument } from "./instruments";
import "./steam.css";
type Props = { m: Machine; p: Params; f: Frame };
export function SteamIntro({
  m,
  learn,
  open,
}: {
  m: Machine;
  learn: () => void;
  open: () => void;
}) {
  const story = steamStory(m);
  return (
    <section className="orbitIntro steamIntro">
      <h3>
        <Waves />
        {story.title}
      </h3>
      <p>{story.short}</p>
      <div>
        <button className="text" onClick={open}>
          Steam cycle
          <ArrowUpRight />
        </button>
        <button className="text" onClick={learn}>
          How it works
          <ArrowUpRight />
        </button>
      </div>
    </section>
  );
}

export const stageName = (i: number, count: number) =>
  count === 1
    ? "Cylinder"
    : ["High pressure", "Intermediate", "Low pressure"][i];
export function SteamPanel({ m, p, f, open }: Props & { open: () => void }) {
  const s = f.r.steam!;
  if (s.mine) return <PumpPanel f={f} open={open} />;
  return (
    <section className="steamPanel">
      <h3>
        <Waves />
        Steam path<span>{s.closed ? "Condensing" : "Open exhaust"}</span>
      </h3>
      <button className="compareMaterials" onClick={open}>
        Explore steam
        <ChevronRight />
      </button>
      <div className="steamPair">
        {[s.inlet, s.outlet].map((w, i) => (
          <div key={i}>
            {i ? "Exhaust" : "Admission"}
            <strong style={{ color: colors[i] }}>{fmt(w.T - 273.15)}°C</strong>
            <span>{fmt(w.P / 1000)} kPa</span>
          </div>
        ))}
      </div>
      {s.stages.map((stage, i) => {
        const a = steamPhase(m, p, s, f.angle, i);
        return (
          <div className="strokeRead" key={i}>
            <div>
              <strong>{stageName(i, s.stages.length)}</strong>
              <b>{fmt(stage.swept * 1000, 1)} L</b>
            </div>
            <div className="strokeLine">
              <i
                style={{
                  width: (a.opening ? a.fraction : 1 - a.fraction) * 100 + "%",
                  background: a.opening ? colors[0] : colors[1],
                }}
              />
              <i style={{ background: a.opening ? colors[1] : colors[0] }} />
            </div>
            <div>
              <span>
                {a.opening ? "Head" : "Rod"} · {a.phase}
              </span>
              <span>{fmt(a.local, 0)}°</span>
            </div>
          </div>
        );
      })}
      <p>
        {s.stages.length
          ? "Orange marks the working side of each piston. Blue marks the exhaust side."
          : "A continuous flow of steam supplies the turbine. The casing temperature changes more slowly than the steam."}
      </p>
      <dl className="scienceRows">
        {[
          ["Boiling point", fmt(s.boiling - 273.15), "°C"],
          ["Mass flow", fmt(s.mass, 3), "kg/s"],
          ["Liquid at outlet", fmt(100 * (1 - (s.outlet.quality ?? 1))), "%"],
          ["Heat delivered", fmt(s.boiler / 1000), "kW"],
          [
            s.closed ? "Condenser duty" : "Exhaust heat",
            fmt(s.rejected / 1000),
            "kW",
          ],
          ["Net of pump", fmt(s.net / 1000), "kW"],
          ["Net efficiency", fmt(s.boiler ? (100 * s.net) / s.boiler : 0), "%"],
        ].map(([label, value, unit]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>
              {value} <small>{unit}</small>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function WaterPath({ s }: { s: SteamState }) {
  const states = steamTable(s);
  const [i, choose] = useState(2);
  const selected = states[i];
  const limits = useMemo(() => {
    const sat = Array.from({ length: 91 }, (_, i) =>
      saturation(1000 * 16000 ** (i / 90)),
    );
    return [sat.map((a) => a.liquid), sat.map((a) => a.vapor)];
  }, []);
  const heating = useMemo(
    () => heatingTable(s).rows,
    [s.inlet.P, s.inlet.h, s.pump.h],
  );
  const x = (v: number) => 54 + 56 * v;
  const y = (v: number) =>
    245 - (205 * v) / Math.max(s.inlet.T - 273.15 + 25, 377);
  const pairs = states.map((a) => [a.entropy_kJ_kgK, a.temperature_C]);
  const knots = [
    pairs[0],
    ...heating.map((row) => [row.entropy_kJ_kgK, row.temperature_C]),
    ...pairs.slice(3),
  ];
  if (s.closed) {
    if (s.outlet.quality === undefined) {
      const low = saturation(s.outlet.P);
      knots.push([low.vapor.s / 1000, low.T - 273.15]);
    }
    knots.push(pairs[0]);
  }
  return (
    <>
      <div className="waterPlot">
        <svg
          viewBox="0 0 610 286"
          role="img"
          aria-label="Steam states on a temperature versus specific entropy plot"
        >
          {[0, 2, 4, 6, 8].map((n) => (
            <g key={n}>
              <path d={"M" + x(n) + ",30V245"} stroke="#303643" />
              <text x={x(n)} y={264} textAnchor="middle">
                {n}
              </text>
            </g>
          ))}
          {[0, 100, 200, 300, 400, 500, 600]
            .filter((n) => y(n) > 20)
            .map((n) => (
              <g key={n}>
                <path d={"M54," + y(n) + "H584"} stroke="#303643" />
                <text x={43} y={y(n) + 4} textAnchor="end">
                  {n}
                </text>
              </g>
            ))}
          <text x={54} y={17}>
            Temperature (°C)
          </text>
          <text x={316} y={282} textAnchor="middle">
            Specific entropy (kJ/kg·K)
          </text>
          {limits.map((line, j) => (
            <polyline
              key={j}
              points={line
                .map((w) => [x(w.s / 1000), y(w.T - 273.15)].join(","))
                .join(" ")}
              stroke="#68a6d2"
              strokeWidth={1.55}
              fill="none"
              strokeDasharray="4 4"
            />
          ))}
          <polyline
            points={knots.map(([a, b]) => [x(a), y(b)].join(",")).join(" ")}
            stroke="#fb8753"
            strokeWidth={2.4}
            strokeLinejoin="round"
            fill="none"
          />
          {pairs.map(([a, b], j) => (
            <circle
              key={j}
              cx={x(a)}
              cy={y(b)}
              r="4.5"
              fill="#ff9763"
              stroke="#191c24"
            />
          ))}
          <circle
            cx={x(pairs[i][0])}
            cy={y(pairs[i][1])}
            r="8"
            stroke="white"
            fill="none"
            strokeWidth="1.6"
          />
        </svg>
        <div className="steamStates">
          {states.map((row, j) => (
            <button
              key={j}
              className={i === j ? "chosen" : ""}
              onClick={() => choose(j)}
            >
              <span>{j + 1}</span>
              {row.state}
            </button>
          ))}
        </div>
      </div>
      <div className="readings">
        <div>
          Pressure<b>{fmt(selected.pressure_kPa, 2)} kPa</b>
        </div>
        <div>
          Temperature<b>{fmt(selected.temperature_C, 2)}°C</b>
        </div>
        <div>
          Specific volume<b>{fmt(selected.specific_m3_kg, 5)} m³/kg</b>
        </div>
        <div>
          Enthalpy<b>{fmt(selected.enthalpy_kJ_kg, 2)} kJ/kg</b>
        </div>
        <div>
          Entropy<b>{fmt(selected.entropy_kJ_kgK, 3)} kJ/kg·K</b>
        </div>
        <div>
          Phase
          <b>
            {typeof selected.quality === "number"
              ? fmt(100 * selected.quality, 1) + "% vapor"
              : i < 2
                ? "Liquid"
                : "Superheated"}
          </b>
        </div>
      </div>
      <p>
        Dashed curves mark saturated liquid and vapor up to 16 MPa. The orange
        line follows heating at constant pressure. Straight segments join the
        other calculated stations. Liquid and pump outlet points can nearly
        coincide.{" "}
        {s.closed
          ? "The condenser returns exhaust to saturated liquid."
          : "This locomotive vents to the atmosphere and draws fresh water."}
      </p>
    </>
  );
}

function Indicator({
  m,
  p,
  f,
  start,
  inspect,
}: { start: number; inspect: SteamInspect } & Props) {
  const [stage, change] = useState(start),
    [index, seek] = useState(Math.floor(mod(f.angle, 360)));
  const [metric, set] = useState("Pressure");
  const r = f.r,
    s = r.steam!;
  const row = s.stages[stage];
  const data = steamTrace(m, p, r.rpm, r.torque, stage);
  const phase = steamPhase(m, p, s, index, stage);
  const pv = metric === "Indicator";
  const series = [true, false].map((head) =>
    data.map((d) => ({
      x: pv ? (head ? d.volume : d.rear_cm3) / 1000 : d.x,
      y:
        metric === "Temperature"
          ? (head ? d.temp : d.rear_K) - 273.15
          : head
            ? d.pressure
            : d.rear_bar,
    })),
  );
  if (pv) for (const line of series) line.push(line[0]);
  const reading = (i: number) =>
    metric === "Temperature"
      ? fmt(series[i][index].y) + "°C"
      : fmt(series[i][index].y, 3) + " bar";
  return (
    <>
      <div className="chartControls">
        <div className="pills">
          {["Pressure", "Indicator", "Temperature"].map((x) => (
            <button
              key={x}
              onClick={() => set(x)}
              className={metric === x ? "selected" : ""}
            >
              {x}
            </button>
          ))}
        </div>
        {s.stages.length > 1 && (
          <select
            aria-label="Expansion stage"
            value={stage}
            onChange={(e) => change(+e.target.value)}
          >
            {s.stages.map((_, i) => (
              <option key={i} value={i}>
                {stageName(i, s.stages.length)}
              </option>
            ))}
          </select>
        )}
      </div>
      <div className="legend">
        <b>
          {index}° · {phase.phase}
        </b>
        <span style={{ color: colors[0] }}>Head · {reading(0)}</span>
        <span style={{ color: colors[1] }}>Rod · {reading(1)}</span>
      </div>
      <Plot
        series={series}
        xLabel={pv ? "End volume (L)" : "Shaft angle (°)"}
        yLabel={
          metric === "Temperature" ? "Temperature (°C)" : "Pressure (bar abs)"
        }
        index={index}
        select={pv ? undefined : seek}
      />
      <Range
        aria-label="Inspect steam angle"
        min={0}
        max={359}
        value={index}
        onChange={(e) => seek(+e.target.value)}
      />
      <div className="readings">
        <div>
          Local angle<b>{fmt(phase.local, 0)}°</b>
        </div>
        <div>
          Working side<b>{phase.opening ? "Head" : "Rod"}</b>
        </div>
        <div>
          Stroke complete<b>{fmt(phase.fraction * 100)}%</b>
        </div>
        <div>
          Admission cut-off<b>{p.cutoff}%</b>
        </div>
        <div>
          Swept volume<b>{fmt(row.swept * 1000, 2)} L</b>
        </div>
        <div>
          Work per kg<b>{fmt(row.work / 1000, 2)} kJ/kg</b>
        </div>
      </div>
      <p>
        {metric === "Temperature"
          ? "Each line follows the steam on one side of the piston. Expansion cools the trapped steam after admission closes. View this angle in 3D to compare the two temperatures with the wall."
          : "Each side of the piston expands once per revolution. The indicator area is ideal work before the expansion and mechanical loss factors. The two end volumes exchange roles every stroke."}
      </p>
      <div className="labHeader">
        <button
          className="text"
          onClick={() => csv(data, m.id + "-stage-" + (stage + 1))}
        >
          <Download />
          Indicator CSV
        </button>
        <button
          className="primary"
          onClick={() =>
            inspect(index, metric === "Temperature" ? "Thermal" : "Steam flow")
          }
        >
          <ScanLine />
          View angle in 3D
        </button>
      </div>
    </>
  );
}

function Boiling({ s, m }: { s: SteamState; m: Machine }) {
  const { rows, sensible, latent, superheat, total } = useMemo(
    () => heatingTable(s),
    [s.inlet.P, s.inlet.h, s.pump.h],
  );
  const [index, seek] = useState(88);
  const row = rows[index];
  const x = row.vapor_mass_pct;
  return (
    <div className="heating">
      <div className="heatingKey">
        {[sensible, latent, superheat].map((v, i) => (
          <div key={i}>
            <span>{["Warm water", "Vaporize", "Superheat"][i]}</span>
            <b style={{ color: colors[[1, 2, 0][i]] }}>
              {fmt(v / 1000, 1)} <small>kJ/kg</small>
            </b>
          </div>
        ))}
      </div>
      <div className="heatBand">
        {[sensible, latent, superheat].map((v, i) => (
          <i
            key={i}
            style={{
              width: (100 * v) / total + "%",
              background: colors[[1, 2, 0][i]],
            }}
          />
        ))}
      </div>
      <Plot
        series={[rows.map((a) => ({ x: a.energy_kJ_kg, y: a.temperature_C }))]}
        xLabel="Heat added (kJ/kg)"
        yLabel="Temperature (°C)"
        select={seek}
        index={index}
      />
      <Range
        aria-label="Heat added"
        min={0}
        max={200}
        value={index}
        onChange={(e) => seek(+e.target.value)}
      />
      <div className="labHeader">
        <strong>
          {fmt(row.energy_kJ_kg)} kJ/kg · {fmt(row.temperature_C)}°C
        </strong>
        <button className="text" onClick={() => csv(rows, m.id + "-boiling")}>
          <Download />
          Heating CSV
        </button>
      </div>
      {[
        ["Vapor by mass", x],
        ["Vapor by volume", row.vapor_volume_pct],
      ].map(([label, value]) => (
        <div className="vaporRatio" key={label}>
          <span>{label}</span>
          <div>
            <i style={{ width: value + "%" }} />
          </div>
          <b>{fmt(+value, 2)}%</b>
        </div>
      ))}
      <p>
        For 1 kg of water at{" "}
        {s.mine
          ? fmt(s.inlet.P / 1000, 1) + " kPa"
          : fmt(s.inlet.P / 1e5, 2) + " bar"}{" "}
        absolute, boiling starts at {fmt(s.boiling - 273.15, 2)}°C.{" "}
        {x < 0.00001
          ? "Liquid water heats up until it reaches the boiling point."
          : x < 99.99999
            ? "On the flat part of the curve, heat turns liquid into vapor while temperature stays constant."
            : "Once all the liquid has boiled, adding more heat raises the temperature of the vapor."}{" "}
        This is an equilibrium heating curve at fixed pressure.
      </p>
    </div>
  );
}

function Flywheel({
  m,
  p,
  f,
  inspect,
}: Props & { inspect: (angle: number) => void }) {
  const [index, seek] = useState(Math.floor(mod(f.angle, 360)));
  const [ratio, compare] = useState(200);
  const [metric, set] = useState("Speed ripple");
  const { rpm, torque } = f.r;
  const trace = useMemo(
    () => steamTrace(m, p, rpm, torque),
    [m, p, rpm, torque],
  );
  const inertia = (ratio * p.inertia) / 100;
  const trial = useMemo(
    () =>
      flywheel(
        trace.map((v) => v.torque),
        rpm,
        inertia,
      ),
    [trace, rpm, inertia],
  );
  const speeds = trace.map((v) => v.rpm);
  const swing = (v: number[]) => Math.max(...v) - Math.min(...v);
  const row = trace[index];
  const speed = metric === "Speed ripple",
    drive = metric === "Driving torque";
  const ok = trial.continuous && !!row.continuous_turn;
  const series = drive
    ? [trial.torque, trace.map(() => torque)]
    : speed && ok
      ? [speeds.map((v) => v - rpm), trial.speed.map((v) => v - rpm)]
      : [trial.work];
  const exportRows = () =>
    csv(
      trace.map((r, i) => ({
        shaft_deg: i,
        torque_Nm: r.torque,
        mean_Nm: torque,
        net_work_J: r.net_work_J,
        inertia_kg_m2: p.inertia,
        rpm: r.continuous_turn ? r.rpm : "",
        trial_kg_m2: inertia,
        trial_rpm: trial.continuous ? trial.speed[i] : "",
      })),
      m.id + "-flywheel",
    );
  return (
    <div className="rotating">
      <div className="chartControls">
        <div className="pills">
          {["Speed ripple", "Driving torque", "Net work"].map((k) => (
            <button
              key={k}
              className={metric === k ? "selected" : ""}
              onClick={() => set(k)}
            >
              {k}
            </button>
          ))}
        </div>
      </div>
      <div className="legend">
        <b>{index}°</b>
        {drive ? (
          <>
            <span style={{ color: colors[0] }}>
              Shaft · {fmt(row.torque)} N·m
            </span>
            <span style={{ color: colors[1] }}>
              Mean load · {fmt(torque)} N·m
            </span>
          </>
        ) : speed && ok ? (
          <>
            <span style={{ color: colors[0] }}>
              Live · {fmt(row.rpm, 2)} rpm
            </span>
            <span style={{ color: colors[1] }}>
              Trial · {fmt(trial.speed[index], 2)} rpm
            </span>
          </>
        ) : (
          <>
            <span style={{ color: colors[0] }}>
              Since 0° · {fmt(row.net_work_J)} J
            </span>
            <span>
              {row.torque > torque ? "Storing energy" : "Returning energy"}
            </span>
          </>
        )}
      </div>
      <Plot
        series={series.map((values) => values.map((y, x) => ({ x, y })))}
        xLabel="Shaft angle (°)"
        yLabel={
          drive
            ? "Torque (N·m)"
            : speed && ok
              ? "Speed relative to mean (rpm)"
              : "Net work (J)"
        }
        index={index}
        select={seek}
      />
      <Range
        aria-label="Flywheel angle"
        min={0}
        max={359}
        value={index}
        onChange={(e) => seek(+e.target.value)}
      />
      <div className="labHeader">
        <strong>Trial inertia · {ratio}%</strong>
        <span>{fmt(inertia, 1)} kg·m²</span>
      </div>
      <Range
        aria-label="Trial inertia"
        min={25}
        max={300}
        step={5}
        value={ratio}
        onChange={(e) => compare(+e.target.value)}
      />
      <div className="readings">
        <div>
          Live inertia<b>{fmt(p.inertia, 0)} kg·m²</b>
        </div>
        <div>
          Energy swing<b>{fmt(trial.swing, 1)} J</b>
        </div>
        <div>
          Live variation
          <b>{row.continuous_turn ? fmt(swing(speeds), 3) + " rpm" : "—"}</b>
        </div>
        <div>
          Trial variation
          <b>{trial.continuous ? fmt(swing(trial.speed), 3) + " rpm" : "—"}</b>
        </div>
      </div>
      <p>
        {!ok
          ? "A wheel cannot sustain this slow a turn against the mean load in the one-degree model. The work curve remains available. "
          : ""}
        Both wheels turn at the same average speed against a constant resisting
        torque. The flywheel stores energy when the drive exceeds the load and
        releases it between strokes. Greater inertia reduces the peak-to-peak
        speed variation.
      </p>
      <div className="labHeader">
        <button className="text" onClick={exportRows}>
          <Download />
          Flywheel CSV
        </button>
        <button className="primary" onClick={() => inspect(index)}>
          <ScanLine />
          View angle in 3D
        </button>
      </div>
    </div>
  );
}

function LiveAdjust({
  m,
  p,
  page,
  tune,
}: {
  m: Machine;
  p: Params;
  page: string;
  tune: (q: Params) => void;
}) {
  const pump = m.kind === "newcomen";
  const fields: Record<string, string[]> = {
    "Water path": ["boiler", m.kind === "locomotive" ? "superheat" : "backP"],
    Boiling: pump ? ["airKPa", "ambient"] : ["boiler", "superheat"],
    "Cylinder ends": ["boiler", "cutoff"],
    "Pump stroke": ["backP", "lift"],
    Energy: pump
      ? ["skin", "rate"]
      : ["expansion", m.kind === "steamTurbine" ? "steamFlow" : "cutoff"],
  };
  const keys = fields[page];
  if (!keys) return null;
  const controlsForMachine = controls(m).flatMap((g) => g.items);
  return (
    <div className="steamControls" role="group" aria-label="Live settings">
      {keys.map((key) => {
        const c = controlsForMachine.find((item) => item.key === key)!;
        return (
          <label key={key}>
            <span>
              {c.label}
              <b>
                {fmt(p[key], precision(c))} {c.unit}
              </b>
            </span>
            <Range
              min={c.min}
              max={c.max}
              step={c.step}
              value={p[key]}
              aria-label={c.label}
              onChange={(e) => tune({ ...p, [key]: +e.target.value })}
            />
          </label>
        );
      })}
    </div>
  );
}

export function SteamLab({
  m,
  p,
  f,
  start,
  tune,
  inspect,
}: Props & {
  start?: number;
  tune: (q: Params) => void;
  inspect: SteamInspect;
}) {
  const s = f.r.steam!;
  const [page, set] = useState(
    s.mine
      ? "Pump stroke"
      : start !== undefined && s.stages.length
        ? "Cylinder ends"
        : "Water path",
  );
  return (
    <div className="steamLab">
      <div className="labHeader">
        <strong>
          {m.name} ·{" "}
          {s.mine ? s.mine.rate + " cycles/min" : fmt(f.r.rpm, 0) + " rpm"}
        </strong>
        <button
          className="text"
          onClick={() => csv(steamTable(s), m.id + "-steam")}
        >
          <Download />
          Stations CSV
        </button>
      </div>
      <div className="pills">
        {[
          s.mine ? "Pump stroke" : "Water path",
          "Boiling",
          ...(s.stages.length ? ["Cylinder ends", "Flywheel"] : []),
          "Energy",
        ].map((x) => (
          <button
            key={x}
            onClick={() => set(x)}
            className={page === x ? "selected" : ""}
          >
            {x}
          </button>
        ))}
      </div>
      <LiveAdjust m={m} p={p} page={page} tune={tune} />
      {page === "Pump stroke" && s.mine ? (
        <PumpStroke a={s.mine} angle={f.angle} inspect={inspect} />
      ) : page === "Water path" ? (
        <WaterPath s={s} />
      ) : page === "Boiling" ? (
        <Boiling s={s} m={m} />
      ) : page === "Flywheel" ? (
        <Flywheel m={m} p={p} f={f} inspect={inspect} />
      ) : page === "Energy" ? (
        <>
          <Instrument f={f} />
          <div className="readings">
            {f.r.details
              .filter(([, , u]) => u === "kW" || u === "%")
              .map(([l, v, u]) => (
                <div key={l}>
                  {l}
                  <b>
                    {fmt(v, 2)} {u}
                  </b>
                </div>
              ))}
          </div>
          {s.mine ? (
            <>
              <code>Q̇ boiler = P lift + Q̇ drain + losses</code>
              <p>
                The steam filling the cylinder weighs {fmt(s.mine.charge, 3)}{" "}
                kg. Reheating the cooled metal condenses another{" "}
                {fmt(s.mine.extra, 3)} kg each cycle. Set cyclic wall depth to
                zero to isolate the cost of reheating. The spray and condensate
                mix in the warm drain.
              </p>
            </>
          ) : (
            <>
              <code>Q̇ boiler + Ẇ pump = Ẇ shaft + Q̇ rejected + losses</code>
              <p>
                The shaft dynamometer reads gross output. Subtract feed pump
                work to obtain net output. Heat supplied to water excludes
                losses from the external heat source.
              </p>
            </>
          )}
        </>
      ) : (
        <Indicator m={m} p={p} f={f} start={start ?? 0} inspect={inspect} />
      )}
    </div>
  );
}
