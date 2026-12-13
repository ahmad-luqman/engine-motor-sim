import { mod, rpmRad } from "./common";

// A periodic drive working against its own average torque. Use the
// endpoint average drive over each sector so the change in kinetic
// energy integrates to zero over the complete angular period.
export function flywheel(
  torque: number[],
  rpm: number,
  inertia: number,
  degrees = 360,
) {
  const n = torque.length;
  if (
    !n ||
    !(degrees > 0) ||
    !(inertia > 0) ||
    rpm < 0 ||
    !Number.isFinite(rpm + degrees + inertia)
  )
    throw Error(
      "A flywheel requires torque samples, positive inertia and period, and nonnegative rpm.",
    );
  const step = (degrees * Math.PI) / 180 / n;
  const mean = torque.reduce((a, b) => a + b, 0) / n;
  let sum = 0;
  const work = torque.map((t, i) => {
    const start = sum;
    sum += step * ((t + torque[(i + 1) % n]) / 2 - mean);
    return start;
  });
  const floor = Math.min(...work);
  const swing = Math.max(...work) - floor;
  // Solve for the energy offset that makes the traversal time agree
  // with the measured bench rpm. Sector acceleration is constant,
  // giving dt = 2 dθ / (ω₁ + ω₂), even when one endpoint is slow.
  const shift = work.map((w) => (2 * (w - floor)) / inertia);
  const period = (base: number) => {
    let time = 0,
      a = Math.sqrt(base + shift[n - 1]);
    for (const offset of shift) {
      const b = Math.sqrt(base + offset);
      time += (2 * step) / (a + b);
      a = b;
    }
    return time;
  };
  const target = degrees / (6 * rpm);
  const continuous = rpm > 0 && period(0) > target;
  let low = 0,
    high = (rpm * rpmRad) ** 2;
  if (continuous) {
    for (let i = 0; i < 44; i++) {
      const mid = (low + high) / 2;
      if (period(mid) > target) low = mid;
      else high = mid;
    }
  }
  // In the absence of a continuous passive rotation, retain the imposed
  // constant-speed trace. Never synthesize jumps through a stopped sector.
  const speed = shift.map((v) =>
    continuous ? Math.sqrt(v + high) / rpmRad : rpm,
  );
  return { torque, mean, swing, work, speed, continuous, rpm, degrees };
}

// Convert an advance at the integrated mean rpm to actual wheel motion.
// Time is expressed as the angle a uniform wheel would cover. Within a
// sector angular velocity is linear in time, and ω² is linear in angle.
export function wheelAngle(
  wheel: ReturnType<typeof flywheel>,
  start: number,
  advance: number,
) {
  const { speed, continuous, rpm, degrees } = wheel;
  if (!continuous || !advance) return mod(start + advance, degrees);
  const sector = degrees / speed.length;
  const u = mod(start, degrees) / sector;
  const i = Math.floor(u),
    fraction = u - i;
  const times = [0];
  for (let j = 0; j < speed.length; j++) {
    times.push(
      times[j] +
        (2 * sector * rpm) / (speed[j] + speed[(j + 1) % speed.length]),
    );
  }
  const a = speed[i],
    b = speed[(i + 1) % speed.length];
  const atStart = Math.sqrt(a * a + fraction * (b * b - a * a));
  const elapsed = (2 * sector * fraction * rpm) / (a + atStart);
  const goal = mod(times[i] + elapsed + advance, times[speed.length]);
  let lo = 0,
    hi = speed.length;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (times[mid] <= goal) lo = mid;
    else hi = mid;
  }
  const dt = goal - times[lo];
  const avg =
    speed[lo] +
    (0.5 * (speed[(lo + 1) % speed.length] - speed[lo]) * dt) /
      (times[lo + 1] - times[lo]);
  return mod(lo * sector + (dt * avg) / rpm, degrees);
}
