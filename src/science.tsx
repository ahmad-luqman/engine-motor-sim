import { useState } from "react";
import { PortGuide } from "./readingGuide";
import { overlays } from "./sim/registry";
import {
  ChevronDown,
  ArrowDownLeft,
  ArrowUpRight,
  Atom,
  Magnet,
  Thermometer,
  Wind,
  Activity,
} from "lucide-react";
import type { Frame } from "./sim/bench";
import {
  controls,
  space,
  electric,
  turbine,
  type Machine,
  type Params,
} from "./sim/catalog";
import { pumpMotion } from "./sim/newcomen";
import { boiling } from "./sim/water";
import { SteamPanel } from "./steamLab";
import { steamPhase, stageForPart, marineDials } from "./steamData";
import { concept } from "./spaceData";
import { species } from "./sim/molecules";
import { stock, materialInertia } from "./sim/materials";
import { enabled, portTemperature } from "./sim/thermal";
import { helium } from "./sim/transport";
import { phaseCurrents } from "./sim/electric";
import { clamp, mod } from "./sim/common";
import { Adjustment, fmt } from "./widgets";
import "./science.css";

type Data = { m: Machine; p: Params; f: Frame };
type Fields = (readonly [string, number, string, number?])[];
const hot = "#ff8454",
  cool = "#61ccff",
  phaseColors = [hot, cool, "#c5a0ff"];
const deg = (k: number) => k - 273.15;
function Rows({ data }: { data: Fields }) {
  return (
    <dl className="scienceRows">
      {data.map(([name, v, unit, dec]) => (
        <div key={name}>
          <dt>{name}</dt>
          <dd>
            {fmt(v, dec ?? 1)} <small>{unit}</small>
          </dd>
        </div>
      ))}
    </dl>
  );
}
function GasPath({ m, p, f, flow }: Data & { flow: () => void }) {
  const button = (
    <button className="compareMaterials" onClick={flow}>
      Explore flow <ChevronRight />
    </button>
  );
  const { stream: s, stations } = f.r;
  if (!s) {
    const gas = helium(m, p, f.r, f.angle);
    return (
      <section>
        <h3>
          <Wind />
          Sealed helium circuit
        </h3>
        {button}
        <Rows
          data={[
            ["Cold space", deg(p.cold), "°C"],
            ["Hot space", deg(p.hot), "°C"],
            ["Mean charge pressure", p.charge, "bar"],
            ["Pressure now", gas.pressure / 1e5, "bar", 2],
            ["Hot end", gas.hot * 1000, "g", 3],
            ["Regenerator", gas.regen * 1000, "g", 3],
            ["Cold end", gas.cold * 1000, "g", 3],
            ["Midpoint flow", gas.transfer * 1000, "g/s", 2],
          ]}
        />
        <p>
          Positive flow moves helium toward the cold cylinder. A negative value
          means gas is returning to the hot side. The total charge stays
          constant.
        </p>
      </section>
    );
  }
  const jet = turbine(m);
  const rate = jet ? 1 : 1000,
    unit = jet ? "kg/s" : "g/s";
  return (
    <section>
      <h3>
        <Wind />
        {jet ? "Core flow" : "Gas exchange"}
      </h3>
      {button}
      <div className="ports">
        {[false, true].map((out) => {
          const Icon = out ? ArrowUpRight : ArrowDownLeft;
          const flow = out ? s.out : s.air;
          return (
            <div key={String(out)} style={{ color: out ? hot : cool }}>
              <span>
                <Icon />
                {out
                  ? jet
                    ? "Core exit"
                    : "Exhaust"
                  : jet
                    ? "Diffuser"
                    : "Intake"}
              </span>
              <b>
                {jet && out && !flow
                  ? "—"
                  : fmt(deg(out ? s.outletT : s.intakeT)) + "°C"}
              </b>
              <small>{fmt((out ? s.outletP : s.intakeP) / 1000)} kPa</small>
              <small>
                {fmt(rate * flow, 2)} {unit}
              </small>
            </div>
          );
        })}
      </div>
      <Rows
        data={[
          ["Ambient air", deg(s.ambient), "°C"],
          ["Intake rise", s.intakeT - s.ambient, "K"],
          ["Fuel added", f.r.fuel * rate, unit, 3],
          ...(m.kind === "turbofan"
            ? [
                ["Bypass air", s.bypass ?? 0, unit, 2] as const,
                ["Bypass exit", deg(s.bypassT!), "°C"] as const,
                ["Bypass speed", s.bypassVelocity!, "m/s"] as const,
              ]
            : []),
          ...(jet
            ? [["Exit speed", s.velocity ?? 0, "m/s"] as const]
            : [
                [
                  "Manifold density",
                  s.intakeP / (287 * s.intakeT),
                  "kg/m³",
                  3,
                ] as const,
              ]),
        ]}
      />
      {stations && (
        <div className="stationStrip">
          {stations
            .filter(
              (z) => !["Ambient", "Diffuser", "Core exit"].includes(z.label),
            )
            .map(({ label, temp }) => (
              <div key={label}>
                <label>{label}</label>
                <span>
                  <i style={{ width: 100 * clamp(temp / 2000) + "%" }} />
                </span>
                {fmt(deg(temp), 0)}°C
              </div>
            ))}
        </div>
      )}
      <p>
        {jet
          ? f.r.fuel
            ? "Internal stations use total conditions. Exit values are static." +
              (m.kind === "turbofan"
                ? " Bypass air stays separate from the core."
                : "")
            : "No powered exhaust at this operating point. Intermediate stations show the trial cycle."
          : "Mass flow is cycle-averaged. Exhaust temperature estimates blowdown and mixing, including air pumped by disabled cylinders."}
      </p>
    </section>
  );
}
function Phases({ m, p, f, probe }: Data & { probe: () => void }) {
  const r = f.r,
    B = r.field!,
    dc = m.kind === "dc",
    ac = m.kind === "induction",
    block = m.kind === "bldc";
  const at = (a: number) =>
    phaseCurrents(m, p, a, r.current, B.slip, B.resistance, B.drive);
  const current = at(f.fieldAngle);
  const peaks = Math.max(0.01, r.current * (ac ? Math.SQRT2 : 1));
  const phase = mod(f.fieldAngle * (p.pairs || 1), 360);
  const wave = Array.from({ length: 181 }, (_, i) =>
    at((i * 2) / (p.pairs || 1)),
  );
  const data: Fields = [
    ["Gap flux density", B.flux, "T", 3],
    ["Gap energy density", B.flux ** 2 / (8 * Math.PI * 1e-4), "kJ/m³", 2],
    [ac ? "Rotor EMF" : "Back EMF", B.emf, "V", 2],
    ["Field speed", B.fieldRPM, "rpm", 0],
    [dc ? "Armature frequency" : "Electrical frequency", B.frequency, "Hz"],
    [
      dc
        ? "Armature current"
        : ac
          ? "Phase current RMS"
          : block
            ? "DC link current"
            : "Phase current peak",
      r.current,
      "A",
      2,
    ],
    ["Resistance", B.resistance, "Ω", 4],
    ["Reactance", B.reactance, "Ω", 3],
    ["Resistive heating", r.heat, "W"],
  ];
  if (B.drive)
    data.splice(
      6,
      0,
      ["d-axis current", B.drive.id_A, "A", 2],
      ["q-axis current", B.drive.iq_A, "A", 2],
      ["Phase voltage peak", B.drive.phase_V, "V", 1],
    );
  if (ac)
    data.splice(
      4,
      0,
      ["Slip", B.slip * 100, "%", 2],
      ["Slip frequency", Math.abs(B.slip) * B.frequency, "Hz", 2],
    );
  return (
    <section>
      <h3>
        <Magnet />
        Electromagnetism
      </h3>
      <button className="compareMaterials" onClick={probe}>
        Explore field
        <ChevronRight />
      </button>
      {!dc && (
        <div className="scope">
          <div>
            <strong>Phase currents</strong>
            <span>{Math.floor(phase)}° electrical</span>
          </div>
          <svg
            viewBox="0 0 264 86"
            role="img"
            aria-label="Phase currents over one electrical period"
          >
            {[4, 23, 43, 63, 82].map((y) => (
              <path key={y} stroke="#343a44" d={`M0 ${y}h264`} />
            ))}
            {current.map((_, i) => (
              <polyline
                key={i}
                stroke={phaseColors[i]}
                fill="none"
                strokeWidth="1.65"
                points={wave
                  .map((row, j) =>
                    [(j * 264) / 180, 43 - (row[i] / peaks) * 37].join(","),
                  )
                  .join(" ")}
              />
            ))}
            <path
              stroke="#bdc6d2"
              strokeDasharray="2,3"
              d={`M${(phase / 360) * 264} 0v86`}
            />
            {current.map((v, i) => (
              <circle
                fill={phaseColors[i]}
                stroke="#15181e"
                key={i}
                cx={(phase / 360) * 264}
                cy={43 - (v / peaks) * 37}
                r={3.2}
              />
            ))}
          </svg>
          <div>
            {current.map((v, i) => (
              <small key={i} style={{ color: phaseColors[i] }}>
                {"ABC"[i]} {fmt(v)} A
              </small>
            ))}
          </div>
        </div>
      )}
      <Rows data={data} />
      <p>
        {ac
          ? "Supply frequency sets field speed. Slip drives rotor EMF. Flux uses an ideal sinusoidal winding and ignores saturation."
          : dc
            ? "The permanent field stays fixed while brushes reverse rotor coil polarity."
            : "The magnet field follows the rotor. " +
              (block
                ? "Traces use ideal six-step commutation."
                : "The d and q currents set the phase traces. The gap probe shows magnet excitation alone.")}{" "}
        Field lines show a pole pattern, with the gap enlarged for visibility.
        Coil colors indicate positive (orange) or negative (blue) current along
        each winding.
      </p>
    </section>
  );
}

function PistonTemperatures({
  p,
  f,
  set,
}: {
  p: Params;
  f: Frame;
  set: (p: Params) => void;
}) {
  const pistons = f.pistons!;
  const [port, inspect] = useState<number>();
  return (
    <details className="cylinderTable">
      <summary>
        Cylinder temperatures
        <ChevronDown />
      </summary>
      <div>
        <span>Fuel</span>
        <span>Exhaust</span>
        <span>Crown</span>
        <span>Clearance</span>
      </div>
      {pistons.map((b, i) => {
        const firing = enabled(p, i);
        const egt = portTemperature(f.r, i) - 273.15;
        return (
          <div key={i}>
            <button
              title={
                (firing ? "Cut fuel to" : "Enable") + " cylinder " + (i + 1)
              }
              aria-pressed={firing}
              onClick={() => set({ ...p, cut: p.cut ^ (1 << i) })}
            >
              <i />
              {i + 1}
            </button>
            <button
              className="portReading"
              aria-pressed={port === i}
              title={"Explain exhaust port " + (i + 1)}
              onClick={() => inspect(port === i ? undefined : i)}
              style={{ color: egt > 450 ? hot : cool }}
            >
              {fmt(egt, 0)}°
            </button>
            <b>{fmt(b.temp)}°</b>
            <b style={{ color: b.clearance! <= 0 ? hot : undefined }}>
              {fmt(b.clearance!)} µm
            </b>
          </div>
        );
      })}
      {port !== undefined && port < pistons.length && (
        <PortGuide index={port} r={f.r} />
      )}
      <p>
        Select an exhaust value for its inputs. Toggle a number to cut or
        restore fuel. Exhaust gas changes immediately. The crown responds over
        time. Temperatures use °C.
      </p>
    </details>
  );
}
function Solid({ m, p, f }: Data) {
  const b = f.body,
    metal = stock(m, p),
    e = electric(m);
  const delta = b.equilibrium - b.temp;
  const range = Math.max(1, Math.abs(delta));
  const y = (s: number) =>
    delta >= 0 ? 56 - (49 * s * delta) / range : 7 - (49 * s * delta) / range;
  const points = Array.from({ length: 81 }, (_, i) =>
    [i * 3.25, y(1 - Math.exp(-i * 0.05))].join(","),
  ).join(" ");
  const inertia = materialInertia(m, p);
  const data: Fields = [
    ["Bulk temperature", b.temp, "°C"],
    ...(!e && !space(m)
      ? [["Hot face", b.temp + b.gradient, "°C"] as const]
      : []),
    [space(m) ? "Absorbed sunlight" : "Heat input", b.heatIn, "W"],
    [space(m) ? "Net radiation" : "Heat rejected", b.heatOut, "W"],
    ["Heating rate", (b.heatIn - b.heatOut) / b.capacity, "K/s", 3],
    ["Time constant", b.tau, "s"],
    ["Thermal capacity", b.capacity, "J/K", 0],
    ["Modelled mass", b.mass * 1000, "g"],
    ["Growth over " + b.length + " mm", b.growth, "µm"],
  ];
  if (b.biot !== undefined) data.push(["Biot number", b.biot, "", 3]);
  if (b.clearance !== undefined)
    data.push(["Diametral clearance", b.clearance, "µm"]);
  if (inertia)
    data.push(["Total shaft inertia", p.inertia + inertia, "kg·m²", 4]);
  return (
    <section>
      <h3>
        <Thermometer />
        {b.name}
        <span>{metal.name}</span>
      </h3>
      {space(m) ? (
        <p>
          One face of the test panel sees the Sun. At this distance, radiative
          equilibrium is {fmt(b.equilibrium)}°C. The back is insulated.
        </p>
      ) : (
        <div className="scope">
          <div>
            <strong>Thermal response</strong>
            <span>
              {fmt(b.temp)} → {fmt(b.equilibrium)}°C
            </span>
          </div>
          <svg
            viewBox="0 0 260 62"
            role="img"
            aria-label="Projected temperature at constant conditions, scaled from current to equilibrium"
          >
            <defs>
              <linearGradient id="areaHeat" x1="0" y1="0" x2="0" y2="1">
                <stop stopColor={delta > 0 ? hot : cool} stopOpacity=".34" />
                <stop
                  offset="1"
                  stopColor={delta > 0 ? hot : cool}
                  stopOpacity="0"
                />
              </linearGradient>
            </defs>
            <polygon
              fill="url(#areaHeat)"
              points={"0,62 " + points + " 260,62"}
            />
            <path
              d="M65,0v62M130,0v62M195,0v62"
              stroke="#464a54"
              strokeDasharray="3,3"
            />
            <polyline
              stroke={delta >= 0 ? hot : cool}
              strokeWidth="1.9"
              fill="none"
              points={points}
            />
            <circle cx="65" cy={y(1 - 1 / Math.E)} r="3.2" fill="#e8edf5" />
          </svg>
          <div>
            <small>Now</small>
            <small>4τ · {fmt(4 * b.tau)} s</small>
          </div>
        </div>
      )}
      <Rows data={data} />
      {b.biot !== undefined && b.biot > 0.1 && (
        <p className="limit">
          A large internal temperature gradient is possible. Treat the
          single-node projection as a rough estimate.
        </p>
      )}
      {b.clearance !== undefined && b.clearance <= 0 && (
        <p className="limit">
          Estimated interference. The ideal shaft model continues to turn.
        </p>
      )}
      <p>
        {f.pistons &&
          f.pistons.length > 1 &&
          "Values describe the average piston. "}
        {space(m)
          ? "The thermal response time varies as radiation changes with temperature."
          : "Projection holds heat input and cooling conditions fixed. The dot marks one time constant."}{" "}
        Growth is free expansion from 20°C.
        {b.clearance !== undefined &&
          " Clearance assumes an iron bore at coolant temperature."}
      </p>
    </section>
  );
}
export function Science({
  m,
  p,
  f,
  set,
  compare,
  lab,
  probe,
  flow,
}: {
  probe: () => void;
  flow: () => void;
  compare: () => void;
  lab: () => void;
  set: (v: Params) => void;
} & Data) {
  const metal = stock(m, p);
  const groups = controls(m);
  const items = (title: string) => {
    const list = groups.find((g) => g.title === title)?.items;
    return list?.length ? (
      <div className="params">
        {list.map((c) => (
          <Adjustment
            key={c.key}
            c={c}
            v={p[c.key]}
            change={(v) => set({ ...p, [c.key]: v })}
          />
        ))}
      </div>
    ) : null;
  };
  return (
    <div className="scroll science" key={m.id}>
      {f.r.steam ? (
        <SteamPanel m={m} p={p} f={f} open={flow} />
      ) : f.r.space ? (
        <section>
          <h3>
            <Atom />
            {f.r.space.type === "gas"
              ? "Reference gas"
              : f.r.space.type === "beam"
                ? "Charged particles"
                : "Photon momentum"}
          </h3>
          <button className="compareMaterials" onClick={lab}>
            {f.r.space.type === "gas" ? "Compare gases" : "Explore sunlight"}
            <ChevronRight />
          </button>
          <p>{concept(m).process}</p>
          {items(groups[0].title)}
          <Rows
            data={f.r.details.map(([l, v, u]) => [
              l,
              v,
              u,
              Math.abs(v) < 3 ? 3 : 1,
            ])}
          />
          {f.r.space.type === "gas" && (
            <p>
              One pure gas at standard pressure. Speeds describe random motion
              in the frame of the sample. The gas composition is chosen
              independently of the engine.
            </p>
          )}
        </section>
      ) : electric(m) ? (
        <Phases m={m} p={p} f={f} probe={probe} />
      ) : (
        <GasPath m={m} p={p} f={f} flow={flow} />
      )}
      {f.pistons && <PistonTemperatures f={f} p={p} set={set} />}
      <section>
        <h3>
          <Atom />
          Material properties
        </h3>
        <button className="compareMaterials" onClick={compare}>
          Compare materials
          <ChevronRight />
        </button>
        {items("Materials")}
        <Rows
          data={[
            ["Density", metal.rho, "kg/m³", 0],
            ["Specific heat", metal.cp, "J/kg·K", 0],
            ["Conductivity", metal.k, "W/m·K"],
            [
              "Thermal diffusivity",
              (metal.k * 1e6) / metal.rho / metal.cp,
              "mm²/s",
              2,
            ],
            ["Expansion coefficient", metal.alpha, "µm/m·K"],
          ]}
        />
        <p>Approximate room-temperature properties for a fixed geometry.</p>
      </section>
      <Solid m={m} p={p} f={f} />
      {groups.some((g) => g.title === "Gas exchange") && (
        <section>
          <h3>
            <Wind />
            Intake and exhaust
          </h3>
          {items("Gas exchange")}
        </section>
      )}
      {!space(m) && (
        <section>
          <h3>
            <Activity />
            Operating point
          </h3>
          {items(groups[0].title)}
        </section>
      )}
    </div>
  );
}

import { Box, ChevronRight } from "lucide-react";
import { stops, thermalRange } from "./scene/thermal";
import type { Overlay } from "./scene/paths";
export function Maps({
  m,
  p,
  f,
  mode,
  change,
  inspect,
}: Data & {
  mode: Overlay;
  change: (v: Overlay) => void;
  inspect: () => void;
}) {
  const b = f.body,
    field = f.r.field,
    gas = f.r.stream,
    jet = turbine(m);
  const orbit = f.r.space;
  const names = overlays(m);
  const range = thermalRange(m);
  const values = f.r.steam
    ? [
        ["Supply", fmt(deg(f.r.steam.inlet.T)) + "°C", hot],
        [
          f.r.steam.mine ? "Drain" : "Exhaust",
          fmt(deg(f.r.steam.outlet.T)) + "°C",
          cool,
        ],
      ]
    : orbit
      ? [
          orbit.type === "gas"
            ? ["Sample", species[orbit.gas].formula, cool]
            : ["Sunlight", fmt(orbit.flux, 0) + " W/m²", cool],
          orbit.type === "gas"
            ? ["Gas", fmt(orbit.T, 0) + " K", hot]
            : orbit.type === "beam"
              ? ["Beam", fmt(orbit.output) + " W", hot]
              : ["Force", fmt(orbit.force * 1e6, 2) + " µN", hot],
        ]
      : field
        ? [
            ["Gap flux", fmt(field.flux, 3) + " T", cool],
            ["Field speed", fmt(field.fieldRPM, 0) + " rpm", hot],
          ]
        : gas
          ? [
              [jet ? "Diffuser" : "Intake", fmt(deg(gas.intakeT)) + "°C", cool],
              [
                jet ? "Core exit" : "Exhaust",
                jet && !gas.out ? "—" : fmt(deg(gas.outletT)) + "°C",
                hot,
              ],
            ]
          : [
              ["Cold side", fmt(deg(p.cold)) + "°C", cool],
              ["Hot side", fmt(deg(p.hot)) + "°C", hot],
            ];
  // The knock indicator as a share of the autoignition threshold. Amber
  // from 70%, hot once the model's end gas would autoignite.
  const knock = f.r.knock;
  if (knock)
    values.push([
      "Knock",
      // Past the threshold the integral has no further meaning.
      knock.integral >= 1 ? "100%+" : fmt(100 * knock.integral, 0) + "%",
      knock.integral >= 1 ? hot : knock.integral >= 0.7 ? "#ffc24d" : "#9fd9b5",
    ]);
  return (
    <div className="maps">
      <div className="mapButtons">
        {names.map((map, i) => {
          const Icon =
            i === 0
              ? Box
              : i === 2
                ? Thermometer
                : orbit
                  ? Atom
                  : field
                    ? Magnet
                    : Wind;
          return (
            <button
              key={map}
              title={map}
              aria-pressed={map === mode}
              onClick={() => change(map === mode ? "Studio" : map)}
            >
              <Icon />
              {map}
            </button>
          );
        })}
      </div>
      <button
        className="liveProbe"
        onClick={inspect}
        title="Inspect physical properties"
      >
        {[...values, [b.name, fmt(b.temp) + "°C", "#c1cadd"]].map(
          ([label, value, color]) => (
            <span
              key={label}
              title={
                label === "Knock"
                  ? "End-gas autoignition integral, uncalibrated. At 100% the model's unburned charge would ignite before the flame reaches it. Open Physics for the model."
                  : undefined
              }
            >
              <i style={{ background: color }} />
              {label}
              <b style={{ color }}>{value}</b>
            </span>
          ),
        )}
        {mode === "Thermal" ? (
          <div className="colorScale">
            <i
              style={{
                background: "linear-gradient(to right," + stops.join(",") + ")",
              }}
            />
            <div>
              <small>{range[0]}°C</small>
              <small>{(range[0] + range[1]) / 2}°C</small>
              <small>{range[1]}°C</small>
            </div>
            <small>{orbit ? "Test panel only" : "Zone estimates"} · °C</small>
          </div>
        ) : mode === "Particles" && orbit ? (
          <div className="particleKey">
            {orbit.type === "gas" ? (
              <small>Magnified gas sample</small>
            ) : (
              <>
                <small style={{ color: hot }}>
                  {orbit.type === "beam" ? "Electrons" : "Incident"}
                </small>
                <small style={{ color: cool }}>
                  {orbit.type === "beam" ? "Xe⁺ ions" : "Reflected"}
                </small>
              </>
            )}
          </div>
        ) : mode === "Field" ? (
          <div className="poleKey">
            <small style={{ color: hot }}>N&nbsp; North</small>
            <small style={{ color: cool }}>S&nbsp; South</small>
          </div>
        ) : null}
        <em>
          {stock(m, p).name}
          <ChevronRight />
        </em>
      </button>
    </div>
  );
}

import { offset } from "./sim/catalog";
export function Probe({
  m,
  p,
  f,
  part,
  unit,
}: Data & { part: string; unit?: number }) {
  const b = (unit === undefined ? undefined : f.pistons?.[unit]) ?? f.body;
  const { r } = f,
    { stream: s, field } = r;
  const tag = (key: string, value: string) => (
    <span className="partProbe">
      <span>{key}</span>
      <b>{value}</b>
    </span>
  );
  if (r.steam) {
    const water = r.steam;
    if (water.mine) {
      const a = water.mine,
        stroke = pumpMotion(a, f.angle);
      if (part === "Boiler" || part === "Steam supply")
        return tag("Steam", fmt(deg(water.inlet.T)) + "°C");
      if (part === "Warm drain")
        return tag("Drain", fmt(deg(water.outlet.T)) + "°C");
      if (part === "Cold spray" || part === "Injection tank")
        return tag("Spray", fmt(a.injection, 2) + " kg/cycle");
      if (part === "Open cylinder")
        return (
          <>
            {tag(stroke.phase, fmt(stroke.pressure / 1000) + " kPa")}
            {tag("Saturation", fmt(deg(boiling(stroke.pressure))) + "°C")}
          </>
        );
      if (part === "Atmospheric piston")
        return tag(stroke.phase, fmt(stroke.force / 1000) + " kN");
      if (
        ["Delivery spout", "Water trough", "Lift pump", "Pump rod"].includes(
          part,
        )
      )
        return tag("Delivery", fmt(stroke.flow * 1000) + " L/s");
      return tag(stroke.phase, fmt(a.rate, 0) + " cycles/min");
    }
    const stage = stageForPart(part);
    if (stage !== undefined && water.stages[stage]) {
      if (marineDials.includes(part))
        return tag(
          "Inlet",
          fmt(water.stages[stage].inlet.P / 1e5, 3) + " bar abs",
        );
      const phase = steamPhase(m, p, water, f.angle, stage);
      return (
        <>
          {tag(
            phase.phase,
            fmt(phase.head.pressure / 1e5, 2) +
              " / " +
              fmt(phase.rear.pressure / 1e5, 2) +
              " bar",
          )}
          {tag(
            "Head / rod",
            fmt(deg(phase.head.temp)) +
              " / " +
              fmt(deg(phase.rear.temp)) +
              "°C",
          )}
        </>
      );
    }
    if (part === "Boiler")
      return tag("Boiling point", fmt(deg(water.boiling)) + "°C");
    if (part === "Pressure gauge")
      return tag("Boiler", fmt(water.inlet.P / 1e5, 2) + " bar abs");
    if (part === "Casing") return tag("Metal", fmt(b.temp) + "°C");
    const state =
      part === "Steam supply"
        ? water.inlet
        : part === "Steam exhaust"
          ? water.outlet
          : part === "Condenser"
            ? water.feed
            : part === "Feedwater"
              ? water.pump
              : part === "HP receiver"
                ? water.stages[0]?.outlet
                : part === "IP receiver"
                  ? water.stages[1]?.outlet
                  : undefined;
    if (state)
      return tag(
        "Steam path",
        fmt(deg(state.T)) + "°C · " + fmt(state.P / 1000) + " kPa",
      );
    return tag("Shaft", fmt(r.rpm, 0) + " rpm");
  }
  if (r.space) {
    const a = r.space;
    if (part === "Sun panel") return tag("Panel", fmt(b.temp) + "°C");
    if (part === "Solar array" || part === "Spacecraft bus")
      return tag("Irradiance", fmt(a.flux) + " W/m²");
    if (a.type === "gas") return tag("Air intake", "0 kg/s");
    if (a.type === "sail")
      return tag("Photon force", fmt(a.force * 1e6, 2) + " µN");
    return tag("Beam current", fmt(a.beamCurrent, 3) + " A");
  }
  const gas = (t: number, P: number) =>
    fmt(t - 273.15) + "°C · " + fmt(P / 1000) + " kPa";
  if (s && /^Intake/.test(part)) return tag("Inlet", gas(s.intakeT, s.intakeP));
  if (s && /^Exhaust/.test(part))
    return unit === undefined
      ? tag("Outlet", gas(s.outletT, s.outletP))
      : tag("Port " + (unit + 1), gas(portTemperature(r, unit), s.outletP));
  if (
    m.kind === "rotary" &&
    unit !== undefined &&
    part.startsWith("Working gas ")
  ) {
    const phase = mod(
      f.angle + 180 * unit + 360 * "ABC".indexOf(part.slice(-1)),
      1080,
    );
    const sample = r.cycle[Math.floor(phase)];
    return tag(Math.floor(phase) + "°", gas(sample.temp, sample.pressure));
  }
  if (
    m.kind === "stirling" &&
    unit !== undefined &&
    (part.startsWith("Piston") || /^Cylinder \d+$/.test(part))
  ) {
    return tag(
      "Helium",
      gas(unit ? p.cold : p.hot, helium(m, p, r, f.angle).pressure),
    );
  }
  if (field) {
    if (part === "Windings")
      return tag(
        stock(m, p).name,
        fmt(b.temp) + "°C · " + fmt(field.resistance, 4) + " Ω",
      );
    if (
      ["Permanent magnets", "Stator", "Squirrel cage", "Laminations"].includes(
        part,
      )
    )
      return tag("Gap flux", fmt(field.flux, 3) + " T");
  }
  if (
    ["Cylinder liner", "Water jacket", "Rotor housing"].includes(part) &&
    p.coolant !== undefined
  )
    return tag("Cooling fluid", fmt(p.coolant) + "°C");
  if (
    [
      "Piston",
      "Piston skirt",
      "Triangular rotor",
      "Turbine vane",
      "Hot cylinder",
    ].includes(part) ||
    (part === "Burner liner" && m.kind === "ramjet")
  )
    return tag(stock(m, p).name, fmt(b.temp) + "°C · " + fmt(b.growth) + " µm");
  if (m.kind === "stirling" && part === "Regenerator") {
    const gas = helium(m, p, r, f.angle);
    return tag(
      "Helium",
      fmt(gas.regen * 1000, 3) + " g · " + fmt(gas.transfer * 1000, 2) + " g/s",
    );
  }
  if (m.kind === "stirling" && part === "Cold cylinder")
    return tag("Cold gas", fmt(deg(p.cold)) + "°C");
  if (r.stations) {
    const labels: Record<string, string> = {
      Inlet: "Diffuser",
      Fan: "Fan",
      Nacelle: "Diffuser",
      Diffuser: "Diffuser",
      Compressor: "Compressor",
      Combustor: "Burner",
      "Burner liner": "Burner",
      Turbine: "Core turbine",
      Nozzle: "Core exit",
      "Tail cone": "Core exit",
    };
    const point = r.stations.find((s) => s.label === labels[part]);
    if (point)
      return tag(r.fuel ? "Gas" : "Trial gas", gas(point.temp, point.pressure));
  }
  const index = Number(part.match(/^Cylinder (\d+)$/)?.[1]) - 1;
  if (index >= 0 && r.cycle.length) {
    const angle = mod(f.angle - offset(m, index), r.cycle.length - 1);
    const sample = (r.cylinders?.[index] ?? r.cycle)[Math.floor(angle)];
    return tag(Math.floor(angle) + "°", gas(sample.temp, sample.pressure));
  }
  if (
    [
      "Rotor",
      "Flywheel",
      "Crankshaft",
      "Output shaft",
      "Eccentric shaft",
      "Camshaft",
      "Core shaft",
    ].includes(part)
  )
    return tag(
      "Speed",
      fmt(r.rpm * (part === "Camshaft" ? 0.5 : 1), 0) + " rpm",
    );
  return null;
}
