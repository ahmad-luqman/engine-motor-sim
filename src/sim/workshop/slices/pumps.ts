import { archimedesScrew } from "../benches/archimedes-screw";
import { centrifugalPump } from "../benches/centrifugal-pump";
import { gearPump } from "../benches/gear-pump";
import { hydraulicRam } from "../benches/hydraulic-ram";
import { peristalticPump } from "../benches/peristaltic-pump";
import { swashplatePump } from "../benches/swashplate-pump";
import { pumpCalibration } from "../benches/pump-calibration";
import type { Bench } from "../types";

export const pumps: Bench[] = [
  centrifugalPump,
  pumpCalibration,
  gearPump,
  swashplatePump,
  peristalticPump,
  archimedesScrew,
  hydraulicRam,
];
