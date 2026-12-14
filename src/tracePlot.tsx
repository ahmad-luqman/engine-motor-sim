import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Download } from "lucide-react";
import { clamp } from "./sim/common";
import { colors, fmt } from "./widgets";
import { Range } from "./range";

export function download(file: string, contents: string, type: string) {
  const anchor = document.createElement("a");
  anchor.href = URL.createObjectURL(new Blob([contents], { type }));
  anchor.download = file;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(anchor.href), 5000);
}

export type Line = {
  label: string;
  points: { x: number; y: number }[];
  color?: string;
  dots?: boolean;
};

// A fixed-height plot leaves room for the cutaway. The SVG also stands on
// its own as an export, including its units, legend and selected sample.
export function TracePlot({
  lines,
  index,
  select,
  axis,
  unit,
  title,
  controls,
  file,
  slider,
  metadata,
  period,
  marker,
  zeroBaseline = true,
  axisBelow = false,
}: {
  lines: Line[];
  index: number;
  select: (i: number) => void;
  axis: string;
  unit: string;
  title: string;
  controls?: ReactNode;
  file: string;
  slider: string;
  metadata?: object;
  period?: number;
  marker?: { x: number; label: string };
  zeroBaseline?: boolean;
  // Moves the axis title under the plot and wraps the legend onto as many
  // rows as its labels need.
  axisBelow?: boolean;
}) {
  const svg = useRef<SVGSVGElement>(null);
  const [width, resize] = useState(660);
  useLayoutEffect(() => {
    const target = svg.current!;
    const measure = () => resize(Math.max(250, Math.round(target.clientWidth)));
    const observer = new ResizeObserver(measure);
    measure();
    observer.observe(target);
    return () => observer.disconnect();
  }, []);
  const x0 = Math.min(...lines.map((l) => l.points[0].x));
  const last = period ?? Math.max(...lines.map((l) => l.points.at(-1)!.x));
  const dx = Math.max(last - x0, 1e-6);
  let high = zeroBaseline ? 0 : -Infinity,
    low = zeroBaseline ? 0 : Infinity;
  for (const line of lines)
    for (const { y } of line.points) {
      high = Math.max(high, y);
      low = Math.min(low, y);
    }
  if (high === low) {
    high += 1;
    low -= 1;
  }
  const h = 106,
    w = width - 78;
  const X = (v: number) => 54 + ((v - x0) * w) / dx;
  const Y = (v: number) => 31 + (h * (high - v)) / (high - low);
  const point = lines[0].points[index];
  const ticks = marker ? (width < 550 ? 5 : 10) : width < 500 ? 4 : 8;
  const digits = (n: number) => (n < 1 ? 3 : n < 10 ? 2 : n < 100 ? 1 : 0);
  function locate(samples: Line["points"], pos: number) {
    let a = 0,
      b = samples.length - 1;
    while (b - a > 1) {
      const mid = (a + b) >> 1;
      if (samples[mid].x < pos) a = mid;
      else b = mid;
    }
    return [a, b];
  }
  // Timed runs can have different final samples and different edit times.
  // Interpolate at the common cursor only inside each trace's own domain.
  const markers = lines.map(({ points }) => {
    if (points[index]?.x === point.x) return points[index];
    if (point.x < points[0].x || point.x > points.at(-1)!.x) return;
    const [i, j] = locate(points, point.x);
    const a = points[i],
      b = points[j];
    if (a.x === b.x) return a;
    return {
      x: point.x,
      y: a.y + ((b.y - a.y) * (point.x - a.x)) / (b.x - a.x),
    };
  });
  const entries = lines.map(
    (l, i) => l.label + " " + (markers[i] ? fmt(markers[i].y, 1) : "—"),
  );
  // The plot font is monospace, so a character count gives each entry's
  // width closely enough to wrap the legend without measuring text.
  const first = Math.max(55, unit.length * 6.7 + 12);
  let column = first,
    row = 0;
  const places = entries.map((entry, i) => {
    if (!axisBelow) return { x: 55 + i * (w / lines.length), y: 16 };
    const size = entry.length * 6.7 + 16;
    if (column > first && column + size > width) {
      column = 55;
      row++;
    }
    column += size;
    return { x: column - size, y: 16 + row * 14 };
  });
  const drop = row * 14,
    height = (axisBelow ? 180 : 166) + drop;
  function seek(x: number) {
    const pos =
      x0 + clamp((x - svg.current!.getBoundingClientRect().left - 54) / w) * dx;
    const samples = lines[0].points;
    const [a, b] = locate(samples, pos);
    select(
      Math.abs(samples[a].x - pos) <= Math.abs(samples[b].x - pos) ? a : b,
    );
  }
  return (
    <section className="tracePlot">
      <div className="traceToolbar">
        {controls ?? <h2>{title}</h2>}
        <button
          className="text"
          title="Download chart as SVG"
          onClick={() => {
            const copy = svg.current!.cloneNode(true) as SVGSVGElement;
            copy.setAttribute("width", String(width));
            copy.setAttribute("height", String(height));
            download(
              file + ".svg",
              new XMLSerializer().serializeToString(copy),
              "image/svg+xml",
            );
          }}
        >
          <Download />
          SVG
        </button>
      </div>
      <svg
        ref={svg}
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={title + " by " + axis}
        fontFamily="monospace"
        fontSize="11"
        fill="#b7c0ce"
        style={axisBelow ? { height } : undefined}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          seek(e.clientX);
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) seek(e.clientX);
        }}
      >
        <title>
          {title} ({unit}) by {axis}
        </title>
        {metadata && <metadata>{JSON.stringify(metadata)}</metadata>}
        <rect width={width} height={height} fill="#15171c" />
        <text x="0" y="16">
          {unit}
        </text>
        {!axisBelow && (
          <text x={width - 6} y={16} textAnchor="end">
            {axis}
          </text>
        )}
        {lines.map((l, i) => (
          <text
            key={l.label}
            x={places[i].x}
            y={places[i].y}
            fill={l.color ?? colors[i]}
          >
            {entries[i]}
          </text>
        ))}
        <g transform={`translate(0 ${drop})`}>
          {axisBelow && (
            <text x={54 + w / 2} y={174} textAnchor="middle">
              {axis}
            </text>
          )}
          {Array.from({ length: 5 }, (_, i) => (
            <g key={i}>
              <line
                x1={54}
                x2={width - 24}
                y1={31 + (h * i) / 4}
                y2={31 + (h * i) / 4}
                stroke="#2b303a"
              />
              <text x={45} y={35 + (h * i) / 4} textAnchor="end">
                {fmt(high - ((high - low) * i) / 4, digits(high - low))}
              </text>
            </g>
          ))}
          {Array.from({ length: ticks + 1 }, (_, i) => (
            <g key={i}>
              <path d={`M${54 + (w * i) / ticks} 31v${h}`} stroke="#262b33" />
              <text x={54 + (w * i) / ticks} y="157" textAnchor="middle">
                {fmt(x0 + (dx * i) / ticks, digits(dx))}
              </text>
            </g>
          ))}
          {marker && marker.x >= x0 && marker.x <= last && (
            <g>
              <path
                d={`M${X(marker.x)} 26v${h + 10}`}
                stroke="#53daac"
                strokeWidth="1.2"
                strokeDasharray="5 4"
              />
              <text
                x={X(marker.x) + (X(marker.x) > width - 64 ? -5 : 5)}
                y="129"
                textAnchor={X(marker.x) > width - 64 ? "end" : "start"}
                fill="#53daac"
                stroke="#15171c"
                strokeWidth="3"
                paintOrder="stroke"
              >
                {marker.label}
              </text>
            </g>
          )}
          {low <= 0 && high >= 0 && (
            <path d={`M54 ${Y(0)}h${w}`} stroke="#616875" strokeWidth="1" />
          )}
          {lines.map((l, i) =>
            l.dots ? (
              <g
                key={l.label}
                fill="#15171c"
                stroke={l.color ?? colors[i]}
                strokeWidth={2}
              >
                {l.points.map(({ x, y }, j) => (
                  <circle key={j} cx={X(x)} cy={Y(y)} r={3.2} />
                ))}
              </g>
            ) : (
              <polyline
                key={l.label}
                stroke={l.color ?? colors[i]}
                strokeWidth="2"
                strokeDasharray={i === 1 ? "6 3" : undefined}
                strokeLinejoin="round"
                fill="none"
                points={(period
                  ? [...l.points, { x: period, y: l.points[0].y }]
                  : l.points
                )
                  .map(({ x, y }) => X(x).toFixed(2) + "," + Y(y).toFixed(2))
                  .join(" ")}
              />
            ),
          )}
          <path
            d={`M${X(point.x)} 25v${h + 13}`}
            stroke="#dfe5ef"
            strokeDasharray="3 3"
            strokeWidth={1}
          />
          {lines.map(
            (l, i) =>
              markers[i] && (
                <circle
                  key={l.label}
                  cx={X(markers[i].x)}
                  cy={Y(markers[i].y)}
                  r={4}
                  stroke="#16171a"
                  fill={l.color ?? colors[i]}
                />
              ),
          )}
        </g>
      </svg>
      <label>
        <Range
          min={0}
          max={lines[0].points.length - 1}
          value={index}
          onChange={(e) => select(+e.target.value)}
          aria-label={slider}
          aria-valuetext={fmt(point.x, digits(dx)) + " " + axis}
        />
        <output>
          {fmt(point.x, digits(dx))} {axis}
        </output>
      </label>
    </section>
  );
}
