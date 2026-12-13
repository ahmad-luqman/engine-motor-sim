import { evaluate } from "../../bench";
import { defaults, getMachine } from "../../catalog";
import { clamp, rpmRad } from "../../common";
import { arrow, circle, line, rect, text } from "../shapes";
import {
  check,
  control,
  type Bench,
  type Params,
  type Shape,
  type Vec,
} from "../types";

// The engine is the existing inline-four, called through evaluate() and
// left unchanged. Speed and throttle are the only two inputs searched.
const machine = getMachine("i4");
const base = defaults(machine);
export const top_rpm = machine.limit;
// Lowest speed in the table. The minimum-speed control never goes below it.
export const bottom_rpm = 600;

export function enginePoint(rpm: number, throttle: number) {
  const r = evaluate(machine, { ...base, throttle }, rpm);
  return {
    rpm,
    throttle,
    torque: r.torque,
    power_W: r.power,
    fuel_kg_s: r.fuel,
    efficiency: r.efficiency,
  };
}
export type EnginePoint = ReturnType<typeof enginePoint>;
export const fullTorque = (rpm: number) => enginePoint(rpm, 100).torque;
// Brake specific fuel consumption, in g/kWh.
export const bsfc_g_kWh = (fuel_kg_s: number, power_W: number) =>
  (fuel_kg_s * 3.6e9) / power_W;

// A root of f between a and b by the Illinois method. f(a) and f(b) must
// differ in sign. Both ends of the final bracket are returned.
function bracket(f: (x: number) => number, a: number, b: number, tol: number) {
  let fa = f(a),
    fb = f(b);
  for (let i = 0; i < 80 && Math.abs(b - a) > tol; i++) {
    let c = b - (fb * (b - a)) / (fb - fa);
    if (!(c > Math.min(a, b) && c < Math.max(a, b))) c = (a + b) / 2;
    const fc = f(c);
    if (fc === 0) return { a: c, b: c };
    if (fc * fb < 0) {
      a = b;
      fa = fb;
    } else fa /= 2;
    b = c;
    fb = fc;
  }
  return { a, b };
}

// Torque and fuel flow on a grid of speed and throttle, for the curves that
// need hundreds of points. The engine model leans the mixture below a
// throttle of 100/14 %, which bends both, so a node sits on that corner.
const rowStep_rpm = 200;
export const throttleNodes = [
  0,
  1.5,
  3,
  4.5,
  6,
  100 / 14,
  8.5,
  10,
  12.5,
  15,
  20,
  30,
  40,
  50,
  60,
  70,
  80,
  90,
  100,
];
type Row = { torque: number[]; fuel: number[] };
let table: Row[] | undefined;
function rows() {
  table ??= Array.from(
    { length: (top_rpm - bottom_rpm) / rowStep_rpm + 1 },
    (_, i) => {
      const points = throttleNodes.map((u) =>
        enginePoint(bottom_rpm + i * rowStep_rpm, u),
      );
      return {
        torque: points.map((q) => q.torque),
        fuel: points.map((q) => q.fuel_kg_s),
      };
    },
  );
  return table;
}
// One row of the table at any speed, by linear interpolation between rows.
function tableRow(rpm: number): Row {
  const all = rows();
  const s = clamp((rpm - bottom_rpm) / rowStep_rpm, 0, all.length - 1);
  const i = Math.min(all.length - 2, Math.floor(s)),
    f = s - i;
  const mix = (a: number[], b: number[]) => a.map((v, j) => v + f * (b[j] - v));
  return {
    torque: mix(all[i].torque, all[i + 1].torque),
    fuel: mix(all[i].fuel, all[i + 1].fuel),
  };
}
// Torque and fuel flow from the table at any speed and throttle.
export function tablePoint(rpm: number, throttle: number) {
  const row = tableRow(rpm);
  let j = 0;
  while (j < throttleNodes.length - 2 && throttleNodes[j + 1] < throttle) j++;
  const f = clamp(
    (throttle - throttleNodes[j]) / (throttleNodes[j + 1] - throttleNodes[j]),
  );
  return {
    torque: row.torque[j] + f * (row.torque[j + 1] - row.torque[j]),
    fuel_kg_s: row.fuel[j] + f * (row.fuel[j + 1] - row.fuel[j]),
  };
}
function tableFull(rpm: number) {
  const all = rows();
  const s = clamp((rpm - bottom_rpm) / rowStep_rpm, 0, all.length - 1);
  const i = Math.min(all.length - 2, Math.floor(s));
  const a = all[i].torque.at(-1)!,
    b = all[i + 1].torque.at(-1)!;
  return a + (s - i) * (b - a);
}
// Fuel flow at a speed and torque from the table. Returns nothing above the
// full-throttle torque or below the closed-throttle torque.
export function tableFuel(rpm: number, torque: number) {
  const row = tableRow(rpm);
  const last = throttleNodes.length - 1;
  if (torque > row.torque[last] || torque < row.torque[0]) return undefined;
  let j = 0;
  while (j < last - 1 && row.torque[j + 1] < torque) j++;
  const span = row.torque[j + 1] - row.torque[j];
  const f = span > 0 ? (torque - row.torque[j]) / span : 0;
  return {
    throttle: throttleNodes[j] + f * (throttleNodes[j + 1] - throttleNodes[j]),
    fuel_kg_s: row.fuel[j] + f * (row.fuel[j + 1] - row.fuel[j]),
  };
}

// The throttle that gives a torque at a speed, from the engine model itself.
// The table only supplies the first guess. Returns nothing when the torque
// lies outside what the engine gives at that speed.
export function throttleFor(
  rpm: number,
  torque: number,
): EnginePoint | undefined {
  const guess = tableFuel(rpm, torque)?.throttle;
  // Near either end of the throttle the engine model decides, not the table.
  if (guess === undefined || guess > 97) {
    const full = enginePoint(rpm, 100);
    if (torque > full.torque) return undefined;
    if (torque >= full.torque * (1 - 1e-12)) return full;
  }
  if (guess === undefined || guess < 1)
    if (enginePoint(rpm, 0).torque > torque) return undefined;
  let last = enginePoint(rpm, 100);
  const miss = (u: number) => (last = enginePoint(rpm, u)).torque - torque;
  let low = clamp((guess ?? 50) - 1, 0, 100),
    high = clamp((guess ?? 50) + 1, 0, 100);
  if (miss(low) > 0) low = 0;
  if (miss(high) < 0) high = 100;
  const { a, b } = bracket(miss, low, high, 1e-9);
  return last.throttle === a || last.throttle === b
    ? last
    : enginePoint(rpm, b);
}

// The peak of full-throttle power, found once. Power rises to it and falls
// beyond it, so the speeds that can deliver a power form one interval.
let summit: EnginePoint | undefined;
export function peakPower() {
  if (!summit) {
    let best = bottom_rpm;
    for (let n = bottom_rpm; n <= top_rpm; n += rowStep_rpm)
      if (tableFull(n) * n > tableFull(best) * best) best = n;
    const power = (n: number) => enginePoint(n, 100).power_W;
    let a = Math.max(bottom_rpm, best - rowStep_rpm),
      b = Math.min(top_rpm, best + rowStep_rpm);
    const golden = (Math.sqrt(5) - 1) / 2;
    for (let i = 0; i < 40; i++) {
      const c = b - golden * (b - a),
        d = a + golden * (b - a);
      if (power(c) > power(d)) b = d;
      else a = c;
    }
    summit = enginePoint((a + b) / 2, 100);
  }
  return summit;
}

export type Demand = {
  power_W: number;
  minimum_rpm: number;
  reserve: number; // share of full-throttle torque held back, 0–1
};

// Power in hand at a speed once the reserve is held back, from the engine.
const spare = (d: Demand, rpm: number) =>
  (1 - d.reserve) * fullTorque(rpm) * rpm * rpmRad - d.power_W;

// The speeds at which the engine can deliver the demand, from the model
// itself. Empty when even the power peak falls short.
export function feasibleSpeeds(d: Demand) {
  const peak = peakPower();
  if ((1 - d.reserve) * peak.power_W < d.power_W) return undefined;
  const edge = (end: number) => {
    if (spare(d, end) >= 0) return end;
    const { a, b } = bracket((n) => spare(d, n), end, peak.rpm, 1e-6);
    // Keep the end of the bracket that can deliver.
    return spare(d, a) >= 0 ? a : b;
  };
  const torqueLimit = edge(bottom_rpm);
  const low = Math.max(d.minimum_rpm, torqueLimit),
    high = edge(top_rpm);
  return low <= high ? { low, high, torqueLimit } : undefined;
}

export type Constraint =
  | "the minimum speed"
  | "full-throttle torque"
  | "the torque reserve"
  | "the top of the speed range"
  | "nothing";

const curvePoints = 41;
// A power in kW for a sentence: one decimal, dropped when it is zero.
const kW = (power_W: number) => String(+(power_W / 1000).toFixed(1));

// Fuel flow against speed at the demanded power, and the least of it. Every
// point is an engine-model evaluation at the throttle that meets the demand.
export function economy(d: Demand) {
  const peak = peakPower();
  const range = feasibleSpeeds(d);
  if (!range)
    return {
      ok: false as const,
      reason: `No engine speed delivers ${kW(d.power_W)} kW${d.reserve > 0 ? ` with ${(d.reserve * 100).toFixed(0)}% of torque held in reserve` : ""}. The most available is ${(((1 - d.reserve) * peak.power_W) / 1000).toFixed(1)} kW at ${peak.rpm.toFixed(0)} rpm.`,
      peak,
    };
  const { low, high } = range;
  const at = (rpm: number) =>
    throttleFor(rpm, d.power_W / (rpm * rpmRad)) ?? enginePoint(rpm, 100);
  const curve = Array.from({ length: curvePoints }, (_, i) =>
    at(low + ((high - low) * i) / (curvePoints - 1)),
  );
  let index = 0;
  curve.forEach((q, i) => {
    if (q.fuel_kg_s < curve[index].fuel_kg_s) index = i;
  });
  // Refine between the neighbours of the best sample, to within 1 rpm.
  let a = curve[Math.max(0, index - 1)].rpm,
    b = curve[Math.min(curvePoints - 1, index + 1)].rpm,
    best = curve[index];
  const golden = (Math.sqrt(5) - 1) / 2;
  let c = at(b - golden * (b - a)),
    e = at(a + golden * (b - a));
  for (let i = 0; i < 40 && b - a > 1; i++) {
    for (const q of [c, e]) if (q.fuel_kg_s < best.fuel_kg_s) best = q;
    if (c.fuel_kg_s < e.fuel_kg_s) {
      b = e.rpm;
      e = c;
      c = at(b - golden * (b - a));
    } else {
      a = c.rpm;
      c = e;
      e = at(a + golden * (b - a));
    }
  }
  const active: Constraint =
    best.rpm - low < 0.5
      ? low > range.torqueLimit
        ? "the minimum speed"
        : d.reserve > 0
          ? "the torque reserve"
          : "full-throttle torque"
      : high - best.rpm < 0.5
        ? "the top of the speed range"
        : "nothing";
  return { ok: true as const, best, low, high, curve, active, peak, at };
}
export type Economy = ReturnType<typeof economy>;

// One speed held against the same demand, as a fixed gear would hold it.
export function heldSpeed(d: Demand, rpm: number) {
  const needed = d.power_W / (rpm * rpmRad),
    available = (1 - d.reserve) * fullTorque(rpm);
  if (rpm < d.minimum_rpm)
    return {
      ok: false as const,
      needed,
      available,
      reason: `${rpm.toFixed(0)} rpm is below the minimum speed of ${d.minimum_rpm.toFixed(0)} rpm.`,
    };
  if (needed > available)
    return {
      ok: false as const,
      needed,
      available,
      reason: `At ${rpm.toFixed(0)} rpm the engine cannot deliver ${kW(d.power_W)} kW. It would take ${needed.toFixed(1)} N·m and ${available.toFixed(1)} N·m is available.`,
    };
  const point = throttleFor(rpm, needed);
  return point
    ? { ok: true as const, needed, available, point }
    : {
        ok: false as const,
        needed,
        available,
        reason: `At ${rpm.toFixed(0)} rpm the closed throttle already gives more than ${kW(d.power_W)} kW.`,
      };
}

// The economy line from the table alone, for the curves across power.
export function tableEconomy(d: Demand) {
  const power = (n: number) =>
    (1 - d.reserve) * tableFull(n) * n * rpmRad - d.power_W;
  let peak = bottom_rpm;
  for (let n = bottom_rpm; n <= top_rpm; n += 50)
    if (power(n) > power(peak)) peak = n;
  if (power(peak) < 0) return undefined;
  const edge = (end: number) => {
    if (power(end) >= 0) return end;
    let a = end,
      b = peak;
    for (let i = 0; i < 40; i++) {
      const mid = (a + b) / 2;
      if (power(mid) >= 0) b = mid;
      else a = mid;
    }
    return b;
  };
  const torqueLimit = edge(bottom_rpm);
  const low = Math.max(d.minimum_rpm, torqueLimit),
    high = edge(top_rpm);
  if (low > high) return undefined;
  const fuel = (n: number) =>
    tableFuel(n, d.power_W / (n * rpmRad))?.fuel_kg_s ??
    tablePoint(n, 100).fuel_kg_s;
  let rpm = low;
  for (let i = 1; i <= 60; i++) {
    const n = low + ((high - low) * i) / 60;
    if (fuel(n) < fuel(rpm)) rpm = n;
  }
  return { rpm, fuel_kg_s: fuel(rpm), torqueLimit, low, high };
}

const demandOf = (p: Params): Demand => ({
  power_W: p.power * 1000,
  minimum_rpm: p.floor,
  reserve: p.reserve / 100,
});

function memo<T>(size: number) {
  const store = new Map<string, T>();
  return (p: Params, make: () => T) => {
    const key = JSON.stringify(p);
    let value = store.get(key);
    if (value === undefined) {
      if (store.size >= size) store.delete(store.keys().next().value!);
      value = make();
      store.set(key, value);
    }
    return value;
  };
}

function build(p: Params) {
  const d = demandOf(p);
  const result = economy(d);
  const held = heldSpeed(d, p.gear);
  // How flat the optimum is: 500 rpm to either side, where that is allowed.
  const side = (offset: number) => {
    if (!result.ok) return undefined;
    const rpm = result.best.rpm + offset;
    return rpm >= result.low && rpm <= result.high ? result.at(rpm) : undefined;
  };
  return { d, result, held, above: side(500), below: side(-500) };
}
const states = memo<ReturnType<typeof build>>(8);
const state = (p: Params) => states(p, () => build(p));

// An independent search: plain bisection on the throttle at speeds that lie
// between the samples the optimiser used.
const gridPoints = 16;
function bruteForce(d: Demand) {
  const speeds = Array.from(
    { length: gridPoints },
    (_, i) =>
      Math.max(bottom_rpm, d.minimum_rpm) +
      ((top_rpm - Math.max(bottom_rpm, d.minimum_rpm)) * (i + 0.37)) /
        gridPoints,
  );
  let feasible = 0,
    best: { rpm: number; fuel_kg_s: number } | undefined;
  for (const rpm of speeds) {
    const torque = d.power_W / (rpm * rpmRad);
    if (torque > (1 - d.reserve) * fullTorque(rpm)) continue;
    let low = 0,
      high = 100;
    for (let i = 0; i < 26; i++) {
      const mid = (low + high) / 2;
      if (enginePoint(rpm, mid).torque < torque) low = mid;
      else high = mid;
    }
    feasible++;
    const fuel_kg_s = enginePoint(rpm, high).fuel_kg_s;
    if (!best || fuel_kg_s < best.fuel_kg_s) best = { rpm, fuel_kg_s };
  }
  return { feasible, best };
}

// The table against the engine model at points between its nodes.
function tableError() {
  let torque = 0,
    fuel = 0;
  for (const rpm of [900, 1700, 3100, 4500, 5900, 7100])
    for (const throttle of [5, 9, 25, 55, 95]) {
      const exact = enginePoint(rpm, throttle),
        approx = tablePoint(rpm, throttle),
        full = enginePoint(rpm, 100);
      torque = Math.max(
        torque,
        Math.abs(approx.torque - exact.torque) / full.torque,
      );
      fuel = Math.max(
        fuel,
        Math.abs(approx.fuel_kg_s - exact.fuel_kg_s) / full.fuel_kg_s,
      );
    }
  return { torque, fuel };
}
let tableAudit: ReturnType<typeof tableError> | undefined;

const audits = memo<ReturnType<typeof audit>>(8);
function audit(p: Params) {
  const d = demandOf(p);
  const beyond = { ...d, power_W: 1.05 * peakPower().power_W };
  return {
    grid: bruteForce(d),
    beyond: economy(beyond),
    beyondGrid: bruteForce(beyond),
  };
}

const fixed = (v: number, digits = 1) => v.toFixed(digits);
const whole = (v: number) => Math.round(v).toLocaleString("en-US");
const penalty = (fuel: number, least: number) => (fuel / least - 1) * 100;
const g_s = (kg_s: number) => kg_s * 1000;

export const economyLine: Bench = {
  id: "economy-line",
  name: "Economy line",
  family: "Power systems",
  question:
    "For the power you need, which engine speed burns the least fuel, and how much does the wrong gear cost?",
  summary:
    "Ask the inline-four for a power and the bench searches every allowed speed for the least fuel, with the throttle set to deliver that power at each one. Compare it with the speed a fixed gear would hold. Then raise the minimum speed or the torque reserve and watch which limit the best point rests on. Ask for more than the engine has and the bench says so.",
  source: {
    label: "EPA · Combining data into complete engine ALPHA maps",
    url: "https://www.epa.gov/vehicle-and-fuel-emissions-testing/combining-data-complete-engine-alpha-maps",
  },
  related: "i4",
  period_s: 6,
  limits: [
    "This is the least fuel the model predicts within its tested range, at steady state, for one pair of controls: speed and throttle. It is not a calibration and not a recommended setting for a real engine.",
    "No knock limit is modelled, and there is no enrichment, spark retard, noise or vibration limit at low speed and high load. In this model fuel flow at a fixed power rises with speed everywhere, so the best point always rests on a limit. A real engine is stopped from lugging by limits this model lacks.",
    "The search covers 600 rpm to rated speed. A demand is feasible at a speed only if its torque is no more than full-throttle torque less the chosen reserve. Unreachable demands are reported with the reason and are never extrapolated.",
    "The economy line and the specific-consumption curve across power come from a 34 × 19 table of engine points with linear interpolation. The readings and the first plot use the engine model directly.",
  ],
  controls: [
    {
      title: "Demand",
      items: [
        control("power", "Shaft power demanded", 20, 2, 80, "kW"),
        control(
          "gear",
          "Fixed-gear engine speed",
          3000,
          1000,
          7000,
          "rpm",
          100,
        ),
      ],
    },
    {
      title: "Limits on the search",
      items: [
        control("floor", "Minimum engine speed", 1200, 800, 3000, "rpm", 100),
        control("reserve", "Torque held in reserve", 10, 0, 30, "%"),
      ],
    },
  ],
  solve(p) {
    const { d, result, held, above, below } = state(p);
    if (!result.ok) {
      const peak = result.peak;
      return {
        readings: [
          { label: "Power demanded", value: p.power, unit: "kW", digits: 0 },
          {
            label: "Most power available",
            value: ((1 - d.reserve) * peak.power_W) / 1000,
            unit: "kW",
            digits: 2,
          },
          {
            label: "Shortfall",
            value: p.power - ((1 - d.reserve) * peak.power_W) / 1000,
            unit: "kW",
            digits: 2,
          },
          {
            label: "Speed of the power peak",
            value: peak.rpm,
            unit: "rpm",
            digits: 0,
          },
          {
            label: "Full-throttle torque there",
            value: peak.torque,
            unit: "N·m",
            digits: 1,
          },
          {
            label: "Full-throttle fuel flow there",
            value: g_s(peak.fuel_kg_s),
            unit: "g/s",
            digits: 3,
          },
          {
            label: "Specific fuel consumption there",
            value: bsfc_g_kWh(peak.fuel_kg_s, peak.power_W),
            unit: "g/kWh",
            digits: 1,
          },
        ],
        warning: result.reason,
      };
    }
    const { best } = result;
    const side = (label: string, q?: EnginePoint) =>
      q
        ? [
            {
              label,
              value: penalty(q.fuel_kg_s, best.fuel_kg_s),
              unit: "%",
              digits: 2,
            },
          ]
        : [];
    return {
      readings: [
        {
          label: "Least-fuel engine speed",
          value: best.rpm,
          unit: "rpm",
          digits: 0,
        },
        {
          label: "Fuel flow there",
          value: g_s(best.fuel_kg_s),
          unit: "g/s",
          digits: 3,
        },
        ...(held.ok
          ? [
              {
                label: "Extra fuel at the fixed-gear speed",
                value: penalty(held.point.fuel_kg_s, best.fuel_kg_s),
                unit: "%",
                digits: 1,
              },
              {
                label: "Fuel flow at the fixed-gear speed",
                value: g_s(held.point.fuel_kg_s),
                unit: "g/s",
                digits: 3,
              },
            ]
          : [
              {
                label: "Torque needed at the fixed-gear speed",
                value: held.needed,
                unit: "N·m",
                digits: 1,
              },
              {
                label: "Torque allowed there",
                value: held.available,
                unit: "N·m",
                digits: 1,
              },
            ]),
        {
          label: "Throttle at the best point",
          value: best.throttle,
          unit: "%",
          digits: 1,
        },
        {
          label: "Torque at the best point",
          value: best.torque,
          unit: "N·m",
          digits: 1,
        },
        {
          label: "Specific fuel consumption",
          value: bsfc_g_kWh(best.fuel_kg_s, best.power_W),
          unit: "g/kWh",
          digits: 1,
        },
        {
          label: "Brake efficiency",
          value: best.efficiency * 100,
          unit: "%",
          digits: 2,
        },
        ...side("Extra fuel 500 rpm faster", above),
        ...side("Extra fuel 500 rpm slower", below),
        {
          label: "Torque in hand at the best point",
          value: (1 - d.reserve) * fullTorque(best.rpm) - best.torque,
          unit: "N·m",
          digits: 1,
        },
        {
          label: "Speed above the minimum",
          value: best.rpm - d.minimum_rpm,
          unit: "rpm",
          digits: 0,
        },
        {
          label: "Most power available",
          value: ((1 - d.reserve) * result.peak.power_W) / 1000,
          unit: "kW",
          digits: 1,
        },
      ],
      warning: held.ok
        ? undefined
        : held.reason + " No fuel penalty is given for the fixed gear.",
    };
  },
  plots(p) {
    const { d, result } = state(p);
    const peak = peakPower();
    const first = result.ok
      ? result.high - result.low >= 1
        ? {
            title: "Fuel flow at the demanded power",
            axis: "Engine speed (rpm)",
            unit: "g/s",
            lines: [
              {
                label: "At this power",
                points: result.curve.map((q) => ({
                  x: q.rpm,
                  y: g_s(q.fuel_kg_s),
                })),
              },
              {
                label: "Least",
                points: result.curve.map((q) => ({
                  x: q.rpm,
                  y: g_s(result.best.fuel_kg_s),
                })),
              },
            ],
            marker: { x: result.best.rpm, label: "Least fuel" },
          }
        : undefined
      : undefined;
    // When no speed delivers the demand, show why instead.
    const speeds = Array.from(
      { length: (top_rpm - bottom_rpm) / 100 + 1 },
      (_, i) => bottom_rpm + 100 * i,
    );
    const shortfall = {
      title: "Power available against the demand",
      axis: "Engine speed (rpm)",
      unit: "kW",
      lines: [
        {
          label: "Available",
          points: speeds.map((x) => ({
            x,
            y: ((1 - d.reserve) * tableFull(x) * x * rpmRad) / 1000,
          })),
        },
        { label: "Demanded", points: speeds.map((x) => ({ x, y: p.power })) },
      ],
    };
    // Across power, from the table.
    const across = (most_W: number) =>
      Array.from(
        { length: curvePoints },
        (_, i) =>
          +(
            1 +
            ((0.999 * most_W) / 1000 - 1) * (i / (curvePoints - 1))
          ).toFixed(6),
      );
    const tablePeak_W = Math.max(
      ...speeds.map((n) => tableFull(n) * n * rpmRad),
    );
    const reachable =
      p.power * 1000 <= 0.999 * (1 - d.reserve) * tablePeak_W && p.power >= 1;
    // The demand joins the grid so that the marker sits on a plotted point.
    const spread = across((1 - d.reserve) * tablePeak_W);
    const powers = reachable
      ? [...new Set([...spread, p.power])].sort((a, b) => a - b)
      : spread;
    const lineAt = powers.map((kW) =>
      tableEconomy({ ...d, power_W: kW * 1000 }),
    );
    const gearMost_W = (1 - d.reserve) * tableFull(p.gear) * p.gear * rpmRad;
    const shared = across(gearMost_W);
    return [
      first ?? shortfall,
      {
        title: "Economy line: the least-fuel speed for each power",
        axis: "Power (kW)",
        unit: "rpm",
        lines: [
          {
            label: "Least fuel",
            points: powers.map((x, i) => ({
              x,
              y: lineAt[i]?.rpm ?? peak.rpm,
            })),
          },
          {
            label: "Torque limit",
            points: powers.map((x, i) => ({
              x,
              y: lineAt[i]?.torqueLimit ?? peak.rpm,
            })),
          },
          {
            label: "Minimum speed",
            points: powers.map((x) => ({ x, y: d.minimum_rpm })),
          },
        ],
        ...(reachable ? { marker: { x: p.power, label: "Demand" } } : {}),
      },
      {
        title: "Specific fuel consumption up to the fixed gear's limit",
        axis: "Power (kW)",
        unit: "g/kWh",
        lines: [
          {
            label: "Economy line",
            points: shared.map((x) => {
              const q = tableEconomy({ ...d, power_W: x * 1000 });
              return {
                x,
                y: bsfc_g_kWh(
                  q?.fuel_kg_s ?? tablePoint(p.gear, 100).fuel_kg_s,
                  x * 1000,
                ),
              };
            }),
          },
          {
            label: "Fixed gear",
            points: shared.map((x) => ({
              x,
              y: bsfc_g_kWh(
                (
                  tableFuel(p.gear, (x * 1000) / (p.gear * rpmRad)) ??
                  tablePoint(p.gear, 100)
                ).fuel_kg_s,
                x * 1000,
              ),
            })),
          },
        ],
      },
    ];
  },
  draw(p, phase) {
    const { d, result, held } = state(p);
    // A torque–speed chart: 0 to rated speed across, 0 to 180 N·m up.
    const left = -88,
      width = 156,
      bottom = -46,
      height = 80,
      torqueTop = 180,
      keyY = bottom + height + 3;
    const at = (rpm: number, torque: number): Vec => [
      left + (width * rpm) / top_rpm,
      bottom + height * clamp(torque / torqueTop),
    ];
    const speeds = Array.from(
      { length: (top_rpm - bottom_rpm) / rowStep_rpm + 1 },
      (_, i) => bottom_rpm + i * rowStep_rpm,
    );
    const demand = (rpm: number) => d.power_W / (rpm * rpmRad);
    // The constant-power curve, from where it drops below 165 N·m so that
    // it stays clear of the labels along the top.
    const first = Math.max(300, d.power_W / 165 / rpmRad);
    const hyperbola: Vec[] = Array.from({ length: 49 }, (_, i) => {
      const rpm = first + ((top_rpm - first) * i) / 48;
      return at(rpm, demand(rpm));
    });
    const sweep = 0.5 - 0.5 * Math.cos(2 * Math.PI * phase);
    const shapes: Shape[] = [
      line(
        [
          [left, bottom + height],
          [left, bottom],
          [left + width, bottom],
        ],
        { stroke: "dark", width: 1 },
      ),
      line(
        speeds.map((n) => at(n, tableFull(n))),
        { stroke: "metal", width: 1.6 },
      ),
      line([at(d.minimum_rpm, 0), at(d.minimum_rpm, torqueTop)], {
        stroke: "muted",
        width: 0.7,
        dash: true,
      }),
      text(
        [at(d.minimum_rpm, 0)[0] + 1.5, bottom + 3],
        "min",
        "muted",
        4,
        "start",
      ),
      // One row above the chart names the axis and keys the two curves,
      // where no point on the chart can reach.
      text([left, keyY], "torque, 0 to 180 N·m", "muted", 4, "start"),
      line(
        [
          [-30, keyY + 1.3],
          [-23, keyY + 1.3],
        ],
        { stroke: "metal", width: 1.6 },
      ),
      text([-21, keyY], "full throttle", "muted", 4, "start"),
      line(
        [
          [30, keyY + 1.3],
          [37, keyY + 1.3],
        ],
        { stroke: result.ok ? "accent" : "hot", width: 0.9, dash: true },
      ),
      text(
        [39, keyY],
        p.power + " kW demand",
        result.ok ? "accent" : "hot",
        4,
        "start",
      ),
      text(
        [left + width, bottom - 8],
        "engine speed, 0 to " + whole(top_rpm) + " rpm",
        "muted",
        4,
        "end",
      ),
    ];
    if (d.reserve > 0)
      shapes.push(
        line(
          speeds.map((n) => at(n, (1 - d.reserve) * tableFull(n))),
          { stroke: "metal", width: 0.8, dash: true },
        ),
      );
    shapes.push(
      line(hyperbola, {
        stroke: result.ok ? "accent" : "hot",
        width: 0.9,
        dash: true,
      }),
    );
    // The fuel gauge on the right follows the moving point.
    const gauge = (share: number, mark: number | undefined, label: string) => {
      shapes.push(
        rect(80, bottom, 12, height, { fill: "dark", opacity: 0.6 }),
        rect(80, bottom, 12, height * clamp(share), { fill: "fluid" }),
        text([86, bottom + height + 3], label, "fluid", 4.2),
      );
      if (mark !== undefined)
        shapes.push(
          line(
            [
              [78, bottom + height * clamp(mark)],
              [94, bottom + height * clamp(mark)],
            ],
            { stroke: "good", width: 1 },
          ),
        );
    };
    if (result.ok) {
      const { best, curve } = result;
      const most = Math.max(...curve.map((q) => q.fuel_kg_s));
      // The moving point runs along the feasible part of the curve and back.
      const u = sweep * (curve.length - 1),
        i = Math.min(curve.length - 2, Math.floor(u));
      const mix = (a: number, b: number) => a + (u - i) * (b - a);
      const rpm = mix(curve[i].rpm, curve[i + 1].rpm),
        fuel = mix(curve[i].fuel_kg_s, curve[i + 1].fuel_kg_s);
      shapes.push(
        line(
          curve.map((q) => at(q.rpm, q.torque)),
          { stroke: "accent", width: 2 },
        ),
        circle(at(rpm, demand(rpm)), 2.6, { stroke: "fluid", width: 1.2 }),
        circle(at(best.rpm, best.torque), 2.2, { fill: "good" }),
        text(
          [-98, 52],
          `least fuel ${whole(best.rpm)} rpm, ${fixed(g_s(best.fuel_kg_s), 2)} g/s, held by ${result.active}`,
          "good",
          4.6,
          "start",
        ),
      );
      // A fixed gear that would need more torque than the chart shows
      // points off the top of it.
      shapes.push(
        demand(p.gear) > torqueTop
          ? arrow(at(p.gear, 150), at(p.gear, 176), "hot")
          : circle(
              at(p.gear, demand(p.gear)),
              2.2,
              held.ok ? { fill: "hot" } : { stroke: "hot", width: 1 },
            ),
        text(
          [-98, 45],
          held.ok
            ? `fixed gear ${whole(p.gear)} rpm, ${fixed(penalty(held.point.fuel_kg_s, best.fuel_kg_s), 1)}% more fuel`
            : `fixed gear ${whole(p.gear)} rpm cannot deliver it`,
          "hot",
          4.6,
          "start",
        ),
      );
      gauge(fuel / most, best.fuel_kg_s / most, fixed(g_s(fuel), 2) + " g/s");
    } else {
      // Nothing to optimise. The point shows the power that is available.
      const rpm = bottom_rpm + sweep * (top_rpm - bottom_rpm);
      const torque = (1 - d.reserve) * tableFull(rpm);
      const available = torque * rpm * rpmRad;
      shapes.push(
        circle(at(rpm, torque), 2.6, { stroke: "fluid", width: 1.2 }),
        text(
          [-98, 52],
          `no engine speed delivers ${p.power} kW`,
          "hot",
          4.6,
          "start",
        ),
        text(
          [-98, 45],
          `most available ${fixed(((1 - d.reserve) * result.peak.power_W) / 1000)} kW at ${whole(result.peak.rpm)} rpm`,
          "muted",
          4.6,
          "start",
        ),
      );
      gauge(available / d.power_W, 1, fixed(available / 1000, 0) + " kW");
    }
    return shapes;
  },
  checks(p) {
    const { d, result, held } = state(p);
    const a = audits(p, () => audit(p));
    tableAudit ??= tableError();
    const { grid } = a;
    const direct = result.ok
      ? enginePoint(result.best.rpm, result.best.throttle)
      : undefined;
    return [
      check(
        "No feasible speed on a separate grid burns less fuel than the reported optimum",
        result.ok
          ? !grid.best ||
              result.best.fuel_kg_s <= grid.best.fuel_kg_s * (1 + 1e-6)
          : grid.feasible === 0,
        result.ok
          ? grid.best
            ? `Plain bisection at ${gridPoints} speeds between the optimiser's samples finds ${grid.feasible} that can deliver ${p.power} kW. The best of them burns ${fixed(g_s(grid.best.fuel_kg_s), 4)} g/s at ${fixed(grid.best.rpm, 0)} rpm against ${fixed(g_s(result.best.fuel_kg_s), 4)} g/s at ${fixed(result.best.rpm, 0)} rpm.`
            : `None of the ${gridPoints} grid speeds can deliver ${p.power} kW, and the optimiser's own point at ${fixed(result.best.rpm, 0)} rpm lies between them.`
          : `No optimum is reported, and none of the ${gridPoints} grid speeds can deliver ${p.power} kW either.`,
      ),
      check(
        "At the optimum, torque × speed matches the demand",
        direct
          ? Math.abs(direct.torque * direct.rpm * rpmRad - d.power_W) <=
              1e-6 * d.power_W &&
              direct.torque <=
                (1 - d.reserve) * fullTorque(direct.rpm) * (1 + 1e-9) &&
              direct.rpm >= d.minimum_rpm
          : !result.ok,
        direct
          ? `The engine model at ${fixed(direct.rpm, 1)} rpm and ${fixed(direct.throttle, 3)}% throttle gives ${fixed(direct.torque, 3)} N·m, which is ${fixed((direct.torque * direct.rpm * rpmRad) / 1000, 4)} kW against ${p.power} kW demanded. The torque limit there is ${fixed((1 - d.reserve) * fullTorque(direct.rpm), 1)} N·m.`
          : "No optimum is reported for this demand, so there is no point to test.",
      ),
      check(
        "An unreachable demand returns no optimum and a reason",
        !a.beyond.ok &&
          a.beyond.reason.length > 0 &&
          a.beyondGrid.feasible === 0 &&
          (result.ok || result.reason.length > 0),
        `Asked for 105% of peak power, ${fixed((1.05 * peakPower().power_W) / 1000)} kW, the search returns no point and says: ${a.beyond.ok ? "" : a.beyond.reason}`,
      ),
      check(
        "The fixed-gear speed never burns less than the optimum",
        !result.ok ||
          (held.ok
            ? held.point.fuel_kg_s >= result.best.fuel_kg_s * (1 - 1e-9)
            : p.gear < d.minimum_rpm || held.needed > held.available),
        !result.ok
          ? "No optimum is reported, so no penalty is given."
          : held.ok
            ? `${fixed(g_s(held.point.fuel_kg_s), 4)} g/s at ${p.gear} rpm against ${fixed(g_s(result.best.fuel_kg_s), 4)} g/s at the optimum, a penalty of ${fixed(penalty(held.point.fuel_kg_s, result.best.fuel_kg_s), 2)}%.`
            : `No penalty is given. ${held.reason}`,
      ),
      check(
        "Check selected cells against individual points: the table behind the economy line matches the engine model",
        tableAudit.torque < 0.005 && tableAudit.fuel < 0.005,
        `At 30 points between the table's nodes, interpolated torque is within ${fixed(tableAudit.torque * 100, 3)}% of full-throttle torque and fuel flow within ${fixed(tableAudit.fuel * 100, 3)}% of full-throttle fuel flow.`,
      ),
    ];
  },
};
