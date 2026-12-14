import { knockOnset } from "../benches/knock-onset";
import { boostResponse } from "../benches/boost-response";
import { spoolResponse } from "../benches/spool-response";
import { valveTiming } from "../benches/valve-timing";
import type { Bench } from "../types";

export const physics: Bench[] = [
  boostResponse,
  knockOnset,
  valveTiming,
  spoolResponse,
];
