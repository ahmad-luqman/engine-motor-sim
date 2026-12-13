import type { Params } from "./catalog";
import { numeric } from "./setup";
export type RoadEdit = {
  time_s: number;
  throttle_pct: number;
  cooling_W_m2K: number;
};
export type RoadPlan = {
  ratio: number;
  grade: number;
  trip: number;
  wall: number;
  edits: RoadEdit[];
};
export type RoadInput = { initial: Params; plan: RoadPlan };
export const comparisonRatio = (ratio: number) => (ratio === 8 ? 5 : 8);
export const roadDefaults = (wall = 25): RoadPlan => ({
  ratio: 5,
  grade: 0,
  trip: 0,
  wall,
  edits: [],
});
export const vehicle = {
  mass_kg: 1400,
  radius_m: 0.31,
  efficiency: 0.93,
  dragArea_m2: 0.65,
  density_kg_m3: 1.18,
  rolling: 0.012,
  gravity_m_s2: 9.80665,
  start_kmh: 40,
  target_kmh: 80,
  maxTime_s: 60,
  step_s: 0.02,
};

export function checkCrown(value: number) {
  if (!(value >= -60 && value <= 2500))
    throw Error("Initial piston temperature must be −60 to 2,500 °C.");
  return value;
}

export function validateRoad(plan: RoadPlan) {
  const { ratio, grade, trip, wall, edits } = plan;
  if (!(ratio >= 2 && ratio <= 14)) throw Error("Overall ratio must be 2–14.");
  if (!(grade >= 0 && grade <= 20)) throw Error("Uphill grade must be 0–20%.");
  if (!(trip === 0 || (trip >= 100 && trip <= 1000)))
    throw Error("Use trip=0 for a pull or a distance of 100–1,000 m.");
  checkCrown(wall);
  let last = 0;
  if (edits.length > 20) throw Error("Use at most 20 timed edits.");
  for (const { time_s: t, throttle_pct: u, cooling_W_m2K: h } of edits) {
    if (!(t > last && t < vehicle.maxTime_s))
      throw Error("Edits must have increasing times between 0 and 60 s.");
    if (!Number.isInteger(u) || u < 0 || u > 100)
      throw Error("Timed throttle must be an integer from 0 to 100%.");
    if (h % 10 !== 0 || h < 100 || h > 2000)
      throw Error("Timed cooling must be 100–2,000 W/m²K in steps of 10.");
    last = t;
  }
  return plan;
}

export function readRoad(query: URLSearchParams, ambient: number) {
  const plan = roadDefaults(ambient);
  for (const key of ["ratio", "grade", "trip", "wall"] as const) {
    if (query.has(key)) plan[key] = numeric(key, query.get(key)!);
    query.delete(key);
  }
  if (query.has("edits")) {
    plan.edits = query
      .get("edits")!
      .split(",")
      .map((edit) => {
        const values = edit.split(":");
        if (values.length !== 3)
          throw Error("Expected edits=time_s:throttle_pct:cooling_W_m2K");
        const [time_s, throttle_pct, cooling_W_m2K] = values.map((v) =>
          numeric("edits", v),
        );
        return { time_s, throttle_pct, cooling_W_m2K };
      });
    query.delete("edits");
  }
  return validateRoad(plan);
}
export function writeRoad(query: URLSearchParams, plan: RoadPlan, prefix = "") {
  validateRoad(plan);
  for (const key of ["ratio", "grade", "trip", "wall"] as const)
    query.set(prefix + key, String(plan[key]));
  if (plan.edits.length)
    query.set(
      prefix + "edits",
      plan.edits
        .map((e) => [e.time_s, e.throttle_pct, e.cooling_W_m2K].join(":"))
        .join(","),
    );
}
