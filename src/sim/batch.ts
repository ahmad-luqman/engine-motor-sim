import { getMachine, type Params } from "./catalog";
import { roadRun } from "./road";
import type { RoadPlan } from "./roadPlan";

export type RoadJob = {
  kind: "road";
  id: string;
  p: Params;
  plan: RoadPlan;
  compare: boolean;
};
export type Job = RoadJob;

export function runBatch(job: Job) {
  const m = getMachine(job.id);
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
