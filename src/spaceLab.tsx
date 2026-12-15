import { analysisName } from "./sim/activities";
import { Range } from "./range";
import { useMemo, useState } from "react";
import {
  ArrowUpRight,
  ArrowRight,
  BookOpen,
  ChartSpline,
  Download,
  Atom,
  Orbit,
} from "lucide-react";
import {
  chemical,
  space,
  gasLab,
  machines,
  getMachine,
  type Params,
  type Machine,
} from "./sim/catalog";
import { sweep, type Frame, type Point } from "./sim/bench";
import { type Setup } from "./sim/setup";
import { concept, spaceChannels } from "./spaceData";
import { spaceAxis, spaceTable } from "./sim/space";
import { gasSample, distribution, species } from "./sim/molecules";
import { colors, csv, fmt } from "./widgets";
import { Plot, Readings } from "./pages";
import "./space.css";

type Props = { m: Machine; p: Params; curve: Point[]; f: Frame };
type Action = () => void;

export function SpaceIntro({
  m,
  learn,
  lab,
}: {
  m: Machine;
  learn: Action;
  lab: Action;
}) {
  const text = concept(m);
  return (
    <section className="orbitIntro">
      <h3>
        <Orbit />
        {text.tag}
      </h3>
      <p>{text.summary}</p>
      <div>
        <button className="text" onClick={learn}>
          {chemical(m) ? "Compare rockets" : "How it works"}
          <ArrowUpRight />
        </button>
        <button className="text" onClick={lab}>
          {analysisName(m)}
          <ArrowUpRight />
        </button>
      </div>
    </section>
  );
}

function Molecules({ gas }: { gas: number }) {
  const atoms =
    gas === 0
      ? [
          [-17, 14, 10, "#e5eefc"],
          [17, 14, 10, "#e5eefc"],
          [0, 0, 15, "#ec553c"],
        ]
      : gas === 1
        ? [
            [-23, 0, 13, "#ec553c"],
            [0, 0, 13, "#515769"],
            [23, 0, 13, "#ec553c"],
          ]
        : [
            [-12, 0, 15, "#428ef6"],
            [12, 0, 15, "#428ef6"],
          ];
  return (
    <svg viewBox="-43 -26 86 55" aria-hidden="true">
      {atoms.map(([x, y, r, color], i) => (
        <g key={i}>
          <circle cx={x} cy={y} r={r} fill={String(color)} />
          <circle
            cx={Number(x) - 4}
            cy={Number(y) - 5}
            r="3.6"
            fill="white"
            fillOpacity="0.36"
          />
        </g>
      ))}
    </svg>
  );
}

function GasChart({
  p,
  m,
  set,
}: {
  m: Machine;
  p: Params;
  set: (p: Params) => void;
}) {
  const [index, seek] = useState(40);
  const [cumulative, toggle] = useState(false);
  const rows = useMemo(() => distribution(p.sampleTemp), [p.sampleTemp]);
  const keys = ["H2O", "CO2", "N2"] as const;
  const series = keys.map((k) =>
    rows.map((row) => ({
      x: row.speed_m_s / 1000,
      y: cumulative ? row[`${k}_below_pct`] : 1000 * row[k],
    })),
  );
  return (
    <>
      <div className="moleculeTiles">
        {species.map((gas, i) => {
          const sample = gasSample(i, p.sampleTemp);
          return (
            <button
              key={gas.id}
              disabled={!chemical(m)}
              className={(p.gas ?? 0) === i ? "selected" : ""}
              onClick={() => set({ ...p, gas: i })}
            >
              <Molecules gas={i} />
              <span>
                <b style={{ color: colors[i] }}>{gas.formula}</b>
                {gas.name}
                <strong>{fmt(sample.rms, 0)} m/s</strong>RMS speed
              </span>
            </button>
          );
        })}
      </div>
      <div className="chartBox">
        <div className="distributionDisplay">
          <div className="legend">
            <b>≤ {fmt(rows[index].speed_m_s / 1000, 2)} km/s</b>
            {keys.map((k, i) => (
              <span key={k} style={{ color: colors[i] }}>
                {species[i].formula} · {fmt(rows[index][`${k}_below_pct`], 2)}%
              </span>
            ))}
          </div>
          <div className="pills">
            {["Density", "Cumulative"].map((label, i) => (
              <button
                key={label}
                aria-pressed={cumulative === !!i}
                className={cumulative === !!i ? "selected" : ""}
                onClick={() => toggle(!!i)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <Plot
          series={series}
          xLabel="Molecular speed (km/s)"
          yLabel={
            cumulative
              ? "Molecules at or below speed (%)"
              : "Speed density per km/s"
          }
          shade={!cumulative}
          index={index}
          select={seek}
        />
        <Range
          aria-label="Inspect molecular speed"
          min={0}
          max={rows.length - 1}
          value={index}
          onChange={(e) => seek(+e.target.value)}
        />
      </div>
      <p>
        All three samples are at {fmt(p.sampleTemp, 0)} K. Lighter molecules
        move faster on average.{" "}
        {cumulative
          ? "Each curve gives the percentage of molecules at or below the selected speed."
          : "The shaded area under each curve gives the fraction of molecules at or below the selected speed."}{" "}
        The plot ends at 4 km/s.
      </p>
      <p>
        Each sample is a single gas, observed in its own rest frame. The average
        velocity vector is zero even though individual molecules move quickly.
        These speeds describe microscopic motion.
      </p>
      <button className="text" onClick={() => csv(rows, m.id + "-molecules")}>
        <Download />
        Speed densities per m/s and cumulative fractions
      </button>
    </>
  );
}

export function SpaceLab({
  m,
  p,
  f,
  curve,
  saved,
  set,
  save,
}: Props & { saved: Setup[]; set: (p: Params) => void; save: Action }) {
  const gas = gasLab(m);
  const [tab, choose] = useState(gas ? -1 : 0),
    [index, seek] = useState(gas ? 60 : 20);
  const [ref, compare] = useState<Setup>();
  const fields = spaceChannels(m);
  const [key, label, unit, digits] = fields[Math.max(tab, 0)];
  const axis = spaceAxis(m, p);
  const options = saved.filter((it) => {
    const model = getMachine(it.id);
    return (
      space(model) &&
      gasLab(model) === gas &&
      (m.kind === "sail") === (model.kind === "sail")
    );
  });
  const selected = ref && options.includes(ref) ? ref : undefined;
  const baseline = useMemo(
    () => (selected ? sweep(getMachine(selected.id), selected.p) : null),
    [selected],
  );
  const series = (baseline ? [curve, baseline] : [curve]).map((line) =>
    line.map((row) => ({ x: row.x, y: row[key]! })),
  );
  const point = curve[index];
  const x =
    axis.unit === "K"
      ? Math.round(point.x / 5) * 5
      : Math.round(point.x * 20) / 20;
  return (
    <section className="page">
      <div className="pageTop">
        <button
          className="text"
          onClick={() => {
            if (tab < 0) csv(distribution(p.sampleTemp), m.id + "-molecules");
            else
              csv(
                (baseline ? [curve, baseline] : [curve]).flatMap((rows, i) =>
                  spaceTable(f.r.space!, rows).map((row) => ({
                    setup: i,
                    ...row,
                  })),
                ),
                m.id + "-lab",
              );
          }}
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
          {gas
            ? "Compare three pure gases in a separate observation cell. Change the sample temperature to explore how the distribution shifts."
            : "Compare illumination from 0.5 to 3.5 astronomical units. One AU is roughly the Earth’s mean distance from the Sun."}
        </p>
        <div className="chartControls">
          <div className="pills">
            {gas && (
              <button
                className={tab === -1 ? "selected" : ""}
                onClick={() => choose(-1)}
              >
                Speed distribution
              </button>
            )}
            {fields.map(([field, title], i) => (
              <button
                key={field}
                className={tab === i ? "selected" : ""}
                onClick={() => choose(i)}
              >
                {title}
              </button>
            ))}
          </div>
          {tab >= 0 &&
            (options.length ? (
              <select
                aria-label="Compare saved setup"
                value={selected ? options.indexOf(selected) : -1}
                onChange={(e) => compare(options[+e.target.value])}
              >
                <option value={-1}>Compare setup</option>
                {options.map((s, i) => (
                  <option value={i} key={i}>
                    {s.name}
                  </option>
                ))}
              </select>
            ) : (
              <button className="text" onClick={save}>
                Save baseline
              </button>
            ))}
        </div>
        {tab < 0 ? (
          <GasChart m={m} p={p} set={set} />
        ) : (
          <>
            <div className="chartBox">
              <div className="legend">
                <b>
                  {fmt(point.x, 2)} {axis.unit}
                </b>
                {series.map((s, i) => (
                  <span key={i} style={{ color: colors[i] }}>
                    {i
                      ? selected?.name
                      : gas
                        ? species[p.gas ?? 0].formula
                        : m.name}{" "}
                    · {fmt(s[index].y, digits)} {unit}
                  </span>
                ))}
              </div>
              <Plot
                series={series}
                xLabel={axis.label}
                yLabel={label + (unit ? " (" + unit + ")" : "")}
                index={index}
                select={seek}
              />
              <Range
                aria-label="Probe sweep"
                value={index}
                min={0}
                max={120}
                onChange={(e) => seek(+e.target.value)}
              />
            </div>
            <div className="peaks">
              {fields.slice(0, 4).map(([k, l, u, d]) => (
                <div key={k}>
                  {l}
                  <b>
                    {fmt(point[k]!, d)} {u}
                  </b>
                </div>
              ))}
            </div>
            <button
              className="text"
              onClick={() => set({ ...p, [axis.key]: x })}
            >
              Set {fmt(x, axis.unit === "K" ? 0 : 2)} {axis.unit} on the bench{" "}
              <ArrowRight />
            </button>
            <p>
              {gas
                ? "The sample is an ideal gas at standard pressure. Enthalpy rise is relative to 298.15 K."
                : "This sweep holds the spacecraft's other settings fixed."}{" "}
              The bench uses the nearest available control setting.
            </p>
          </>
        )}
      </div>
    </section>
  );
}

function RocketComparison({
  m,
  choose,
}: {
  m: Machine;
  choose: (item: Machine) => void;
}) {
  const [step, go] = useState(0);
  const steps = ["Storage", "Reaction", "Exhaust"];
  return (
    <div className="rockets">
      <div className="pills">
        {steps.map((name, i) => (
          <button
            key={name}
            onClick={() => go(i)}
            className={i === step ? "selected" : ""}
          >
            {i + 1} · {name}
          </button>
        ))}
      </div>
      <div className="rocketCards">
        {machines.filter(chemical).map((item) => {
          const solid = item.kind === "solid",
            hybrid = item.kind === "hybrid";
          return (
            <div key={item.id} className={m === item ? "chosen" : ""}>
              <h3>{item.name}</h3>
              <svg
                viewBox="0 0 210 100"
                role="img"
                aria-label={concept(item).source}
              >
                <rect
                  x={solid ? 54 : 24}
                  y="13"
                  width={solid ? 102 : 70}
                  height="74"
                  rx={solid || hybrid ? 8 : 33}
                  stroke="#ff8754"
                  fill="#ed714318"
                  strokeWidth="1.6"
                />
                {!solid && (
                  <rect
                    x="116"
                    y="13"
                    width="70"
                    height="74"
                    rx="33"
                    stroke="#50bfff"
                    fill="#3baeff18"
                    strokeWidth="1.6"
                  />
                )}
                {Array.from({ length: 24 }, (_, i) => {
                  const fuel = i % 2 === 0;
                  const j = Math.floor(i / 2);
                  const x = solid
                    ? 68 + (i % 6) * 15
                    : (fuel ? 42 : 134) + (j % 3) * 15;
                  const y = solid
                    ? 26 + Math.floor(i / 6) * 16
                    : 25 + Math.floor(j / 3) * 16;
                  const dx =
                    solid || (hybrid && fuel) ? 0 : Math.sin(i * 21) * 4;
                  const dy =
                    solid || (hybrid && fuel) ? 0 : Math.cos(i * 11) * 4;
                  return (
                    <circle
                      key={i}
                      style={{
                        cx:
                          (step === 0
                            ? x + dx
                            : step === 1
                              ? 84 + (j % 3) * 15 + (fuel ? 0 : 9)
                              : 17 + (j % 4) * 52 + (fuel ? 0 : 9)) + "px",
                        cy:
                          (step === 0
                            ? y + dy
                            : step === 1
                              ? 27 + Math.floor(j / 3) * 16
                              : 19 +
                                Math.floor(j / 4) * 31 +
                                Math.sin(j * 1.9) * 12) + "px",
                      }}
                      r="4.7"
                      fill={fuel ? "#ff8849" : "#59bfff"}
                    />
                  );
                })}
              </svg>
              <p>
                {
                  [
                    concept(item).summary,
                    concept(item).process,
                    "Products carry energy and momentum away. The spacecraft gains equal and opposite momentum.",
                  ][step]
                }
              </p>
              <button className="text" onClick={() => choose(item)}>
                View in 3D <ArrowUpRight />
              </button>
            </div>
          );
        })}
      </div>
      <p>
        Orange represents the fuel role and blue the oxidizer role. Paired dots
        illustrate atoms rearranging. This symbolic view leaves out actual
        compositions and proportions.
      </p>
    </div>
  );
}

export function SpaceLearn(
  props: Props & { choose: (item: Machine) => void; lab: Action },
) {
  const { m, f, choose, lab } = props;
  const a = f.r.space!;
  const text = concept(m);
  const link = chemical(m)
    ? "https://www.nasa.gov/aeronautics/aeronautics-stem/bga/rocket-propulsion/"
    : "https://www.nasa.gov/smallsat-institute/sst-soa/in-space_propulsion/";
  return (
    <section className="page">
      <div className="pageTop">
        <a href={link} target="_blank" rel="noreferrer">
          NASA <ArrowUpRight />
        </a>
      </div>
      <div className="pageBody">
        <h1>
          <BookOpen />
          {chemical(m) ? "Solid, liquid and hybrid rockets" : m.name}
        </h1>
        <p>
          {chemical(m)
            ? "A spacecraft has no air intake. A chemical rocket brings its oxidizer along. The expanding products carry momentum into the vacuum, so the spacecraft can move without pushing on surrounding air."
            : text.summary + " " + text.process}
        </p>
        {chemical(m) && <RocketComparison m={m} choose={choose} />}
        {a.type === "gas" ? (
          <>
            {chemical(m) && (
              <article>
                <h3>Where does the heat come from?</h3>
                <code>
                  Energy released = energy of reactants − energy of products
                </code>
                <p>
                  Breaking old chemical bonds takes energy. Forming new ones
                  releases energy. In an exothermic reaction, the second amount
                  is larger. Some of the difference becomes random molecular
                  motion. Expansion turns part of that motion into a directed
                  stream. An oxidizer accepts electrons in a redox reaction. It
                  need not be oxygen from the air.
                </p>
              </article>
            )}
            <article>
              <h3>Temperature and random motion</h3>
              <code>vᵣₘₛ = √(3RT / M) = {fmt(a.rms)} m/s</code>
              <p>
                The separate observation cell holds{" "}
                {species[a.gas].name.toLowerCase()} at {a.T} K. M is its molar
                mass in kg/mol. All ideal gases have the same average
                translational energy at this temperature,{" "}
                {fmt(a.translation, 2)} kJ/mol. Compare lighter and heavier
                molecules in the lab.
              </p>
              <button className="text" onClick={lab}>
                <Atom />
                Compare gases
              </button>
            </article>
            <article>
              <h3>Heat stored by the sample</h3>
              <code>Cₚ = dH/dT = {fmt(a.cp, 2)} J/(mol·K)</code>
              <p>
                At constant pressure this is the energy per mole for a small
                temperature rise of one kelvin. Rotation and vibration
                contribute alongside translation. The lab uses
                temperature-dependent heat capacities. The sample cannot predict
                the composition or performance of a complete engine.
              </p>
              <a
                className="text"
                href={
                  "https://webbook.nist.gov/cgi/cbook.cgi?ID=" +
                  species[a.gas].id +
                  "&Mask=1#Thermo-Gas"
                }
                target="_blank"
                rel="noreferrer"
              >
                NIST gas data <ArrowUpRight />
              </a>
            </article>
          </>
        ) : a.type === "beam" ? (
          <>
            <article>
              <h3>Accelerating an ion</h3>
              <code>½ m v² = e V · v = {fmt(a.ionSpeed / 1000, 2)} km/s</code>
              <p>
                Here each xenon atom loses one electron. Its charge is e. The
                ideal beam uses a fixed energy of {a.voltage} eV per ion. The
                grid and annular examples use different assumed energies and
                conversion losses.
              </p>
            </article>
            <article>
              <h3>Momentum per second</h3>
              <code>F = ṁ v = {fmt(a.force * 1000, 3)} mN</code>
              <p>
                At the chosen power, the beam carries {fmt(a.flow * 1e6, 3)}{" "}
                milligrams of xenon away each second. Ion speed is the nominal
                speed per ion when energized. Beam current and force fall to
                zero with electrical input. The display ignores plume spread,
                multiply charged ions and start-up limits.
              </p>
            </article>
          </>
        ) : (
          <article>
            <h3>Reflection and absorption</h3>
            <code>Fₙ = (1 + ρ) P cos θ / c</code>
            <p>
              ρ is the reflected fraction and c is the speed of light. The
              intercepted power P already includes the reduction in projected
              area with tilt θ. Absorbed light contributes an additional
              tangential force of {fmt(a.tangential * 1e6, 2)} µN. Try a face-on
              sail, then compare full absorption with perfect reflection.
            </p>
          </article>
        )}
        <article>
          <h3>Sunlight and heat loss</h3>
          <code>S = 1361 / d² = {fmt(a.flux)} W/m²</code>
          <p>
            Distance d is measured in AU. A test panel receives sunlight on one
            face and radiates to a cold sky. The panel operates separately from
            the engine or sail. With no air, it loses heat through radiation.
            Doubling absolute temperature increases emitted power sixteenfold
            for a fixed area and emissivity.
          </p>
          <button className="text" onClick={lab}>
            Open lab <ArrowRight />
          </button>
        </article>
        <h3>Observations</h3>
        <Readings {...props} />
      </div>
    </section>
  );
}
