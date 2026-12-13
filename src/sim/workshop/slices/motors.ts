import { capacitorStartMotor } from "../benches/capacitor-start-motor";
import { hydraulicMotor } from "../benches/hydraulic-motor";
import { ultrasonicMotor } from "../benches/ultrasonic-motor";
import { universalMotor } from "../benches/universal-motor";
import { vaneAirMotor } from "../benches/vane-air-motor";
import { woundFieldSynchronous } from "../benches/wound-field-synchronous";
import type { Bench } from "../types";

export const motors: Bench[] = [
  universalMotor,
  capacitorStartMotor,
  woundFieldSynchronous,
  ultrasonicMotor,
  hydraulicMotor,
  vaneAirMotor,
];
