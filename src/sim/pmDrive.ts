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

  const off = command === 0 && (previousQ ?? 0) < 1e-8;
  const unavailable = !off && direct(0) === undefined;
  let id = 0,
    iq = 0;
  if (!off && !unavailable) {
    // Retain the first-order q-current response after edits. The feasible
    // interval contains zero and shrinks monotonically as q increases.
    let cap = Math.min(limit, Math.max(command, previousQ ?? 0));
    if (direct(cap) === undefined) {
      if (!p.weakening) {
        cap = Math.max(
          0,
          (Math.sqrt(Math.max(0, A * voltage ** 2 - (X * E) ** 2)) - R * E) / A,
        );
      } else {
        let low = 0,
          high = cap;
        for (let i = 0; i < 46; i++) {
          const mid = (low + high) / 2;
          if (direct(mid) === undefined) high = mid;
          else low = mid;
        }
        cap = low;
      }
    }
    const target = Math.min(command, cap);
    iq =
      previousQ === undefined
        ? target
        : clamp(
            previousQ + (target - previousQ) * -Math.expm1((-dt * R) / L),
            0,
            cap,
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
      iq < command - 1e-7 &&
      Math.hypot(vd, vq) >= voltage - 1e-7,
  };
}
export type PMDrive = ReturnType<typeof pmDrive>;
