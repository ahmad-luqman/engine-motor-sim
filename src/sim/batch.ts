import { getMachine, type Params } from "./catalog";
import { operatingMap } from "./maps";
import { roadRun } from "./road";
import type { RoadPlan } from "./roadPlan";

export type RoadJob = {
  kind: "road";
  id: string;
  p: Params;
  plan: RoadPlan;
  compare: boolean;
};
export type MapJob = {
  kind: "map";
  id: string;
  p: Params;
  winding?: number;
  road?: RoadPlan;
};
export type Job = RoadJob | MapJob;

export function runBatch(job: Job) {
  const m = getMachine(job.id);
  if (job.kind === "map")
    return {
      kind: job.kind,
      grid: operatingMap(m, job.p, job.winding),
      drive: job.road ? roadRun(m, job.p, job.road) : undefined,
    };
  const ratio = job.plan.ratio === 8 ? 5 : 8;
  return {
    kind: job.kind,
    current: roadRun(m, job.p, job.plan),
    reference: job.compare
      ? roadRun(m, job.p, { ...job.plan, ratio })
      : undefined,
    ratio,
  };
}
export type BatchResult = ReturnType<typeof runBatch>;
