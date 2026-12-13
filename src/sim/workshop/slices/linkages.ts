import { exlink } from "../benches/exlink";
import { radialEngine } from "../benches/radial-engine";
import { scrollCompressor } from "../benches/scroll-compressor";
import { variableCompression } from "../benches/variable-compression";
import type { Bench } from "../types";

export const linkages: Bench[] = [
  exlink,
  variableCompression,
  radialEngine,
  scrollCompressor,
];
