// Least-squares slope for a physical law with a known zero intercept.
export function throughOrigin<T>(
  rows: T[],
  x: (row: T) => number,
  y: (row: T) => number,
) {
  const xx = rows.reduce((sum, r) => sum + x(r) ** 2, 0);
  if (!(xx > 0)) throw Error("The fit needs a nonzero input.");
  return rows.reduce((sum, r) => sum + x(r) * y(r), 0) / xx;
}
export function rmsError<T>(rows: T[], error: (row: T) => number) {
  if (!rows.length) throw Error("No observations to test.");
  return Math.sqrt(rows.reduce((s, r) => s + error(r) ** 2, 0) / rows.length);
}
