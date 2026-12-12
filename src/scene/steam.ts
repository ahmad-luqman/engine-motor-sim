import type { Machine, Params } from "../sim/catalog";
import type { Rig, View } from "./parts";
import { foundry } from "./foundry";
import { beamEngine } from "./beamEngine";
import { newcomen } from "./newcomen";
import { locomotive } from "./locomotive";
import { marine } from "./marine";
import { axialSteam } from "./steamTurbine";
export function steamRig(m: Machine, p: Params, v: View): Rig {
  const w = foundry(m, p, v);
  switch (m.kind) {
    case "newcomen":
      return newcomen(w, p);
    case "beam":
      return beamEngine(w);
    case "steamTurbine":
      return axialSteam(w);
    case "marine":
      return marine(w, p);
    default:
      return locomotive(w);
  }
}
