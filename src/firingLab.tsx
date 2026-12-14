import { useState } from "react";
import { PortGuide, type ShaftReading } from "./readingGuide";
import type { Result } from "./sim/common";
import { Download, Link2, Thermometer, Volume2, Waves, X } from "lucide-react";
import { getMachine, type Params } from "./sim/catalog";
import { enabled } from "./sim/thermal";
import { solverRevision, type Experiment } from "./sim/experiment";
import {
  firingReport,
  firingTable,
  type Comparison,
  type FiringRun,
} from "./sim/firing";
import { Adjustment, csv, fmt } from "./widgets";
import { download, TracePlot } from "./tracePlot";

const labels = ["A", "B"];

export function FiringPlot({
  data,
  e,
  select,
  switchRun,
  toggleDual,
}: {
  data: Comparison;
  e: Experiment;
  select: (angle: number) => void;
  switchRun: (second: boolean) => void;
  toggleDual: () => void;
}) {
  const side = Number(e.active === "b");
  const [sweep, showSweep] = useState(false);
  const [index, probe] = useState(60);
  const common = data.curves[0].at(-1)!.x === data.curves[1].at(-1)!.x;
  const dyno = sweep && common;
  return (
    <TracePlot
      file={dyno ? "dyno-comparison" : "firing-patterns"}
      metadata={{ solver: solverRevision, experiment: e }}
      title={dyno ? "Mean shaft torque" : "Instantaneous shaft torque"}
      period={dyno ? undefined : 720}
      axis={dyno ? "rpm" : "°"}
      unit="N·m"
      slider={dyno ? "Compare sweep speeds" : "Comparison angle"}
      index={dyno ? index : e.angle}
      select={dyno ? probe : select}
      lines={data.runs.map((run, i) => ({
        label: labels[i],
        points: (dyno ? data.curves[i] : run.rows).map(({ x, torque }) => ({
          x,
          y: torque,
        })),
      }))}
      controls={
        <>
          <div className="pills">
            <div className="pills runs" role="group" aria-label="Active run">
              {labels.map((label, i) => (
                <button
                  key={label}
                  aria-pressed={side === i}
                  className={side === i ? "selected" : ""}
                  onClick={() => switchRun(!!i)}
                >
                  View {label}
                </button>
              ))}
            </div>
            <button
              title="Show both engines at one angle. View A or B selects controls and sound."
              aria-pressed={!!e.dual}
              className={e.dual ? "selected" : ""}
              onClick={toggleDual}
            >
              Dual 3D
            </button>
          </div>
          <div className="pills">
            {common && (
              <button onClick={() => showSweep(!sweep)}>
                {dyno ? "Torque pulses" : "Dyno curves"}
              </button>
            )}
            <button
              title="Download comparison CSV"
              onClick={() => {
                if (dyno)
                  csv(
                    data.curves[0].map(({ x, torque, power }, i) => ({
                      rpm: x,
                      A_torque_Nm: torque,
                      B_torque_Nm: data.curves[1][i].torque,
                      A_power_kW: power,
                      B_power_kW: data.curves[1][i].power,
                    })),
                    "dyno-comparison",
                  );
                else csv(firingTable(data), "firing-patterns");
              }}
            >
              CSV
            </button>
          </div>
        </>
      }
    />
  );
}

function Orders({ data }: { data: Comparison }) {
  const [sound, set] = useState(false);
  const key = sound ? "pulse_relative" : "torquePeak_Nm";
  const max = sound
    ? 1
    : Math.max(
        1,
        ...data.runs.flatMap((r) => r.summary.orders.map((o) => o[key])),
      );
  return (
    <section>
      <div className="pills">
        <button
          className={!sound ? "selected" : ""}
          aria-pressed={!sound}
          onClick={() => set(false)}
        >
          Shaft torque
        </button>
        <button
          className={sound ? "selected" : ""}
          aria-pressed={sound}
          onClick={() => set(true)}
        >
          Synth pulses
        </button>
      </div>
      <p>
        {sound
          ? "Relative source amplitude per cylinder, before the audio filter and gain. This scale is unitless."
          : "Peak torque in N·m from 720 one-degree samples. At 0.5×, one oscillation takes two revolutions."}
      </p>
      <div className="orderGrid">
        <div>
          <span>Order</span>
          <span>Hz</span>
          <b>A</b>
          <b>B</b>
        </div>
        {data.runs[0].summary.orders.map(({ order, frequency_Hz }, j) => (
          <div key={j}>
            <span>{order}×</span>
            <span>{fmt(frequency_Hz, 1)}</span>
            {data.runs.map((r, k) => {
              const v = r.summary.orders[j][key];
              return (
                <b key={k}>
                  {fmt(v, sound ? 3 : 2)}
                  <i style={{ width: (100 * v) / max + "%" }} />
                </b>
              );
            })}
          </div>
        ))}
      </div>
      <button
        className="text"
        onClick={() =>
          csv(
            data.runs.flatMap(({ summary: s }, i) =>
              s.orders.map((o) => ({ run: labels[i], ...o })),
            ),
            "firing-orders",
          )
        }
      >
        <Download />
        Orders CSV
      </button>
    </section>
  );
}

function Ports({
  run,
  result,
  mask,
  choose,
}: {
  run: FiringRun;
  result: Result;
  mask?: number;
  choose?: (i: number) => void;
}) {
  const [port, select] = useState<number>();
  return (
    <>
      <div className="portGrid">
        {run.summary.ports_C.map((temp, i) => {
          const reading = (
            <>
              <span>Port {i + 1}</span>
              <b style={{ color: temp < 200 ? "#69ccff" : "#ff996c" }}>
                {fmt(temp, 0)}°C
              </b>
            </>
          );
          return (
            <button
              key={i}
              aria-pressed={choose ? !!((mask ?? 0) & (1 << i)) : port === i}
              onClick={() => {
                select(i);
                choose?.(i);
              }}
            >
              {reading}
            </button>
          );
        })}
      </div>
      {port !== undefined && port < run.summary.ports_C.length && (
        <PortGuide r={result} index={port} />
      )}
    </>
  );
}

function Diagnosis({
  result,
  data,
  e,
  inspect,
}: {
  data: Comparison;
  e: Experiment;
  result: Result;
  inspect: () => void;
}) {
  const [prediction, predict] = useState<number>();
  const [seen, reveal] = useState(false);
  const [guess, setGuess] = useState(0);
  const [checked, check] = useState(false);
  const side = Number(e.active === "b");
  const target = [e.a, e.b!].findIndex((c) => c.p.cut === 3);
  const right = prediction === target;
  return (
    <>
      <section>
        <h3>Which run fires unevenly?</h3>
        <p>
          Use the gaps between torque peaks. You can listen to each run or solve
          it muted.
        </p>
        <div className="pills">
          {labels.map((label, i) => (
            <button
              key={label}
              aria-pressed={prediction === i}
              className={prediction === i ? "selected" : ""}
              onClick={() => {
                predict(i);
                check(false);
              }}
            >
              Predict {label}
            </button>
          ))}
        </div>
        {prediction !== undefined && (
          <p role="status">
            {right ? "Yes." : "Look again."} Run {labels[target]} has a 540°
            gap, then a 180° gap. The other fires every 360°. The half-order
            peak is {fmt(data.runs[target].summary.orders[0].torquePeak_Nm, 2)}{" "}
            N·m in {labels[target]}.
          </p>
        )}
      </section>
      {prediction !== undefined && (
        <section>
          <h3>Which cylinders lost fuel?</h3>
          <p>
            Several cuts can have the same order amplitudes. Inspect run{" "}
            {labels[target]} and select its two cold exhaust ports.
          </p>
          <button
            className="primary"
            onClick={() => {
              inspect();
              reveal(true);
            }}
          >
            <Thermometer />
            Inspect {labels[target]} in Thermal
          </button>
          {seen &&
            (side === target ? (
              <>
                <Ports
                  result={result}
                  run={data.runs[side]}
                  mask={guess}
                  choose={(i) => {
                    setGuess(guess ^ (1 << i));
                    check(false);
                  }}
                />
                <button
                  className="text"
                  disabled={!guess}
                  onClick={() => check(true)}
                >
                  Check evidence
                </button>
                {checked && (
                  <p role="status">
                    {guess === 3 && !right
                      ? "Those ports are cold. Revisit your first prediction using the firing gaps."
                      : guess === 3
                        ? "Ports 1 and 2 are cold. With firing order 1 → 3 → 4 → 2, cylinders 3 and 4 fire consecutively, leaving the long pause."
                        : "Look for the two temperatures near intake temperature. The disabled cylinders still pump air."}
                  </p>
                )}
              </>
            ) : (
              <p>
                Viewing {labels[side]}. Return to {labels[target]} to select its
                ports.
              </p>
            ))}
        </section>
      )}
    </>
  );
}

export function FiringPanel({
  result,
  explain,
  data,
  e,
  change,
  inspect,
  listen,
  audio,
  hold,
  share,
  exit,
}: {
  data: Comparison;
  e: Experiment;
  change: (p: Params) => void;
  result: Result;
  explain: (second: boolean, focus: ShaftReading) => void;
  inspect: (second: boolean) => void;
  audio: boolean;
  listen: () => void;
  hold: (rpm: number) => void;
  share: () => void;
  exit: () => void;
}) {
  const side = Number(e.active === "b");
  const current = side ? e.b! : e.a,
    m = getMachine(current.id),
    rpm = e.rpm!;
  const run = data.runs[side];
  const [tab, setTab] = useState(0);
  const configs = [e.a, e.b!];
  const lesson =
    configs.every((c) => c.id === "i4" && c.p.throttle > 0) &&
    configs
      .map((c) => c.p.cut)
      .sort()
      .join(",") === "3,9" &&
    rpm > 0 &&
    Object.keys(e.a.p).every((k) => k === "cut" || e.a.p[k] === e.b!.p[k]);
  return (
    <aside className="labSide">
      <div className="panelTitle">
        <h2>
          <Waves />
          Firing patterns
        </h2>
        <button className="text" title="Leave comparison" onClick={exit}>
          <X />
        </button>
      </div>
      <div className="scroll">
        <section>
          <div className="row">
            <b>Held · {fmt(rpm, 0)} rpm</b>
            <button className="text" aria-pressed={audio} onClick={listen}>
              <Volume2 />
              {audio ? "Mute" : "Listen to " + labels[side]}
            </button>
          </div>
          <div className="means">
            {data.runs.map(({ summary: s }, i) => (
              <div key={i}>
                <b>{labels[i]}</b>
                <button
                  title={"Explain torque for " + labels[i]}
                  onClick={() => explain(!!i, "Torque")}
                >
                  {fmt(s.mean_Nm, 2)} N·m
                </button>
                <button
                  title={"Explain power for " + labels[i]}
                  onClick={() => explain(!!i, "Power")}
                >
                  {fmt(s.power_kW, 2)} kW
                </button>
              </div>
            ))}
          </div>
          <p>
            {data.matches.matched === data.matches.total
              ? "Mean torque and power match at all 121 dyno speeds."
              : data.curves[0].at(-1)!.x !== data.curves[1].at(-1)!.x
                ? "These engines have different sweep limits."
                : "The dyno curves differ."}
          </p>
        </section>
        <div className="switchPanel labTabs">
          {["Diagnose", "Orders", "Tune " + labels[side]].map((name, i) => (
            <button key={i} aria-pressed={tab === i} onClick={() => setTab(i)}>
              {name}
            </button>
          ))}
        </div>
        <div hidden={tab !== 0}>
          {lesson ? (
            <Diagnosis
              result={result}
              data={data}
              e={e}
              inspect={() => inspect(e.b!.p.cut === 3)}
            />
          ) : (
            <section>
              <h3>Firing intervals</h3>
              {data.runs.map(({ summary: s }, i) => (
                <p key={i}>
                  {labels[i]} ·{" "}
                  {s.gaps_deg.length
                    ? s.gaps_deg.map((g) => fmt(g, 0) + "°").join(" · ")
                    : "No firing events"}
                </p>
              ))}
              <button className="text" onClick={() => inspect(!!side)}>
                <Thermometer />
                Inspect {labels[side]} in Thermal
              </button>
              <Ports key={side} run={run} result={result} />
            </section>
          )}
        </div>
        {tab === 1 && <Orders data={data} />}
        {tab === 2 && (
          <section>
            <Adjustment
              c={{
                key: "compareRpm",
                label: "Imposed speed",
                min: 0,
                max: Math.min(...configs.map((c) => getMachine(c.id).limit)),
                step: 1,
                value: rpm,
                unit: "rpm",
              }}
              v={rpm}
              change={hold}
            />
            <h3>
              {labels[side]} · {m.name}
            </h3>
            <div className="firing">
              {m.order.map((n) => {
                const on = enabled(current.p, n - 1);
                return (
                  <button
                    key={n}
                    aria-pressed={on}
                    className={on ? "" : "off"}
                    title={(on ? "Cut fuel to" : "Enable") + " cylinder " + n}
                    onClick={() =>
                      change({
                        ...current.p,
                        cut: current.p.cut ^ (1 << (n - 1)),
                      })
                    }
                  >
                    {n}
                  </button>
                );
              })}
            </div>
            <p>
              Switch views below the cutaway to tune either setup. Both use the
              same imposed speed and angle.
            </p>
          </section>
        )}
        <section className="explain">
          <details>
            <summary>How to read these values</summary>
            <p>
              Mean torque (N·m) comes from cylinder work minus friction. The
              curve uses pressure times volume change at each crank degree,
              shifted to that mean. Mean power (kW) equals torque × rpm × π /
              30,000.
            </p>
            <p>
              The exhaust temperature (°C) is calculated after blowdown from the
              expansion state, intake temperature and back pressure. It is a gas
              estimate. Stored metal heat evolves separately.
            </p>
          </details>
        </section>
      </div>
      <div className="save">
        <button onClick={share}>
          <Link2 />
          Share
        </button>
        <button
          onClick={() =>
            download(
              "firing-report.json",
              JSON.stringify(firingReport(e, data), null, 2),
              "application/json",
            )
          }
        >
          <Download />
          Report
        </button>
      </div>
    </aside>
  );
}
