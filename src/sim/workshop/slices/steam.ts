import { boilerStorage } from "../benches/boiler-storage";
import { clearanceVolume } from "../benches/clearance-volume";
import { governorMillLoad } from "../benches/governor-mill-load";
import { marinePropellerLoad } from "../benches/marine-propeller-load";
import type { Bench } from "../types";

export const steam: Bench[] = [
  governorMillLoad,
  marinePropellerLoad,
  clearanceVolume,
  boilerStorage,
];
