import { getMachine, type Params } from "./catalog";
import { compareMeasurements } from "./measurements";
import type { Metric } from "./mapSpec";
import { operatingMap } from "./maps";
import { roadRun } from "./road";
import { comparisonRatio, type RoadPlan } from "./roadPlan";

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
export type MeasureJob = {
  kind: "measure";
  id: string;
  p: Params;
  metric: Metric;
  winding?: number;
  csv: string;
};
export type Job = RoadJob | MapJob | MeasureJob;

export function runBatch(job: Job) {
  const m = getMachine(job.id);
  if (job.kind === "measure")
    return {
      kind: job.kind,
      report: compareMeasurements(m, job.p, job.metric, job.csv, job.winding),
    };
  if (job.kind === "map")
    return {
      kind: job.kind,
      grid: operatingMap(m, job.p, job.winding),
      drive: job.road ? roadRun(m, job.p, job.road) : undefined,
    };
  const ratio = comparisonRatio(job.plan.ratio);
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
