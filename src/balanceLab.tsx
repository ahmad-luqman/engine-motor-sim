import { useMemo, useState } from "react";
import { Axis3d, Download, Link2, X } from "lucide-react";
import {
  bank,
  controls,
  customMachine,
  getMachine,
  type Machine,
  type Params,
} from "./sim/catalog";
import { balance, type Balance } from "./sim/balance";
import { Predict } from "./predict";
import { balanceChoices, balanceLesson, throws } from "./sim/lessons";
import { weightControls, noWeights, type Weights } from "./sim/counterweight";
import { solverRevision, type Experiment } from "./sim/experiment";
import { TracePlot } from "./tracePlot";
import { Adjustment, colors, csv, fmt } from "./widgets";

const clean = (v: number) => (Math.abs(v) < 1e-8 ? 0 : v);
const charts = ["Force", "Moment", "Torque", "Ripple"];
export function BalancePlot({
  data,
  e,
  select,
}: {
  data: Balance;
  e: Experiment;
  select: (angle: number) => void;
}) {
  const [tab, change] = useState(1);
  const fields = (
    [
      [
        ["Fy", "Fy_N"],
        ["Fz", "Fz_N"],
      ],
      [
        ["My", "My_Nm"],
        ["Mz", "Mz_Nm"],
      ],
      [["Shaft", "torque_Nm"]],
      [["Speed", "rpm"]],
    ] as const
  )[tab];
  return (
    <TracePlot
      lines={fields.map(([label, key]) => ({
        label,
        points: data.rows.map((row) => ({
          x: row.angle_deg,
          y: clean(row[key]),
        })),
      }))}
      title={
        [
          "Resultant inertia force",
          "Rocking moment",
          "Shaft torque",
          "Instantaneous shaft speed",
        ][tab]
      }
      axis="°"
      unit={["N", "N·m", "N·m", "rpm"][tab]}
      index={e.angle}
      period={720}
      zeroBaseline={tab !== 3}
      select={select}
      slider="Balance angle"
      file={"balance-" + charts[tab].toLowerCase()}
      metadata={{ solver: solverRevision, experiment: e }}
      controls={
        <div className="pills">
          {charts.map((name, i) => (
            <button
              key={name}
              className={tab === i ? "selected" : ""}
              aria-pressed={tab === i}
              onClick={() => change(i)}
            >
              {name}
            </button>
          ))}
        </div>
      }
    />
  );
}

function VectorPlot({
  data,
  index,
  moment,
}: {
  data: Balance;
  index: number;
  moment: boolean;
}) {
  const row = data.rows[index],
    { peak } = data;
  const radius = Math.max(
    1,
    moment
      ? peak.primaryMoment + peak.secondaryMoment
      : peak.primaryForce + peak.secondaryForce,
  );
  const point = (z: number, y: number) =>
    [65 + (z / radius) * 49, 65 - (y / radius) * 49] as const;
  const vectors = moment
    ? [
        point(row.primary_Mz_Nm, row.primary_My_Nm),
        point(row.secondary_Mz_Nm, row.secondary_My_Nm),
        point(row.Mz_Nm, row.My_Nm),
      ]
    : [
        point(row.primary_Fz_N, row.primary_Fy_N),
        point(row.secondary_Fz_N, row.secondary_Fy_N),
        point(row.Fz_N, row.Fy_N),
      ];
  const unit = moment ? "N·m" : "N";
  const label = moment ? "Rocking" : "Force";
  const value = moment
    ? Math.hypot(row.My_Nm, row.Mz_Nm)
    : Math.hypot(row.Fy_N, row.Fz_N);
  const trace = data.rows
    .slice(0, 360)
    .map((r) => (moment ? point(r.Mz_Nm, r.My_Nm) : point(r.Fz_N, r.Fy_N)));
  return (
    <div>
      <svg
        role="img"
        aria-label={label + " polar trace · " + fmt(value, 1) + " " + unit}
        viewBox="0 0 130 128"
      >
        <circle cx="65" cy="65" r="49" fill="#111419" stroke="#383e47" />
        <circle
          cx="65"
          cy="65"
          r="24.5"
          fill="none"
          stroke="#303640"
          strokeDasharray="2 4"
        />
        <path d="M65 13v104 M13 65h104" stroke="#494f59" fill="none" />
        <text x={62} y={10} fill="#8f99a8">
          Y
        </text>
        <text x={120} y={69} fill="#8f99a8">
          Z
        </text>
        <polygon
          fill="none"
          stroke="#97acbf"
          opacity=".75"
          points={trace
            .map(([x, y]) => x.toFixed(2) + "," + y.toFixed(2))
            .join(" ")}
        />
        {vectors.slice(0, 2).map(([x, y], i) => {
          const length = Math.hypot(x - 65, y - 65);
          if (length < 0.2) return null;
          return (
            <g
              key={i}
              transform={`translate(65,65) rotate(${(Math.atan2(y - 65, x - 65) * 180) / Math.PI})`}
            >
              <line x2={length} stroke={colors[i]} strokeWidth="2.4" />
              <path d={`M${length} 0l-7 -4v8z`} fill={colors[i]} />
            </g>
          );
        })}
        <circle
          cx={vectors[2][0]}
          cy={vectors[2][1]}
          r="3.2"
          fill="#fff"
          stroke="#0d1116"
        />
      </svg>
      {label}
      <strong>
        {fmt(value, 1)} {unit}
      </strong>
      <small>
        Ring {fmt(radius, 0)} {unit}
      </small>
    </div>
  );
}

function LayoutControls({
  m,
  p,
  alter,
  set,
  hold,
  rpm,
}: {
  m: Machine;
  p: Params;
  alter: (machine: Machine) => void;
  set: (p: Params) => void;
  hold: (rpm: number) => void;
  rpm: number;
}) {
  const [order, edit] = useState(m.order.join(" "));
  const kind = m.kind === "diesel" ? "diesel" : "petrol";
  const angle = Math.abs(bank(m, 0)) * 2;
  const customLimit = customMachine(m.layout, kind, m.order, angle)!.limit;
  const candidate = customMachine(
    m.layout,
    kind,
    order
      .trim()
      .split(/[\s,–-]+/)
      .map(Number),
    angle,
  );
  const rod = controls(m)
    .flatMap((s) => s.items)
    .find((c) => c.key === "rod")!;
  return (
    <section>
      <Adjustment
        c={{
          key: "balanceRpm",
          label: "Imposed speed",
          min: 0,
          max: m.limit,
          step: 1,
          value: rpm,
          unit: "rpm",
        }}
        v={rpm}
        change={hold}
      />
      <Adjustment c={rod} v={p.rod} change={(rod) => set({ ...p, rod })} />
      {rpm > customLimit && (
        <p className="notice">
          Changing the layout will lower speed to the custom crank limit of{" "}
          {fmt(customLimit, 0)} rpm.
        </p>
      )}
      {m.layout === "V" && (
        <Adjustment
          c={{
            key: "bankAngle",
            label: "Bank angle",
            min: 45,
            max: 120,
            step: 1,
            value: angle,
            unit: "°",
          }}
          v={angle}
          change={(a) => alter(customMachine("V", kind, m.order, a)!)}
        />
      )}
      <label className="editOrder">
        Firing order
        <input
          aria-label="Balance firing order"
          value={order}
          onChange={(e) => edit(e.target.value)}
        />
      </label>
      {candidate?.n === m.n ? (
        <button
          className="primary"
          disabled={candidate.order.join() === m.order.join()}
          onClick={() => alter(candidate)}
        >
          Apply order
        </button>
      ) : (
        <p role="alert">Use each number from 1 to {m.n} once.</p>
      )}
      <p>
        Independent crank throws follow the firing sequence. Changing the order
        can change the crank layout.
      </p>
      <div className="firing">
        {m.order.map((n) => {
          const on = !(p.cut & (1 << (n - 1)));
          return (
            <button
              key={n}
              aria-pressed={on}
              className={on ? "" : "off"}
              title={(on ? "Cut fuel to" : "Enable") + " cylinder " + n}
              onClick={() => set({ ...p, cut: p.cut ^ (1 << (n - 1)) })}
            >
              {n}
            </button>
          );
        })}
      </div>
      <p>
        Cut fuel and compare the torque plot. At fixed mean speed the prescribed
        inertia forces stay the same.
      </p>
    </section>
  );
}

export function BalancePanel({
  m,
  p,
  data,
  e,
  weights,
  alter,
  set,
  hold,
  share,
  exit,
}: {
  m: Machine;
  p: Params;
  data: Balance;
  e: Experiment;
  weights: (value?: Weights) => void;
  alter: (machine: Machine) => void;
  set: (p: Params) => void;
  hold: (rpm: number) => void;
  share: () => void;
  exit: () => void;
}) {
  const [tune, edit] = useState(false);
  const { peak } = data;
  const selected = e.weights ?? noWeights;
  const four = m.n === 4 && m.layout === "inline";
  const stock = getMachine(m.kind === "diesel" ? "d4" : "i4");
  const stockOrder = m.order.join() === stock.order.join();
  const sequential = customMachine(
    "inline",
    m.kind === "diesel" ? "diesel" : "petrol",
    [1, 2, 3, 4],
    0,
  )!;
  const next = stockOrder ? sequential : stock;
  // Compare the two cranks directly, whichever one is on screen.
  const [tried, setTried] = useState(false);
  const lesson = useMemo(
    () =>
      four
        ? balanceLesson(
            balance(stock, p, e.rpm!, e.weights),
            balance(sequential, p, e.rpm!, e.weights),
          )
        : undefined,
    [four, stock, sequential, p, e.rpm, e.weights],
  );
  const pairs = (m: Machine) =>
    throws(m)
      .map((g) => g.join(" and "))
      .join(", ");
  return (
    <aside className="labSide">
      <div className="panelTitle">
        <h2>
          <Axis3d />
          Engine balance
        </h2>
        <button className="text" title="Leave balance" onClick={exit}>
          <X />
        </button>
      </div>
      <div className="scroll">
        <section>
          <div className="row">
            <b>{fmt(e.rpm!, 0)} rpm</b>
            <span>{e.angle}°</span>
          </div>
          <div className="crankOrder">{m.order.join(" → ")}</div>
          {four && !(lesson && (stockOrder || tried)) && (
            <button className="primary" onClick={() => alter(next)}>
              Try {next.order.join(" → ")}
            </button>
          )}
          {/* The lesson below asks this question without the hint. */}
          {!(lesson && (stockOrder || tried)) && (
            <p>
              {four
                ? "Can an engine rock when its primary forces cancel? Compare the moment and torque plots."
                : "The white dot is the vector sum at the selected angle. Each ring has its own scale."}
            </p>
          )}
        </section>
        {lesson && (stockOrder || tried) && (
          <Predict
            question={`If the firing order becomes ${sequential.order.join(" → ")}, what changes at the mounts?`}
            hint={`The crank is rebuilt to fire in that order. Predict before you compare the force and moment plots.`}
            choices={balanceChoices}
            answer={lesson.outcome}
            test={{
              label: `Try ${sequential.order.join(" → ")}`,
              run: () => {
                setTried(true);
                alter(sequential);
              },
            }}
            explain={
              <>
                Stock pins pair cylinders {pairs(stock)}; the new crank pairs{" "}
                {pairs(sequential)}. At {fmt(e.rpm!, 0)} rpm the 1× shaking
                force goes from {fmt(lesson.now.primaryForce, 0)} to{" "}
                {fmt(lesson.next.primaryForce, 0)} N and the 1× rocking moment
                from {fmt(lesson.now.primaryMoment, 0)} to{" "}
                {fmt(lesson.next.primaryMoment, 0)} N·m.{" "}
                {lesson.outcome === "moment" &&
                  "Two pistons still rise while two fall, so the forces cancel. The stock pairs mirror each other about the middle of the crank, but the new ones do not, so their forces twist the block. "}
                The 2× force is {fmt(lesson.next.secondaryForce, 0)} N with
                either crank. The Moment plot shows the difference.
              </>
            }
          />
        )}
        {tried && !stockOrder && (
          <section>
            <button className="text" onClick={() => alter(stock)}>
              Return to {stock.order.join(" → ")}
            </button>
          </section>
        )}
        <div className="switchPanel labTabs">
          <button aria-pressed={!tune} onClick={() => edit(false)}>
            Reactions
          </button>
          <button aria-pressed={tune} onClick={() => edit(true)}>
            Tune crank
          </button>
        </div>
        {tune ? (
          <>
            <section>
              <h3>Rotating masses per throw</h3>
              {weightControls.map((c) => (
                <Adjustment
                  key={c.key}
                  c={c}
                  v={selected[c.key]}
                  change={(v) => weights({ ...selected, [c.key]: v })}
                />
              ))}
              <div className="means">
                <div>
                  <b>1× peak</b>
                  <span>{fmt(peak.primaryForce)} N</span>
                  <span>{fmt(peak.primaryMoment)} N·m</span>
                </div>
              </div>
              <p>
                The pin is at {fmt(p.stroke / 2, 1)} mm. The counterweight is
                opposite it. Their signed mass moment is{" "}
                {fmt(data.unbalance_kgm * 1000, 2)} kg·mm per throw.
              </p>
              <p>
                Equal weights can cancel across a symmetric crank.{" "}
                <a href="#single?v=1&d=1&lab=balance&rpm=3600&cwMass=173&cwRadius=40&angle=0">
                  Try one cylinder at half balance
                </a>
                .
              </p>
              <button
                className="text"
                onClick={() => weights()}
                disabled={!e.weights}
              >
                Reset rotating masses
              </button>
            </section>
            <LayoutControls
              key={m.order.join()}
              m={m}
              p={p}
              rpm={e.rpm!}
              alter={alter}
              set={set}
              hold={hold}
            />
          </>
        ) : (
          <>
            <section>
              <div className="vectorPlots">
                <VectorPlot data={data} index={e.angle} moment={false} />
                <VectorPlot data={data} index={e.angle} moment />
              </div>
              <div className="means">
                <div>
                  <b>1× peak</b>
                  <span>{fmt(peak.primaryForce)} N</span>
                  <span>{fmt(peak.primaryMoment)} N·m</span>
                </div>
                <div>
                  <b>2× peak</b>
                  <span>{fmt(peak.secondaryForce)} N</span>
                  <span>{fmt(peak.secondaryMoment)} N·m</span>
                </div>
              </div>
              <p>
                Orange is primary, blue is secondary. The dot follows the
                resultant over a turn. X runs along the crank. Moments are about
                its midpoint.
              </p>
              {!data.continuous && (
                <p role="status">
                  Too little energy for a continuous passive turn. The speed
                  trace uses imposed rpm.
                </p>
              )}
            </section>
            <section>
              <h3>Moving mass and spacing</h3>
              <p>
                {fmt(data.mass_kg, 3)} kg per piston · {fmt(data.pitch_mm, 2)}{" "}
                mm pitch · {fmt(data.stagger_mm, 2)} mm stagger
              </p>
              <p>
                First two harmonics at uniform mean speed. Set added pin and
                counterweight masses in Tune crank. Their 1× forces rotate with
                the crank. The cutaway shows illustrative webs.
              </p>
              <p>
                {selected.pinMass} g pin · {selected.cwMass} g counterweight at{" "}
                {selected.cwRadius} mm · {fmt(data.added_kgm2, 5)} kg·m² added
                inertia.
              </p>
            </section>
          </>
        )}
      </div>
      <div className="save">
        <button onClick={share}>
          <Link2 />
          Share
        </button>
        <button onClick={() => csv(data.rows, m.id + "-balance")}>
          <Download />
          CSV
        </button>
      </div>
    </aside>
  );
}
