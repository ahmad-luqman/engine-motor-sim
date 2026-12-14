// Offline isobars. Pressure in MPa, T in K, h in kJ/kg, s and cp in kJ/(kg K),
// density in kg/m³. The table generator checks the cubic and both derivatives
// against CoolProp at three positions inside every accepted interval.
import co2 from "./data/co2-isobars.json";
import he from "./data/helium-isobars.json";

export type GasState = {
  T: number;
  h: number;
  s: number;
  cp: number;
  rho: number;
  MPa: number;
};
type Column = 0 | 1 | 2;
type Row = number[];

function segment(nodes: Row[], key: Column, value: number) {
  let a = 0,
    b = nodes.length - 1;
  if (
    !Number.isFinite(value) ||
    value < nodes[a][key] - 1e-9 ||
    value > nodes[b][key] + 1e-9
  )
    throw Error("State outside the tabulated real-gas range.");
  while (b - a > 1) {
    const i = (a + b) >> 1;
    if (nodes[i][key] <= value) a = i;
    else b = i;
  }
  return a;
}
function polynomial(
  y0: number,
  y1: number,
  s0: number,
  s1: number,
  dt: number,
) {
  const first = s0 * dt,
    second = 3 * (y1 - y0) - (2 * s0 + s1) * dt,
    third = 2 * (y0 - y1) + (s0 + s1) * dt;
  return {
    value: (u: number) => y0 + u * (first + u * (second + u * third)),
    slope: (u: number) => first + u * (2 * second + 3 * u * third),
  };
}

export function isobar(MPa: number, nodes: Row[]) {
  const intervals = nodes.slice(1).map((b, i) => {
    const a = nodes[i],
      dt = b[0] - a[0];
    // dh/dT = cp and ds/dT = cp/T at constant pressure.
    const h = polynomial(a[1], b[1], a[3], b[3], dt);
    const s = polynomial(a[2], b[2], a[3] / a[0], b[3] / b[0], dt);
    const rho = polynomial(a[4], b[4], a[5], b[5], dt);
    return {
      dt,
      h,
      s,
      at: (u: number): GasState => ({
        MPa,
        T: a[0] + u * dt,
        h: h.value(u),
        s: s.value(u),
        rho: rho.value(u),
        cp: h.slope(u) / dt,
      }),
    };
  });
  function at(T: number) {
    const i = segment(nodes, 0, T),
      q = intervals[i];
    return q.at((T - nodes[i][0]) / q.dt);
  }
  function inverse(key: 1 | 2, value: number) {
    const i = segment(nodes, key, value),
      q = intervals[i];
    const field = key === 1 ? q.h : q.s;
    let lo = 0,
      hi = 1,
      u = (value - nodes[i][key]) / (nodes[i + 1][key] - nodes[i][key]);
    for (let j = 0; j < 36; j++) {
      const error = field.value(u) - value;
      if (Math.abs(error) < 1e-11) return q.at(u);
      if (error < 0) lo = u;
      else hi = u;
      const trial = u - error / field.slope(u);
      u = trial > lo && trial < hi ? trial : (lo + hi) / 2;
    }
    throw Error("Gas property inversion did not converge.");
  }
  return {
    MPa,
    temperatures: nodes.map((row) => row[0]),
    at,
    fromH: (h: number) => inverse(1, h),
    fromS: (s: number) => inverse(2, s),
  };
}
export type Isobar = ReturnType<typeof isobar>;

function fluid(table: Record<string, number[][]>) {
  const curves = new Map(
    Object.entries(table).map(([p, rows]) => [
      Number(p),
      isobar(Number(p), rows),
    ]),
  );
  return (MPa: number) => {
    const curve = curves.get(MPa);
    if (!curve) throw Error("Choose a tabulated pressure.");
    return curve;
  };
}
export const carbonDioxide = fluid(co2.MPa);
export const heliumGas = fluid(he.MPa);

// Counterflow exchanger with equal mass flows. At any trial common
// temperature T the hot stream can give h_hot(in) - h_hot(T) while the
// cold stream can take h_cold(T) - h_cold(in). The smallest sum bounds
// the duty, including internal pinches where the heat capacities cross.
// On a union interval this sum is cubic. Check both ends and the real
// roots of its derivative instead of assuming an end pinch.
export function recuperate(
  hot: Isobar,
  cold: Isobar,
  H: GasState,
  C: GasState,
  effectiveness: number,
) {
  if (effectiveness < 0 || effectiveness > 1)
    throw Error("Invalid exchanger effectiveness.");
  if (H.T <= C.T) return { hotOut: H, coldOut: C, q: 0, max: 0, pinchT: C.T };
  const grid = [
    C.T,
    ...new Set(
      [...hot.temperatures, ...cold.temperatures]
        .filter((t) => t > C.T && t < H.T)
        .sort((a, b) => a - b),
    ),
    H.T,
  ];
  let max = Infinity,
    pinchT = 0;
  const sample = (T: number) => {
    const h = hot.at(T),
      c = cold.at(T);
    const limit = H.h - h.h + c.h - C.h;
    if (limit < max) {
      max = limit;
      pinchT = T;
    }
    return { T, limit, slope: c.cp - h.cp };
  };
  let a = sample(grid[0]);
  for (let i = 1; i < grid.length; i++) {
    const b = sample(grid[i]);
    const dt = b.T - a.T;
    if (dt > 1e-7) {
      const dy = (b.limit - a.limit) / dt;
      const A = 3 * (a.slope + b.slope - 2 * dy),
        B = 2 * (3 * dy - 2 * a.slope - b.slope),
        D = B * B - 4 * A * a.slope;
      // Only the positive-curvature root can be a minimum.
      if (D > 0) {
        const u =
          Math.abs(A) < 1e-12
            ? B > 0
              ? -a.slope / B
              : -1
            : (-B + Math.sqrt(D)) / (2 * A);
        if (u > 0 && u < 1) sample(a.T + u * dt);
      }
    }
    a = b;
  }
  const q = max * effectiveness;
  return {
    hotOut: hot.fromH(H.h - q),
    coldOut: cold.fromH(C.h + q),
    q,
    max,
    pinchT,
  };
}
