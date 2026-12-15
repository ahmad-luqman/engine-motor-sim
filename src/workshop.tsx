import {
  lazy,
  Suspense,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  ArrowUpRight,
  Box,
  Check as Pass,
  Code,
  Download,
  FlaskConical,
  LayoutGrid,
  Link2,
  Pause,
  Play,
  TriangleAlert,
  X as Fail,
} from "lucide-react";
import { getMachine } from "./sim/catalog";
import { clamp } from "./sim/common";
import { encodeExperiment, preset } from "./sim/experiment";
import {
  benchDestination,
  type BenchEntry,
  type LibraryView,
} from "./sim/library";
import benches from "virtual:workshop-catalog";
import {
  encodeLab,
  parseLab,
  resolveLab,
  type LabLink,
} from "./sim/workshop/codec";
import { has3DModel, isLabLink, labPrefix } from "./sim/workshop/link";
import { plotTable } from "./sim/workshop/report";
import {
  benchDefaults,
  families,
  type Bench,
  type BenchSummary,
  type Params,
  type Plot,
  type Shape,
  type Tone,
  type Vec,
} from "./sim/workshop/types";
import { Adjustment, csv, fmt, MachineDialog } from "./widgets";
import { Range } from "./range";
import { TracePlot } from "./tracePlot";
import "./workshop.css";

const tones: Record<Tone, string> = {
  metal: "#aeb6c4",
  dark: "#2a2f38",
  accent: "#ff713e",
  hot: "#ff5a4f",
  cool: "#4fc3ff",
  fluid: "#3fa9f5",
  gas: "#b191ff",
  force: "#ffd166",
  field: "#43d7a0",
  good: "#43d7a0",
  muted: "#8b93a3",
};

const at = ([x, y]: Vec) => x.toFixed(2) + "," + (-y).toFixed(2);

function Drawn({ shape: s }: { shape: Shape }) {
  if (s.type === "circle")
    return (
      <circle
        cx={s.at[0]}
        cy={-s.at[1]}
        r={Math.max(0, s.r)}
        fill={s.fill ? tones[s.fill] : "none"}
        stroke={s.stroke ? tones[s.stroke] : "none"}
        strokeWidth={s.width ?? 1}
        opacity={s.opacity}
      />
    );
  if (s.type === "text")
    return (
      <text
        x={s.at[0]}
        y={-s.at[1]}
        fontSize={s.size ?? 5}
        textAnchor={s.anchor ?? "middle"}
        fill={tones[s.tone ?? "muted"]}
      >
        {s.text}
      </text>
    );
  if (s.type === "arrow") {
    const [x1, y1] = s.from,
      [x2, y2] = s.to;
    const length = Math.hypot(x2 - x1, y2 - y1);
    const color = tones[s.tone ?? "force"];
    if (length < 0.5) return null;
    const ux = (x2 - x1) / length,
      uy = (y2 - y1) / length;
    const head = Math.min(4, length * 0.45);
    const base: Vec = [x2 - ux * head, y2 - uy * head];
    return (
      <g>
        <path
          d={`M${at(s.from)}L${at(base)}`}
          stroke={color}
          strokeWidth={1.3}
        />
        <polygon
          fill={color}
          points={[
            s.to,
            [base[0] - uy * head * 0.45, base[1] + ux * head * 0.45] as Vec,
            [base[0] + uy * head * 0.45, base[1] - ux * head * 0.45] as Vec,
          ]
            .map(at)
            .join(" ")}
        />
        {s.label && (
          <text
            x={x2 + ux * 3 - uy * 3}
            y={-(y2 + uy * 3 + ux * 3)}
            fontSize={4.5}
            textAnchor="middle"
            fill={color}
          >
            {s.label}
          </text>
        )}
      </g>
    );
  }
  return (
    <path
      d={"M" + s.points.map(at).join("L") + (s.closed ? "Z" : "")}
      fill={s.fill ? tones[s.fill] : "none"}
      stroke={s.stroke ? tones[s.stroke] : "none"}
      strokeWidth={s.width ?? 1}
      strokeDasharray={s.dash ? "3 2.4" : undefined}
      strokeLinejoin="round"
      strokeLinecap="round"
      opacity={s.opacity}
    />
  );
}

const MarineModel = lazy(() => import("./marineModel"));
function Schematic({
  bench,
  p,
  paused,
  model,
  setModel,
}: {
  bench: Bench;
  p: Params;
  paused: boolean;
  model: boolean;
  setModel: (value: boolean) => void;
}) {
  const [phase, setPhase] = useState(0);
  const [play, setPlay] = useState(!paused);
  const period = useMemo(
    () => bench.cyclePeriod?.(p) ?? bench.period_s ?? 4,
    [bench, p],
  );
  useEffect(() => {
    if (!play) return;
    let frame = 0,
      last = performance.now();
    const tick = (now: number) => {
      // A frame can start before this effect mounts. Never feed a negative
      // phase to diagrams that use it to index a stored time series.
      const elapsed = clamp((now - last) / 1000, 0, 0.1);
      last = now;
      setPhase((v) => (v + elapsed / period) % 1);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [play, period]);
  const shapes = useMemo(
    () => (model ? [] : bench.draw(p, phase)),
    [bench, p, phase, model],
  );
  return (
    <section className="schematic">
      {has3DModel(bench) && (
        <div className="vesselModes" role="group" aria-label="Vessel view">
          <button aria-pressed={!model} onClick={() => setModel(false)}>
            Diagram
          </button>
          <button aria-pressed={model} onClick={() => setModel(true)}>
            <Box />
            3D model
          </button>
        </div>
      )}
      {model ? (
        <Suspense
          fallback={
            <div className="vesselView" role="status">
              Loading model…
            </div>
          }
        >
          <MarineModel bench={bench} p={p} phase={phase} />
        </Suspense>
      ) : (
        <svg
          viewBox="-100 -60 200 120"
          role="img"
          aria-label={bench.name + " cross-section"}
          fontFamily="monospace"
        >
          <rect x={-100} y={-60} width={200} height={120} fill="#15171c" />
          {shapes.map((s, i) => (
            <Drawn key={i} shape={s} />
          ))}
        </svg>
      )}
      <div className="cycle">
        <button
          title={play ? "Pause animation" : "Play animation"}
          onClick={() => setPlay(!play)}
        >
          {play ? <Pause /> : <Play />}
        </button>
        <Range
          aria-label="Cycle phase"
          min={0}
          max={0.999}
          step={0.001}
          value={phase}
          onChange={(e) => {
            setPlay(false);
            setPhase(+e.target.value);
          }}
        />
        <output>{fmt(phase * 100, 0)}%</output>
      </div>
    </section>
  );
}

function nearest(plot: Plot) {
  const points = plot.lines[0].points;
  if (!plot.marker) return points.length >> 1;
  let best = 0;
  points.forEach((v, i) => {
    if (
      Math.abs(v.x - plot.marker!.x) < Math.abs(points[best].x - plot.marker!.x)
    )
      best = i;
  });
  return best;
}

function Chart({ plot, file }: { plot: Plot; file: string }) {
  // The cursor follows the operating point until the learner moves it.
  const [picked, pick] = useState<number>();
  const count = plot.lines[0].points.length;
  const index = Math.min(count - 1, picked ?? nearest(plot));
  return (
    <TracePlot
      lines={plot.lines}
      index={index}
      select={pick}
      axis={plot.axis}
      unit={plot.unit}
      title={plot.title}
      file={file}
      slider={plot.title + " cursor"}
      marker={plot.marker}
      axisBelow
      controls={
        <>
          <h2>{plot.title}</h2>
          <button
            className="text"
            title={"Download " + plot.title + " as CSV"}
            onClick={() => csv(plotTable(plot), file)}
          >
            <Download />
            CSV
          </button>
        </>
      }
    />
  );
}

function BenchPage({
  bench,
  link,
  marine,
}: {
  bench: Bench;
  link: LabLink;
  marine?: typeof import("./marineCollection");
}) {
  const [p, setParams] = useState(link.p);
  const [model, setModel] = useState(link.view === "3d");
  const fleet = useMemo(() => ({ ...link.fleet, ...p }), [link.fleet, p]);
  const href = (id: string) =>
    marine ? marine.vesselLink(id, fleet, model) : labPrefix + "/" + id;
  const currentLink = (next = p, view = model, embed = link.embed) =>
    marine
      ? marine.vesselLink(bench.id, { ...link.fleet, ...next }, view, embed)
      : encodeLab(bench, next, embed);
  const [copied, setCopied] = useState("");
  const output = useMemo(() => bench.solve(p), [bench, p]);
  const plots = useMemo(() => bench.plots(p), [bench, p]);
  const checks = useMemo(() => bench.checks(p), [bench, p]);
  const change = (key: string, value: number) => {
    const next = { ...p, [key]: value };
    setParams(next);
    setCopied("");
    history.replaceState(null, "", currentLink(next));
  };
  function changeView(value: boolean) {
    setModel(value);
    setCopied("");
    history.replaceState(null, "", currentLink(p, value));
  }
  function openBench(target: BenchEntry, view: LibraryView) {
    if (marine && target.family === "Marine") {
      const next = view === "All" ? model : view === "3D";
      if (target.id !== bench.id)
        location.hash = marine.vesselLink(target.id, fleet, next);
      else if (next !== model) changeView(next);
    } else if (target.id !== bench.id) {
      location.hash = benchDestination(target, view);
    }
  }
  const source = bench.sourceFor?.(p) ?? bench.source;
  const companion = benches.find((b) => b.id === bench.companion);
  const related = bench.related ? getMachine(bench.related) : undefined;
  const page = location.href.split("#")[0];
  return (
    <WorkshopLayout bench={bench} embed={link.embed} openBench={openBench}>
      {!link.embed && (
        <Index
          current={bench}
          destination={(target) =>
            marine && target.family === "Marine"
              ? href(target.id)
              : labPrefix + "/" + target.id
          }
        />
      )}
      <div className="benchPage">
        <div className="benchMain">
          {marine && !link.embed && (
            <marine.MarineNav bench={bench} href={href} />
          )}
          <div className="benchTitle">
            <span>{bench.family}</span>
            <h1>{bench.name}</h1>
            <p className="question">{bench.question}</p>
            <p>{bench.summary}</p>
          </div>
          {output.warning && (
            <div className="benchWarning" role="status">
              <TriangleAlert />
              {output.warning}
            </div>
          )}
          <Schematic
            bench={bench}
            p={p}
            paused={location.hash.includes("?")}
            model={model}
            setModel={changeView}
          />
          {marine && !link.embed && (
            <marine.MarineComparison
              bench={bench}
              p={fleet}
              href={href}
              trim={(value) => change("ballast", value)}
            />
          )}
          {plots.map((plot, i) => (
            <Chart
              key={plot.title}
              plot={plot}
              file={bench.id + "-" + (i + 1)}
            />
          ))}
        </div>
        <aside className="benchSide">
          {bench.controls
            .filter((s) => s.visible?.(p) ?? true)
            .map((section) => (
              <section className="benchControls" key={section.title}>
                <h3>{section.title}</h3>
                {section.items.map((c) => (
                  <Adjustment
                    key={c.key}
                    c={c}
                    v={p[c.key]}
                    change={(v) => change(c.key, v)}
                  />
                ))}
              </section>
            ))}
          <section>
            <h3>Readings</h3>
            <dl className="benchReadings">
              {output.readings.map((r) => (
                <div key={r.label}>
                  <dt>{r.label}</dt>
                  <dd>
                    {fmt(r.value, r.digits ?? 1)} <span>{r.unit}</span>
                  </dd>
                </div>
              ))}
            </dl>
          </section>
          <section>
            <h3>Physics checks</h3>
            <ul className="benchChecks">
              {checks.map((c) => (
                <li key={c.claim} className={c.pass ? "pass" : "fail"}>
                  {c.pass ? <Pass /> : <Fail />}
                  <span>
                    <b>{c.claim}</b>
                    {c.detail}
                  </span>
                </li>
              ))}
            </ul>
          </section>
          <section>
            <h3>What the model leaves out</h3>
            <ul className="benchLimits">
              {bench.limits.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
            <a href={source.url} target="_blank" rel="noreferrer">
              {source.label}
              <ArrowUpRight />
            </a>
            {companion && (
              <a href={labPrefix + "/" + companion.id}>
                Open {companion.name}
                <ArrowUpRight />
              </a>
            )}
            {related && (
              <a href={"#" + related.id}>
                Open {related.name} on the 3D bench
                <ArrowUpRight />
              </a>
            )}
          </section>
          <section className="benchActions">
            <button
              className="primary"
              onClick={() => {
                void navigator.clipboard?.writeText(page + currentLink());
                setCopied("Link copied");
              }}
            >
              <Link2 />
              Copy link
            </button>
            <button
              className="text"
              title="Copy an iframe that shows only this bench"
              onClick={() => {
                void navigator.clipboard?.writeText(
                  `<iframe src="${page + currentLink(p, model, true)}" title="${bench.name}" width="960" height="720" loading="lazy"></iframe>`,
                );
                setCopied("Embed code copied");
              }}
            >
              <Code />
              Embed
            </button>
            <button
              className="text"
              onClick={() => {
                setParams(benchDefaults(bench));
                setCopied("");
                history.replaceState(
                  null,
                  "",
                  currentLink(benchDefaults(bench)),
                );
              }}
            >
              Reset
            </button>
            <span role="status">{copied}</span>
          </section>
        </aside>
      </div>
    </WorkshopLayout>
  );
}

function Index({
  current,
  destination,
}: {
  current?: Bench;
  destination?: (target: BenchSummary) => string;
}) {
  const [query, search] = useState("");
  const shown = benches.filter((b) =>
    (b.name + " " + b.question + " " + b.family)
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  return (
    <div className={"benchIndex" + (current ? " compact" : "")}>
      <input
        type="search"
        aria-label="Search benches"
        placeholder={"Search " + benches.length + " benches"}
        value={query}
        onChange={(e) => search(e.target.value)}
      />
      {(current?.family === "Marine"
        ? [current.family, ...families.filter((f) => f !== current.family)]
        : families
      ).map((family) => {
        const items = shown.filter((b) => b.family === family);
        if (!items.length) return null;
        return (
          <section key={family}>
            <h3>{family}</h3>
            <div>
              {items.map((b) => (
                <a
                  key={b.id}
                  href={destination ? destination(b) : labPrefix + "/" + b.id}
                  className={b.id === current?.id ? "active" : ""}
                  aria-current={b.id === current?.id ? "page" : undefined}
                >
                  <b>{b.name}</b>
                  <span>{b.question}</span>
                </a>
              ))}
            </div>
          </section>
        );
      })}
      {!shown.length && <p>No bench matches “{query}”.</p>}
    </div>
  );
}

const slices = import.meta.glob<Record<string, Bench[]>>(
  "./sim/workshop/slices/*.ts",
);
type Page = {
  link: LabLink;
  marine?: typeof import("./marineCollection");
  error?: string;
};

async function read(hash: string): Promise<Page> {
  try {
    const target = parseLab(hash);
    const entry = benches.find((b) => b.id === target.id);
    if (!entry) return { link: resolveLab(target) };
    const [group, marine] = await Promise.all([
      slices[`./sim/workshop/slices/${entry.slice}.ts`](),
      entry.family === "Marine" ? import("./marineCollection") : undefined,
    ]);
    const bench = group[entry.slice].find((b) => b.id === target.id);
    return { link: resolveLab(target, bench, group[entry.slice]), marine };
  } catch (e) {
    return {
      link: { p: {}, embed: false },
      error: e instanceof Error ? e.message : String(e),
    };
  }
}

export default function Workshop() {
  const [state, setState] = useState<Page & { visit: number }>();
  useEffect(() => {
    // Sliders replace the URL without a hashchange. External navigation
    // always starts a fresh bench, even for two links to the same machine.
    // A slow import cannot overwrite a newer selection or a Back action.
    let visit = 0;
    const restore = () => {
      const hash = location.hash;
      const ticket = ++visit;
      if (!isLabLink(hash)) return;
      setState(undefined);
      void read(hash).then((page) => {
        if (ticket === visit && location.hash === hash)
          setState({ ...page, visit: ticket });
      });
    };
    window.addEventListener("hashchange", restore);
    restore();
    return () => {
      visit++;
      window.removeEventListener("hashchange", restore);
    };
  }, []);
  const bench = state?.link.bench;
  useEffect(() => {
    document.title = (bench ? bench.name + " · " : "") + "TorqueLab workshop";
    return () => {
      document.title = "TorqueLab — Engine & Motor Simulator";
    };
  }, [bench]);
  if (!state)
    return (
      <div className="workshopLoading" role="status">
        Loading Workshop… <a href={labPrefix}>All benches</a>
      </div>
    );
  const { visit, link, error, marine } = state;
  if (bench)
    return <BenchPage key={visit} bench={bench} link={link} marine={marine} />;
  return (
    <WorkshopLayout key={visit}>
      {error && (
        <div className="benchWarning" role="alert">
          <TriangleAlert />
          Unable to open this workshop link. {error}
        </div>
      )}
      <div className="benchTitle intro">
        <h1>Workshop</h1>
        <a className="marineEntry" href="#lab/ship-diesel">
          Explore the marine collection <ArrowUpRight />
        </a>
        <p>
          Explore {benches.length} animated diagrams with live physics checks.
          Use <b>Select machine</b> to browse every simulation, including the 3D
          presets.
        </p>
      </div>
      <Index />
    </WorkshopLayout>
  );
}

function WorkshopLayout({
  children,
  bench,
  embed,
  openBench = (item, view) => {
    location.hash = benchDestination(item, view);
  },
}: {
  children: ReactNode;
  bench?: Bench;
  embed?: boolean;
  openBench?: (item: BenchEntry, view: LibraryView) => void;
}) {
  const [selecting, select] = useState(false);
  if (embed) return <div className="workshop embed">{children}</div>;
  return (
    <div className="app workshop">
      <header>
        <div className="logo">
          <img src={import.meta.env.BASE_URL + "mark.svg"} alt="" />
          TorqueLab
        </div>
        <nav>
          <button onClick={() => (location.hash = "#i4")}>
            <Box />
            Simulator
          </button>
          <button
            className="active"
            onClick={() => (location.hash = labPrefix)}
          >
            <FlaskConical />
            Workshop
          </button>
        </nav>
        <div className="actions">
          <button
            className="machinePicker"
            onClick={() => select(true)}
            title="Select machine"
            aria-haspopup="dialog"
          >
            <LayoutGrid /> Select machine
          </button>
        </div>
      </header>
      <div
        className={
          "workshopBody" + (bench?.family === "Marine" ? " marineBody" : "")
        }
      >
        {children}
      </div>
      {selecting && (
        <MachineDialog
          current={bench?.id}
          base={getMachine("i4")}
          close={() => select(false)}
          choose={(machine, params) => {
            location.hash = params
              ? encodeExperiment(preset(machine, params))
              : "#" + machine.id;
          }}
          openBench={openBench}
        />
      )}
    </div>
  );
}
