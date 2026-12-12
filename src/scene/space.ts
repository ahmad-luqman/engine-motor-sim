import { type Machine, type Params, gasLab } from "../sim/catalog";
import type { Rig, View } from "./parts";
import { spacecraft } from "./spaceParts";
import { gasExhibit } from "./spaceGas";
import { xenonProbe } from "./spaceElectric";
import { lightSail } from "./spaceSail";

export function spaceRig(m: Machine, p: Params, v: View): Rig {
  const s = spacecraft(m, p, v);
  const exhibit = gasLab(m)
    ? gasExhibit(s, m)
    : m.kind === "sail"
      ? lightSail(s)
      : xenonProbe(s, m);
  return { root: s.root, labels: s.labels, ...exhibit };
}
