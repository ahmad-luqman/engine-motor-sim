import type { Control, Machine, Params } from "./catalog";

// Added point masses per cylinder. The pin lies at half stroke. The
// equivalent counterweight lies opposite it in the same axial plane.
export const weightControls = [
  {
    key: "pinMass",
    label: "Rotating pin mass",
    unit: "g",
    value: 0,
    min: 0,
    max: 1000,
    step: 1,
  },
  {
    key: "cwMass",
    label: "Counterweight mass",
    unit: "g",
    value: 0,
    min: 0,
    max: 1500,
    step: 1,
  },
  {
    key: "cwRadius",
    label: "Counterweight radius",
    unit: "mm",
    value: 40,
    min: 10,
    max: 75,
    step: 1,
  },
] satisfies (Control & { key: "pinMass" | "cwMass" | "cwRadius" })[];
export type Weights = Record<(typeof weightControls)[number]["key"], number>;
export const noWeights: Weights = { pinMass: 0, cwMass: 0, cwRadius: 40 };

export function checkedWeight(key: keyof Weights, value: number) {
  const c = weightControls.find((item) => item.key === key)!;
  if (!Number.isInteger(value) || value < c.min || value > c.max)
    throw Error(
      `${key} must be an integer from ${c.min} to ${c.max} ${c.unit}.`,
    );
  return value;
}
export function rotatingMasses(
  m: Machine,
  p: Params,
  weights: Weights = noWeights,
) {
  for (const { key } of weightControls) checkedWeight(key, weights[key]);
  const pin = weights.pinMass / 1000,
    counter = weights.cwMass / 1000;
  const radius = p.stroke / 2000,
    eccentricity = weights.cwRadius / 1000;
  // The mass moments subtract in the force vector. Both contribute to J.
  const unbalance_kgm = pin * radius - counter * eccentricity;
  const added_kgm2 = m.n * (pin * radius ** 2 + counter * eccentricity ** 2);
  return { unbalance_kgm, added_kgm2 };
}
