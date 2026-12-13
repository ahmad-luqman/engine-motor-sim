import type { ShaftReading } from "./readingGuide";
import { Range } from "./range";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  X,
  ChevronDown,
  Search,
  RotateCcw,
  SlidersHorizontal,
  Atom,
  Activity,
  Download,
  Gauge,
  Zap,
  Orbit,
  ChartNoAxesCombined,
  Flame,
  Wind,
  Timer,
  BookmarkPlus,
  Thermometer,
  Plane,
  Rocket,
  TrainFront,
  Waves,
  Sun,
  ArrowUpRight,
} from "lucide-react";
import {
  controls,
  defaults,
  electric,
  aviation,
  jet,
  machines,
  steamEngine,
  space,
  piston,
  type Machine,
  type Params,
  type Control,
} from "./sim/catalog";
import { spaceAxis, spaceColumns, spaceTable } from "./sim/space";
import { spaceChannels } from "./spaceData";
import { enabled } from "./sim/thermal";
import { pumpTrace } from "./sim/newcomen";
import { cycleTrace } from "./sim/traces";
import type { Frame, Point } from "./sim/bench";
import { mod, clamp } from "./sim/common";
export const accent = "#ff713e";
export const colors = [accent, "#4fc3ff", "#b191ff", "#43d7a0"];
export const fmt = (v: number, d = 1) =>
  v.toLocaleString("en-US", {
    maximumFractionDigits: d,
    minimumFractionDigits: d,
  });
export function csv(rows: object[], name: string) {
  if (!rows.length) return;
  const blob = new Blob(
    [
      [
        Object.keys(rows[0]).join(","),
        ...rows.map((row) => Object.values(row).join(",")),
      ].join("\n"),
    ],
    { type: "text/csv" },
  );
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name + ".csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
export function Modal({
  title,
  close,
  children,
  wide = false,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      className={wide ? "wide" : ""}
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div>
        <div className="modalHeader">
          <h2>{title}</h2>
          <button title="Close" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
export function MachineIcon({ m }: { m: Machine }) {
  if (steamEngine(m))
    return m.kind === "locomotive" ? <TrainFront /> : <Waves />;
  if (space(m)) return m.kind === "sail" ? <Sun /> : <Rocket />;
  if (electric(m)) return <Zap />;
  if (aviation(m)) return <Plane />;
  if (m.kind === "stirling") return <Thermometer />;
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      stroke="currentColor"
      fill="none"
      strokeWidth="1.7"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <path d="M6 3h9m-4.5 0v3M2 9v7m0-3h3M5 7h11l2 3h2V8h2v10h-2v-2h-2l-2 3H9l-2-3H5z" />
    </svg>
  );
}
const searchTerms: Record<string, string> = {
  steam: "rail railway train engine historical",
  newcomen: "atmospheric early mine historical water pump",
  beam: "mill condenser historical",
  marine: "ship compound engine historical",
  "steam-turbine": "power plant engine historical",
  fan: "airliner jet bypass",
  jet: "jet",
  prop: "airplane aircraft",
  tp: "propeller aircraft",
  ts: "helicopter",
  ram: "jet",
  ion: "electric solar xenon",
  hall: "electric solar xenon",
  sail: "sunlight photon",
  resistojet: "water electric",
  pmsm: "permanent magnet",
  induction: "asynchronous",
};
function matches(item: Machine, query: string) {
  const text = [
    item.name,
    item.id,
    item.group,
    item.kind,
    searchTerms[item.id],
    electric(item) ? "motor" : space(item) ? "spacecraft" : "engine",
    item.kind === "petrol" ? "gasoline" : "",
  ]
    .join(" ")
    .toLowerCase();
  const tokens = text.split(/[^a-z0-9]+/);
  return query
    .trim()
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .every(
      (word) =>
        tokens.some((part) => part.startsWith(word)) ||
        item.name
          .toLowerCase()
          .replace(/[^a-z0-9]/g, "")
          .startsWith(word),
    );
}

export function Library({
  m,
  choose,
  build,
}: {
  m: Machine;
  choose: (m: Machine) => void;
  build: () => void;
}) {
  const [filter, setFilter] = useState("All");
  const [query, setQuery] = useState("");
  const filtered = machines.filter(
    (item) =>
      (filter === "All" || item.group === filter) && matches(item, query),
  );
  return (
    <div className="library">
      <div className="machineSearch">
        <Search />
        <input
          type="search"
          placeholder="Search names, families or preset IDs"
          aria-label="Search machines"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && filtered.length === 1) choose(filtered[0]);
          }}
        />
        <output>
          {filtered.length} of {machines.length}
        </output>
      </div>
      <div className="pills">
        {["All", ...new Set(machines.map((m) => m.group))].map((g) => (
          <button
            key={g}
            aria-pressed={g === filter}
            className={g === filter ? "selected" : ""}
            onClick={() => setFilter(g)}
          >
            {g}
          </button>
        ))}
        <button className="build" onClick={build}>
          Build engine
        </button>
      </div>
      <div className="choices">
        {!filtered.length && (
          <div className="noMachines">
            No matching machines.{" "}
            <button
              className="text"
              onClick={() => {
                setQuery("");
                setFilter("All");
              }}
            >
              Reset search
            </button>
          </div>
        )}
        {filtered.map((item) => (
          <button
            key={item.id}
            className={item === m ? "selected" : ""}
            onClick={() => choose(item)}
          >
            <MachineIcon m={item} />
            <span>
              {item.name}
              <small>{item.group}</small>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
export const precision = (c: Control) =>
  String(c.step).split(".")[1]?.length ?? 0;
export function Adjustment({
  c,
  v,
  change,
}: {
  c: Control;
  v: number;
  change: (v: number) => void;
}) {
  const [edit, setEdit] = useState(false);
  if (c.options)
    return (
      <label className="option">
        {c.label}
        <select value={v} onChange={(e) => change(+e.target.value)}>
          {c.options.map((s, i) => (
            <option key={s} value={i}>
              {s}
            </option>
          ))}
        </select>
      </label>
    );
  return (
    <div className="adjustment">
      <div className="row">
        <label htmlFor={c.key}>{c.label}</label>
        {edit ? (
          <input
            autoFocus
            type="number"
            step={c.step}
            min={c.min}
            max={c.max}
            defaultValue={v}
            onFocus={(e) => e.target.select()}
            onBlur={(e) => {
              if (e.target.value !== "" && +e.target.value !== v)
                change(
                  +clamp(
                    Math.round(+e.target.value / c.step) * c.step,
                    c.min,
                    c.max,
                  ).toFixed(precision(c)),
                );
              setEdit(false);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
              if (e.key === "Escape") setEdit(false);
            }}
          />
        ) : (
          <button
            title={"Edit " + c.label}
            className="value"
            onClick={() => setEdit(true)}
          >
            {v.toFixed(
              Math.abs(v / c.step - Math.round(v / c.step)) > 1e-8
                ? c.key === "mach"
                  ? 6
                  : 3
                : precision(c),
            )}
            {c.unit !== "%" && c.unit !== ":1" ? " " : ""}
            {c.unit}
          </button>
        )}
      </div>
      <Range
        aria-label={c.label}
        id={c.key}
        min={c.min}
        max={c.max}
        step={c.step}
        value={v}
        onChange={(e) => change(+e.target.value)}
      />
    </div>
  );
}
export function Parameters({
  m,
  p,
  set,
  save,
  physics,
  intro,
  speedControl,
  held,
  togglePanel,
  angle,
}: {
  m: Machine;
  p: Params;
  set: (p: Params) => void;
  save: () => void;
  angle: number;
  physics: ReactNode;
  intro?: ReactNode;
  speedControl?: ReactNode;
  held?: boolean;
  togglePanel: (v: boolean) => void;
}) {
  return (
    <aside>
      <div className="panelTitle">
        <div className="switchPanel">
          <button aria-pressed={!physics} onClick={() => togglePanel(false)}>
            <SlidersHorizontal />
            Parameters
          </button>
          <button aria-pressed={!!physics} onClick={() => togglePanel(true)}>
            <Atom />
            Physics
          </button>
        </div>
        <button className="text" onClick={() => set(defaults(m))}>
          <RotateCcw />
          Reset
        </button>
      </div>
      {physics || (
        <div className="scroll" key={m.id}>
          {intro}
          {controls(m).map((s, i) => (
            <details key={s.title} open={i < 2}>
              <summary>
                {s.title}
                <ChevronDown />
              </summary>
              <div className="params">
                {s.items.some((c) => c.key === "load") && speedControl}
                {s.items
                  .filter((c) => !held || c.key !== "load")
                  .map((c) => (
                    <Adjustment
                      key={c.key}
                      v={p[c.key]}
                      c={c}
                      change={(v) => set({ ...p, [c.key]: v })}
                    />
                  ))}
              </div>
            </details>
          ))}
          {piston(m) && (
            <details>
              <summary>
                Firing order
                <ChevronDown />
              </summary>
              <div className="firing">
                {m.order.map((n, j) => {
                  const phase = mod(angle - (720 * j) / m.n, 720);
                  const active = enabled(p, n - 1);
                  return (
                    <button
                      key={n}
                      aria-pressed={active}
                      title={
                        (active ? "Cut fuel to" : "Enable") + " cylinder " + n
                      }
                      className={
                        active
                          ? phase >= 360 && phase < 540
                            ? "firingNow"
                            : ""
                          : "off"
                      }
                      onClick={() => set({ ...p, cut: p.cut ^ (1 << (n - 1)) })}
                    >
                      {n}
                    </button>
                  );
                })}
              </div>
              <p>
                Toggle fuel to each cylinder. Disabled cylinders still compress
                and pump air.
              </p>
            </details>
          )}
        </div>
      )}
      <div className="save">
        <button onClick={save}>
          <BookmarkPlus />
          Save setup
        </button>
      </div>
    </aside>
  );
}
function Spark({
  values,
  index,
  color,
}: {
  values: number[];
  index: number;
  color: string;
}) {
  const min = Math.min(...values),
    max = Math.max(...values);
  const path = values.map(
    (y, i) =>
      ((i / (values.length - 1)) * 300).toFixed(1) +
      "," +
      (max === min ? 25 : 46 - (41 * (y - min)) / (max - min)).toFixed(2),
  );
  const [x, y] = path[index].split(",");
  return (
    <svg viewBox="0 0 300 50" preserveAspectRatio="none" className="spark">
      <defs>
        <linearGradient id={"g" + color.slice(1)} x1="0" y1="0" x2="0" y2="1">
          <stop stopColor={color} stopOpacity=".28" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon
        points={"0,50 " + path.join(" ") + " 300,50"}
        fill={"url(#g" + color.slice(1) + ")"}
      />
      <polyline
        points={path.join(" ")}
        fill="none"
        stroke={color}
        strokeWidth="1.7"
        vectorEffect="non-scaling-stroke"
      />
      <circle
        cx={x}
        cy={y}
        r="3.4"
        fill={color}
        stroke="#121418"
        strokeWidth="1.4"
      />
    </svg>
  );
}
export function Telemetry({
  m,
  p,
  f,
  curve,
  open,
  history,
}: {
  m: Machine;
  p: Params;
  f: Frame;
  curve: Point[];
  open: (focus?: ShaftReading) => void;
  history: () => void;
}) {
  const r = f.r,
    cycle = cycleTrace(m, p, r),
    cyclic = cycle.length > 0 && !aviation(m);
  const axis = r.space && spaceAxis(m, p);
  const columns = r.space && spaceColumns(r.space);
  const pump = r.steam?.mine && pumpTrace(r.steam.mine);
  const index = pump
    ? Math.floor(mod(f.angle, 360))
    : axis
      ? Math.round(
          ((axis.value - axis.min) / (axis.max - axis.min)) *
            (curve.length - 1),
        )
      : cyclic
        ? Math.floor(mod(f.angle, cycle.length))
        : Math.round(
            clamp((aviation(m) ? p.mach : r.rpm) / curve.at(-1)!.x) * 120,
          );
  const data = cyclic ? cycle : curve;
  const metrics = pump
    ? ([
        [
          Gauge,
          "Cylinder",
          pump[index].pressure_kPa,
          "kPa",
          pump.map((t) => t.pressure_kPa),
        ],
        [
          Activity,
          "Down force",
          pump[index].force_kN,
          "kN",
          pump.map((t) => t.force_kN),
        ],
        [
          Waves,
          "Water flow",
          pump[index].delivery_L_s,
          "L/s",
          pump.map((t) => t.delivery_L_s),
        ],
        [
          Zap,
          "Lift power",
          pump[index].hydraulic_kW,
          "kW",
          pump.map((t) => t.hydraulic_kW),
        ],
      ] as const)
    : columns
      ? spaceChannels(m)
          .slice(0, 4)
          .map(
            ([key, label, unit], i) =>
              [
                [Atom, Wind, Zap, ChartNoAxesCombined][i],
                label,
                columns[key]!,
                unit,
                curve.map((row) => row[key]!),
              ] as const,
          )
      : jet(m)
        ? ([
            [
              Wind,
              "Net thrust",
              r.thrust / 1000,
              "kN",
              curve.map((v) => v.thrust / 1000),
            ],
            [
              Flame,
              "Fuel flow",
              r.fuel * 3600,
              "kg/h",
              curve.map((v) => v.fuel),
            ],
            [
              Zap,
              m.kind === "prop" || m.kind === "turboprop"
                ? "Shaft power"
                : "Useful power",
              r.power / 1000,
              "kW",
              curve.map((v) => v.power),
            ],
            [
              ChartNoAxesCombined,
              "Efficiency",
              r.efficiency * 100,
              "%",
              curve.map((v) => v.efficiency),
            ],
          ] as const)
        : ([
            [Gauge, "Speed", r.rpm, "RPM", data.map((v) => v.rpm)],
            [Orbit, "Torque", r.torque, "N·m", data.map((v) => v.torque)],
            [Zap, "Power", r.power / 1000, "kW", data.map((v) => v.power)],
            cyclic
              ? ([
                  Activity,
                  steamEngine(m)
                    ? m.kind === "marine"
                      ? "HP head"
                      : "Head end"
                    : piston(m)
                      ? "Cylinder 1"
                      : m.kind === "rotary"
                        ? "Face 1"
                        : "Pressure",
                  cycle[index].pressure,
                  "bar",
                  cycle.map((v) => v.pressure),
                ] as const)
              : ([
                  ChartNoAxesCombined,
                  "Efficiency",
                  r.efficiency * 100,
                  "%",
                  curve.map((v) => v.efficiency),
                ] as const),
          ] as const);
  return (
    <section className="telemetry">
      <div className="panelTitle">
        <h2>
          <Activity />
          {r.space?.type === "gas" ? "Reference gas" : "Live telemetry"}
        </h2>
        <div className="actions">
          <button className="text" onClick={history}>
            <Timer />
            History
          </button>
          <button className="text" onClick={() => open()}>
            Details
            <ArrowUpRight />
          </button>
          <button
            title="Download plotted data as CSV"
            className="text"
            onClick={() =>
              csv(
                pump ?? (r.space ? spaceTable(r.space, curve) : data),
                m.id + (cyclic || pump ? "-cycle" : "-sweep"),
              )
            }
          >
            <Download />
            CSV
          </button>
        </div>
      </div>
      <div className="metrics">
        {metrics.map(([Icon, label, value, unit, values], i) => (
          <button
            className="metric"
            key={label}
            onClick={() =>
              open(
                !r.space &&
                  (label === "Speed" || label === "Power" || label === "Torque")
                  ? label
                  : undefined,
              )
            }
            title={
              pump
                ? "Instantaneous readings over one pump cycle"
                : axis
                  ? "Sweep · " + axis.label
                  : cyclic
                    ? "Instantaneous cycle traces · mean shaft readings"
                    : "Steady sweep at ambient temperature"
            }
          >
            <div>
              <Icon color={colors[i]} />
              {label}
            </div>
            <strong>
              {fmt(
                value,
                columns ? spaceChannels(m)[i][3] : unit === "RPM" ? 0 : 1,
              )}
            </strong>{" "}
            <small>{unit}</small>
            <Spark values={values} index={index} color={colors[i]} />
          </button>
        ))}
      </div>
    </section>
  );
}
