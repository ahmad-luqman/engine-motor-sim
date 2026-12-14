import { airgapShear } from "../benches/airgap-shear";
import { axialFluxMotor } from "../benches/axial-flux-motor";
import { linearMotor } from "../benches/linear-motor";
import { motorCalibration } from "../benches/motor-calibration";
import { salientPmDrive } from "../benches/salient-pm-drive";
import { stepperMotor } from "../benches/stepper-motor";
import { switchedReluctance } from "../benches/switched-reluctance";
import type { Bench } from "../types";

export const drives: Bench[] = [
  salientPmDrive,
  motorCalibration,
  airgapShear,
  switchedReluctance,
  stepperMotor,
  axialFluxMotor,
  linearMotor,
];
