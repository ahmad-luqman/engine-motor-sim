import { analysisName } from "./sim/activities";
import { ShaftGuide, type ShaftReading } from "./readingGuide";
import { Range } from "./range";
import { useMemo, useState } from "react";
import { Download, ChartSpline, BookOpen, ArrowUpRight } from "lucide-react";
import {
  type Machine,
  type Params,
  getMachine,
  piston,
  combustionEngine,
  jet,
  aviation,
  space,
  steamEngine,
  defaults,
  electric,
} from "./sim/catalog";
import { steamStory, steamParts } from "./steamData";
import { exhibitInfo, concept } from "./spaceData";
import { pumpTable } from "./sim/newcomen";
import { spaceTable } from "./sim/space";
import { type Point, type Frame, sweep, initial } from "./sim/bench";
import { mod, clamp } from "./sim/common";
import { stock } from "./sim/materials";
import { chemistry } from "./sim/thermal";
import { cycleTrace } from "./sim/traces";
import { colors, fmt, csv } from "./widgets";
import type { Setup } from "./sim/setup";
import "./pages.css";
import { usePlotLayout } from "./plotLayout";
import { Composition, Instrument } from "./instruments";
type Props = { m: Machine; p: Params; f: Frame; curve: Point[] };
type Field =
  | "delivery_L_s"
  | "steam_kg_s"
  | "spray_kg_s"
  | "power"
  | "torque"
  | "efficiency"
  | "thrust"
  | "fuel"
  | "rpm";
const units = {
  delivery_L_s: "L/s",
  steam_kg_s: "kg/s",
  spray_kg_s: "kg/s",
  power: "kW",
  torque: "N·m",
  efficiency: "%",
  thrust: "N",
  fuel: "kg/h",
  rpm: "rpm",
};
const titles = {
  delivery_L_s: "Water raised",
  steam_kg_s: "Steam flow",
  spray_kg_s: "Spray flow",
  power: "Power",
  torque: "Torque",
  efficiency: "Efficiency",
  thrust: "Net thrust",
  fuel: "Fuel flow",
  rpm: "Speed",
};
type XY = { x: number; y: number };
export function Plot({
  series,
  xLabel,
  yLabel,
  index,
  select,
  inspect,
  loop = false,
  shade = false,
}: {
  series: XY[][];
  shade?: boolean;
  xLabel: string;
  yLabel: string;
  index: number;
  select?: (i: number) => void;
  inspect?: (i: number) => void;
  loop?: boolean;
}) {
  const points = series.flat(),
    x = Math.max(...points.map((a) => a.x), 0.001),
    left = Math.min(...points.map((a) => a.x)),
    span = Math.max(0.00001, x - left),
    y = Math.max(...points.map((a) => a.y), 0.001),
    lo = Math.min(0, ...points.map((a) => a.y));
  const { ref, compact } = usePlotLayout();
  const w = compact ? 304 : 664,
    h = compact ? 159 : 226,
    bottom = 29 + h;
  const X = (n: number) => 66 + (w * (n - left)) / span,
    Y = (n: number) => bottom - (h * (n - lo)) / (y - lo);
  const selected = series[0][index];
  // Volume doubles back over the cycle. Search in screen coordinates
  // so a press on either branch of the loop selects its own crank angle.
  function sample(svg: SVGSVGElement, cx: number, cy: number) {
    if (!inspect) return;
    const at = new DOMPoint(cx, cy).matrixTransform(
      svg.getScreenCTM()!.inverse(),
    );
    if (!loop)
      return inspect(
        Math.round(clamp((at.x - 66) / w) * (series[0].length - 1)),
      );
    let distance = Infinity,
      nearest = 0;
    series[0].forEach((point, i) => {
      const d = (X(point.x) - at.x) ** 2 + (Y(point.y) - at.y) ** 2;
      if (d < distance) {
        distance = d;
        nearest = i;
      }
    });
    inspect(nearest);
  }
  return (
    <svg
      className="plot"
      ref={ref}
      aria-label={yLabel + " by " + xLabel}
      role="img"
      viewBox={"0 0 " + (w + 96) + " " + (h + 86)}
      onPointerDown={(event) => {
        if (!inspect) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        sample(event.currentTarget, event.clientX, event.clientY);
      }}
      onPointerMove={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId))
          sample(event.currentTarget, event.clientX, event.clientY);
        if (!select) return;
        const pt = new DOMPoint(event.clientX, event.clientY).matrixTransform(
          event.currentTarget.getScreenCTM()!.inverse(),
        );
        select(Math.round(clamp((pt.x - 66) / w) * (series[0].length - 1)));
      }}
    >
      {(compact ? [0, 0.25, 0.5, 0.75, 1] : [0, 0.2, 0.4, 0.6, 0.8, 1]).map(
        (t) => (
          <g key={t}>
            <path
              d={
                "M66 " +
                (bottom - h * t) +
                "h" +
                w +
                " M" +
                X(left + span * t) +
                " 29v" +
                h
              }
              stroke="#30343e"
              strokeWidth="1"
            />
            <text x={56} y={bottom + 4 - h * t} textAnchor="end">
              {fmt(lo + (y - lo) * t, y - lo < 10 ? 2 : y - lo < 100 ? 1 : 0)}
            </text>
            <text x={X(left + span * t)} y={bottom + 21} textAnchor="middle">
              {fmt(left + span * t, x < 5 ? 2 : 0)}
            </text>
          </g>
        ),
      )}
      <text x="66" y="17">
        {yLabel}
      </text>
      <text x={66 + w / 2} y={bottom + 48} textAnchor="middle">
        {xLabel}
      </text>
      {shade &&
        series.map((s, i) => (
          <polygon
            key={i}
            fill={colors[i]}
            fillOpacity={0.14}
            points={[
              { x: s[0].x, y: 0 },
              ...s.slice(0, index + 1),
              { x: s[index].x, y: 0 },
            ]
              .map((pt) => X(pt.x).toFixed(2) + "," + Y(pt.y).toFixed(2))
              .join(" ")}
          />
        ))}
      {series.map((s, i) => (
        <polyline
          key={i}
          points={s
            .map((pt) => X(pt.x).toFixed(2) + "," + Y(pt.y).toFixed(2))
            .join(" ")}
          stroke={colors[i]}
          strokeWidth="2.5"
          strokeLinejoin="round"
          fill="none"
        />
      ))}
      {selected && (
        <>
          <path
            d={"M" + X(selected.x) + " 29v" + h}
            stroke="#949aa8"
            strokeDasharray="4 5"
            strokeWidth="1"
          />
          {series.map(
            (s, j) =>
              s[index] && (
                <circle
                  key={j}
                  cx={X(s[index].x)}
                  cy={Y(s[index].y)}
                  r="5"
                  fill={colors[j]}
                  stroke="#16171a"
                />
              ),
          )}
        </>
      )}
    </svg>
  );
}
export function Dyno({
  m,
  p,
  f,
  curve,
  saved,
  save,
}: Props & { saved: Setup[]; save: () => void }) {
  const flight = aviation(m);
  const pump = m.kind === "newcomen";
  const fields: Field[] = pump
    ? ["delivery_L_s", "power", "steam_kg_s", "spray_kg_s"]
    : jet(m)
      ? ["thrust", "power", "fuel", "efficiency"]
      : m.kind === "turboshaft"
        ? ["power", "torque", "fuel", "efficiency"]
        : [
            "torque",
            "power",
            "efficiency",
            ...(combustionEngine(m) ? ["fuel" as const] : []),
          ];
  const [metric, set] = useState<Field>(fields[0]),
    [comparison, compare] = useState<Setup>(),
    [index, select] = useState(60);
  const field = fields.includes(metric) ? metric : fields[0];
  const options = saved.filter(
    (item) =>
      (item.id === "newcomen") === pump &&
      !space(getMachine(item.id)) &&
      aviation(getMachine(item.id)) === flight &&
      jet(getMachine(item.id)) === jet(m) &&
      (field !== "fuel" || combustionEngine(getMachine(item.id)) || flight),
  );
  const reference =
    comparison && options.includes(comparison) ? comparison : undefined;
  const other = useMemo(
    () => (reference ? sweep(getMachine(reference.id), reference.p) : null),
    [reference],
  );
  const rows = other ? [curve, other] : [curve];
  const series = rows.map((c) => c.map((pt) => ({ x: pt.x, y: pt[field]! })));
  const unit = units[field],
    xUnit = pump ? "cycles/min" : flight ? "Mach" : "rpm";
  const precision = pump && unit === "kg/s" ? 3 : 1;
  const x = curve[index].x;
  return (
    <section className="page">
      <div className="pageTop">
        <button
          className="text"
          onClick={() =>
            csv(
              rows.flatMap((row, i) =>
                (pump ? pumpTable(row) : row).map((pt) => ({
                  setup: i,
                  ...pt,
                })),
              ),
              m.id + "-dyno",
            )
          }
        >
          <Download />
          Export CSV
        </button>
      </div>
      <div className="pageBody">
        <h1>
          <ChartSpline />
          {analysisName(m)}
        </h1>
        <p>
          {pump
            ? "Compare cycle averages at different stroke rates. The pump assumes one complete lift per cycle at the selected head. Steam supply and valve capacity are unrestricted."
            : flight
              ? "Sweep flight speed at the current altitude and throttle."
              : "Steady shaft output at each commanded speed. The dynamometer replaces the external brake."}
          {electric(m) && " Windings start at ambient temperature."}
        </p>
        <div className="chartControls">
          <div className="pills">
            {fields.map((k) => (
              <button
                key={k}
                className={field === k ? "selected" : ""}
                onClick={() => set(k)}
              >
                {titles[k]}
              </button>
            ))}
          </div>
          {options.length ? (
            <select
              aria-label="Compare saved setup"
              value={reference ? options.indexOf(reference) : -1}
              onChange={(e) => compare(options[+e.target.value])}
            >
              <option value="-1">Compare setup</option>
              {options.map((s, i) => (
                <option key={i} value={i}>
                  {s.name}
                </option>
              ))}
            </select>
          ) : (
            <button className="text" onClick={save}>
              Save baseline
            </button>
          )}
        </div>
        <div className="chartBox">
          <div className="legend">
            <b>
              {fmt(x, flight ? 2 : pump ? 1 : 0)} {xUnit}
            </b>
            {series.map((row, i) => {
              const nearest = row.reduce((a, b) =>
                Math.abs(b.x - x) < Math.abs(a.x - x) ? b : a,
              );
              return (
                <span key={i} style={{ color: colors[i] }}>
                  {i ? reference?.name : m.name} ·{" "}
                  {x > row.at(-1)!.x
                    ? "—"
                    : fmt(nearest.y, precision) + " " + unit}
                </span>
              );
            })}
          </div>
          <Plot
            series={series}
            xLabel={
              pump
                ? "Stroke rate (cycles/min)"
                : flight
                  ? "Flight Mach number"
                  : "Shaft speed (rpm)"
            }
            yLabel={titles[field] + " (" + unit + ")"}
            index={index}
            select={select}
          />
          <Range
            aria-label="Probe sweep"
            value={index}
            min={0}
            max={120}
            onChange={(e) => select(+e.target.value)}
          />
        </div>
        <div className="peaks">
          {fields.map((k) => {
            const best = curve.reduce((a, b) => (b[k]! > a[k]! ? b : a));
            return (
              <div key={k}>
                Peak {titles[k].toLowerCase()}
                <b>
                  {fmt(best[k]!, pump && units[k] === "kg/s" ? 3 : 1)}{" "}
                  {units[k]}
                </b>
                at {fmt(best.x, flight ? 2 : 0)} {xUnit}
              </div>
            );
          })}
        </div>
        <p>
          Live point ·{" "}
          {fmt(pump ? p.rate : flight ? p.mach : f.r.rpm, flight ? 2 : 0)}{" "}
          {xUnit}. The probe reads the nearest sampled point on each curve. Save
          a setup to overlay it after tuning.
        </p>
      </div>
    </section>
  );
}
function Table({ f }: { f: Frame }) {
  const { field, stream: s } = f.r,
    b = f.body;
  const values: [string, number, string][] = [
    [b.name + " bulk", b.temp, "°C"],
    ["Thermal response time", b.tau, "s"],
    ["Free expansion", b.growth, "µm"],
    ["Heat into " + b.name.toLowerCase(), b.heatIn, "W"],
    [
      f.r.space ? "Radiated to space" : "Heat to coolant or air",
      b.heatOut,
      "W",
    ],
  ];
  if (b.clearance !== undefined)
    values.push(["Running clearance", b.clearance, "µm"]);
  if (s)
    values.push(
      ["Intake temperature", s.intakeT - 273.15, "°C"],
      ["Exhaust temperature", s.outletT - 273.15, "°C"],
      ["Exhaust pressure", s.outletP / 1000, "kPa"],
      ["Inlet air", s.air, "kg/s"],
      ["Outlet gas", s.out, "kg/s"],
    );
  if (s?.bypassT !== undefined)
    values.push(["Bypass exit temperature", s.bypassT - 273.15, "°C"]);
  if (field)
    values.push(
      ["Gap flux density", field.flux, "T"],
      ["Field speed", field.fieldRPM, "rpm"],
      ["Inductive reactance", field.reactance, "Ω"],
      ["Gap energy density", field.flux ** 2 / (8 * Math.PI * 1e-4), "kJ/m³"],
    );
  return (
    <div className="readings">
      {[
        ...f.r.details,
        ...values,
        ...(f.r.space
          ? []
          : [
              ["Conversion efficiency", 100 * f.r.efficiency, "%"] as const,
              ["Input power", f.r.input / 1000, "kW"] as const,
            ]),
      ].map(([name, v, u]) => (
        <div key={name}>
          {name}
          <b>
            {fmt(v, Math.abs(v) < 0.1 ? 4 : 2)} {u}
          </b>
        </div>
      ))}
    </div>
  );
}
const rSteamMessage = (m: Machine) =>
  steamEngine(m)
    ? m.kind === "marine"
      ? "The pressure loop shows the high-pressure cylinder’s head end."
      : "The pressure loop shows the head end of the double-acting piston."
    : undefined;
type ReadingProps = Props & {
  focus?: ShaftReading;
  select?: (angle: number) => void;
  close?: () => void;
};
function Cycle({ m, p, f, focus, select, close }: ReadingProps) {
  const [state, set] = useState<string>(focus ?? "Pressure–volume");
  const pts = cycleTrace(m, p, f.r);
  const pv = state === "Pressure–volume",
    temp = state === "Temperature";
  const index = Math.floor(mod(f.angle, pts.length));
  return (
    <div className="cycle">
      <div className="pills">
        {[
          "Pressure–volume",
          "Pressure",
          "Temperature",
          "Torque",
          "Power",
          "Speed",
        ].map((k) => (
          <button
            key={k}
            className={state === k ? "selected" : ""}
            onClick={() => set(k)}
          >
            {k}
          </button>
        ))}
        <button onClick={() => csv(pts, m.id + "-cycle")}>
          <Download />
          CSV
        </button>
      </div>
      <Plot
        series={[
          pts.map((v) => ({
            x: pv ? v.volume : v.x,
            y: temp
              ? v.temp
              : state === "Torque"
                ? v.torque
                : state === "Power"
                  ? v.power
                  : state === "Speed"
                    ? v.rpm
                    : v.pressure,
          })),
        ]}
        xLabel={pv ? "Volume (cm³)" : "Crank angle (°)"}
        yLabel={
          temp
            ? "Temperature (K)"
            : state === "Torque"
              ? "Net torque (N·m)"
              : state === "Power"
                ? "Shaft power (kW)"
                : state === "Speed"
                  ? "Shaft speed (rpm)"
                  : "Pressure (bar)"
        }
        index={index}
        loop={pv}
        inspect={select}
      />
      {select && close && (
        <div className="cycleSelection">
          <Range
            aria-label="Reading angle"
            min={0}
            max={pts.length - 1}
            value={index}
            onChange={(ev) => select(+ev.target.value)}
          />
          <button
            className="text"
            onClick={() => {
              select(index);
              close();
            }}
          >
            View angle in 3D <ArrowUpRight />
          </button>
        </div>
      )}
      <div className="legend">
        <b>{index}°</b>
        <span>{fmt(pts[index].volume)} cm³</span>
        <span>{fmt(pts[index].pressure, 2)} bar</span>
        <span>{fmt(pts[index].temp, 0)} K</span>
        <span>{fmt(pts[index].torque, 2)} N·m</span>
        <span>{fmt(pts[index].power, 2)} kW</span>
        <span>{fmt(pts[index].rpm, 1)} rpm</span>
      </div>
      <p>
        {rSteamMessage(m) ??
          (m.kind === "rotary"
            ? "Pressure, temperature and volume refer to the first rotor face."
            : piston(m)
              ? "Pressure, temperature and volume refer to cylinder 1."
              : "The helium charge shares a common pressure.")}{" "}
        Torque includes the entire assembly. The main display reports cycle
        means for the shaft and instantaneous values on the traces.
      </p>
    </div>
  );
}
export function Readings(props: ReadingProps) {
  return (
    <div>
      {props.focus && (
        <ShaftGuide m={props.m} p={props.p} f={props.f} focus={props.focus} />
      )}
      {props.f.r.space ? (
        <p>
          {concept(props.m).summary}{" "}
          {props.f.r.space.type === "gas"
            ? "Readings describe a pure reference sample at standard pressure."
            : ""}
        </p>
      ) : props.f.r.cycle.length > 0 ? (
        <Cycle {...props} />
      ) : (
        <Instrument f={props.f} />
      )}
      <Composition f={props.f} />
      <Table f={props.f} />
    </div>
  );
}
type Lesson = [string, string, string];
function lessons({ m, p, f }: Props): Lesson[] {
  const k = m.kind,
    r = f.r;
  const metal = stock(m, p);
  const b = f.body;
  const wall: Lesson[] = [
    [
      "Heat transfer",
      "m cₚ dT/dt = Q̇in − Q̇out",
      b.name +
        " in " +
        metal.name +
        " stores " +
        fmt(b.capacity, 0) +
        " J for every kelvin of bulk temperature rise. It currently receives " +
        fmt(b.heatIn) +
        " W and rejects " +
        fmt(b.heatOut) +
        " W. The live model uses a single thermal node. " +
        (electric(m)
          ? "Use Compare materials to study electrical heating at held speed."
          : "Compare materials resolves 16 layers through the wall with fixed fluid conditions."),
    ],
    [
      "Thermal expansion",
      "ΔL = α L₀ (T − 20°C)",
      "The coefficient for " +
        metal.name +
        " is " +
        fmt(metal.alpha) +
        " µm/m·K. Free expansion over " +
        fmt(b.length, 0) +
        " mm is " +
        fmt(b.growth) +
        " µm." +
        (b.clearance === undefined
          ? " This ignores restraint and plastic deformation."
          : " Clearance includes iron bore expansion at coolant temperature. Negative values indicate estimated interference. The simulator does not model seizure."),
    ],
  ];
  const common: Lesson = [
    "Rotating inertia",
    "J dω/dt = τshaft − τbrake",
    "Torque changes angular momentum. Increasing inertia slows acceleration. A quadratic brake absorbs more torque as speed rises. Try stepping the throttle, then double the inertia and repeat.",
  ];
  const power: Lesson = [
    "Shaft power",
    "P = τω = τ × 2π × rpm / 60",
    fmt(r.torque, 2) +
      " N·m at " +
      fmt(r.rpm, 0) +
      " rpm delivers " +
      fmt(r.power / 1000, 2) +
      " kW. Torque alone transfers no energy at zero speed.",
  ];
  if (r.steam) {
    const s = r.steam,
      story = steamStory(m);
    if (s.mine) {
      const a = s.mine;
      return [
        [story.title, "F = (pₐᵢᵣ − p꜀ᵧₗ) A", story.history],
        [
          "Work per lift",
          "W = (pₐᵢᵣ − p꜀ₒₗd) V",
          "A pressure difference of " +
            fmt((a.air - a.cold) / 1000) +
            " kPa acts over " +
            fmt(a.area, 3) +
            " m². The resulting force of " +
            fmt(a.force / 1000, 2) +
            " kN drives a 1.5 m stroke. The indicator encloses " +
            fmt(a.work / 1000, 2) +
            " kJ.",
        ],
        [
          "Reheating the wall",
          "Q = m c ΔT",
          "Condensation cools the cylinder. At the selected wall depth, reheating the metal takes " +
            fmt(a.reheating / 1000, 2) +
            " kJ per cycle. This consumes another " +
            fmt(a.extra, 3) +
            " kg of steam. Set cyclic wall depth to zero to isolate this penalty.",
        ],
        [
          "Raising water",
          "P = ρ g H Qᵥ",
          "At " +
            fmt(a.rate, 0) +
            " cycles per minute, the useful power is " +
            fmt(r.power / 1000, 2) +
            " kW. With a lift of " +
            fmt(a.lift, 0) +
            " m, that raises " +
            fmt((a.delivery * a.rate * 1000) / 60, 2) +
            " litres per second on average. The model adjusts equivalent pump displacement to use this work.",
        ],
        [
          "Water balance",
          "ṁ drain = ṁ steam + ṁ spray",
          "Freshwater enters the boiler at room temperature. The cold spray mixes with condensate, leaving together at " +
            fmt(s.outlet.T - 273.15) +
            "°C. The mine water travels through a separate pump. The model neglects air leaks, friction beyond the linkage factor and finite valve capacity.",
        ],
        ...wall,
      ];
    }
    return [
      [
        story.title,
        k === "steamTurbine" ? "Pᵢ = ṁ (hᵢₙ − hₒᵤₜ)" : "W = ∮ p dV",
        story.history,
      ],
      [
        "Boiling and superheating",
        "Tᵢₙ = Tₛₐₜ(p) + ΔT",
        "At " +
          fmt(p.boiler, 2) +
          " bar absolute, water boils at " +
          fmt(s.boiling - 273.15) +
          "°C. Heat converts liquid into vapor at nearly constant temperature. Superheating raises the vapor temperature by another " +
          p.superheat +
          " K. The boiler supplies " +
          fmt(s.boiler / 1000) +
          " kW to the water.",
      ],
      k === "steamTurbine"
        ? [
            "Expansion and speed",
            "w = η (hᵢₙ − hₛ) x (2 − x)",
            "The reference exhaust state hₛ has inlet entropy and condenser pressure. A parabolic speed factor models blade work, where x is shaft speed divided by " +
              fmt(m.limit * 0.6, 0) +
              " rpm. A stopped turbine can still pass steam.",
          ]
        : [
            "Cut-off and volume",
            "ṁ = 2 (rpm / 60) Vₛ c / vᵢₙ",
            "Admission ends after " +
              p.cutoff +
              "% of each stroke. A double-acting cylinder admits twice per turn. Swept volume Vₛ multiplied by the admitted fraction c gives the filled volume. Divide by specific volume vᵢₙ to obtain mass. Earlier cut-off trades mass per stroke for a longer expansion.",
          ],
      [
        "Energy balance",
        "Pₙₑₜ = Pₛₕₐ𝒻ₜ − Pₚᵤₘₚ",
        "The shaft supplies " +
          fmt(r.power / 1000) +
          " kW and the feed pump uses " +
          fmt(s.pumpPower / 1000, 2) +
          " kW. " +
          (s.closed
            ? "The condenser removes heat from exhaust and returns liquid water to the pump."
            : "Exhaust escapes at atmospheric pressure. Fresh water enters at room temperature.") +
          " The model uses IAPWS-IF97 water properties and neglects boiler warm-up and leakage.",
      ],
      power,
      ...wall,
    ];
  }
  if (combustionEngine(m)) {
    const mix = chemistry(m, p);
    const geometry: Lesson[] =
      k === "rotary"
        ? [
            [
              "Epitrochoid",
              "x = R cos t + e cos 3t     y = R sin t + e sin 3t",
              "As the eccentric shaft turns, the rotor turns at one third of its speed. Each apex follows the housing wall. R is the generating radius and e is the eccentricity.",
            ],
            [
              "Three working faces",
              "V = Vmin + ½ Vd (1 − cos(2θ/3))",
              "A face sweeps 3√3 e R b of volume, where b is housing depth. Each phase lasts 270 shaft degrees. The three faces together produce one expansion per revolution per rotor. The drawing uses approximate flanks and seals. The thermodynamic clearance follows the compression setting.",
            ],
          ]
        : [
            [
              "Slider-crank geometry",
              "s = r(1 − cos θ) + L − √(L² − r² sin² θ)",
              "A " +
                fmt(p.stroke / 2, 1) +
                " mm crank radius and " +
                p.rod +
                " mm rod set the piston position. The bore sets its area. Increase stroke and watch swept volume grow on the loop.",
            ],
            [
              "The four strokes",
              "Intake → compression → expansion → exhaust",
              "Each stroke spans 180°. The crank turns twice per cycle. Firing order is " +
                m.order.join(" → ") +
                ", with " +
                fmt(720 / m.n, 0) +
                "° between power strokes. The animation speed affects only the displayed angle.",
            ],
          ];
    return [
      ...geometry,
      [
        "Filling and charge cooling",
        "ṁair = ηᵥ pin Vd n / (R Tin)",
        "Intake air enters at " +
          fmt(r.stream!.intakeT - 273.15) +
          "°C and " +
          fmt(r.stream!.intakeP / 1000) +
          " kPa. Here n counts intake events per second and Vd is swept volume per event. Higher temperature reduces density. Add boost and vary intercooler effectiveness to isolate the effect.",
      ],
      [
        "Exhaust blowdown",
        "T₂ = T₁ (p₂ / p₁)^((γ−1)/γ)",
        "An isentropic drop from the end of expansion estimates the cooled part of the exhaust. The model blends early and late gas and applies a port heat loss. Restriction raises pumping work. The mixed estimate is " +
          fmt(r.stream!.outletT - 273.15) +
          "°C.",
      ],
      [
        "Fuel chemistry",
        mix.formula +
          " + " +
          mix.oxygen +
          " O₂ → " +
          (mix.C ? mix.C + " CO₂ + " : "") +
          mix.H / 2 +
          " H₂O",
        mix.name +
          " requires " +
          fmt(mix.stoich, 2) +
          " kg of dry air per kg of fuel at stoichiometry. Its assumed lower heating value is " +
          mix.lhv +
          " MJ/kg. λ scales air demand." +
          (k === "diesel"
            ? " Injection quantity also scales with throttle."
            : "") +
          " For rich mixtures, available oxygen limits the completely burned fraction. Predicted products omit dissociation, CO and NOₓ.",
      ],
      [
        "Heat release",
        "xᵦ = (1 − exp(−5u³)) / (1 − exp(−5))",
        "A normalized Wiebe law spreads combustion across the burn interval. u runs from 0 to 1 starting at " +
          ((k === "rotary" ? 540 : 360) - p.advance) +
          "°. Advance the start and watch peak pressure shift relative to top dead center. Early pressure can oppose compression.",
      ],
      [
        "Work and efficiency",
        "ΔU = Q − ∫p dV     W = ∮p dV",
        "The enclosed loop area measures indicated work. Friction reduces useful shaft power. Charge mass uses an empirical filling curve, and heat retention is prescribed. This single-zone model excludes detailed valve flow and has no flame front; the knock indicator follows the unburned charge on its own.",
      ],
      ...(f.r.knock
        ? [
            [
              "Knock indicator, uncalibrated",
              "Tᵤ = T₀ (p/p₀)^0.23     I = Σ Δt / τ(p, Tᵤ, ON)",
              "The unburned charge is compressed adiabatically from the intake state. Its ignition delay τ is the Douaud–Eyzat correlation that the iso-octane knock bench checks against six published cycles. At I = 1, here " +
                fmt(100 * f.r.knock.integral, 0) +
                "%, the model's end gas would autoignite before the flame arrives. It shows which way spark advance, compression, boost, intake heat, speed and fuel move the margin. It is not calibrated against engines and sets no knock limit.",
            ] as Lesson,
          ]
        : []),
      power,
      ...(k === "prop" ? [propLesson] : [common]),
      ...wall,
    ];
  }
  if (k === "stirling")
    return [
      [
        "Isothermal expansion",
        "p = nR / (Vₕ/Tₕ + V𝚌/T𝚌 + Vᵣ/Tᵣ)",
        "Two pistons share helium at a common pressure and move 90° apart. Expansion on the hot side produces more work than cold compression consumes. The model assumes instantaneous heat exchange.",
      ],
      [
        "Heat recovery",
        "ηCarnot = 1 − T𝚌/Tₕ",
        "At these temperatures the reversible ceiling is " +
          fmt(100 * (1 - p.cold / p.hot)) +
          "%. Reduce regenerator effectiveness to increase external heat demand while keeping the idealized pressure loop fixed.",
      ],
      power,
      common,
      ...wall,
    ];
  if (electric(m))
    return [
      k === "induction"
        ? [
            "Rotating field",
            "s = 1 − ω / ωsync     ωsync = 2πf / pole pairs",
            "The rotating field induces cage currents. At " +
              fmt((60 * p.freq) / p.pairs, 0) +
              " rpm the rotor matches field speed and torque vanishes. Above synchronous speed the machine generates. The series equivalent circuit neglects magnetizing current.",
          ]
        : k === "pmsm"
          ? [
              "Field-oriented drive",
              "τ = 3/2 × pole pairs × ψ × iq",
              "With a surface magnet rotor, q-axis current sets electromagnetic torque. The default drive uses zero d-axis current. Choose Field weakening to introduce negative d-axis current at the voltage limit. This frees voltage for torque at high speed and uses some of the current budget.",
            ]
          : [
              "Electromagnetic torque",
              "V = Ri + L di/dt + kω     τ = ki",
              "Back EMF increases with speed. A current-limited drive reduces torque near the no-load speed. " +
                (k === "bldc"
                  ? "This brushless model averages over electronic commutation. The pole count changes electrical frequency at fixed motor constant."
                  : "A mechanical commutator switches rotor windings."),
            ],
      k === "induction"
        ? [
            "Field and voltage",
            "B̂ ≈ Vphase / (4.44 f NA)",
            "The ideal sinusoidal field estimate assumes 1.1 m²-turn of effective winding area. Increasing frequency at fixed voltage reduces field strength. The estimate ignores magnetic saturation.",
          ]
        : [
            "Permanent magnet circuit",
            "Bg ≈ 0.84 Br / (1 + 1.05 g / ℓm)",
            "A wider air gap raises reluctance. The illustrative 4 mm magnet loses remanence with temperature. Gap flux rescales the torque constant and back EMF together. Magnet temperature is specified independently of the windings.",
          ],
      [
        "Energy in the gap",
        "u = (Br² + Bθ²) / (2 μ₀)",
        "The air gap field probe resolves a smooth cylindrical gap into radial and tangential components. The excitation field is one spatial harmonic. The load current and rotor slot details are excluded from this field solution.",
      ],
      [
        metal.name + " heating",
        "R(T) = R₂₀ [1 + " +
          (p.material === 1 ? "0.00429" : "0.00393") +
          "(T − 20)]",
        "Winding loss scales with current squared. The thermal mass stores heat while a linear cooling term rejects it. Increase load and watch the winding temperature rise. Inverter and core losses are omitted.",
      ],
      power,
      common,
      ...wall,
    ];
  return [
    [
      "Inlet conditions",
      "Tₜ = T (1 + 0.2 M²)",
      "The atmosphere changes with altitude. Slowing the incoming stream raises stagnation temperature. Pressure recovery accounts for inlet losses. Compare takeoff with cruise on the flight envelope.",
    ],
    k === "ramjet"
      ? [
          "Ram compression",
          "pₜ / p = (1 + 0.2 M²)³·⁵",
          "There is no driven compressor. Flight must provide enough recovered pressure for the burner and nozzle. At rest there is no captured mass flow and no thrust.",
        ]
      : [
          "Core work balance",
          "ṁgas cₚ ΔTturbine ηmech = Pcompressor + Pfan",
          "The turbine pays for the upstream pressure rise. Raise compressor pressure ratio at fixed burner temperature and observe the pressure remaining for expansion. Spool speed and corrected flow are approximate design schedules.",
        ],
    [
      "Fuel and heat",
      "f = (cₚ,g T₄ − cₚ,a T₃) / (ηburn LHV − cₚ,g T₄)",
      "Jet fuel supplies 43 MJ/kg in this model. An idealized burner loses 5% of total pressure. Separate cold and hot heat capacities and a fully expanded nozzle simplify the gas path.",
    ],
    [
      "Momentum",
      "F = ṁout Vout − ṁin Vflight",
      "Net thrust accounts for incoming air momentum and the extra fuel mass. " +
        (k === "turbofan"
          ? "At part power the model can reduce the fan pressure ratio until the bypass and core jets leave at the same speed. Compare the scheduled and actual fan pressure ratios in Details. Below 50% throttle a lit-idle fuel schedule keeps the compressor turning. Zero cuts fuel."
          : "At static conditions useful flight power is zero even when thrust is large."),
    ],
    [
      "Static exhaust temperature",
      "Te = Tₜ − Vₑ² / (2cₚ)",
      "A nozzle converts stagnation enthalpy to kinetic energy. " +
        (r.fuel
          ? "The core jet leaves at " +
            fmt(r.stream!.velocity!) +
            " m/s and " +
            fmt(r.stream!.outletT - 273.15) +
            "°C."
          : "There is no powered exhaust at this operating point."),
    ],
    ...(k === "turboprop" ? [propLesson] : k === "turboshaft" ? [power] : []),
    ...wall,
  ];
}
const propLesson: Lesson = [
  "Propeller disk",
  "P = 2ρA vᵢ (V + vᵢ)²",
  "An actuator disk accelerates air through an induced velocity vᵢ. Solving for that velocity gives thrust even at zero airspeed. A larger disk can move more air with less induced loss. The blades illustrate the disk and do not resolve local airfoil lift.",
];
export function Learn(props: ReadingProps) {
  const { m, f } = props;
  const link =
    m.kind === "newcomen"
      ? "https://collection.sciencemuseumgroup.org.uk/objects/co50900/newcomen-atmospheric-engine"
      : steamEngine(m)
        ? "https://iapws.org/technical-guidance/release/IF97-Rev"
        : m.kind === "rotary"
          ? "https://purehost.bath.ac.uk/ws/portalfiles/portal/312063864/300087732_Redacted.pdf#page=74"
          : piston(m)
            ? "https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/engine-thermodynamic-analysis/"
            : m.kind === "stirling"
              ? "https://people.ohio.edu/urieli/stirling/isothermal/Schmidt.html"
              : electric(m)
                ? m.kind === "induction"
                  ? "https://www.mathworks.com/help/simscape-electrical/ref/simplifiedinductionmotor.html"
                  : "https://ctms.engin.umich.edu/CTMS/index.php?example=MotorSpeed&section=SystemModeling"
                : "https://www.grc.nasa.gov/www/k-12/airplane/thsum.html";
  return (
    <section className="page">
      <div className="pageTop">
        <a href={link} target="_blank" rel="noreferrer">
          Reference <ArrowUpRight />
        </a>
      </div>
      <div className="pageBody">
        <h1>
          <BookOpen />
          How it works
        </h1>
        <p>{m.name} · Adjust the parameters to explore each equation.</p>
        {f.r.cycle.length > 0 ? <Cycle {...props} /> : <Instrument f={f} />}
        {lessons(props).map(([title, formula, body], i) => (
          <article key={title}>
            <h3>
              <span>{String(i + 1).padStart(2, "0")}</span>
              {title}
            </h3>
            <code>{formula}</code>
            <p>{body}</p>
          </article>
        ))}
        <Composition f={f} />
        <h3>Calculated values</h3>
        <Table f={f} />
      </div>
    </section>
  );
}
export function partInfo(part: string, m: Machine) {
  if (steamEngine(m) && steamParts[part]) return steamParts[part];
  if (space(m)) return exhibitInfo[part] ?? concept(m).summary;
  const info: Record<string, string> = {
    Flywheel:
      "Stores kinetic energy between power strokes. Its inertia limits how quickly speed changes.",
    Piston:
      "Gas pressure acts over the crown area. The wrist pin transfers the force to the connecting rod.",
    Brushes:
      "Stationary carbon contacts conduct current to the spinning commutator.",
    Commutator:
      "Copper segments reverse the armature current as the rotor turns.",
    Regenerator:
      "A porous thermal store absorbs heat from the hot gas and returns it on the reverse flow.",
    Diffuser:
      "Incoming air slows down, increasing static pressure before combustion.",
    "Hot cylinder":
      "The working gas expands at the prescribed heater temperature.",
    "Cold cylinder": "The cooler rejects heat during compression.",
    Nacelle: "The outer case guides air through the inlet and around the core.",
    Spinner:
      "The forward cone directs the oncoming flow toward the blade passages.",
    "Stationary gear":
      "A fixed gear meshes with the internal rotor gear to enforce one rotor revolution per three shaft revolutions.",
    "Apex seal":
      "Each corner follows the epitrochoid and separates two working chambers.",
    "Rotor housing":
      "The two-lobed inner surface follows the path traced by the three rotor tips.",
    "Triangular rotor":
      "Three faces form separate chambers, each completing a four-phase cycle in one rotor turn.",
    "Eccentric shaft":
      "The rotor center orbits the shaft axis. Gas force acting on the eccentric generates output torque.",
    Crankshaft:
      "Offset journals convert piston force into torque. Leverage vanishes at top and bottom dead center.",
    "Connecting rod":
      "Links the wrist pin to the crank journal. A shorter rod increases angularity and changes piston dwell.",
    "Timing drive":
      "Drives the camshafts at half crankshaft speed so each valve opens once in two revolutions.",
    Camshaft:
      "The lobes open the intake and exhaust valves in time with the four strokes.",
    "Spark plug": "Ignites the compressed mixture near the end of compression.",
    Injector:
      "Meters fuel into hot compressed air. The model sets combustion timing with the injection control.",
    "Cylinder liner":
      "Guides the piston and forms the chamber wall. Blue indicates fresh charge and orange indicates expansion.",
    Counterweight:
      "Balances part of the rotating and reciprocating mass on the opposite side of the crank.",
    "Intake valve": "Opens on the intake stroke to admit fresh charge.",
    "Exhaust valve": "Opens to let burned gas leave as the piston rises.",
    Rotor:
      "The rotating part transfers electromagnetic torque to the output shaft.",
    Stator:
      "The stationary magnetic circuit surrounds the rotor and closes the flux path.",
    "Ball bearing":
      "Rolling elements transfer radial loads from the shaft and inner race to a stationary outer race.",
    "Permanent magnets":
      "The pole pieces set the excitation field. Flux across the air gap depends on magnet material, temperature and gap width.",
    "Terminal box":
      "Connects the incoming supply or controller leads to the windings.",
    Laminations:
      "Thin electrical steel sheets limit circulating eddy currents. The simulation omits iron losses.",
    "Balance plate":
      "An end plate retains the rotor stack. Its holes illustrate mass reduction and balancing.",
    "Mounting foot":
      "The motor frame carries reaction torque into the mounting surface.",
    "Piston skirt":
      "Guides the piston against side thrust. The dark coating marks contact areas on the skirt.",
    "Wrist pin":
      "The pin pivots as the connecting rod changes angle during the stroke.",
    "Oil return": "Drillings let scraped oil drain away from the ring pack.",
    "Intake runner":
      "Carries the incoming charge. Boost heats the air and the intercooler removes part of that temperature rise.",
    "Exhaust header":
      "Collects the hot products of combustion. Exhaust restriction increases pumping work.",
    "Exhaust collector":
      "Combines the individual exhaust pulses into a common outlet.",
    "Water jacket":
      "Cooling passages around the cylinders remove heat. The bore wall follows the specified coolant temperature.",
    "Main bearings":
      "The crankshaft turns in bearing saddles that transmit journal loads to the block.",
    "Oil sump": "Collects oil draining from bearings and cylinder walls.",
    "Side seal":
      "Limits leakage between the moving rotor flank and the side plate.",
    "Side plate":
      "Seals the axial face of the rotor housing and carries the shaft bearings.",
    "Turbine vane":
      "A stationary row turns hot gas into a rotating blade row. Its estimated wall temperature depends on alloy conductivity and film cooling.",
    "Burner liner":
      "The inner shell shields the outer casing from the flame. Cooling passages reduce its thermal load.",
    "Fuel injectors":
      "Introduce fuel around the annular combustion chamber. The model balances heat input against the mixed gas temperature.",
    "Bypass guide vanes":
      "The stationary vanes straighten the airflow leaving the fan before it passes around the core.",
    "Rear frame":
      "Supports the aft bearing structure and tail cone at the end of the turbine.",
    "Tail cone":
      "The centre body sets the inner boundary of the exhaust passage.",
    "Reduction gearbox":
      "Allows the propeller or driven shaft to rotate more slowly than the turbine spool.",
    Windings:
      "Insulated turns produce magnetic flux. Winding resistance increases with temperature.",
    "Squirrel cage":
      "Slip induces currents in the conducting bars, producing rotor torque.",
    Fan: "Accelerates a large bypass stream around the core. It draws power from the turbine.",
    Compressor: "Rotating blade rows supply work to compress the incoming air.",
    Combustor:
      "Fuel increases gas enthalpy while a small total pressure loss accompanies combustion.",
    Turbine:
      "Expanding hot gas turns blades that drive the compressor and any external load.",
    Nozzle: "Expands the remaining gas pressure into exhaust velocity.",
    Propeller:
      "Transfers shaft work to the air. Thrust depends on power, disk area and air density.",
    Inlet: "Decelerates the incoming flow before compression.",
    "Crank pulley":
      "The crank nose delivers rotary motion and drives the timing system.",
    "Cylinder head":
      "Seals the combustion chambers and supports the ports and valve train.",
    "Cam lobe":
      "The eccentric profile converts shaft rotation into valve lift.",
    Housing:
      "Protects the stator and increases the surface area available for cooling.",
    "Output shaft": "Transmits torque from the rotor to the load.",
    "End bell":
      "Locates the bearing and holds the rotor concentric with the stator.",
  };
  if (part.startsWith("Working gas "))
    return "Apex seals isolate this face as the rotor turns. Its gas completes one cycle in three revolutions of the output shaft.";
  return (
    info[part] ??
    (part.startsWith("Cylinder ")
      ? "Firing order " +
        m.order.join(" → ") +
        ". Each cylinder follows a 720° sequence."
      : "Select Learn to explore the operating equations for the " +
        m.name +
        ".")
  );
}

import type { RecordPoint } from "./sim/recorder";
export function History({ rows, m }: { rows: RecordPoint[]; m: Machine }) {
  const samples =
    m.kind === "newcomen"
      ? pumpTable(rows, true)
      : space(m)
        ? spaceTable(initial(m, defaults(m)).r.space!, rows, true)
        : undefined;
  const fields: (keyof RecordPoint)[] = samples
    ? (Object.keys(samples[0] ?? {}).filter(
        (k) => k !== "time_s",
      ) as (keyof RecordPoint)[])
    : [
        ...(jet(m)
          ? ["thrust_N" as const]
          : ["rpm" as const, "torque_Nm" as const]),
        "power_kW",
        "efficiency_pct",
        "input_kW",
        ...(electric(m)
          ? ["current_A" as const, "temperature_C" as const]
          : m.kind === "stirling" || steamEngine(m)
            ? []
            : ["fuel_kg_h" as const]),
        ...(aviation(m)
          ? ["mach" as const, "altitude_m" as const]
          : ["brake_Nm" as const, "load_pct" as const]),
        ...(m.kind === "stirling" || steamEngine(m)
          ? []
          : ["command_pct" as const]),
        ...(
          [
            "steam_kg_s",
            "boiler_kW",
            "net_kW",
            "pump_kW",
            "rejected_kW",
            "condensate_pct",
            "supply_C",
            "outlet_C",
            "supply_kPa",
            "outlet_kPa",
            "solid_C",
            "surface_C",
            "growth_um",
            "clearance_um",
            "heatIn_W",
            "heatOut_W",
            "intake_C",
            "exhaust_C",
            "intake_kPa",
            "exhaust_kPa",
            "air_kg_s",
            "out_kg_s",
            "jet_m_s",
            "bypass_kg_s",
            "bypass_C",
            "flux_T",
            "emf_V",
            "resistance_ohm",
            "electrical_Hz",
            "field_rpm",
            "slip_pct",
          ] as const
        ).filter(
          (key) =>
            rows[0]?.[key] !== undefined &&
            !(key === "slip_pct" && m.kind !== "induction") &&
            !(electric(m) && (key === "surface_C" || key === "solid_C")),
        ),
      ];
  const [field, set] = useState(fields[0]);
  const [cursor, seek] = useState(rows.length - 1);
  const xy = rows.map((row) => ({
    x: row.time_s - rows[0].time_s,
    y: row[field]!,
  }));
  const label = (s: string) =>
    s
      .replace("_", " · ")
      .replace("pct", "%")
      .replace("_h", "/h")
      .replace("Nm", "N·m")
      .replace("temperature · C", "winding · °C")
      .replace(/ · C$/, " · °C")
      .replace(" · kg_s", " · kg/s")
      .replace(" · L_s", " · L/s")
      .replace("cycles · min", "cycles/min")
      .replace(" · deg", " · °")
      .replace(" · m_s", " · m/s")
      .replace(" · um", " · µm")
      .replace(" · uN", " · µN")
      .replace(" · mg_s", " · mg/s")
      .replace(" · km_s", " · km/s")
      .replace(" · J_molK", " · J/mol·K")
      .replace(" · kJ_mol", " · kJ/mol")
      .replace(" · W_m2", " · W/m²")
      .replace("ohm", "Ω")
      .replace("heatIn", "heat in")
      .replace("heatOut", "heat out");
  return (
    <div>
      <div className="pills">
        {fields.map((key) => (
          <button
            key={key}
            className={key === field ? "selected" : ""}
            onClick={() => set(key)}
          >
            {label(key)}
          </button>
        ))}
      </div>
      {rows.length > 1 ? (
        <>
          <Plot
            series={[xy]}
            xLabel="Elapsed time (s)"
            yLabel={label(field)}
            index={cursor}
            select={seek}
          />
          <Range
            aria-label="Inspect history"
            min={0}
            max={rows.length - 1}
            value={cursor}
            onChange={(e) => seek(+e.target.value)}
          />
          <p>
            At {fmt(rows[cursor].time_s, 2)} s · {label(field)} ={" "}
            {fmt(rows[cursor][field]!, 3)}
          </p>
        </>
      ) : (
        <p>Run the simulator to capture more samples.</p>
      )}
      <p>
        Snapshot of the last 60 simulated seconds. Restart the bench to clear
        the history. {!samples && "Shaft values are cycle averages."}
      </p>
      <button
        className="primary"
        onClick={() => csv(samples ?? rows, m.id + "-history")}
      >
        <Download />
        Export {rows.length} samples
      </button>
    </div>
  );
}
