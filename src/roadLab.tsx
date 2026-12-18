import { useEffect, useMemo, useState } from "react";
import {
  ChartSpline,
  Download,
  Link2,
  Pause,
  Pin,
  Play,
  Route,
  Trash2,
  X,
} from "lucide-react";
import type { Params } from "./sim/catalog";
import {
  encodeExperiment,
  solverRevision,
  type Experiment,
} from "./sim/experiment";
import { roadExplanation, roadIndex, type RoadRun } from "./sim/road";
import {
  vehicle,
  type RoadInput,
  type RoadEdit,
  type RoadPlan,
} from "./sim/roadPlan";
import { useBatch } from "./useBatch";
import { Adjustment, csv, fmt } from "./widgets";
import { TracePlot, download } from "./tracePlot";
import { Predict } from "./predict";
import {
  lessonGrade,
  pullDone,
  roadLesson,
  type RoadOutcome,
} from "./sim/lessons";

type Trial = RoadInput & { run: RoadRun };
function ResultLine({
  label,
  trial,
  choose,
}: {
  label: string;
  trial: Trial;
  choose?: () => void;
}) {
  const { plan, run } = trial;
  const end = run.rows.at(-1);
  const info = (
    <>
      <b>
        {label} · {fmt(plan.ratio, 1)}
      </b>
      {run.status === "complete" && end ? (
        <>
          <span>{fmt(end.time_s, 2)} s</span>
          <span>{fmt(end.fuel_g, 2)} g</span>
          <span>{fmt(end.distance_m)} m</span>
          <span>+{fmt(end.elevation_m)} m</span>
        </>
      ) : (
        <span className="failed">{roadExplanation[run.status]}</span>
      )}
    </>
  );
  return choose ? (
    <button className="runLine" onClick={choose} title="Use comparison gear">
      {info}
    </button>
  ) : (
    <div className="runLine">{info}</div>
  );
}

const plots = ["Speed", "Forces", "Fuel", "Distance", "Crown"];
function Timeline({
  run,
  reference,
  input,
  mark,
}: {
  run: RoadRun;
  reference: RoadRun;
  input: Experiment;
  mark: (s: number) => void;
}) {
  const [tab, setTab] = useState(0);
  const [index, seek] = useState(0);
  const [playing, play] = useState(false);
  const [rate, setRate] = useState(1);
  const [begin, start] = useState(0);
  const end = run.rows.at(-1)!;
  const row = run.rows[index] ?? end;
  useEffect(() => {
    if (!playing) return;
    const before = performance.now();
    let id = 0;
    const frame = (now: number) => {
      const time = begin + (Math.max(0, now - before) * rate) / 1000;
      seek(roadIndex(run, time));
      if (time < end.time_s) id = requestAnimationFrame(frame);
      else play(false);
    };
    id = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(id);
  }, [playing, rate, run, end, begin]);
  const lines = useMemo(() => {
    const key = (
      ["speed_kmh", "wheel_N", "fuel_g", "distance_m", "crown_C"] as const
    )[tab];
    const points = run.rows.map((r) => ({ x: r.time_s, y: r[key] }));
    if (tab === 1)
      return [
        { label: "Wheel", points },
        {
          label: "Road",
          points: run.rows.map((r) => ({ x: r.time_s, y: r.road_N })),
        },
      ];
    const series = [{ label: "A", points }];
    if (reference.rows.length > 0) {
      series.push({
        label: "B",
        points: reference.rows.map((r) => ({ x: r.time_s, y: r[key] })),
      });
    }
    return series;
  }, [run, reference, tab]);
  const energy = [
    ["Shaft work", row.work_J],
    ["Car kinetic energy", row.vehicle_J],
    ["Shaft kinetic energy", row.shaft_J],
    ["Road work", row.road_J],
    ["Transmission loss", row.transmission_J],
    ["Residual", row.residual_J],
  ] as const;
  return (
    <>
      <div className="roadPlayback">
        <button
          className="primary"
          onClick={() => {
            start(index === run.rows.length - 1 ? 0 : row.time_s);
            play(!playing);
          }}
        >
          {playing ? <Pause /> : <Play />}
          {playing ? "Pause replay" : "Play replay"}
        </button>
        <select
          aria-label="Replay rate"
          value={rate}
          onChange={(e) => {
            start(row.time_s);
            setRate(+e.target.value);
          }}
        >
          {[0.25, 0.5, 1, 2, 4].map((v) => (
            <option key={v} value={v}>
              {v}×
            </option>
          ))}
        </select>
        <output>
          {fmt(row.time_s, 2)} / {fmt(end.time_s, 2)} s
        </output>
      </div>
      <TracePlot
        title={plots[tab]}
        lines={lines}
        index={index}
        axis="s"
        unit={["km/h", "N", "g", "m", "°C"][tab]}
        select={(i) => {
          play(false);
          seek(i);
        }}
        file={"road-" + plots[tab].toLowerCase()}
        slider="Road time"
        metadata={{ solver: solverRevision, experiment: input }}
        zeroBaseline={![0, 4].includes(tab)}
        controls={
          <div className="pills">
            {plots.map((name, i) => (
              <button
                key={name}
                className={tab === i ? "selected" : ""}
                aria-pressed={tab === i}
                onClick={() => setTab(i)}
              >
                {name}
              </button>
            ))}
          </div>
        }
      />
      <div className="roadReadout">
        <div>
          <small>Road speed</small>
          {fmt(row.speed_kmh)} km/h
        </div>
        <div>
          <small>Shaft</small>
          {fmt(row.rpm, 0)} rpm
        </div>
        <div>
          <small>Wheel force</small>
          {fmt(row.wheel_N, 0)} N
        </div>
        <div>
          <small>Resistance</small>
          {fmt(row.road_N, 0)} N
        </div>
        <div>
          <small>Fuel</small>
          {fmt(row.fuel_g, 2)} g
        </div>
        <div>
          <small>Distance</small>
          {fmt(row.distance_m)} m
        </div>
        <div>
          <small>Throttle</small>
          {fmt(row.throttle_pct)}%
        </div>
        <div>
          <small>Piston</small>
          {fmt(row.crown_C)}°C
        </div>
      </div>
      <button
        className="text"
        disabled={row.time_s === 0 || row.time_s >= 60}
        onClick={() => {
          play(false);
          mark(row.time_s);
        }}
      >
        Use {fmt(row.time_s, 2)} s for a timed edit
      </button>
      <details className="roadWork">
        <summary>Energy balance · A</summary>
        <div className="readings">
          {energy.map(([name, value]) => (
            <div key={name}>
              {name}
              <b>
                {name === "Residual"
                  ? fmt(Math.abs(value), 6) + " J"
                  : fmt(value / 1000, 2) + " kJ"}
              </b>
            </div>
          ))}
        </div>
        <p>
          At this instant the road reflects {fmt(row.reflected_kg_m2, 3)} kg·m²
          onto the shaft and opposes it with {fmt(row.opposing_Nm)} N·m. The
          driven wheels have transferred {fmt(row.transferred_J / 1000, 2)} kJ.
        </p>
      </details>
    </>
  );
}

function Schedule({
  plan,
  update,
  time,
  mark,
}: {
  plan: RoadPlan;
  update: (p: RoadPlan) => void;
  time: number;
  mark: (s: number) => void;
}) {
  const [throttle, setThrottle] = useState(75);
  const [cooling, setCooling] = useState(740);
  const valid =
    time > 0 &&
    time < 60 &&
    plan.edits.length < 20 &&
    !plan.edits.some((e) => e.time_s === time);
  function add() {
    const edit: RoadEdit = {
      time_s: time,
      throttle_pct: throttle,
      cooling_W_m2K: cooling,
    };
    update({
      ...plan,
      edits: [...plan.edits, edit].sort((a, b) => a.time_s - b.time_s),
    });
    mark(Math.min(59.99, time + 1));
  }
  return (
    <>
      <h3>Timed edits</h3>
      <label className="option">
        Elapsed seconds
        <input
          aria-label="Edit time"
          type="number"
          min={0.01}
          max={59.99}
          step={0.01}
          value={time || ""}
          onChange={(e) => mark(+e.target.value)}
        />
      </label>
      <Adjustment
        c={{
          key: "stepThrottle",
          label: "New throttle",
          unit: "%",
          value: 75,
          min: 0,
          max: 100,
          step: 1,
        }}
        v={throttle}
        change={setThrottle}
      />
      <Adjustment
        c={{
          key: "stepCooling",
          label: "New cooling",
          unit: "W/m²K",
          value: 740,
          min: 100,
          max: 2000,
          step: 10,
        }}
        v={cooling}
        change={setCooling}
      />
      <button className="primary" disabled={!valid} onClick={add}>
        Add timed edit
      </button>
      {!valid && <p>Use a unique time between 0 and 60 s, up to 20 edits.</p>}
      {plan.edits.map((e, i) => (
        <div className="row" key={e.time_s}>
          <span>
            {fmt(e.time_s, 2)} s · {e.throttle_pct}% · {e.cooling_W_m2K} W/m²K
          </span>
          <button
            className="text"
            title="Remove edit"
            onClick={() =>
              update({ ...plan, edits: plan.edits.filter((_, j) => j !== i) })
            }
          >
            <Trash2 />
          </button>
        </div>
      ))}
      <p>
        Pin B before editing to keep a reference. Both start with the same
        stored crown heat. During cruise the controller sets throttle.
      </p>
    </>
  );
}

export function RoadLab({
  pin,
  input,
  update,
  set,
  exit,
  map,
  share,
}: {
  input: Experiment;
  pin: (trial?: RoadInput) => void;
  update: (plan: RoadPlan) => void;
  set: (p: Params) => void;
  exit: () => void;
  map: () => void;
  share: () => void;
}) {
  const { id, p } = input.a,
    plan = input.road!;
  const pinned = input.reference;
  // Reuse the actual A trace when pinning. On reload only, reconstruct
  // the frozen reference once in its own worker, independent of A edits.
  const [frozen, freeze] = useState<RoadRun>();
  const referenceJob = useMemo(
    () =>
      pinned && !frozen
        ? {
            kind: "road" as const,
            id,
            p: pinned.initial,
            plan: pinned.plan,
            compare: false,
          }
        : undefined,
    [id, pinned, frozen],
  );
  const restored = useBatch(referenceJob);
  const fixed = frozen ?? restored.result?.current;
  const [editTime, mark] = useState(2);
  const [editing, edit] = useState(false);
  const job = useMemo(
    () => ({ kind: "road" as const, id, p, plan, compare: !pinned }),
    [id, p, plan, pinned],
  );
  const { result, status } = useBatch(job);
  const a = result && { plan, run: result.current, initial: p };
  const b = pinned
    ? fixed && { ...pinned, run: fixed }
    : result?.reference && {
        plan: { ...plan, ratio: result.ratio },
        run: result.reference,
        initial: p,
      };
  function replay() {
    const link = encodeExperiment(input);
    download(
      id + "-road-replay.json",
      JSON.stringify(
        {
          name: "Road replay · " + id.slice(0, 32),
          id,
          p,
          link,
          solver: solverRevision,
          initial: { speed_kmh: vehicle.start_kmh, crown_C: plan.wall },
          vehicle,
          inputs: plan,
          reference: pinned,
        },
        null,
        2,
      ),
      "application/json",
    );
  }
  const sameRoute =
    plan.trip && b?.plan.trip === plan.trip && b.plan.grade === plan.grade;
  // The lesson starts from a level pull and tests it on a steeper hill.
  type Pulls = [
    { ratio: number; run: RoadRun },
    { ratio: number; run: RoadRun },
  ];
  const pulls: Pulls | undefined =
    a && b
      ? [
          { ratio: a.plan.ratio, run: a.run },
          { ratio: b.plan.ratio, run: b.run },
        ]
      : undefined;
  const done = !!pulls && pulls.every(pullDone);
  const [flat, keepFlat] = useState<Pulls>();
  const asking = !pinned && !plan.trip && !flat && plan.grade === 0 && done;
  // Freeze the verdict when the hill runs first arrive, so a later gear
  // swap or edit cannot relabel it.
  const live =
    flat && pulls && plan.grade === lessonGrade && !pinned
      ? roadLesson(flat, pulls)
      : undefined;
  const [verdict, keepVerdict] = useState<typeof live>();
  useEffect(() => {
    if (flat && live && !verdict) keepVerdict(live);
  }, [flat, live, verdict]);
  const level = flat ?? pulls;
  const name = (ratio: number) => `ratio ${fmt(ratio, 1)}`;
  const choices: { id: RoadOutcome; label: string }[] = level
    ? [
        { id: "a", label: `Ratio ${fmt(level[0].ratio, 1)} uses less` },
        { id: "b", label: `Ratio ${fmt(level[1].ratio, 1)} uses less` },
        { id: "same", label: "About the same" },
      ]
    : [];
  return (
    <>
      <div className="page trialPage">
        <div className="pageTop">
          <button className="text" onClick={replay} title="Export road replay">
            <Download />
            JSON
          </button>
          <button
            className="text"
            title="Download road CSV"
            disabled={!a?.run.rows.length}
            onClick={() => a && csv(a.run.rows, id + "-road")}
          >
            <Download />A CSV
          </button>
          <button
            className="text"
            title="Download reference CSV"
            disabled={!b?.run.rows.length}
            onClick={() => b && csv(b.run.rows, id + "-road-B")}
          >
            <Download />B CSV
          </button>
        </div>
        <div className="pageBody">
          <h1>
            <Route />
            {plan.trip ? fmt(plan.trip, 0) + " m trip" : "40–80 km/h pull"}
          </h1>
          <p>
            Locked gear · {fmt(plan.grade, 1)}% grade · 1,400 kg ·{" "}
            {plan.trip
              ? "Accelerate to 80 km/h, then cruise to the finish."
              : "Which overall ratio uses less fuel to reach 80 km/h?"}
          </p>
          {status}
          {referenceJob && restored.status && (
            <div>Reference B{restored.status}</div>
          )}
          {a && b && (
            <>
              <div className="runResults">
                <div className="runLine">
                  <span>Ratio</span>
                  <span>Time</span>
                  <span>Fuel</span>
                  <span>Travel</span>
                  <span>Climb</span>
                </div>
                <ResultLine label="A" trial={a} />
                <ResultLine
                  label={pinned ? "B · Pin" : "B"}
                  trial={b}
                  choose={
                    pinned
                      ? undefined
                      : () => update({ ...plan, ratio: b.plan.ratio })
                  }
                />
              </div>
              <div className="roadNote">
                <p>
                  {pinned
                    ? `B is frozen at ${fmt(b.plan.grade, 1)}% grade, ${b.initial.cooling} W/m²K cooling and ${fmt(b.plan.wall)}°C initial temperature.`
                    : sameRoute
                      ? "Both trips have the same distance and elevation gain."
                      : "A shorter pull covers less road. Use a fixed trip for a common finish."}
                </p>
                <button
                  className="text"
                  aria-pressed={!!pinned}
                  onClick={() => {
                    freeze(pinned ? undefined : a.run);
                    pin(
                      pinned ? undefined : { initial: a.initial, plan: a.plan },
                    );
                  }}
                >
                  <Pin />
                  {pinned ? "Unpin B" : "Pin A as B"}
                </button>
              </div>
              {a.run.applied < plan.edits.length && (
                <p className="notice">
                  The run ended before all scheduled edits.
                </p>
              )}
              {a.run.rows.length > 0 && (
                <Timeline
                  run={a.run}
                  reference={b.run}
                  input={input}
                  mark={(time) => {
                    mark(+time.toFixed(3));
                    edit(true);
                  }}
                />
              )}
              <p>
                Model prediction using steady engine points, 0.31 m wheels and
                93% transmission efficiency. No clutch slip, shifting, wheel
                inertia or traction limit. The replay includes A, its timed
                inputs and any pinned B trial.
              </p>
            </>
          )}
        </div>
      </div>
      <aside className="labSide roadSide">
        <div className="panelTitle">
          <h2>
            <ChartSpline />
            Road load
          </h2>
          <button className="text" title="Leave road test" onClick={exit}>
            <X />
          </button>
        </div>
        <div className="scroll">
          {(asking || flat) && level && (
            <Predict
              question={`On a ${lessonGrade}% hill, which gear burns less fuel from 40 to 80 km/h?`}
              hint={`On the level road at full throttle, ${name(level[0].ratio)} burns ${fmt(level[0].run.rows.at(-1)!.fuel_g, 2)} g and ${name(level[1].ratio)} ${fmt(level[1].run.rows.at(-1)!.fuel_g, 2)} g.`}
              choices={choices}
              answer={verdict?.outcome}
              test={{
                label: `Set a ${lessonGrade}% grade`,
                run: () => {
                  keepFlat(pulls);
                  update({ ...plan, grade: lessonGrade });
                },
              }}
              explain={verdict && roadStory(verdict, name)}
              note={
                verdict &&
                verdict.outcome === undefined &&
                `Neither gear finishes the climb. ${roadExplanation[verdict.hill[0].status]}`
              }
            />
          )}
          <div className="switchPanel labTabs">
            <button aria-pressed={!editing} onClick={() => edit(false)}>
              Vehicle
            </button>
            <button aria-pressed={editing} onClick={() => edit(true)}>
              Timed edits ({plan.edits.length})
            </button>
          </div>
          {editing ? (
            <section>
              <Schedule
                plan={plan}
                update={update}
                time={editTime}
                mark={mark}
              />
            </section>
          ) : (
            <>
              <section>
                <div className="pills">
                  <button
                    className={!plan.trip ? "selected" : ""}
                    onClick={() => update({ ...plan, trip: 0 })}
                  >
                    Rolling pull
                  </button>
                  <button
                    className={plan.trip ? "selected" : ""}
                    onClick={() => update({ ...plan, trip: 300 })}
                  >
                    Fixed trip
                  </button>
                </div>
                {!!plan.trip && (
                  <Adjustment
                    c={{
                      key: "trip",
                      label: "Route length",
                      unit: "m",
                      value: 300,
                      min: 100,
                      max: 1000,
                      step: 1,
                    }}
                    v={plan.trip}
                    change={(trip) => update({ ...plan, trip })}
                  />
                )}
                <Adjustment
                  c={{
                    key: "ratio",
                    label: "Overall ratio",
                    unit: ":1",
                    value: 5,
                    min: 2,
                    max: 14,
                    step: 0.1,
                  }}
                  v={plan.ratio}
                  change={(ratio) => update({ ...plan, ratio })}
                />
                <div className="pills">
                  {[5, 8].map((ratio) => (
                    <button
                      key={ratio}
                      className={ratio === plan.ratio ? "selected" : ""}
                      onClick={() => update({ ...plan, ratio })}
                    >
                      Ratio {ratio}
                    </button>
                  ))}
                </div>
                <Adjustment
                  c={{
                    key: "grade",
                    label: "Uphill grade",
                    unit: "%",
                    value: 0,
                    min: 0,
                    max: 20,
                    step: 0.1,
                  }}
                  v={plan.grade}
                  change={(grade) => update({ ...plan, grade })}
                />
                <div className="pills">
                  {[0, 4].map((grade) => (
                    <button
                      key={grade}
                      className={grade === plan.grade ? "selected" : ""}
                      onClick={() => update({ ...plan, grade })}
                    >
                      {grade ? "4% uphill" : "Level road"}
                    </button>
                  ))}
                </div>
              </section>
              <section>
                <h3>Initial conditions</h3>
                <Adjustment
                  c={{
                    key: "startThrottle",
                    label: "Initial throttle",
                    unit: "%",
                    value: 100,
                    min: 0,
                    max: 100,
                    step: 1,
                  }}
                  v={p.throttle}
                  change={(throttle) => set({ ...p, throttle })}
                />
                <Adjustment
                  c={{
                    key: "startCooling",
                    label: "Oil film coefficient",
                    unit: "W/m²K",
                    value: 740,
                    min: 100,
                    max: 2000,
                    step: 10,
                  }}
                  v={p.cooling}
                  change={(cooling) => set({ ...p, cooling })}
                />
                <div className="row">
                  Initial crown <b>{fmt(plan.wall)}°C</b>
                </div>
                <button
                  className="text"
                  onClick={() => update({ ...plan, wall: p.ambient })}
                >
                  Start at ambient temperature
                </button>
                <p>
                  40 km/h rolling start. This test replaces the brake with a
                  road load. It uses the selected engine and starts at full
                  throttle unless you change it.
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
          <button onClick={map}>
            <ChartSpline />
            View map
          </button>
        </div>
      </aside>
    </>
  );
}

const capital = (text: string) => text[0].toUpperCase() + text.slice(1);

// The hill verdict in words, from the frozen runs only.
function roadStory(
  v: NonNullable<ReturnType<typeof roadLesson>>,
  name: (ratio: number) => string,
) {
  const [a, b] = v.hill;
  if (v.outcome === undefined) return undefined;
  if (!a.done || !b.done) {
    const win = a.done ? a : b.done ? b : undefined,
      lose = a.done ? b : a;
    if (!win) return undefined;
    return `${capital(name(lose.ratio))} cannot finish the climb: ${roadExplanation[lose.status]} ${name(win.ratio)} reaches 80 km/h in ${fmt(win.time, 2)} s on ${fmt(win.fuel, 2)} g.`;
  }
  const [fa, fb] = v.flat;
  const low = v.hill[v.lower] as typeof a,
    tall = v.hill[1 - v.lower] as typeof a;
  const parts = [
    fa.done && fb.done
      ? `Climbing stretches the pull from ${fmt(fa.time, 2)} to ${fmt(a.time, 2)} s in ${name(a.ratio)} and from ${fmt(fb.time, 2)} to ${fmt(b.time, 2)} s in ${name(b.ratio)}.`
      : "",
    low.rate > tall.rate
      ? `The lower gear, ${name(low.ratio)}, spins the engine faster and burns ${fmt(low.rate, 2)} g/s against ${fmt(tall.rate, 2)} g/s.`
      : "",
    `In total ${name(a.ratio)} burns ${fmt(a.fuel, 2)} g and ${name(b.ratio)} ${fmt(b.fuel, 2)} g.`,
    v.outcome === "same"
      ? "The faster pull and the lower rate nearly cancel."
      : (v.outcome === "a" ? 0 : 1) === v.lower
        ? "Uphill the taller gear's small margin of thrust over the load makes its pull drag on, and time wins."
        : "The taller gear's lower rate still outweighs its longer pull.",
  ];
  return parts.filter(Boolean).join(" ");
}
