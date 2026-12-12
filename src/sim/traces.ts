import { type Machine, type Params, piston, offset } from "./catalog";
import { steamTrace } from "./steam";
import { materialInertia } from "./materials";
import { type Result, mod, rad, rpmRad } from "./common";
// Reconstruct the periodic component of flywheel energy from the closed work integral.
// This overlays cycle ripple on the bench's slower cycle-averaged load response.
export function cycleTrace(m: Machine, p: Params, r: Result) {
  if (r.steam?.mine) return [];
  if (r.steam) return steamTrace(m, p, r.rpm, r.torque);
  const n = r.cycle.length - 1;
  if (n < 1) return [];
  const count = m.kind === "rotary" ? m.n * 3 : piston(m) ? m.n : 1;
  const torque = Array.from({ length: n }, (_, a) => {
    let t = 0;
    for (let j = 0; j < count; j++) {
      const idx = mod(
        a - (m.kind === "rotary" ? (j * 360) / m.n : Math.round(offset(m, j))),
        n,
      );
      const cycle = r.cylinders?.[j] ?? r.cycle;
      const prev = cycle[mod(idx - 1, n)],
        next = cycle[(idx + 1) % n];
      t +=
        ((cycle[idx].pressure - (p.pressure ?? 1.01325) * 1e5) *
          (next.volume - prev.volume)) /
        (2 * rad);
    }
    return t;
  });
  const mean = torque.reduce((a, b) => a + b, 0) / n;
  let energy = 0;
  const variation = torque.map((t) => (energy += (t - mean) * rad));
  const inertia = (p.inertia ?? 0.48) + materialInertia(m, p);
  const avg = variation.reduce((a, b) => a + b, 0) / n;
  return torque.map((t, i) => {
    const rpm = r.rpm
      ? Math.sqrt(
          Math.max(
            0,
            (r.rpm * rpmRad) ** 2 + (2 * (variation[i] - avg)) / inertia,
          ),
        ) / rpmRad
      : 0;
    const net = t - mean + r.torque;
    return {
      x: i,
      rpm,
      torque: net,
      power: (rpm * rpmRad * net) / 1000,
      pressure: r.cycle[i].pressure / 1e5,
      temp: r.cycle[i].temp,
      volume: r.cycle[i].volume * 1e6,
    };
  });
}
