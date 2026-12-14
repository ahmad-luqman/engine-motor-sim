import type { Params } from "./catalog";
import { clamp, rpmRad } from "./common";

// Equal d/q inductances. Currents and phase voltages are peak values.
// K = pole pairs × magnet flux linkage, w is mechanical rad/s.
export function pmDrive(
  p: Params,
  w: number,
  R: number,
  L: number,
  K: number,
  previousQ?: number,
  dt = 0,
) {
  const E = w * K,
    X = w * p.pairs * L,
    A = R * R + X * X;
  const voltage = p.voltage / Math.sqrt(3),
    limit = p.amps;
  const command = (limit * p.throttle) / 100;
  // First speed where id=0, iq=command touches the voltage boundary.
  const B = K * K + (p.pairs * L * command) ** 2,
    linear = R * command * K;
  const margin = voltage ** 2 - (R * command) ** 2;
  const base =
    margin <= 0
      ? 0
      : margin / (Math.sqrt(linear ** 2 + B * margin) + linear) / rpmRad;

  // Completing the squares in vd²+vq² gives a disk in the current plane.
  const centerD = (-X * E) / A,
    centerQ = (-R * E) / A,
    radius = voltage / Math.sqrt(A);
  function direct(q: number) {
    if (Math.hypot(X * q, E + R * q) <= voltage) return 0;
    if (!p.weakening) return undefined;
    const square = radius ** 2 - (q - centerQ) ** 2;
    if (square < 0) return undefined;
    // The right edge uses the least negative current for this q.
    const d = Math.min(0, centerD + Math.sqrt(square));
    return Math.hypot(d, q) <= limit ? d : undefined;
  }

  // With zero q available, the projection of the two intersecting disks
  // onto the q axis is an interval containing zero. Its ends are generally
  // asymmetric because resistance shifts the voltage circle towards −q.
  function feasibleQ(requested: number) {
    const q = clamp(requested, -limit, limit);
    if (direct(q) !== undefined) return q;
    if (!p.weakening) {
      const root = Math.sqrt(Math.max(0, A * voltage ** 2 - (X * E) ** 2));
      return (Math.sign(q) * root - R * E) / A;
    }
    let inside = 0,
      outside = q;
    for (let i = 0; i < 46; i++) {
      const mid = (inside + outside) / 2;
      if (direct(mid) === undefined) outside = mid;
      else inside = mid;
    }
    return inside;
  }

  const off = command === 0 && Math.abs(previousQ ?? 0) < 1e-8;
  const unavailable = !off && direct(0) === undefined;
  let id = 0,
    iq = 0;
  if (!off && !unavailable) {
    const target = feasibleQ(command);
    // Preserve the sign of stored q current through reversals. If a speed
    // or bus change made the old point infeasible, limit the step too.
    iq =
      previousQ === undefined
        ? target
        : feasibleQ(
            previousQ + (target - previousQ) * -Math.expm1((-dt * R) / L),
          );
    id = p.weakening ? direct(iq)! : 0;
  }
  const vd = R * id - X * iq,
    vq = R * iq + X * id + E;
  return {
    id_A: id,
    iq_A: iq,
    command_A: command,
    limit_A: limit,
    vd_V: vd,
    vq_V: vq,
    phase_V: Math.hypot(vd, vq),
    limit_V: voltage,
    centerD_A: centerD,
    centerQ_A: centerQ,
    radius_A: radius,
    base_rpm: base,
    off,
    unavailable,
    weakening: id < -1e-8,
    limited:
      !unavailable &&
      Math.abs(iq) < Math.abs(command) - 1e-7 &&
      Math.hypot(vd, vq) >= voltage - 1e-7,
  };
}
export type PMDrive = ReturnType<typeof pmDrive>;
