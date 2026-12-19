import type { Control, Params, Section } from "../catalog";
export type { Control, Params, Section };

// A workshop bench is a headless experiment. The same object feeds the
// browser panel, the command line and the unit tests. Nothing here may
// import React, Three.js or the DOM.

export type Tone =
  | "metal"
  | "dark"
  | "accent"
  | "hot"
  | "cool"
  | "fluid"
  | "gas"
  | "force"
  | "field"
  | "good"
  | "muted";

export type Vec = [number, number];

// Scene coordinates: x to the right, y up. The visible area is
// −100…100 by −60…60. The renderer flips y and keeps text upright.
export type Shape =
  | {
      type: "path";
      points: Vec[];
      closed?: boolean;
      fill?: Tone;
      stroke?: Tone;
      width?: number;
      dash?: boolean;
      opacity?: number;
    }
  | {
      type: "circle";
      at: Vec;
      r: number;
      fill?: Tone;
      stroke?: Tone;
      width?: number;
      opacity?: number;
    }
  | { type: "arrow"; from: Vec; to: Vec; tone?: Tone; label?: string }
  | {
      type: "text";
      at: Vec;
      text: string;
      tone?: Tone;
      size?: number;
      anchor?: "start" | "middle" | "end";
    };

export type Reading = {
  label: string;
  value: number;
  unit: string;
  digits?: number;
};

// A physics check is evaluated at the current settings. Every check must
// pass at the defaults and across each control's range.
export type Check = { claim: string; pass: boolean; detail: string };

export type Plot = {
  title: string;
  axis: string; // x label including its unit, e.g. "Flow (L/s)"
  unit: string; // y unit
  lines: {
    label: string;
    dots?: boolean;
    points: { x: number; y: number }[];
  }[];
  marker?: { x: number; label: string };
};

export type Output = {
  readings: Reading[];
  warning?: string;
};

export const families = [
  "Pumps",
  "Turbines and compressors",
  "Motors and drives",
  "Heat engines and cycles",
  "Propulsion",
  "Power systems",
  "Marine",
  "Diagnosis",
] as const;
export type Family = (typeof families)[number];

export type Bench = {
  id: string; // kebab-case. Used in links and by the CLI.
  name: string;
  family: Family;
  question: string; // what the learner should be able to answer afterwards
  summary: string; // what to try, in one or two sentences
  source: { label: string; url: string };
  sourceFor?: (p: Params) => Bench["source"];
  companion?: string; // another Workshop bench
  related?: string; // a 3D preset to open next, by catalog id
  cyclePeriod?: (p: Params) => number; // seconds per illustrated cycle at this setting
  period_s?: number; // seconds per animation cycle at 1× (default 4)
  limits: string[]; // what the model leaves out
  controls: (Section & { visible?: (p: Params) => boolean })[];
  solve(p: Params): Output;
  plots(p: Params): Plot[]; // one to three
  draw(p: Params, phase: number): Shape[]; // phase in [0, 1)
  checks(p: Params): Check[];
  predict?: Prediction;
};

// A guided question on a bench. The learner picks an answer, then the test
// applies one control change. The verdict is computed from solve() before
// and after that change, so it holds for whatever settings are current.
export type Prediction = {
  question: string;
  choices: { id: string; label: string }[];
  test: { label: string; apply: (p: Params) => Params };
  // Settings at which the question has no clear answer, such as the test
  // control already at its limit, return a note instead of asking.
  unready?: (p: Params) => string | undefined;
  answer(before: Params, after: Params): { id: string; explain: string };
};

// The value of a reading by label, for prediction answers and tests.
export function reading(output: Output, label: string) {
  const r = output.readings.find((x) => x.label === label);
  if (!r) throw new Error("No reading " + label);
  return r.value;
}

export type BenchSummary = Pick<
  Bench,
  "id" | "name" | "family" | "question" | "related" | "companion"
> & { slice: string };

export const benchDefaults = (b: Bench): Params =>
  Object.fromEntries(
    b.controls.flatMap((s) => s.items.map((c) => [c.key, c.value])),
  );

export const control = (
  key: string,
  label: string,
  value: number,
  min: number,
  max: number,
  unit = "",
  step = 1,
  options?: string[],
): Control => ({ key, label, value, min, max, unit, step, options });

export const choice = (
  key: string,
  label: string,
  options: string[],
  value = 0,
) => control(key, label, value, 0, options.length - 1, "", 1, options);

export function near(a: number, b: number, relative = 1e-9, absolute = 1e-12) {
  return (
    Math.abs(a - b) <= absolute + relative * Math.max(Math.abs(a), Math.abs(b))
  );
}

export const check = (claim: string, pass: boolean, detail: string): Check => ({
  claim,
  pass,
  detail,
});
