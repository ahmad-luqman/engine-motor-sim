// NIST Chemistry WebBook (Chase, 1998), gas-phase Shomate coefficients.
// Use only the common 500–1200 K interval. This is a pure reference sample
// in the gas's rest frame. Its microscopic speeds are not bulk flow speeds.
export const species = [
  {
    name: "Water vapor",
    formula: "H₂O",
    mass: 18.0153,
    id: "C7732185",
    coeff: [
      30.092, 6.832514, 6.793435, -2.53448, 0.082139, -250.881, 223.3967,
      -241.8264,
    ],
  },
  {
    name: "Carbon dioxide",
    formula: "CO₂",
    mass: 44.0095,
    id: "C124389",
    coeff: [
      24.99735, 55.18696, -33.69137, 7.948387, -0.136638, -403.6075, 228.2431,
      -393.5224,
    ],
  },
  {
    name: "Nitrogen",
    formula: "N₂",
    mass: 28.0134,
    id: "C7727379",
    coeff: [
      19.50583, 19.88705, -8.598535, 1.369784, 0.527601, -4.935202, 212.39, 0,
    ],
  },
] as const;
export const R = 8.31446261815324;

export function gasSample(gas: number, T: number) {
  if (!species[gas] || !(T >= 500 && T <= 1200))
    throw new RangeError("The sample must use a listed gas at 500–1200 K");
  const {
    mass,
    coeff: [a, b, c, d, e, f, g, h],
  } = species[gas];
  const t = T / 1000;
  const cp = a + b * t + c * t ** 2 + d * t ** 3 + e / t ** 2;
  const enthalpy =
    a * t +
    (b * t ** 2) / 2 +
    (c * t ** 3) / 3 +
    (d * t ** 4) / 4 -
    e / t +
    f -
    h;
  const entropy =
    a * Math.log(t) +
    b * t +
    (c * t ** 2) / 2 +
    (d * t ** 3) / 3 -
    e / (2 * t ** 2) +
    g;
  const variance = (1000 * R * T) / mass;
  return {
    gas,
    T,
    mass,
    cp,
    cv: cp - R,
    enthalpy,
    entropy,
    gamma: cp / (cp - R),
    mode: Math.sqrt(2 * variance),
    mean: Math.sqrt((8 * variance) / Math.PI),
    rms: Math.sqrt(3 * variance),
    translation: (1.5 * R * T) / 1000,
  };
}
export type GasSample = ReturnType<typeof gasSample>;

// Maxwell speed density per (m/s). The three velocity components have
// the same variance, and their mean vector is zero in this frame.
export function speedDensity(mode: number, v: number) {
  const x = v / mode;
  return v < 0
    ? 0
    : (4 * x * x * Math.exp(-x * x)) / (Math.sqrt(Math.PI) * mode);
}

// Integral of the Maxwell speed density from zero to v. Expanding
// P(3/2, x²) in positive terms avoids cancellation near zero.
export function fractionBelow(mode: number, v: number) {
  if (v <= 0) return 0;
  const x = v / mode;
  if (x >= 6.5) return 1; // omitted tail is below double precision
  const z = x * x;
  let term = 1,
    sum = 1;
  for (let n = 1; n <= 150; n++) {
    term *= z / (n + 1.5);
    sum += term;
    if (term <= sum * Number.EPSILON) break;
  }
  return Math.min(
    1,
    (4 * x ** 3 * Math.exp(-z) * sum) / (3 * Math.sqrt(Math.PI)),
  );
}

export function distribution(T: number) {
  const modes = species.map((_, i) => gasSample(i, T).mode);
  return Array.from({ length: 201 }, (_, i) => {
    const speed_m_s = i * 20;
    const [H2O, CO2, N2] = modes.map((mode) => speedDensity(mode, speed_m_s));
    const [H2O_below_pct, CO2_below_pct, N2_below_pct] = modes.map(
      (mode) => 100 * fractionBelow(mode, speed_m_s),
    );
    return {
      speed_m_s,
      H2O,
      CO2,
      N2,
      H2O_below_pct,
      CO2_below_pct,
      N2_below_pct,
    };
  });
}
