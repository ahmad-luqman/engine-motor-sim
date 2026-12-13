import { freePiston } from "../benches/free-piston";
import { opposedPiston } from "../benches/opposed-piston";
import { stirlingLinkages } from "../benches/stirling-linkages";
import { twoStroke } from "../benches/two-stroke";
import type { Bench } from "../types";

export const pistons: Bench[] = [
  twoStroke,
  opposedPiston,
  stirlingLinkages,
  freePiston,
];
