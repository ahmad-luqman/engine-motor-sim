import { evaluate } from "./bench";
import type { Machine, Params } from "./catalog";
import { rpmRad } from "./common";
import type { ShaftLoad } from "./load";
import { body, materialInertia } from "./materials";
import { experiments } from "./registry";
import { vehicle, validateRoad, type RoadPlan } from "./roadPlan";

export type RoadStatus =
  | "complete"
  | "speed limit"
  | "unreachable"
  | "short trip"
  | "time limit"
  | "cannot cruise";
export const roadExplanation: Record<RoadStatus, string> = {
  complete: "Reached 80 km/h.",
  "speed limit": "The gear would exceed rated shaft speed before 80 km/h.",
  unreachable: "Available wheel force cannot overcome the road load.",
  "short trip": "The route ends before the car can reach 80 km/h.",
  "time limit": "The run reached the 60 s time limit.",
  "cannot cruise":
    "No steady throttle can hold 80 km/h under these conditions.",
};

// A locked gear maps vehicle speed v to shaft speed kv. Transmission
// efficiency applies to the power remaining after shaft acceleration.
// Choose its reciprocal when a decelerating vehicle drives the shaft.
function roadLoad(
  v: number,
  k: number,
  grade: number,
  J: number,
  torque: number,
  transferred_J: number,
) {
  const {
    mass_kg: m,
    efficiency: eta,
    gravity_m_s2: g,
    rolling,
    density_kg_m3,
    dragArea_m2,
  } = vehicle;
  const resistance =
    m * g * (rolling * Math.cos(grade) + Math.sin(grade)) +
    0.5 * density_kg_m3 * dragArea_m2 * v * v;
  const factor = m * torque + J * k * resistance >= 0 ? eta : 1 / eta;
  const load: ShaftLoad = {
    speed_rad_s: k * v,
    opposing_Nm: resistance / (factor * k),
    reflected_kg_m2: m / (factor * k * k),
    transferred_J,
  };
  const acceleration =
    (torque - load.opposing_Nm) / ((J + load.reflected_kg_m2) * k);
  const shaftForce = (torque - J * k * acceleration) * k;
  const wheel = shaftForce * factor;
  return { load, acceleration, resistance, wheel, loss: shaftForce - wheel };
}

export function roadRun(m: Machine, p: Params, plan: RoadPlan) {
  if (!experiments(m).road)
    throw Error("A four-stroke bench engine is required for a road run.");
  validateRoad(plan);
  const { radius_m, mass_kg, start_kmh, target_kmh, maxTime_s, step_s } =
    vehicle;
  const J = p.inertia + materialInertia(m, p);
  const v0 = start_kmh / 3.6,
    target = target_kmh / 3.6,
    k = plan.ratio / radius_m,
    hill = Math.atan(plan.grade / 100);
  let q = { ...p },
    wall = plan.wall;
  let t = 0,
    v = v0,
    distance = 0,
    fuel = 0,
    work = 0,
    road = 0,
    loss = 0,
    transferred = 0,
    nextEdit = 0;
  function point(speed: number, throttle = q.throttle) {
    const r = evaluate(m, { ...q, throttle }, (k * speed) / rpmRad);
    return { r, ...roadLoad(speed, k, hill, J, r.torque, transferred) };
  }
  function sample({ load, r, wheel, resistance }: ReturnType<typeof point>) {
    const delta = (v * v - v0 * v0) / 2;
    const shaft = J * k * k * delta,
      car = mass_kg * delta;
    return {
      time_s: t,
      speed_kmh: v * 3.6,
      rpm: r.rpm,
      throttle_pct: q.throttle,
      cooling_W_m2K: q.cooling,
      wheel_N: wheel,
      road_N: resistance,
      torque_Nm: r.torque,
      power_kW: r.power / 1000,
      fuel_g: fuel * 1000,
      distance_m: distance,
      elevation_m: distance * Math.sin(hill),
      crown_C: wall,
      ...load,
      work_J: work,
      vehicle_J: car,
      shaft_J: shaft,
      road_J: road,
      transmission_J: loss,
      residual_J: work - car - shaft - road - loss,
    };
  }
  const rows: ReturnType<typeof sample>[] = [];
  const finish = (status: RoadStatus) => ({ status, rows, applied: nextEdit });
  if ((k * target) / rpmRad > m.limit) return finish("speed limit");
  let now = point(v);
  rows.push(sample(now));
  let cruise = false;
  while (t < maxTime_s - 1e-9) {
    if (!cruise && now.acceleration <= 1e-8 && nextEdit === plan.edits.length)
      return finish("unreachable");
    let dt = Math.min(
      step_s,
      maxTime_s - t,
      (plan.edits[nextEdit]?.time_s ?? Infinity) - t,
    );
    const wasCruising = cruise;
    let mid = now;
    let nextV = v;
    if (cruise) {
      dt = Math.min(dt, (plan.trip - distance) / v);
    } else {
      // Solve the midpoint velocity. Shorten the final step to hit the
      // speed, stop or distance boundary without rounding elapsed time.
      const cap = dt;
      for (let i = 0; i < 8; i++) {
        const a = mid.acceleration;
        dt = cap;
        if (a > 0) dt = Math.min(dt, (target - v) / a);
        if (a < 0) dt = Math.min(dt, -v / a);
        if (plan.trip && v * dt + (a * dt * dt) / 2 > plan.trip - distance) {
          const ds = plan.trip - distance;
          dt = (2 * ds) / (v + Math.sqrt(Math.max(0, v * v + 2 * a * ds)));
        }
        nextV = v + a * dt;
        const centre = (v + nextV) / 2;
        if (Math.abs(centre - mid.load.speed_rad_s / k) < 1e-10) break;
        mid = point(centre);
      }
    }
    const ds = ((v + nextV) * dt) / 2;
    t += dt;
    distance += ds;
    fuel += mid.r.fuel * dt;
    wall = body(m, q, mid.r, wall, dt, wall).temp;
    work += mid.r.torque * k * ds;
    road += mid.resistance * ds;
    transferred += mid.wheel * ds;
    loss += mid.loss * ds;
    v = nextV;
    const edit = plan.edits[nextEdit];
    if (edit && t >= edit.time_s - 1e-10) {
      nextEdit++;
      q.cooling = edit.cooling_W_m2K;
      if (!cruise) q.throttle = edit.throttle_pct;
    }
    if (
      v >= target - 1e-9 &&
      plan.trip &&
      !cruise &&
      distance < plan.trip - 1e-8
    ) {
      let lo = 0,
        hi = 100;
      if (
        point(target, lo).acceleration > 0 ||
        point(target, hi).acceleration < 0
      ) {
        rows.push(sample(point(v)));
        return finish("cannot cruise");
      }
      for (let i = 0; i < 45; i++) {
        const guess = (lo + hi) / 2;
        if (point(target, guess).acceleration > 0) hi = guess;
        else lo = guess;
      }
      q.throttle = (lo + hi) / 2;
      cruise = true;
    }
    now = wasCruising
      ? { ...mid, load: { ...mid.load, transferred_J: transferred } }
      : point(v);
    rows.push(sample(now));
    if (v < 1e-7) return finish("unreachable");
    const atSpeed = v >= target - 1e-9;
    if (plan.trip ? distance >= plan.trip - 1e-8 : atSpeed)
      return finish(atSpeed ? "complete" : "short trip");
  }
  return finish("time limit");
}
export type RoadRun = ReturnType<typeof roadRun>;
export type RoadSample = RoadRun["rows"][number];

// Keep the actual governor command and thermal state, even if the sample
// lies between two settings on a manual slider or a map.
export function roadPoint(p: Params, row: RoadSample) {
  const controls: Params = {
    ...p,
    throttle: row.throttle_pct,
    cooling: row.cooling_W_m2K,
  };
  return {
    p: controls,
    rpm: row.rpm,
    crown: row.crown_C,
  };
}

export function roadIndex(run: RoadRun, time: number) {
  let lo = 0,
    hi = run.rows.length;
  while (hi - lo > 1) {
    const mid = (hi + lo) >> 1;
    if (run.rows[mid].time_s <= time + 1e-9) lo = mid;
    else hi = mid;
  }
  return lo;
}
