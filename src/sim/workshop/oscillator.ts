export type Harmonic = { amplitude: number; phase: number };
// A · cos(order × crank angle − phase), by projection over the solver's rows.
export function harmonic(values: number[], order: number): Harmonic {
  let a = 0,
    b = 0;
  values.forEach((v, i) => {
    const angle = (2 * Math.PI * order * i) / 360;
    a += v * Math.cos(angle);
    b += v * Math.sin(angle);
  });
  a *= 2 / values.length;
  b *= 2 / values.length;
  return { amplitude: Math.hypot(a, b), phase: Math.atan2(b, a) };
}

// Steady response of m ẍ + c ẋ + k x = F cos Ωt. Works for a moment on a
// pitch inertia as well. Lengths are in metres or radians.
export function forced(
  force: number,
  mass: number,
  natural_rad_s: number,
  zeta: number,
  forcing_rad_s: number,
) {
  const stiffness = mass * natural_rad_s ** 2;
  const r = natural_rad_s > 0 ? forcing_rad_s / natural_rad_s : 0;
  const through = Math.hypot(1, 2 * zeta * r),
    dynamic = Math.max(1e-12, Math.hypot(1 - r * r, 2 * zeta * r));
  return {
    ratio: r,
    amplitude: force / stiffness / dynamic,
    lag: Math.atan2(2 * zeta * r, 1 - r * r),
    transmitted: (force * through) / dynamic,
    transmissibility: through / dynamic,
    // The transmitted force leads the displacement by this angle.
    lead: Math.atan2(2 * zeta * r, 1),
  };
}
