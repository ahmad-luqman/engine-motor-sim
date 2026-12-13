import { combinedCycle } from "../benches/combined-cycle";
import { energyExergy } from "../benches/energy-exergy";
import { hybridAssistRegen } from "../benches/hybrid-assist-regen";
import { mysteryFault } from "../benches/mystery-fault";
import { satelliteEclipse } from "../benches/satellite-eclipse";
import { turbineGenerator } from "../benches/turbine-generator";
import type { Bench } from "../types";

export const systems: Bench[] = [
  turbineGenerator,
  hybridAssistRegen,
  combinedCycle,
  energyExergy,
  satelliteEclipse,
  mysteryFault,
];
