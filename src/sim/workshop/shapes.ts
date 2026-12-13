import type { Shape, Tone, Vec } from "./types";

// Small drawing vocabulary for the schematics. Angles are in radians,
// measured counter-clockwise from +x (y is up in scene coordinates).

type Style = {
  fill?: Tone;
  stroke?: Tone;
  width?: number;
  dash?: boolean;
  opacity?: number;
};

export const polar = (r: number, angle: number, at: Vec = [0, 0]): Vec => [
  at[0] + r * Math.cos(angle),
  at[1] + r * Math.sin(angle),
];

export const rotate = (points: Vec[], angle: number, about: Vec = [0, 0]) =>
  points.map(([x, y]): Vec => {
    const dx = x - about[0],
      dy = y - about[1],
      c = Math.cos(angle),
      s = Math.sin(angle);
    return [about[0] + dx * c - dy * s, about[1] + dx * s + dy * c];
  });

export const shift = (points: Vec[], by: Vec) =>
  points.map(([x, y]): Vec => [x + by[0], y + by[1]]);

export const line = (points: Vec[], style: Style = {}): Shape => ({
  type: "path",
  points,
  stroke: "metal",
  ...style,
});

export const polygon = (points: Vec[], style: Style = {}): Shape => ({
  type: "path",
  points,
  closed: true,
  fill: "metal",
  ...style,
});

export const rect = (
  x: number,
  y: number,
  w: number,
  h: number,
  style: Style = {},
): Shape =>
  polygon(
    [
      [x, y],
      [x + w, y],
      [x + w, y + h],
      [x, y + h],
    ],
    style,
  );

export const circle = (at: Vec, r: number, style: Style = {}): Shape => ({
  type: "circle",
  at,
  r,
  ...(style.fill || style.stroke ? {} : { stroke: "metal" as Tone }),
  ...style,
});

export const arcPoints = (
  at: Vec,
  r: number,
  from: number,
  to: number,
  n = 24,
): Vec[] =>
  Array.from({ length: n + 1 }, (_, i) =>
    polar(r, from + ((to - from) * i) / n, at),
  );

export const arc = (
  at: Vec,
  r: number,
  from: number,
  to: number,
  style: Style = {},
): Shape => line(arcPoints(at, r, from, to), style);

// A closed ring sector, for vanes, ports and trapped pockets.
export const sector = (
  at: Vec,
  inner: number,
  outer: number,
  from: number,
  to: number,
  style: Style = {},
): Shape =>
  polygon(
    [
      ...arcPoints(at, outer, from, to, 16),
      ...arcPoints(at, inner, to, from, 16),
    ],
    style,
  );

export const arrow = (
  from: Vec,
  to: Vec,
  tone: Tone = "force",
  label?: string,
): Shape => ({ type: "arrow", from, to, tone, label });

export const text = (
  at: Vec,
  value: string,
  tone: Tone = "muted",
  size = 5,
  anchor: "start" | "middle" | "end" = "middle",
): Shape => ({ type: "text", at, text: value, tone, size, anchor });

// A spur gear outline with trapezoidal teeth.
export function gear(
  at: Vec,
  root: number,
  tip: number,
  teeth: number,
  angle: number,
  style: Style = {},
): Shape {
  const points: Vec[] = [];
  const pitch = (2 * Math.PI) / teeth;
  for (let i = 0; i < teeth; i++) {
    const a = angle + i * pitch;
    points.push(
      polar(root, a - 0.25 * pitch, at),
      polar(tip, a - 0.12 * pitch, at),
      polar(tip, a + 0.12 * pitch, at),
      polar(root, a + 0.25 * pitch, at),
    );
  }
  return polygon(points, style);
}

// Evenly spaced tracer dots along a polyline, advected by phase.
export function tracers(
  path: Vec[],
  count: number,
  phase: number,
  tone: Tone = "fluid",
  r = 1.3,
): Shape[] {
  const lengths = [0];
  for (let i = 1; i < path.length; i++)
    lengths.push(
      lengths[i - 1] +
        Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]),
    );
  const total = lengths.at(-1)!;
  if (!(total > 0)) return [];
  return Array.from({ length: count }, (_, k) => {
    const s = ((((k + phase) / count) % 1) + 1) % 1;
    const d = s * total;
    let i = 1;
    while (i < path.length - 1 && lengths[i] < d) i++;
    const f = (d - lengths[i - 1]) / (lengths[i] - lengths[i - 1] || 1);
    return circle(
      [
        path[i - 1][0] + f * (path[i][0] - path[i - 1][0]),
        path[i - 1][1] + f * (path[i][1] - path[i - 1][1]),
      ],
      r,
      { fill: tone },
    );
  });
}
