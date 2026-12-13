import { type Machine, type Params, piston, offset } from "./catalog";
import { flywheel } from "./flywheel";
import { steamTrace } from "./steam";
import { materialInertia } from "./materials";
import { type Result, mod, rad, rpmRad } from "./common";
// Reconstruct the periodic component of flywheel energy from the closed work integral.
// This overlays cycle ripple on the bench's slower cycle-averaged load response.
export function cycleWheel(m: Machine, p: Params, r: Result) {
  const n = r.cycle.length - 1;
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
  const inertia = (p.inertia ?? 0.48) + materialInertia(m, p);
  return flywheel(
    torque.map((t) => t - mean + r.torque),
    r.rpm,
    inertia,
    n,
  );
}
export function cycleTrace(m: Machine, p: Params, r: Result) {
  if (r.steam?.mine) return [];
  if (r.steam) return steamTrace(m, p, r.rpm, r.torque);
  if (r.cycle.length < 2) return [];
  const wheel = cycleWheel(m, p, r);
  return wheel.torque.map((net, i) => {
    const rpm = wheel.speed[i];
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
