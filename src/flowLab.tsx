import { type CSSProperties, useState, useMemo } from "react";
import { Download, ScanLine } from "lucide-react";
import { type Frame } from "./sim/bench";
import { type Machine, type Params, turbine } from "./sim/catalog";
import { chamberFlow, flowTable, sealedFlow, stationFlow } from "./sim/flowLab";
import { clamp, mod } from "./sim/common";
import { colors, csv, fmt } from "./widgets";
import { Plot } from "./pages";
import "./flowLab.css";
import { usePlotLayout } from "./plotLayout";

type Props = {
  m: Machine;
  p: Params;
  f: Frame;
  start?: number;
  inspect: (angle: number) => void;
};
type Tile = readonly [string, number, string, number?];
function Tiles({ values }: { values: Tile[] }) {
  return (
    <div className="flowTiles">
      {values.map(([name, value, unit, d]) => (
        <div key={name}>
          <span>{name}</span>
          <b>
            {fmt(Math.abs(value) < 1e-8 ? 0 : value, d ?? 1)}{" "}
            <small>{unit}</small>
          </b>
        </div>
      ))}
    </div>
  );
}

function Header({ m, rows }: { m: Machine; rows: object[] }) {
  return (
    <div className="labHeader">
      <strong>{m.name}</strong>
      <button className="text" onClick={() => csv(rows, m.id + "-flow")}>
        <Download /> CSV
      </button>
    </div>
  );
}

function Jets({ m, p, f }: Props) {
  const [bypass, split] = useState(false);
  const [index, seek] = useState(0);
  const rows = stationFlow(p, f.r, bypass);
  const last = rows.length - 1;
  const i = Math.min(index, last);
  const point = rows[i];
  const { ref, compact } = usePlotLayout();
  const width = compact ? 400 : 684,
    span = width - 118;
  const x = (i: number) => 59 + (i * span) / last;
  const vKey = ["temp_C", "pressure_kPa"] as const;
  const low = [Math.min(0, ...rows.map((q) => q.temp_C)), 0];
  const high = vKey.map((k) => Math.max(1, ...rows.map((q) => q[k])));
  const y = (i: number, j: number) =>
    202 - (166 * (rows[i][vKey[j]] - low[j])) / (high[j] - low[j]);
  const powered = !!f.r.fuel;
  const readout: Tile[] = [
    ["Temperature", point.temp_C, "°C"],
    ["Pressure", point.pressure_kPa, "kPa"],
    ["Mass flow", point.mass_kg_s, "kg/s", 2],
    ["Specific enthalpy", point.enthalpy_kJ_kg, "kJ/kg"],
    ["Energy rate", point.energyRate_kW / 1000, "MW", 3],
    ["Change", point.change_kW / 1000, "MW", 3],
  ];
  if (point.velocity_m_s !== undefined)
    readout.splice(3, 1, ["Flow speed", point.velocity_m_s, "m/s"]);
  return (
    <div className="testLab flowLab">
      <Header m={m} rows={flowTable(m, p, f.r)} />
      <p>
        Mach {fmt(p.mach, 2)} · {fmt(p.alt, 0)} m · {fmt(p.throttle, 0)}%
        throttle
        {!powered && " · Trial cycle only. Powered flow is unavailable."}
      </p>
      <div className="flowHead">
        {m.kind === "turbofan" && (
          <div className="pills">
            {["Core", "Bypass"].map((name, j) => (
              <button
                key={name}
                className={+bypass === j ? "selected" : ""}
                onClick={() => {
                  split(!!j);
                  seek(0);
                }}
              >
                {name}
              </button>
            ))}
          </div>
        )}
        <div className="legend">
          <span style={{ color: colors[0] }}>● Temperature</span>
          <span style={{ color: colors[1] }}>● Pressure</span>
        </div>
      </div>
      <svg
        className="stationPlot"
        ref={ref}
        viewBox={"0 0 " + width + " 246"}
        role="img"
        aria-label="Temperature and pressure along the gas path"
        onPointerMove={(e) => {
          const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(
            e.currentTarget.getScreenCTM()!.inverse(),
          );
          seek(Math.round(clamp((pt.x - 59) / span) * last));
        }}
      >
        {[0, 0.25, 0.5, 0.75, 1].map((t) => (
          <g key={t}>
            <path d={"M59 " + (202 - 166 * t) + "h" + span} stroke="#333a45" />
            <text x="49" y={206 - 166 * t} textAnchor="end" fill={colors[0]}>
              {fmt(low[0] + t * (high[0] - low[0]), 0)}
            </text>
            <text x={width - 49} y={206 - 166 * t} fill={colors[1]}>
              {fmt(t * high[1], 0)}
            </text>
          </g>
        ))}
        <text x="49" y="16" textAnchor="end" fill={colors[0]}>
          °C
        </text>
        <text x={width - 49} y="16" fill={colors[1]}>
          kPa
        </text>
        {rows.map((row, j) => (
          <g key={row.station}>
            <path
              d={"M" + x(j) + " 27v181"}
              stroke={j === i ? "#c4cfdf" : "#303742"}
              strokeDasharray="4 3"
            />
            <text
              x={x(j)}
              y="226"
              textAnchor="middle"
              fill={i === j ? "white" : "#a4afbf"}
            >
              {compact
                ? j + 1
                : row.station
                    .replace(" turbine", " turb.")
                    .replace("Compressor", "Compr.")}
            </text>
          </g>
        ))}
        {vKey.map((k, j) => (
          <g key={k}>
            <polyline
              points={rows.map((_, e) => [x(e), y(e, j)].join(",")).join(" ")}
              stroke={colors[j]}
              fill="none"
              strokeWidth="2.6"
              strokeLinejoin="round"
            />
            {rows.map((row, e) => (
              <circle
                key={row.station}
                cx={x(e)}
                cy={y(e, j)}
                r={e === i ? 6.6 : 4}
                fill={colors[j]}
                stroke="#0e1116"
                strokeWidth={1.5}
              />
            ))}
          </g>
        ))}
      </svg>
      <div className="stationSelect">
        {rows.map(({ station }, j) => (
          <button key={station} aria-pressed={j === i} onClick={() => seek(j)}>
            {compact ? j + 1 + " " + station : station}
          </button>
        ))}
      </div>
      <h4>
        {point.station} · {point.state.toLowerCase()} conditions
      </h4>
      <Tiles values={readout} />
      <p>
        Each stream carries its own share of the flow from ambient air to the
        exit. Energy rate is mass flow times total specific enthalpy. Change is
        relative to the previous station. At the two static endpoints the
        balance includes kinetic energy.
      </p>
    </div>
  );
}

type Trace = {
  name: string;
  unit: string;
  lines: { tag: string; values: number[] }[];
};
function Cycle({ m, p, f, inspect, start = 0 }: Props) {
  const closed = m.kind === "stirling",
    rotary = m.kind === "rotary";
  const period = closed ? 360 : rotary ? 1080 : 720;
  const [angle, seek] = useState(Math.floor(mod(f.angle, period)));
  const [part, choose] = useState(start);
  const [which, select] = useState(0);
  const sealed = useMemo(
    () => (closed ? sealedFlow(m, p, f.r) : null),
    [closed, m, p, f],
  );
  const chamber = useMemo(
    () => (closed ? null : chamberFlow(m, p, f.r, part)),
    [closed, m, p, f, part],
  );
  const traces = useMemo(() => {
    const result: Trace[] = [];
    if (sealed) {
      result.push(
        {
          name: "Gas flow",
          unit: "g/s",
          lines: [
            { tag: "Hot end out", values: sealed.map((q) => q.hotOut_g_s) },
            { tag: "Cold end in", values: sealed.map((q) => q.coldIn_g_s) },
            { tag: "Midpoint", values: sealed.map((q) => q.transfer_g_s) },
          ],
        },
        {
          name: "Helium mass",
          unit: "g",
          lines: [
            { tag: "Hot", values: sealed.map((q) => q.hot_g) },
            { tag: "Cold", values: sealed.map((q) => q.cold_g) },
            { tag: "Matrix", values: sealed.map((q) => q.regenerator_g) },
          ],
        },
      );
    }
    if (chamber) {
      result.push(
        {
          name: "Port flow",
          unit: "g/s",
          lines: [
            { tag: "Exhaust", values: chamber.map((q) => q.exhaust_g_s) },
            { tag: "Intake", values: chamber.map((q) => q.intake_g_s) },
          ],
        },
        {
          name: "Total flow",
          unit: "g/s",
          lines: [
            { tag: "Exhaust", values: chamber.map((q) => q.totalExhaust_g_s) },
            { tag: "Intake", values: chamber.map((q) => q.totalIntake_g_s) },
          ],
        },
        {
          name: "Temperature",
          unit: "°C",
          lines: [
            { tag: "Chamber", values: chamber.map((q) => q.chamber_C) },
            { tag: "Intake", values: chamber.map((q) => q.intake_C) },
            { tag: "Exhaust", values: chamber.map((q) => q.exhaust_C) },
          ],
        },
      );
    }
    const samples = sealed ?? chamber!;
    result.push({
      name: "Pressure",
      unit: "bar",
      lines: [{ tag: "Pressure", values: samples.map((q) => q.pressure_bar) }],
    });
    return result;
  }, [sealed, chamber]);
  const { name, unit, lines } = traces[which];
  const series = useMemo(
    () => lines.map((line) => line.values.map((y, x) => ({ x, y }))),
    [lines],
  );
  const q = sealed?.[angle],
    c = chamber?.[angle];
  const count = rotary ? 3 * m.n : m.n;
  const measures: Tile[] = q
    ? [
        ["Hot space", q.hot_g, "g", 3],
        ["Regenerator", q.regenerator_g, "g", 3],
        ["Cold space", q.cold_g, "g", 3],
        ["Pressure", q.pressure_bar, "bar", 2],
        ["Volume", q.volume_cm3, "cm³"],
        ["Midpoint flow", q.transfer_g_s, "g/s", 2],
      ]
    : [
        ["Chamber", c!.chamber_C, "°C"],
        ["Pressure", c!.pressure_bar, "bar", 2],
        ["Volume", c!.volume_cm3, "cm³"],
        ["Intake", c!.intake_C, "°C"],
        ["Exhaust port", c!.exhaust_C, "°C"],
        ["Mixed exhaust", c!.collector_C, "°C"],
      ];
  const solid = f.pistons?.[part];
  if (solid)
    measures.push(
      ["Crown bulk", solid.temp, "°C"],
      ["Crown face", solid.temp + solid.gradient, "°C"],
      ["Clearance", solid.clearance!, "µm"],
    );
  return (
    <div className="testLab flowLab">
      <Header m={m} rows={sealed ?? chamber!} />
      <p>
        One cycle at {fmt(f.r.rpm, 0)} rpm. Select a point on the plot to
        inspect the shaft angle.
      </p>
      <div className="pills">
        {traces.map((trace, i) => (
          <button
            key={trace.name}
            onClick={() => select(i)}
            className={which === i ? "selected" : ""}
          >
            {trace.name}
          </button>
        ))}
      </div>
      <Plot
        series={series}
        xLabel="Shaft angle (°)"
        yLabel={name + " (" + unit + ")"}
        index={angle}
        select={seek}
      />
      <div className="labSeek">
        <label>{angle}°</label>
        <input
          type="range"
          aria-label="Flow angle"
          min={0}
          max={period}
          value={angle}
          style={
            { "--progress": (100 * angle) / period + "%" } as CSSProperties
          }
          onChange={(e) => seek(+e.target.value)}
        />
        {!closed && count > 1 && (
          <select
            aria-label="Flow chamber"
            value={part}
            onChange={(e) => choose(+e.target.value)}
          >
            {Array.from({ length: count }, (_, i) => (
              <option key={i} value={i}>
                {rotary
                  ? "Rotor " + (1 + Math.floor(i / 3)) + " · " + "ABC"[i % 3]
                  : "Cylinder " + (i + 1)}
              </option>
            ))}
          </select>
        )}
      </div>
      <div className="flowHead">
        <div className="legend">
          {lines.map(({ tag, values }, i) => (
            <span key={tag} style={{ color: colors[i] }}>
              ● {tag} {fmt(values[angle], unit === "g" ? 3 : 2)} {unit}
            </span>
          ))}
        </div>
        <button className="text" onClick={() => inspect(angle % period)}>
          <ScanLine /> View angle in 3D
        </button>
      </div>
      <Tiles values={measures} />
      <p>
        {closed
          ? "Positive flow moves toward the cold end. The two ends have different instantaneous rates because the regenerator stores some helium."
          : "Port rates distribute the cycle mass in proportion to swept volume. Port temperatures are cycle estimates. Pressure waves, reversion and the instantaneous blowdown spike are omitted."}
        {rotary &&
          " Each rotor shares one pair of ports across its three faces. The chamber readings follow the selected face."}
      </p>
    </div>
  );
}
export function FlowLab(props: Props) {
  const [snapshot] = useState(props.f);
  const Panel = turbine(props.m) ? Jets : Cycle;
  return <Panel {...props} f={snapshot} />;
}
