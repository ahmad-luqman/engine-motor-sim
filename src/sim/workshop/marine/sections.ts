import {
  arrow,
  circle,
  line,
  polar,
  polygon,
  rect,
  text,
  tracers,
} from "../shapes";
import type { Params, Shape, Tone, Vec } from "../types";
import type { Passage } from "./hull";
import type { shipDieselPoint } from "./diesel";
import type { shipPower } from "./electricShip";
import type { researchDive } from "./submersible";

const tau = 2 * Math.PI;
const edge = { stroke: "metal", width: 0.55 } as const;
const caseStyle = { ...edge, fill: "dark" } as const;
const caption = (
  x: number,
  label: string,
  value: string,
  tone: Tone,
): Shape[] => [
  text([x, -42], label, "metal", 4.2),
  text([x, -51], value, tone, 5.3),
];

function pipe(
  path: Vec[],
  tone: Tone,
  phase: number,
  live: boolean,
  count = 5,
): Shape[] {
  return [
    line(path, { stroke: tone, width: 1.8, opacity: live ? 0.45 : 0.2 }),
    ...(live ? tracers(path, count, phase, tone, 0.96) : []),
  ];
}

// End-on view of the blades projected onto the side elevation.
function screw(
  x: number,
  y: number,
  r: number,
  phase: number,
  pitch: number,
): Shape[] {
  const out: Shape[] = [];
  for (let i = 0; i < 4; i++) {
    const a = tau * (phase + i / 4),
      h = Math.cos(a) * r,
      w = Math.sin(a) * r * 0.23;
    const d = 1.1 + pitch * 0.014;
    out.push(
      polygon(
        [
          [x, y],
          [x + w - d, y + h * 0.68],
          [x + w, y + h],
          [x + w + d, y + h * 0.88],
          [x + d, y + h * 0.38],
        ],
        {
          fill: Math.sin(a) > 0 ? "force" : "accent",
          stroke: "dark",
          width: 0.4,
        },
      ),
    );
  }
  out.push(
    circle([x, y], 2.25, { fill: "metal", stroke: "dark", width: 0.55 }),
  );
  return out;
}

function ship(p: Params, r: Passage, phase: number): Shape[] {
  const rotating = r.rpm > 0;
  const wake = r.knots > 0 ? phase : 0;
  const out: Shape[] = [
    rect(-100, -36, 200, 32, { fill: "fluid", opacity: 0.085 }),
    line(
      [
        [-100, -4],
        [100, -4],
      ],
      { stroke: "cool", width: 0.6 },
    ),
    ...[0, 1, 2].map((i) =>
      line(
        Array.from({ length: 81 }, (_, k): Vec => [
          k * 2.5 - 100,
          -10 - i * 10 + 0.6 * Math.sin(k * 0.6 + tau * wake + i),
        ]),
        { stroke: "fluid", opacity: 0.27, width: 0.5 },
      ),
    ),
    polygon(
      [
        [-80, 17],
        [70, 17],
        [78, 20],
        [96, 20],
        [79, -16],
        [76, -25],
        [68, -28],
        [-55, -28],
        [-67, -16],
        [-70, 1],
        [-79, 4],
      ],
      caseStyle,
    ),
    polygon(
      [
        [-65, -19],
        [75, -19],
        [73, -24],
        [67, -26],
        [-55, -26],
      ],
      { fill: "accent", opacity: 0.68 },
    ),
    line(
      [
        [-82, 17],
        [73, 17],
        [78, 20],
        [96, 20],
      ],
      { stroke: "metal", width: 1.55 },
    ),
    line(
      [
        [-80, 13],
        [91, 13],
      ],
      { stroke: "fluid", width: 1.1 },
    ),
    rect(30, 17, 36, 8, { fill: "metal" }),
    rect(37, 25, 27, 9, { fill: "metal" }),
    polygon(
      [
        [34, 34],
        [68, 34],
        [70, 42],
        [35, 42],
      ],
      { fill: "metal" },
    ),
    rect(33, 42, 38, 1.3, { fill: "accent" }),
    line(
      [
        [48, 43],
        [48, 54],
        [48, 50],
        [42, 50],
        [55, 50],
      ],
      edge,
    ),
    line(
      [
        [57, 43],
        [62, 51],
        [62, 43],
      ],
      edge,
    ),
    circle([48, 54], 1.2, { fill: "hot" }),
    circle([62, 51], 1.5, { fill: "metal" }),
    line(
      [
        [-76, 18],
        [-76, 21],
        [-41, 21],
        [-41, 18],
      ],
      edge,
    ),
    line(
      [
        [-65, 18],
        [-65, 21],
        [-54, 21],
        [-54, 18],
      ],
      edge,
    ),
    rect(-20, 17, 28, 3, { fill: "metal" }),
    rect(10, 17, 13, 3, { fill: "metal" }),
    rect(-80, -16, 49, 2, { fill: "metal" }),
    rect(-62, -18, 5, 6, { fill: "cool" }),
    rect(-50, -18, 4, 6, { fill: "muted" }),
    ...screw(-79, -15, 12, rotating ? phase : 0, p.pitch),
    ...caption(-65, "SHAFT", r.rpm.toFixed(1) + " rpm", "force"),
    ...caption(65, "SHIP SPEED", r.knots.toFixed(2) + " kn", "cool"),
    text([77, 5], "01", "metal", 5),
  ];
  for (let i = 0; i < 6; i++)
    out.push(rect(37 + i * 5, 36, 3.8, 4, { fill: "dark" }));
  for (let i = 0; i < 7; i++)
    out.push(rect(33 + i * 4.6, 19.4, 2.5, 3, { fill: "dark" }));
  for (let i = 0; i < 4; i++)
    out.push(rect(41 + i * 5.1, 28, 3.2, 3, { fill: "dark" }));
  if (r.knots > 0)
    for (const y of [-8, -16, -23])
      out.push(
        ...tracers(
          [
            [-84, y],
            [-98, y - 0.6],
          ],
          4,
          phase * 2,
          "cool",
          0.72,
        ),
      );
  if (r.knots > 0)
    out.push(arrow([73, 31], [76 + Math.min(20, r.knots), 31], "cool"));
  return out;
}

export function dieselSection(
  p: Params,
  r: ReturnType<typeof shipDieselPoint>,
  phase: number,
): Shape[] {
  const on = r.rpm > 0;
  const a = on ? phase * tau : 0;
  const s = ship(p, r, phase);
  s.push(
    text([-93, 49], "TWO-STROKE", "accent", 5, "start"),
    text([-93, 40], "6 cylinders · direct drive", "metal", 4.3, "start"),
    polygon(
      [
        [-44, 17],
        [-41, 31],
        [-29, 31],
        [-27, 17],
      ],
      { fill: "metal" },
    ),
    rect(-42, 28, 13, 4, { fill: "accent" }),
    ...caption(0, "FUEL FLOW", r.fuel_kg_h.toFixed(0) + " kg/h", "accent"),
    rect(-35, -18.5, 91, 30, { fill: "muted", opacity: 0.24 }),
    rect(-38, -17, 95, 4, { fill: "metal", opacity: 0.5 }),
    circle([-38, -15], 4.8, caseStyle),
    line([polar(4.1, a, [-38, -15]), polar(4.1, a + Math.PI, [-38, -15])], {
      stroke: "accent",
      width: 1.4,
    }),
    ...pipe(
      [
        [-36, 30],
        [-36, 15],
        [49, 15],
      ],
      "hot",
      -phase,
      on,
      9,
    ),
  );
  // Slider-crank geometry in drawing units. Crosshead and crown translate
  // together and each big end follows its crankpin.
  [0, 4, 2, 5, 1, 3].forEach((offset, i) => {
    const x = -27 + i * 15,
      theta = a - (offset * tau) / 6;
    const pin: Vec = [x + 3.55 * Math.sin(theta), -15 + 3.55 * Math.cos(theta)];
    const cross = pin[1] + Math.sqrt(10.5 ** 2 - (pin[0] - x) ** 2);
    const crown = cross + 6.5;
    const fire = on && Math.cos(theta - 0.45) > 0.68;
    s.push(
      rect(x - 5.6, -2, 11.2, 13, caseStyle),
      rect(x - 4.8, crown, 9.6, 10.7 - crown, {
        fill: fire ? "hot" : "cool",
        opacity: fire ? 0.85 : 0.24,
      }),
      rect(x - 1, 9.8, 2, 3, { fill: "force" }),
      line(
        [
          [x - 3.8, -9],
          [x - 3.8, 0],
          [x + 3.8, 0],
          [x + 3.8, -9],
        ],
        edge,
      ),
      circle([x, -15], 4.2, { fill: "dark", stroke: "muted", width: 0.65 }),
      line([[x, -15], pin], { stroke: "accent", width: 2.2 }),
      line([pin, [x, cross], [x, crown]], { stroke: "metal", width: 1.7 }),
      circle(pin, 1.4, { fill: "force" }),
      rect(x - 3.5, cross - 1, 7, 2, { fill: "muted" }),
      rect(x - 4.85, crown - 2.4, 9.7, 2.4, { fill: "metal" }),
      line(
        [
          [x - 4, crown - 0.6],
          [x + 4, crown - 0.6],
        ],
        { stroke: "dark", width: 0.35 },
      ),
    );
  });
  return s;
}

export function electricSection(
  p: Params,
  r: ReturnType<typeof shipPower>,
  phase: number,
): Shape[] {
  const s = ship(p, r, phase);
  const live = r.heat_W > 0,
    spin = r.rpm > 0 ? phase : 0;
  s.push(
    text([-93, 49], "STEAM TO ELECTRIC", "good", 5, "start"),
    text(
      [-93, 40],
      (r.heat_W / 1e6).toFixed(2) + " MW thermal input",
      "hot",
      4.5,
      "start",
    ),
    ...caption(0, "GENERATOR", (r.bus_W / 1e6).toFixed(2) + " MW", "good"),
    rect(-43, 17, 20, 7, { fill: "muted" }),
    rect(-42, 24, 18, 1.8, { fill: "metal" }),
    // The heat source is a boundary of the model.
    rect(34, -11, 30, 19, { ...caseStyle, stroke: "hot" }),
    text([49, 0], "HEAT", "hot", 4.5),
    ...pipe(
      [
        [60, -6],
        [38, -6],
        [38, -3],
        [60, -3],
      ],
      "hot",
      phase,
      live,
    ),
    ...pipe(
      [
        [34, 6],
        [26, 6],
        [26, 9],
        [17, 9],
        [17, 4],
      ],
      "hot",
      phase,
      live,
    ),
    ...pipe(
      [
        [17, -5],
        [17, -14],
        [51, -14],
        [51, -11],
      ],
      "cool",
      phase,
      live,
    ),
    polygon(
      [
        [6, 1],
        [26, 7],
        [26, -8],
        [6, -2],
      ],
      caseStyle,
    ),
    line(
      [
        [-11, 0],
        [25, 0],
      ],
      { stroke: "metal", width: 1.7 },
    ),
    rect(-15, -6, 17, 12, { ...caseStyle, stroke: "good" }),
    text([-6.5, -1.7], "GEN", "good", 4.2),
    ...pipe(
      [
        [-15, 0],
        [-33, 0],
        [-33, -10],
      ],
      "good",
      phase,
      r.rpm > 0,
    ),
    rect(-44, -20, 22, 11, { ...caseStyle, stroke: "good" }),
    text([-33, -16.2], "MOTOR", "good", 4.1),
    line(
      [
        [17, 8],
        [17, 24],
      ],
      edge,
    ),
    text([17, 28], "Turbine", "metal", 4.2),
    circle([-50, -15], 4, caseStyle),
    line(
      [
        polar(3, spin * tau, [-50, -15]),
        polar(3, spin * tau + Math.PI, [-50, -15]),
      ],
      { stroke: "force", width: 1.3 },
    ),
  );
  for (let i = 0; i < 5; i++) {
    const x = 9 + i * 3.9;
    const dy =
      (2 + i * 0.85) * Math.cos((live ? phase * tau * 2 : 0) + i * 0.57);
    s.push(
      line(
        [
          [x - 1, -dy],
          [x + 1, dy],
        ],
        { stroke: "force", width: 1.45 },
      ),
    );
  }
  return s;
}

export function subSection(
  p: Params,
  r: ReturnType<typeof researchDive>,
  phase: number,
): Shape[] {
  const up = r.lift_N > 0;
  const spin = r.speed > 0 ? phase : 0;
  const s: Shape[] = [
    rect(-100, -60, 200, 120, { fill: "fluid", opacity: 0.07 }),
    ...[-31, -16, -1, 14, 29].map((y) =>
      line(
        [
          [-100, y],
          [100, y],
        ],
        { stroke: "cool", width: 0.35, opacity: 0.18 },
      ),
    ),
    text([-94, 49], "SCIENCE DIVE", "cool", 5, "start"),
    text([-94, 40], p.density + " kg/m³", "metal", 4.5, "start"),
    text(
      [93, 49],
      r.lift_N === 0 ? "NEUTRAL" : up ? "BUOYANT" : "HEAVY",
      r.lift_N === 0 ? "good" : "force",
      5,
      "end",
    ),
    text(
      [93, 40],
      r.lift_N === 0 ? "No trim thrust" : up ? "Thrust down" : "Thrust up",
      "metal",
      4.4,
      "end",
    ),
    // Skids, shell, bow viewing port and a small sampling arm.
    line(
      [
        [-50, -18],
        [-50, -28],
        [53, -28],
        [59, -24],
      ],
      { stroke: "metal", width: 2 },
    ),
    line(
      [
        [35, -15],
        [35, -28],
      ],
      { stroke: "metal", width: 2 },
    ),
    polygon(
      [
        [-77, -4],
        [-61, 9],
        [-35, 17],
        [39, 17],
        [61, 10],
        [68, 0],
        [60, -13],
        [39, -22],
        [-40, -22],
        [-70, -9],
      ],
      { fill: "dark", stroke: "force", width: 1.4 },
    ),
    polygon(
      [
        [-64, 8],
        [-39, 20],
        [39, 20],
        [55, 13],
        [46, 13],
        [-35, 13],
      ],
      { fill: "force" },
    ),
    rect(-5, 19, 14, 4, { fill: "muted" }),
    line(
      [
        [2, 21],
        [2, 32],
        [10, 32],
      ],
      { stroke: "metal", width: 1.4 },
    ),
    circle([10, 32], 1.7, { fill: "cool" }),
    line(
      [
        [39, -17],
        [56, -26],
        [76, -19],
        [82, -21],
      ],
      { stroke: "force", width: 1.8 },
    ),
    line(
      [
        [76, -19],
        [82, -15],
      ],
      { stroke: "force", width: 1.6 },
    ),
    circle([56, -26], 2, { fill: "accent" }),
    circle([49, -1], 14, { fill: "fluid", stroke: "metal", width: 1.8 }),
    circle([52, 1], 10, { fill: "dark", stroke: "cool", width: 0.8 }),
    circle([55, 4], 3.2, { fill: "cool", opacity: 0.55 }),
    rect(-46, -13, 32, 21, caseStyle),
    rect(-44.5, -11.5, 29, (18 * p.ballast) / 1000, { fill: "fluid" }),
    rect(-37, -5.5, 14, 6.2, { fill: "dark", opacity: 0.86 }),
    text([-30, -4], "TRIM", "metal", 4.2),
    rect(-8, -13, 30, 21, caseStyle),
    text([7, 1], "BATTERY", "good", 4.1),
    rect(-77, -6, 24, 6, { fill: "metal" }),
    ...screw(-77, -3, 12, spin, 90),
    ...pipe(
      [
        [-8, -9],
        [-11, -9],
        [-11, -17],
        [-53, -17],
        [-53, -3],
      ],
      "good",
      -phase,
      r.speed > 0,
      9,
    ),
    ...caption(-66, "TRIM WATER", p.ballast + " kg", "cool"),
    ...caption(0, "HOVER LOAD", (r.hover_W / 1000).toFixed(2) + " kW", "force"),
    ...caption(66, "ENDURANCE", r.hours.toFixed(1) + " h", "good"),
  ];
  for (let i = 0; i < 6; i++)
    s.push(
      rect(-5 + i * 4.2, -10, 3, 6, {
        fill: i < (1 - p.reserve / 100) * 6 ? "good" : "muted",
      }),
    );
  for (const x of [-55, 29]) {
    s.push(
      rect(x - 5, -14, 10, 25, caseStyle),
      line(
        [
          [x - 4, -1],
          [x + 4, -1],
        ],
        { stroke: "metal", width: 1.2 },
      ),
      circle([x, -1], 1.6, { fill: "accent" }),
    );
    if (r.lift_N !== 0) {
      const length = 9 + Math.min(11, Math.abs(r.lift_N) / 500);
      const a = up ? 22 : -20;
      s.push(
        arrow([x, a], [x, a + (up ? -length : length)], "force"),
        ...tracers(
          [
            [x, up ? -14 : 11],
            [x, up ? 14 : -14],
          ],
          4,
          phase * 3,
          "cool",
          0.8,
        ),
      );
    }
  }
  if (r.speed > 0)
    s.push(
      arrow([69, 0], [74 + p.speed * 4, 0], "cool"),
      ...tracers(
        [
          [-82, -3],
          [-99, -3],
        ],
        4,
        phase * 2,
        "cool",
        1,
      ),
    );
  return s;
}
