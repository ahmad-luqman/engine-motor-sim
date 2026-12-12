import { type Machine, type Params, electric } from "./catalog";
import type { Frame } from "./bench";
import {
  candidates,
  warm,
  radiation,
  body,
  type Boundary,
  type Material,
} from "./materials";
import { motor } from "./electric";

// One-dimensional finite volumes per square metre. Adjacent cell centres
// exchange k/dx. Each face adds the half cell resistance to its fluid film.
// Factor the tridiagonal backward Euler matrix once for a fixed time step.
export function slab(
  wall: Boundary,
  metal: Material,
  cells: number,
  dt: number,
  start: number,
) {
  const dx = wall.thickness / cells,
    link = metal.k / dx,
    cap = (metal.rho * metal.cp * dx) / dt;
  const film = (h: number) => 1 / (1 / h + 0.5 / link);
  const hot = film(wall.h),
    cold = film(wall.g);
  const T = new Float64Array(cells).fill(start);
  const inverse = new Float64Array(cells),
    last = cells - 1;
  for (let i = 0; i < cells; i++) {
    const diagonal = cap + (i ? link : hot) + (i < last ? link : cold);
    inverse[i] = 1 / (diagonal - (i ? link * link * inverse[i - 1] : 0));
  }
  return {
    step() {
      for (let i = 0; i < cells; i++) {
        const rhs =
          cap * T[i] +
          (i ? link * T[i - 1] : hot * wall.hot) +
          (i === last ? cold * wall.cold : 0);
        T[i] = rhs * inverse[i];
      }
      for (let i = last - 1; i >= 0; i--) T[i] += inverse[i] * link * T[i + 1];
    },
    state() {
      const into = hot * (wall.hot - T[0]),
        out = cold * (T[last] - wall.cold);
      return {
        temp: T.reduce((a, b) => a + b) / cells,
        face: T[0] + into / (2 * link),
        back: T[last] - out / (2 * link),
        heatIn: into * wall.area,
        heatOut: out * wall.area,
        layers: Array.from(T),
      };
    },
  };
}

export function compareAtPoint(
  m: Machine,
  p: Params,
  f: Pick<Frame, "body" | "r">,
  seconds: number,
) {
  const samples = 180,
    steps = Math.ceil(seconds / samples / 0.1);
  const dt = seconds / (samples * steps);
  return candidates(m).map((metal, material) => {
    const q = { ...p, material };
    let temp = f.body.temp;
    const fixed = body(m, q, f.r, temp, 0, temp);
    const panel = fixed.wall && slab(fixed.wall, metal, 16, dt, temp);
    let patch = f.r.space ? fixed : undefined;
    let electrical = electric(m) ? motor(m, q, f.r.rpm, temp) : undefined;
    const rows = Array.from({ length: samples + 1 }, (_, index) => {
      if (index)
        for (let j = 0; j < steps; j++) {
          if (panel) panel.step();
          if (f.r.space) {
            patch = radiation(q, f.r.space.flux, metal, temp, dt);
            temp = patch.temp;
          }
          if (electrical) {
            temp = warm(
              temp,
              p.ambient + electrical.heat / p.cool,
              dt,
              fixed.tau,
            );
            electrical = motor(m, q, f.r.rpm, temp);
          }
        }
      const solution = panel?.state();
      if (solution) temp = solution.temp;
      const growth = (fixed.length * metal.alpha * (temp - 20)) / 1000;
      return {
        time: (seconds * index) / samples,
        temp,
        face: solution?.face ?? temp,
        back: solution?.back ?? temp,
        layers: solution?.layers ?? [],
        heatIn: solution?.heatIn ?? patch?.heatIn ?? electrical!.heat,
        heatOut:
          solution?.heatOut ?? patch?.heatOut ?? p.cool * (temp - p.ambient),
        resistance: electrical?.field?.resistance,
        torque: electrical?.torque,
        growth,
        clearance:
          fixed.clearance === undefined
            ? undefined
            : fixed.clearance + fixed.growth - growth,
      };
    });
    return { metal, rows };
  });
}

export function materialTable(data: ReturnType<typeof compareAtPoint>) {
  return data.flatMap(({ metal, rows }) =>
    rows.map((row) => ({
      material: metal.name,
      time_s: row.time,
      bulk_C: row.temp,
      growth_um: row.growth,
      absorbed_W: row.heatIn,
      rejected_W: row.heatOut,
      ...(row.resistance !== undefined
        ? { resistance_ohm: row.resistance, torque_Nm: row.torque }
        : {
            face_C: row.face,
            back_C: row.back,
            ...(row.clearance !== undefined
              ? { clearance_um: row.clearance }
              : {}),
            ...Object.fromEntries(
              row.layers.map((v, i) => ["cell" + (i + 1) + "_C", v]),
            ),
          }),
    })),
  );
}
