import { type Foundry } from "./foundry";
import { barrel } from "./steamCylinder";
import { vec } from "./parts";
import {
  beamMotion,
  beamMiddle,
  beamSize,
  beamStroke,
} from "../sim/steamMotion";

export function beamEngine(w: Foundry) {
  const {
    k,
    root,
    green,
    jade,
    oxide,
    gold,
    gap,
    bolt,
    anchor,
    wheel,
    link,
    animate,
    pipe,
    gauge,
    output,
    moving,
    column,
    bed,
    drum,
    stay,
  } = w;
  const { group, ring, cyl, box, steel, al, black, iron, brass, repeat } = k;
  const { span, pivot, axle, r, link: short, rod } = beamSize;
  const floor = -1.86;
  const base = group(root, "Beam frame");
  bed(base, -0.08, floor, 0, 6.92, 1.843);
  for (const d of [-1, 1]) {
    const z = 0.16 + d * (0.343 + gap * 0.56);
    column(base, 0, floor + 0.116, z, pivot - floor - 0.21, 0.157);
    repeat(8, (a) => {
      cyl(
        base,
        jade,
        0.027,
        pivot - floor - 0.77,
        0.157 * Math.cos(a),
        -0.23,
        z + 0.157 * Math.sin(a),
      );
    });
    box(base, green, 0.663, 0.219, 0.381, 0, pivot - 0.139, z, 0.026);
    cyl(base, green, 0.256, 0.328, 0, pivot, z, "z");
    ring(base, gold, 0.197, 0.113, 0.351, 0, pivot, z, "z");
    for (const s of [-1, 1])
      bolt(base, 0.255 * s, pivot - 0.025, z, 0.047, "y");
    stay(
      base,
      vec(0.062, floor + 1.481, z),
      vec(0.713, floor + 0.122, z),
      0.061,
      green,
    );
    stay(
      base,
      vec(-0.062, floor + 1.481, z),
      vec(-0.713, floor + 0.122, z),
      0.061,
      green,
    );
  }
  cyl(base, steel, 0.112, 1.27 + gap * 1.22, 0, pivot, 0.16, "z");
  const beam = group(root, "Rocking beam", 0, pivot, 0.16);
  moving.push(beam);
  // Web and curved-looking stepped flanges, with brass lining strips.
  for (const d of [-1, 1]) {
    box(beam, green, span, 0.221, 0.171, (d * span) / 2, 0, 0, 0.052);
    for (const sign of [-1, 1]) {
      const rail = group(beam, "", (d * span) / 2, sign * 0.138);
      rail.rotation.z = -sign * d * 0.062;
      box(rail, jade, span + 0.083, 0.064, 0.241, 0, 0, 0, 0.026);
      box(rail, gold, span - 0.115, 0.015, 0.246, 0, 0, 0, 0.006);
    }
    cyl(beam, green, 0.176, 0.242, d * span, 0, 0, "z");
    cyl(beam, gold, 0.124, 0.291, d * span, 0, 0, "z");
    cyl(beam, steel, 0.071, 0.416, d * span, 0, 0, "z");
    for (let j = 1; j <= 7; j++)
      bolt(beam, (d * span * j) / 8, 0, 0.086, 0.027);
  }
  anchor(beam, -0.911, 0.08, 0.13);
  const z = 0.386 + gap * 0.59;
  const fly = wheel(root, "Flywheel", span, axle, -0.018 - gap, 1.031, 12);
  const spindle = group(root, "Crankshaft", span, axle, z);
  moving.push(spindle);
  cyl(spindle, steel, 0.102, 1.224 + gap * 1.54, 0, 0, -0.429 - gap * 0.7, "z");
  box(spindle, oxide, 0.183, r + 0.271, 0.136, 0, r * 0.38, -0.146, 0.061);
  cyl(spindle, brass, 0.164, 0.122, 0, 0, -0.094, "z");
  cyl(spindle, steel, 0.075, 0.263, 0, r, -0.067, "z");
  anchor(fly, 0.692, 0.651, 0);
  const longRod = link(root, "Connecting rod", rod, 0.134, al);
  const shortRod = link(root, "Beam link", short, 0.098, steel);
  const slideLength = 1.712;
  barrel(
    w,
    "Power cylinder",
    vec(-span, beamMiddle - slideLength, z),
    0.382,
    beamStroke,
    slideLength,
    0,
  );
  animate.push((f) => {
    const q = beamMotion(f.angle);
    beam.rotation.z = q.beta;
    longRod.place(vec(q.dx, pivot + q.dy, z), vec(q.x, q.y, z));
    shortRod.place(vec(-q.dx, pivot - q.dy, z), vec(-span, q.slide, z));
    fly.rotation.z = spindle.rotation.z =
      Math.atan2(q.y - axle, q.x - span) - Math.PI / 2;
  });
  for (const d of [-1, 1]) {
    box(
      base,
      steel,
      0.048,
      1.294,
      0.108,
      -span + d * 0.212,
      beamMiddle,
      z,
      0.009,
    );
    for (const y of [beamMiddle - 0.568, beamMiddle + 0.562]) {
      box(base, green, 0.09, 0.094, 0.169, -span + d * 0.212, y, z, 0.019);
      bolt(base, -span + d * 0.212, y, z + 0.094, 0.025);
    }
  }
  box(base, green, 1.093, 0.347, 1.014, -span, -1.596, z - 0.031, 0.034);
  for (const d of [-1, 1])
    box(
      base,
      brass,
      1.112,
      0.031,
      1.039,
      -span,
      -1.596 + d * 0.126,
      z - 0.031,
      0.01,
    );
  const bx = -2.891 - gap;
  const boiler = drum(root, "Boiler", bx, -0.644, -0.25, 0.409, 2.068);
  gauge(boiler, 0, 0.72, 0.474, 0.172);
  const supply = pipe(
    root,
    "Steam supply",
    [
      vec(bx, 0.629, -0.25),
      vec(bx, 0.851, 0.01),
      vec(-2.491, 0.73, 0.405),
      vec(-2.408, 0.063, z),
      vec(-2.39, -0.588, z),
    ],
    0.061,
  );
  anchor(supply, bx, 0.769, 0.058);
  const cond = -0.92 + gap * 0.257;
  drum(root, "Condenser", cond, -1.148, 0.239, 0.279, 1.034);
  pipe(
    root,
    "Steam exhaust",
    [
      vec(-1.507, -0.459, z),
      vec(-1.315, -0.254, z),
      vec(cond, -0.31, 0.32),
      vec(cond, -0.621, 0.239),
    ],
    0.071,
    iron,
    "spent",
  );
  pipe(
    root,
    "Feedwater",
    [
      vec(cond, -1.489, 0.417),
      vec(cond, -1.513, 0.962),
      vec(-1.651, -1.589, 1.098),
      vec(bx, -1.568, 0.733),
      vec(bx, -1.315, 0.132),
    ],
    0.035,
    brass,
    "feed",
  );
  // The rear pedestal carries the flywheel bearing.
  box(base, green, 0.48, 1.068, 0.462, span, -1.174, -0.525 - gap, 0.041);
  ring(base, black, 0.218, 0.093, 0.411, span, axle, -0.544 - gap, "z");
  const envelope = [-1, 1].flatMap((sign) => [
    vec(sign * span, pivot + r + 0.195, 0),
    vec(sign * span, pivot + r + 0.21, z + 0.14),
  ]);
  return { ...output(vec(-0.14, -0.072, 0), 4.06), envelope };
}
