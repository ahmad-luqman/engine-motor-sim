import { crossflowTurbine } from "../benches/crossflow-turbine";
import { francisTurbine } from "../benches/francis-turbine";
import { kaplanTurbine } from "../benches/kaplan-turbine";
import { peltonWheel } from "../benches/pelton-wheel";
import { wellsTurbine } from "../benches/wells-turbine";
import { windCalibration } from "../benches/wind-calibration";
import { windTurbine } from "../benches/wind-turbine";
import type { Bench } from "../types";

export const turbines: Bench[] = [
  peltonWheel,
  crossflowTurbine,
  francisTurbine,
  kaplanTurbine,
  windTurbine,
  windCalibration,
  wellsTurbine,
];
