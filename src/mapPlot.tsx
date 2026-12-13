import { useMemo } from "react";
import { usePlotLayout } from "./plotLayout";
import { clamp } from "./sim/common";
import { contours } from "./sim/contours";
import { mapHeight, mapWidth, quantities, type Metric } from "./sim/mapSpec";
import type { OperatingMap } from "./sim/maps";
import type { RoadRun, RoadSample } from "./sim/road";
import { fmt } from "./widgets";

const stops = [
  "#394392",
  "#2d6eaf",
  "#198ea4",
  "#39b89a",
  "#a8d36e",
  "#f3cc55",
  "#fc8144",
  "#de4c43",
];
function ramp(value: number) {
  const t = clamp(value) * (stops.length - 1),
    a = Math.min(stops.length - 2, Math.floor(t));
  const channels = [1, 3, 5].map((i) => {
    const f = (index: number) => parseInt(stops[index].slice(i, i + 2), 16);
    return Math.round(f(a) + (t - a) * (f(a + 1) - f(a)));
  });
  return "rgb(" + channels.join(",") + ")";
}
export function numberText(v: number) {
  return fmt(
    v,
    Math.abs(v) >= 10000
      ? 0
      : Math.abs(v) >= 100
        ? 1
        : Math.abs(v) >= 1
          ? 2
          : 4,
  );
}
type Observation = { x: number; y: number; heldOut: boolean };
export function MapPlot({
  grid,
  metric,
  index,
  select,
  torque,
  lines,
  drive,
  sample,
  selectTime,
  observations,
}: {
  grid: OperatingMap;
  metric: Metric;
  index: number;
  select: (index: number) => void;
  torque: boolean;
  lines: boolean;
  drive?: RoadRun;
  sample?: RoadSample;
  selectTime: (time: number) => void;
  observations?: Observation[];
}) {
  const { ref, compact } = usePlotLayout();
  const { cells, def } = grid;
  const width = compact ? 338 : 688,
    height = compact ? 240 : 325;
  const left = compact ? 62 : 68,
    top = 36;
  const dx = width / mapWidth,
    dy = height / mapHeight;
  const x = (v: number) => left + dx * (0.5 + (v / def.x.max) * (mapWidth - 1));
  const data = useMemo(() => {
    const values = cells.map((c) =>
      torque && !c.unique ? null : (c.values[metric] ?? null),
    );
    const available = values
      .filter((v): v is number => v !== null)
      .sort((a, b) => a - b);
    const min = available[0] ?? 0;
    // Near zero output BSFC can diverge. Saturate the upper tail of the
    // color scale only. Probe text and CSV always use the actual values.
    const max =
      available[
        metric === "bsfc_g_kWh"
          ? Math.floor(0.95 * (available.length - 1))
          : available.length - 1
      ] ?? 1;
    const usable = cells.filter((c) => c.unique).map((c) => c.torque!);
    const lo = torque ? Math.min(...usable, 0) : def.y.min;
    const hi = torque ? Math.max(...usable, 1) : def.y.max;
    const Y = (v: number) =>
      top + height - dy / 2 - ((height - dy) * (v - lo)) / (hi - lo);
    const paths = Array.from({ length: 96 }, () => "");
    for (const [i, cell] of cells.entries()) {
      const value = values[i];
      if (value === null) continue;
      const color = Math.round(
        clamp((value - min) / (max - min || 1)) * (paths.length - 1),
      );
      const X = left + dx * (i % mapWidth);
      if (torque) {
        const y = Y(cell.torque!);
        paths[color] +=
          `M${X.toFixed(2)} ${(y - 1.65).toFixed(2)}h${dx.toFixed(2)}v3.3h-${dx.toFixed(2)}Z`;
      } else {
        const y = top + height - dy * (1 + Math.floor(i / mapWidth));
        paths[color] +=
          `M${X.toFixed(2)} ${y.toFixed(2)}h${dx.toFixed(2)}v${dy.toFixed(2)}h-${dx.toFixed(2)}Z`;
      }
    }
    const levels = [0.2, 0.4, 0.6, 0.8].map((t) => min + (max - min) * t);
    const traced =
      lines && !torque
        ? levels
            .flatMap((level) =>
              contours(values, mapWidth, level).map(
                ([a, b]) =>
                  "M" +
                  (left + dx * (0.5 + a.x)).toFixed(2) +
                  " " +
                  (top + height - dy * (0.5 + a.y)).toFixed(2) +
                  "L" +
                  (left + dx * (0.5 + b.x)).toFixed(2) +
                  " " +
                  (top + height - dy * (0.5 + b.y)).toFixed(2),
              ),
            )
            .join("")
        : "";
    return {
      paths,
      traced,
      min,
      max,
      capped: (available.at(-1) ?? 0) > max,
      Y,
      lo,
      hi,
      missing: cells.length - available.length,
    };
  }, [cells, metric, torque, lines, dx, dy, height, left, def]);
  const { Y, lo, hi } = data;
  const current = cells[index];
  const sampleY = (r: RoadSample) => Y(torque ? r.torque_Nm : r.throttle_pct);
  const X = x(sample?.rpm ?? current.x),
    marker = sample ? sampleY(sample) : Y(torque ? current.torque! : current.y);
  const selected = !!sample || !torque || current.unique;
  function pick(target: SVGSVGElement, clientX: number, clientY: number) {
    const matrix = target.getScreenCTM()!;
    const cursor = new DOMPoint(clientX, clientY).matrixTransform(
      matrix.inverse(),
    );
    // Near the trace select a real time sample. Cruising can put several
    // seconds at the same pixel, so the time slider resolves those ties.
    if (drive?.rows.length) {
      let nearest: RoadSample | undefined;
      let distance = (8 / Math.hypot(matrix.a, matrix.b)) ** 2;
      for (const row of drive.rows) {
        const d = (x(row.rpm) - cursor.x) ** 2 + (sampleY(row) - cursor.y) ** 2;
        if (d < distance) {
          nearest = row;
          distance = d;
        }
      }
      if (nearest) return selectTime(nearest.time_s);
    }
    const column = clamp(Math.floor((cursor.x - left) / dx), 0, mapWidth - 1);
    if (!torque)
      return select(
        column +
          mapWidth *
            clamp(Math.floor((top + height - cursor.y) / dy), 0, mapHeight - 1),
      );
    let best = -1,
      distance = Infinity;
    for (let i = column; i < cells.length; i += mapWidth) {
      const c = cells[i];
      const d = Math.abs(Y(c.torque!) - cursor.y);
      if (c.unique && c.values[metric] !== null && d < distance) {
        distance = d;
        best = i;
      }
    }
    if (best >= 0) select(best);
  }
  const measure = quantities[metric],
    ticks = compact ? 4 : 6;
  const path = drive?.rows
    .map((r) => x(r.rpm).toFixed(2) + "," + sampleY(r).toFixed(2))
    .join(" ");
  return (
    <div className="mapFrame">
      <svg
        ref={ref}
        role="img"
        className="mapPlot"
        aria-label={
          measure.label +
          " by " +
          def.x.label +
          " and " +
          (torque ? "shaft torque" : def.y.label)
        }
        viewBox={`0 0 ${width + left + 25} ${height + 98}`}
        onPointerDown={(ev) => {
          ev.currentTarget.setPointerCapture(ev.pointerId);
          pick(ev.currentTarget, ev.clientX, ev.clientY);
        }}
        onPointerMove={(ev) => {
          if (ev.currentTarget.hasPointerCapture(ev.pointerId))
            pick(ev.currentTarget, ev.clientX, ev.clientY);
        }}
      >
        <defs>
          <pattern
            id="noOutput"
            patternUnits="userSpaceOnUse"
            width="7"
            height="7"
          >
            <path stroke="#353944" d="M0 7L7 0" strokeWidth="1" />
          </pattern>
        </defs>
        <text x={left} y="18">
          {torque
            ? "Shaft torque (N·m)"
            : def.y.label + " (" + def.y.unit + ")"}
        </text>
        <rect
          x={left}
          y={top}
          width={width}
          height={height}
          fill={torque ? "#101419" : "url(#noOutput)"}
          stroke="#444b55"
          strokeWidth={1}
        />
        <g shapeRendering="crispEdges">
          {data.paths.map((d, i) =>
            d ? (
              <path key={i} d={d} fill={ramp(i / (data.paths.length - 1))} />
            ) : null,
          )}
        </g>
        {data.traced && (
          <path
            d={data.traced}
            fill="none"
            stroke="#0c1629"
            strokeOpacity=".54"
            strokeWidth={1.2}
          />
        )}
        {Array.from({ length: ticks + 1 }, (_, i) => {
          const value = (def.x.max * i) / ticks,
            X = x(value);
          return (
            <g key={i}>
              <path
                d={`M${X} ${top}v${height}`}
                stroke="#fff2"
                strokeWidth={1}
              />
              <text x={X} y={top + height + 21} textAnchor="middle">
                {fmt(value, def.x.key === "mach" ? 3 : 0)}
              </text>
            </g>
          );
        })}
        {Array.from({ length: 5 }, (_, i) => {
          const value = lo + ((hi - lo) * i) / 4;
          return (
            <g key={i}>
              <path
                d={`M${left} ${Y(value)}h${width}`}
                stroke="#fff2"
                strokeWidth={1}
              />
              <text x={left - 10} y={Y(value) + 4} textAnchor="end">
                {fmt(value, 0)}
              </text>
            </g>
          );
        })}
        <text textAnchor="middle" x={left + width / 2} y={height + 84}>
          {def.x.key === "mach" ? "Mach number" : "Shaft speed (rpm)"}
        </text>
        {path && (
          <>
            <polyline
              points={path}
              stroke="#0d121e"
              strokeWidth="5"
              fill="none"
            />
            <polyline
              points={path}
              stroke="white"
              strokeWidth="2.5"
              fill="none"
            />
          </>
        )}
        {!torque &&
          observations?.map((o, i) => (
            <circle
              key={i}
              cx={x(o.x)}
              cy={Y(o.y)}
              r={4}
              stroke="#101419"
              fill={o.heldOut ? "#fb8be6" : "white"}
            />
          ))}
        {selected && (
          <g className="gridMarker" fill="none">
            <path
              d={`M${X} ${top}v${height} M${left} ${marker}h${width}`}
              stroke="white"
              strokeDasharray="3 4"
              strokeWidth={1.2}
            />
            <circle cx={X} cy={marker} r={7} stroke="#0d1118" strokeWidth="5" />
            <circle cx={X} cy={marker} r={7} stroke="white" strokeWidth="2" />
          </g>
        )}
      </svg>
      {data.missing < cells.length ? (
        <div className="scaleBar">
          <span>{numberText(data.min)}</span>
          <i
            style={{
              background: `linear-gradient(to right,${stops.join(",")})`,
            }}
          />
          <span>
            {data.capped ? "≥ " : ""}
            {numberText(data.max)} {measure.unit}
          </span>
        </div>
      ) : (
        <p className="notice">No available points at these settings.</p>
      )}
      <p>
        {data.missing.toLocaleString("en-US")} of{" "}
        {cells.length.toLocaleString("en-US")} points blank.{" "}
        {torque
          ? "Dots show unique torque samples. Repeated and ambiguous commands are omitted."
          : "Hatching marks unavailable values."}
        {data.capped && " Color saturates at the 95th percentile."}
        {path && " The white line follows the road run."}
      </p>
    </div>
  );
}
