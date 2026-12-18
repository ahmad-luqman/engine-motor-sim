import { useState } from "react";
import { Download, Grid3x3, Link2, X, Zap } from "lucide-react";
import { controls, type Machine, type Params } from "./sim/catalog";
import type { Frame } from "./sim/bench";
import type { driveSweep } from "./sim/driveSweep";
import type { PMDrive } from "./sim/pmDrive";
import { solverRevision, type Experiment } from "./sim/experiment";
import { TracePlot } from "./tracePlot";
import { Predict } from "./predict";
import { driveChoices, driveLesson } from "./sim/lessons";
import { Adjustment, csv, fmt } from "./widgets";

type Curves = ReturnType<typeof driveSweep>;
type GraphProps = { rows: Curves; e: Experiment; hold: (rpm: number) => void };
const tabs = ["Torque", "Current", "Voltage", "Heat"];
export function DrivePlot({ rows, e, hold }: GraphProps) {
  const [tab, set] = useState(0);
  const enabled = !!e.a.p.weakening;
  const index = rows.findIndex((r) => r.rpm === e.rpm);
  const row = rows[index];
  const fw = row.controlled ? "FW" : "FW open";
  const q = row.qOnly_controlled ? "q only" : "q open";
  const regulated = enabled ? row.controlled : row.qOnly_controlled;
  const fields = (
    [
      [
        [fw, "torque_Nm"],
        [q, "qOnly_torque_Nm"],
      ],
      [
        ["d", enabled ? "id_A" : null],
        ["q", enabled ? "iq_A" : "qOnly_A"],
      ],
      [
        [regulated ? "Phase" : "EMF", enabled ? "phase_V" : "qOnly_phase_V"],
        ["Limit", "limit_V"],
      ],
      [
        [fw, "winding_W"],
        [q, "qOnly_winding_W"],
      ],
    ] as const
  )[tab];
  return (
    <TracePlot
      lines={fields.map(([label, key]) => ({
        label,
        points: rows.map((row) => ({ x: row.rpm, y: key ? row[key] : 0 })),
      }))}
      title={
        [
          "Shaft torque",
          "Drive currents",
          "Phase voltage and limit",
          "Winding loss",
        ][tab]
      }
      unit={["N·m", "A", "V", "W"][tab]}
      axis="rpm"
      marker={{ x: rows[0].base_rpm, label: "Base" }}
      slider="Drive speed"
      index={index}
      file={"drive-" + tabs[tab].toLowerCase()}
      metadata={{
        solver: solverRevision,
        experiment: e,
        winding_C: rows[0].winding_C,
      }}
      select={(i) => hold(rows[i].rpm)}
      controls={
        <div className="pills driveTabs">
          {tabs.map((label, i) => (
            <button
              key={label}
              className={tab === i ? "selected" : ""}
              aria-pressed={tab === i}
              onClick={() => set(i)}
            >
              {label}
            </button>
          ))}
        </div>
      }
    />
  );
}

// Show the motoring half-plane. Use the same scale on both axes so the
// voltage and peak-current boundaries remain circles as speed changes.
function CurrentDiagram({ d }: { d: PMDrive }) {
  const x0 = 150,
    y0 = 143,
    r = 117,
    k = r / d.limit_A;
  const x = x0 + k * d.id_A,
    y = y0 - k * d.iq_A;
  const title =
    "d-axis " + fmt(d.id_A, 1) + " A, q-axis " + fmt(d.iq_A, 1) + " A";
  const voltage = {
    cx: x0 + k * d.centerD_A,
    cy: y0 - k * d.centerQ_A,
    r: k * d.radius_A,
  };
  return (
    <div className="currentDiagram">
      <svg viewBox="0 0 300 170" role="img" aria-label={title}>
        <title>{title}</title>
        <defs>
          <clipPath id="motoringRegion">
            <rect x="7" y="8" width="286" height={y0 - 8} />
          </clipPath>
          <clipPath id="currentDisk">
            <circle cx={x0} cy={y0} r={r} />
          </clipPath>
        </defs>
        <g clipPath="url(#motoringRegion)">
          <circle
            {...voltage}
            clipPath="url(#currentDisk)"
            fill="#46dbaa"
            fillOpacity=".15"
          />
          {[0.25, 0.5, 0.75].map((v) => (
            <circle
              key={v}
              cx={x0}
              cy={y0}
              r={r * v}
              stroke="#343d48"
              fill="none"
            />
          ))}
          <circle
            cx={x0}
            cy={y0}
            r={r}
            stroke="#62c7ff"
            strokeWidth="1.8"
            fill="none"
          />
          <circle
            {...voltage}
            stroke="#46dbaa"
            strokeWidth="1.8"
            strokeDasharray="5 3"
            fill="none"
          />
          <path d={`M${x0} 20V${y0}`} stroke="#7b8696" />
        </g>
        <path d={`M14 ${y0}H286`} stroke="#7b8696" />
        <text x="150" y="14" textAnchor="middle">
          q (A)
        </text>
        <text x="14" y="160">
          −{d.limit_A}
        </text>
        <text x="150" y="160" textAnchor="middle">
          0
        </text>
        <text x="286" y="160" textAnchor="end">
          +{d.limit_A} d (A)
        </text>
        <path
          d={`M${x} ${y0}V${y}H${x0}`}
          stroke="#ffae80"
          strokeDasharray="3 3"
          fill="none"
        />
        <line
          x1={x0}
          y1={y0}
          x2={x}
          y2={y}
          stroke="#ff713e"
          strokeWidth="2.8"
        />
        <circle
          cx={x}
          cy={y}
          r={4}
          fill="#ff713e"
          stroke="#fff"
          strokeWidth="1.5"
        />
      </svg>
      <div>
        <span>Current limit</span>
        <span>Voltage limit</span>
      </div>
    </div>
  );
}

function Explanation({ d, enabled }: { d: PMDrive; enabled: boolean }) {
  if (d.off)
    return (
      <p>
        Zero command opens the drive. Back EMF can exceed the voltage limit with
        the phases disconnected.
      </p>
    );
  if (d.unavailable)
    return (
      <p className="notice">
        Outside the voltage limit. The drive opens and only shaft drag remains.{" "}
        {enabled
          ? "Reduce speed or raise the bus voltage."
          : "Try field weakening to use negative d-axis current."}
      </p>
    );
  if (!enabled)
    return (
      <p>
        With d current fixed at zero, the voltage limit reduces q current above
        base speed.
      </p>
    );
  return (
    <p>
      {d.weakening
        ? "Negative d current opposes magnet flux. The remaining q current produces torque."
        : "The requested q current fits without weakening. Raise speed or lower the bus voltage to reach the boundary."}
      {d.limited && " The drive cannot deliver the full q command."}
    </p>
  );
}

export function DrivePanel({
  m,
  p,
  f,
  rows,
  e,
  hold,
  set,
  winding,
  share,
  map,
  exit,
}: GraphProps & {
  m: Machine;
  p: Params;
  f: Frame;
  set: (p: Params) => void;
  winding: (temp: number) => void;
  share: () => void;
  map: () => void;
  exit: () => void;
}) {
  const [tune, edit] = useState(false);
  const [tried, setTried] = useState(false);
  const d = f.r.field!.drive!;
  const row = rows.find((r) => r.rpm === e.rpm)!;
  const lesson = driveLesson(rows, e.rpm!);
  // The q-only reading is the answer, so it waits for a prediction.
  const asking = !!lesson?.ready && !!p.weakening && !tried;
  const reference = p.weakening
    ? {
        label: "q only",
        torque: row.qOnly_torque_Nm,
        controlled: row.qOnly_controlled,
      }
    : { label: "FW", torque: row.torque_Nm, controlled: row.controlled };
  const config = controls(m).flatMap((g) => g.items);
  function control(key: string) {
    return (
      <Adjustment
        key={key}
        c={config.find((c) => c.key === key)!}
        v={p[key]}
        change={(v) => set({ ...p, [key]: v })}
      />
    );
  }
  return (
    <aside className="labSide driveSide">
      <div className="panelTitle">
        <h2>
          <Zap />
          Field weakening
        </h2>
        <button className="text" title="Leave drive" onClick={exit}>
          <X />
        </button>
      </div>
      <div className="scroll">
        <section>
          <Adjustment
            c={{
              key: "rpm",
              label: "Imposed speed",
              value: 8000,
              min: 0,
              max: m.limit,
              unit: "rpm",
              step: 1,
            }}
            v={f.r.rpm}
            change={hold}
          />
          {control("throttle")}
          {control("weakening")}
        </section>
        <div className="switchPanel labTabs">
          <button aria-pressed={!tune} onClick={() => edit(false)}>
            Current limits
          </button>
          <button aria-pressed={tune} onClick={() => edit(true)}>
            Tune motor
          </button>
        </div>
        {tune ? (
          <section>
            <Adjustment
              c={{
                key: "winding",
                label: "Initial winding",
                value: 25,
                min: -30,
                max: 220,
                step: 1,
                unit: "°C",
              }}
              v={e.winding ?? p.ambient}
              change={winding}
            />
            <p>
              Setting a new initial temperature pauses and restarts the trial at
              the same shaft angle.
            </p>
            {config
              .filter(
                (c) =>
                  !["throttle", "load", "weakening", "inertia"].includes(c.key),
              )
              .map((c) => control(c.key))}
          </section>
        ) : (
          <>
            {lesson && !lesson.ready && !tried && (
              <section className="predict">
                <h3>What does field weakening buy?</h3>
                <p>
                  {lesson.reason === "off"
                    ? "Nothing is commanded, so there is no torque to compare. Raise the drive command to try a prediction."
                    : lesson.reason === "beyond"
                      ? "Even field weakening cannot hold the voltage limit here. Lower the speed to try a prediction."
                      : `Below base speed (${fmt(lesson.base, 0)} rpm) both controllers agree. Raise the imposed speed above it to try a prediction.`}
                </p>
              </section>
            )}
            {lesson?.ready && (!!p.weakening || tried) && (
              <Predict
                key={e.rpm}
                question={`At ${fmt(e.rpm!, 0)} rpm, what happens if you switch field weakening off?`}
                hint={`That is ${fmt(e.rpm! / lesson.base, 2)}× base speed. Predict before you look at the q-only curve.`}
                choices={driveChoices}
                answer={lesson.outcome!}
                test={{
                  label: "Switch field weakening off",
                  run: () => {
                    setTried(true);
                    set({ ...p, weakening: 0 });
                  },
                }}
                explain={
                  <>
                    Above base speed the magnet&apos;s back EMF meets the{" "}
                    {fmt(d.limit_V, 1)} V limit. With field weakening, negative
                    d-axis current opposes the magnet flux and the motor makes{" "}
                    {fmt(lesson.withField!, 2)} N·m here.{" "}
                    {lesson.outcome === "opens"
                      ? `Without it the drive cannot regulate current from ${fmt(lesson.dropout!, 0)} rpm, so it opens and only shaft drag remains (${fmt(lesson.without!, 2)} N·m).`
                      : lesson.outcome === "drops"
                        ? `Without it the voltage limit squeezes the q current and torque falls to ${fmt(lesson.without!, 2)} N·m.`
                        : `Without it torque stays at ${fmt(lesson.without!, 2)} N·m, because the voltage limit is not yet binding.`}{" "}
                    Switch it back on in Current control.
                  </>
                }
              />
            )}
            <section className="limitCard">
              <div className="row">
                Base speed<b>{fmt(d.base_rpm, 0)} rpm</b>
              </div>
              <CurrentDiagram d={d} />
              <div className="dqValues">
                <span>
                  d <b>{fmt(d.id_A, 1)} A</b>
                </span>
                <span>
                  q <b>{fmt(d.iq_A, 1)} A</b>
                </span>
              </div>
              <div className="row">
                Shaft torque<b>{fmt(f.r.torque, 2)} N·m</b>
              </div>
              {!asking && (
                <div className="row">
                  {reference.label} ·{" "}
                  {reference.controlled ? "steady torque" : "shaft drag"}
                  <b>{fmt(reference.torque, 2)} N·m</b>
                </div>
              )}
              <div className="row">
                Phase current
                <b>
                  {fmt(f.r.current, 1)} / {fmt(d.limit_A, 0)} A
                </b>
              </div>
              <div className="row">
                {d.off || d.unavailable ? "Open EMF" : "Phase voltage"}
                <b>
                  {fmt(d.phase_V, 1)} / {fmt(d.limit_V, 1)} V
                </b>
              </div>
              <div className="row">
                Winding loss<b>{fmt(f.r.heat, 0)} W</b>
              </div>
              <div className="row">
                Winding temperature<b>{fmt(f.temp, 1)} °C</b>
              </div>
              <Explanation d={d} enabled={!!p.weakening} />
            </section>
            <section>
              <h3>Reading the curves</h3>
              <p>
                FW uses field weakening. Torque and heat compare both
                controllers at the same winding temperature. Current and voltage
                follow the selected controller. All phase values are peaks. An
                open drive carries no current. Only shaft drag remains, so the
                torque is negative at nonzero speed.
              </p>
              <p>
                The white cursor sets speed. A green line marks base speed when
                it falls within the plot. The shaded overlap shows feasible
                currents. Play advances winding heat. The cutaway shows the
                magnet field and winding phase colors.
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
        <button onClick={() => csv(rows, "pmsm-drive")}>
          <Download />
          CSV
        </button>
        <button onClick={map}>
          <Grid3x3 />
          Map
        </button>
      </div>
    </aside>
  );
}
