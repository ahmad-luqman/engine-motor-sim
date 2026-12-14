import { check, near, type Plot, type Shape, type Vec } from "./types";
import {
  arrow,
  circle,
  line,
  polar,
  polygon,
  rect,
  text,
  tracers,
} from "./shapes";
import type { GasState, Isobar } from "./realGas";

type Exchanger = {
  hotOut: GasState;
  coldOut: GasState;
  q: number;
  max: number;
  pinchT: number;
};

export function exchangerPlot(hot: Isobar, cold: Isobar, hx: Exchanger): Plot {
  const xs = Array.from({ length: 51 }, (_, i) => i * 2);
  return {
    title: "Inside the recuperator",
    axis: "Cold end to hot end (% of heat transfer)",
    unit: "K",
    lines: [
      {
        label: "Hot stream",
        points: xs.map((x) => ({
          x,
          y: hot.fromH(hx.hotOut.h + (hx.q * x) / 100).T,
        })),
      },
      {
        label: "Cold stream",
        points: xs.map((x) => ({
          x,
          y: cold.fromH(hx.coldOut.h - hx.q * (1 - x / 100)).T,
        })),
      },
    ],
  };
}
export function gasChecks(
  inlet: GasState,
  compressed: GasState,
  turbineIn: GasState,
  expanded: GasState,
  H: GasState,
  C: GasState,
  hx: Exchanger,
) {
  const dsComp = compressed.s - inlet.s,
    dsExp = expanded.s - turbineIn.s;
  const given = H.h - hx.hotOut.h,
    taken = hx.coldOut.h - C.h;
  const dsHx = hx.hotOut.s + hx.coldOut.s - H.s - C.s;
  return [
    check(
      "Both machines respect the isentropic work limits",
      dsComp >= -1e-7 && dsExp >= -1e-7,
      "Entropy rises by " +
        (dsComp * 1000).toFixed(2) +
        " J/(kg·K) in compression and " +
        (dsExp * 1000).toFixed(2) +
        " J/(kg·K) in expansion.",
    ),
    check(
      "Both sides of the recuperator exchange the same heat",
      near(given, taken, 1e-8, 1e-7) && hx.q <= hx.max + 1e-7 && dsHx >= -1e-6,
      given.toFixed(3) +
        " kJ/kg released, " +
        taken.toFixed(3) +
        " kJ/kg received. The limiting stream temperature at full recovery is " +
        hx.pinchT.toFixed(2) +
        " K.",
    ),
  ];
}

// Both closed loops run clockwise. The power cycle adds heat after
// recuperation. The refrigerator rejects heat before recuperation.
export function gasDiagram(
  loop: GasState[],
  reverse: boolean,
  phase: number,
  power: string,
): Shape[] {
  const [a, b, c, d, e, f] = loop;
  const top = reverse ? "cool" : "hot",
    bottom = reverse ? "hot" : "cool";
  const x = reverse ? -42 : 42;
  const path: Vec[] = [
    [-70, -28],
    [-70, 28],
    [70, 28],
    [70, -28],
    [-70, -28],
  ];
  const kelvin = (state: GasState) =>
    state.T.toFixed(state.T < 100 ? 1 : 0) + " K";
  const result: Shape[] = [
    rect(-24, -32, 48, 64, { fill: "dark", stroke: "muted", width: 0.7 }),
    line(path, { stroke: "metal", width: 5 }),
    line(
      [
        [-70, 0],
        [-70, 28],
        [70, 28],
        [70, 0],
      ],
      { stroke: reverse ? "hot" : "cool", width: 3 },
    ),
    line(
      [
        [70, 0],
        [70, -28],
        [-70, -28],
        [-70, 0],
      ],
      { stroke: reverse ? "cool" : "hot", width: 3 },
    ),
    line(
      [
        [x, 28],
        [70, 28],
        [70, 0],
      ],
      { stroke: top, width: 3 },
    ),
    line(
      [
        [-x, -28],
        [-70, -28],
        [-70, 0],
      ],
      { stroke: bottom, width: 3 },
    ),
    ...tracers(path, 26, phase * 2, "metal", 1.1),
    text([0, 49], "Recuperator", "metal", 5.3),
    text([-70, 43], kelvin(b), "metal", 5.1),
    text([70, 43], kelvin(d), "metal", 5.1),
    text([0, 38], kelvin(c), "metal", 4.6),
    text([0, -38], kelvin(f), "metal", 4.6),
    text([70, -43], kelvin(e), "metal", 5.1),
    text([-70, -43], kelvin(a), "metal", 5.1),
    text([0, -49], power, power.startsWith("-") ? "force" : "good", 5.3),
    text([-45, 0], "Compressor", "metal", 4.4),
    text([45, 0], "Turbine", "metal", 4.4),
    text([0, 0], a.MPa.toFixed(3) + " MPa", "metal", 4.2),
    text([0, 9], b.MPa.toFixed(1) + " MPa", "metal", 4.2),
    text([x, 16], reverse ? "Cooler" : "Heater", top, 4.1),
    text([-x, -16], reverse ? "Load" : "Cooler", bottom, 4.1),
    arrow([x, reverse ? 34 : 46], [x, reverse ? 46 : 34], top),
    arrow([-x, reverse ? -45 : -34], [-x, reverse ? -34 : -45], bottom),
  ];
  for (const sign of [-1, 1]) {
    const centre: Vec = [sign * 70, 0];
    result.push(
      polygon(
        [
          [centre[0] - 10, -11],
          [centre[0] - 6, 10],
          [centre[0] + 6, 10],
          [centre[0] + 10, -11],
        ],
        { fill: "dark", stroke: "metal", width: 1 },
      ),
      circle(centre, 6.8, { stroke: "muted", width: 0.5 }),
    );
    for (let i = 0; i < 6; i++) {
      const a = (i / 6 - 3 * phase) * 2 * Math.PI;
      result.push(
        line([centre, polar(4, a, centre), polar(6.4, a + 0.4, centre)], {
          stroke: "accent",
          width: 1.3,
        }),
      );
    }
    result.push(circle(centre, 1.6, { fill: "metal" }));
    const centreX = x * sign;
    const y = sign * 28;
    result.push(
      rect(centreX - 8, y - 5, 16, 10, {
        fill: "dark",
        stroke: sign > 0 ? top : bottom,
        width: 0.8,
      }),
      line(
        Array.from(
          { length: 7 },
          (_, i) => [centreX - 6 + i * 2, y + (i % 2 ? 2.8 : -2.8)] as Vec,
        ),
        { stroke: sign > 0 ? top : bottom, width: 1.2 },
      ),
    );
  }
  for (const X of [-12, 0, 12])
    result.push(
      arrow([X, reverse ? -9 : -20], [X, reverse ? -20 : -9], "force"),
    );
  return result;
}
