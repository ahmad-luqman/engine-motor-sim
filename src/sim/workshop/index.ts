import { parseLab, resolveLab } from "./codec";
import type { Bench } from "./types";
import { pumps } from "./slices/pumps";
import { turbines } from "./slices/turbines";
import { linkages } from "./slices/linkages";
import { pistons } from "./slices/pistons";
import { motors } from "./slices/motors";
import { drives } from "./slices/drives";
import { propulsion } from "./slices/propulsion";
import { physics } from "./slices/physics";
import { steam } from "./slices/steam";
import { systems } from "./slices/systems";
import { cycles } from "./slices/cycles";
import { marine } from "./slices/marine";
import { loads } from "./slices/loads";

export { labPrefix, isLabLink } from "./link";
export { encodeLab, encodeVessel, type LabLink } from "./codec";
export { validateBench, plotTable, benchReport } from "./report";

// The CLI and tests use this synchronous registry. Vite derives the search
// index from the same ordered groups, without importing their code in the UI.
// Each key matches a slice filename and its named export.
export const benchGroups = {
  pumps,
  turbines,
  linkages,
  pistons,
  motors,
  drives,
  propulsion,
  physics,
  steam,
  systems,
  cycles,
  loads,
  marine,
};
export const benches: Bench[] = Object.values(benchGroups).flat();
export const benchById = (id: string) => benches.find((b) => b.id === id);

export function decodeLab(fragment: string) {
  const target = parseLab(fragment);
  return resolveLab(target, benchById(target.id), marine);
}
