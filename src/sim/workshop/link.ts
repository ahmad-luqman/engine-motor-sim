import type { Bench } from "./types";

// Workshop links live beside preset links: #lab opens the index and
// #lab/<id>?v=1&key=value a bench. This module stays free of bench code
// so the main bundle can route without loading the solvers.
export const labPrefix = "#lab";
export const isLabLink = (hash: string) =>
  hash === labPrefix || hash.startsWith(labPrefix + "/");

// The picker, URL validator and renderer must agree on the available views.
export const has3DModel = (bench: Pick<Bench, "family">) =>
  bench.family === "Marine";
