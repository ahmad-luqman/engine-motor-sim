import { economyLine } from "../benches/economy-line";
import { engineMounts } from "../benches/engine-mounts";
import { standingStart } from "../benches/standing-start";
import type { Bench } from "../types";

export const loads: Bench[] = [standingStart, engineMounts, economyLine];
