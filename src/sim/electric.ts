import { type Machine, type Params } from "./catalog";
import { currentMultiplier, magnetScale } from "./materials";
import { clamp, result, rpmRad, type Reading } from "./common";
import { pmDrive, type PMDrive } from "./pmDrive";
export function motor(
  m: Machine,
  p: Params,
  rpm: number,
  temp: number,
  previous?: number,
  dt = 0,
  previousQ = previous,
) {
  const w = rpm * rpmRad,
    R =
      p.resistance *
      currentMultiplier(p) *
      (1 + (p.material === 1 ? 0.00429 : 0.00393) * (temp - 20)),
    L = p.inductance * 0.001;
  const drive = p.throttle / 100,
    ac = m.kind === "induction",
    pm = m.kind === "pmsm";
  // Equal-area PM and gap, neglect iron reluctance, use a leakage factor.
  const remanence = p.magnet === 1 ? 0.41 : 1.27;
  const pmField = ac
    ? 0
    : (0.84 * remanence * magnetScale(p, p.magTemp)) / (1 + (1.05 * p.gap) / 4);
  const fieldRatio = pmField / ((0.84 * 1.27) / (1 + (1.05 * 0.8) / 4));
  const K = ac ? 0 : (pm ? p.ke * p.pairs : p.ke) * fieldRatio;
  const frequency = ac ? p.freq : (rpm * (p.pairs || 1)) / 60;
  const syncRPM = ac ? (60 * p.freq) / p.pairs : rpm;
  let current = 0,
    torque = 0,
    input = 0,
    heat = 0,
    warning = "";
  const details: Reading[] = [];
  let dq: PMDrive | undefined;
  if (ac) {
    const omega = 2 * Math.PI * p.freq,
      sync = omega / p.pairs,
      slip = 1 - w / sync;
    const V = (p.voltage * drive) / Math.sqrt(3);
    // Series per-phase approximation, expressed without division by slip.
    current =
      (V * Math.abs(slip)) / Math.hypot(R * slip + p.rotorR, omega * L * slip);
    const gap = slip === 0 ? 0 : (3 * current ** 2 * p.rotorR) / slip;
    torque = gap / sync;
    input = gap + 3 * current ** 2 * R;
    heat = 3 * current ** 2 * (R + p.rotorR);
    if (slip < 0) warning = "Generating";
    details.push(
      ["Slip", slip * 100, "%"],
      ["Synchronous speed", sync / rpmRad, "rpm"],
      ["Air gap power", gap, "W"],
      ["Rotor loss", gap * slip, "W"],
    );
  } else {
    const emf = w * K;
    const factor = pm ? 1.5 : 1;
    if (pm) {
      dq = pmDrive(p, w, R, L, K, previousQ, dt);
      current = Math.hypot(dq.id_A, dq.iq_A);
      torque = factor * K * dq.iq_A;
      details.push(
        ["d-axis current", dq.id_A, "A"],
        ["q-axis current", dq.iq_A, "A"],
        ["Phase voltage (peak)", dq.phase_V, "V"],
        ["Phase voltage limit", dq.limit_V, "V"],
        ["Base speed at command", dq.base_rpm, "rpm"],
        ["Electromagnetic torque", torque, "N·m"],
      );
      if (dq.unavailable) warning = "Outside voltage limit";
      else if (dq.limited) warning = "Voltage limited";
    } else {
      const available = Math.max(0, (p.voltage * drive - emf) / R);
      const target = Math.min(available, p.amps);
      current =
        previous === undefined
          ? target
          : previous + (target - previous) * -Math.expm1((-dt * R) / L);
      torque = K * current;
      if (available > p.amps) warning = "Current limited";
    }
    heat = factor * current ** 2 * R;
    input =
      torque * w +
      heat +
      (dt && previous !== undefined
        ? (factor * L * 0.5 * (current ** 2 - previous ** 2)) / dt
        : 0);
    details.push(
      ["Back EMF", emf, "V"],
      ["Electrical time constant", (1000 * L) / R, "ms"],
      ["Magnetic energy", factor * 0.5 * L * current ** 2, "J"],
    );
    if (m.kind !== "dc")
      details.push(["Electrical frequency", (rpm * p.pairs) / 60, "Hz"]);
  }
  const drag = (pm ? 0.012 : ac ? 0.005 : 0.00055) * w;
  details.push(
    [pm ? "Phase current (peak)" : "Current", current, "A"],
    ["Resistance", R, "Ω"],
    [ac ? "Total winding loss" : "Winding loss", heat, "W"],
    ["Mechanical loss", drag * w, "W"],
    ["Winding temperature", temp, "°C"],
    ["Supply power", input / 1000, "kW"],
  );
  const reactance = 2 * Math.PI * frequency * L;
  const excitation = ac ? (p.voltage * drive) / Math.sqrt(3) : w * K;
  // Faraday RMS EMF for a sinusoidal winding. 1.1 m²-turn effective.
  const flux = ac ? excitation / (4.44 * frequency * 1.1) : pmField;
  const field = {
    drive: dq,
    flux,
    frequency,
    fieldRPM: m.kind === "dc" ? 0 : syncRPM,
    excitation,
    reactance,
    resistance: R,
    emf: ac ? Math.abs(1 - rpm / syncRPM) * excitation : w * K,
    slip: ac ? 1 - rpm / syncRPM : 0,
  };
  return result(rpm, torque - drag, input, details, {
    field,
    current,
    heat,
    warning:
      temp > 150
        ? "Overtemperature"
        : ac && flux > 1.65
          ? "Saturation likely"
          : warning,
    efficiency:
      input < 0
        ? clamp(input / ((torque - drag) * w))
        : input
          ? clamp(((torque - drag) * w) / input)
          : 0,
  });
}

// Instantaneous phase references for the display. The balanced winding
// basis uses the rotor d-axis (PM) or the rotating supply flux (induction).
// BLDC uses ideal 120° block commutation. No switching ripple is resolved.
export function phaseCurrents(
  m: Machine,
  p: Params,
  fieldAngle: number,
  amps: number,
  slip: number,
  resistance: number,
  dq?: PMDrive,
) {
  if (m.kind === "dc") return [amps];
  const theta = ((fieldAngle * Math.PI) / 180) * p.pairs;
  if (m.kind === "bldc") {
    const sector = ((Math.floor((theta * 3) / Math.PI + 0.5) % 6) + 6) % 6;
    return [
      [0, 1, -1],
      [-1, 1, 0],
      [-1, 0, 1],
      [0, -1, 1],
      [1, -1, 0],
      [1, 0, -1],
    ][sector].map((v) => v * amps);
  }
  if (dq)
    return [0, 1, 2].map((i) => {
      const angle = theta - (i * 2 * Math.PI) / 3;
      return dq.id_A * Math.cos(angle) - dq.iq_A * Math.sin(angle);
    });
  const ac = m.kind === "induction";
  const X = ac ? Math.PI * 2 * p.freq * p.inductance * 0.001 : 0;
  const lag = ac
    ? Math.atan2(
        X * Math.abs(slip),
        p.rotorR * Math.sign(slip) + resistance * Math.abs(slip),
      )
    : 0;
  const peak = ac ? Math.SQRT2 * amps : amps;
  return [0, 1, 2].map(
    (i) => -peak * Math.sin(theta - (i * 2 * Math.PI) / 3 - lag),
  );
}
