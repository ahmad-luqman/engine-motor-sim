export type Vertex = { x: number; y: number };
export type Segment = [Vertex, Vertex];

// March in grid coordinates. Missing values are holes, so skip a square
// if any corner is unavailable. Split a saddle using the bilinear centre.
export function contours(
  values: (number | null)[],
  width: number,
  level: number,
) {
  const lines: Segment[] = [];
  const h = values.length / width;
  for (let y = 0; y < h - 1; y++)
    for (let x = 0; x < width - 1; x++) {
      const i = y * width + x;
      const v = [
        values[i],
        values[i + 1],
        values[i + 1 + width],
        values[i + width],
      ];
      if (v.some((t) => t === null)) continue;
      const coords = [
        { x, y },
        { x: x + 1, y },
        { x: x + 1, y: y + 1 },
        { x, y: y + 1 },
      ];
      const crossings: Vertex[] = [];
      for (let j = 0; j < 4; j++) {
        const k = (j + 1) % 4;
        const a = v[j]!,
          b = v[k]!;
        if (a >= level === b >= level) continue;
        const f = (level - a) / (b - a);
        const from = coords[j],
          to = coords[k];
        crossings.push({
          x: from.x + f * (to.x - from.x),
          y: from.y + f * (to.y - from.y),
        });
      }
      const [a, b, c, d] = crossings;
      if (d) {
        const centre = (v[0]! + v[1]! + v[2]! + v[3]!) / 4;
        if (v[0]! >= level === centre >= level) lines.push([a, b], [c, d]);
        else lines.push([d, a], [b, c]);
      } else if (b) lines.push([a, b]);
    }
  return lines;
}
