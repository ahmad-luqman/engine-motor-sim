import { cryocoolerBench } from "../benches/cryocooler";
import { heatPumpBench } from "../benches/heat-pump";
import { recuperatedMicroturbine } from "../benches/recuperated-microturbine";
import { thermoacousticEngine } from "../benches/thermoacoustic-engine";
import type { Bench } from "../types";

export const cycles: Bench[] = [
  recuperatedMicroturbine,
  thermoacousticEngine,
  heatPumpBench,
  cryocoolerBench,
];
