import { cycloidalPropeller } from "../benches/cycloidal-propeller";
import { electrodynamicTether } from "../benches/electrodynamic-tether";
import { flappingWing } from "../benches/flapping-wing";
import { flettnerRotor } from "../benches/flettner-rotor";
import { propellerStand } from "../benches/propeller-stand";
import { waterjet } from "../benches/waterjet";
import type { Bench } from "../types";

export const propulsion: Bench[] = [
  propellerStand,
  waterjet,
  cycloidalPropeller,
  flettnerRotor,
  flappingWing,
  electrodynamicTether,
];
