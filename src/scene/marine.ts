import type { Foundry } from "./foundry";
import { barrel, cylinderNames } from "./steamCylinder";
import { vec } from "./parts";
import { crosshead } from "../sim/steamMotion";
import { rad } from "../sim/common";
import { steam } from "../sim/steam";
import type { Params } from "../sim/catalog";

export function marine(w: Foundry, p: Params) {
  const {
    k,
    root,
    green,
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
  } = w;
  const { group, cyl, ring, box, steel, iron, brass, copper, black, al } = k;
  const base = group(root, "Bedplate");
  bed(base, 0, -1.913, 0, 6.248, 1.61);
  const floor = -1.79,
    axle = -1.196,
    cy = 1.021,
    crank = 0.367,
    rod = 1.134;
  const stages = steam(w.m, p, 0).steam!.stages;
  // Diagram scale normalized by the LP cylinder. The lower bound keeps
  // the smallest crosshead readable at extreme pressure ratios.
  const radii = stages.map((stage) =>
    Math.max(0.179, 0.7 * Math.sqrt(stage.swept / stages[2].swept)),
  );
  const pitch = 1.59 + gap;
  const shaft = group(root, "Crankshaft", 0, axle);
  moving.push(shaft);
  const shaftLength = pitch + 1.094;
  for (const d of [-1, 1]) {
    const fly = wheel(
      root,
      "Flywheel",
      d * (shaftLength - 0.097),
      axle,
      0,
      0.562,
      9,
      green,
    );
    fly.rotation.y = Math.PI / 2;
    animate.push((f) => fly.rotation.set(f.angle * rad, Math.PI / 2, 0));
    for (const u of [0.5, 1.5]) {
      const x = d * (u * pitch - (u === 1.5 ? 0.098 : 0));
      box(base, green, 0.268, 0.48, 0.489, x, floor + 0.237, 0, 0.034);
      cyl(base, green, 0.206, 0.266, x, axle, 0, "x");
      ring(base, brass, 0.163, 0.087, 0.275, x, axle, 0, "x");
      box(base, oxide, 0.338, 0.086, 0.481, x, axle + 0.085, 0, 0.018);
      for (const side of [-1, 1])
        bolt(base, x, axle + 0.131, side * 0.171, 0.035, "y");
    }
  }
  anchor(shaft, 0.684);
  for (let i = 0; i < 3; i++) {
    const x = pitch * (i - 1),
      r = radii[i];
    const phase = 120 * i;
    const throwArm = group(shaft, "", x);
    throwArm.rotation.x = phase * rad;
    for (const sign of [-1, 1]) {
      box(throwArm, iron, 0.109, 0.734, 0.199, 0.188 * sign, 0.129, 0, 0.038);
      cyl(throwArm, steel, 0.195, 0.082, 0.187 * sign, -0.153, 0, "x");
      cyl(throwArm, brass, 0.145, 0.077, 0.193 * sign, crank, 0, "x");
      const len =
        i + sign < 0 || i + sign > 2
          ? shaftLength - pitch - 0.19
          : pitch / 2 - 0.19;
      cyl(throwArm, steel, 0.094, len, (0.19 + len / 2) * sign, 0, 0, "x");
    }
    cyl(throwArm, steel, 0.098, 0.416, 0, crank, 0, "x");
    const connecting = link(root, "Connecting rod", rod, 0.134, al, "yz");
    const { slide } = barrel(
      w,
      cylinderNames[i],
      vec(x, cy, 0),
      r,
      2 * crank,
      cy - axle - rod,
      Math.PI,
      i,
    );
    cyl(slide, brass, 0.074, 0.418, 0, 0, 0, "x");
    animate.push((f) => {
      shaft.rotation.x = f.angle * rad;
      const pin = crosshead(f.angle + phase, crank, rod);
      connecting.place(
        vec(x, axle + pin.along, pin.side),
        vec(x, axle + pin.pin, 0),
      );
    });
    for (const sign of [-1, 1]) {
      column(
        base,
        x + sign * (r + 0.05),
        floor,
        -0.264,
        cy - floor - 0.43,
        0.083,
      );
      box(
        base,
        green,
        0.106,
        1.008,
        0.177,
        x + sign * 0.241,
        0.021,
        -0.063,
        0.02,
      );
      box(
        base,
        steel,
        0.055,
        0.99,
        0.093,
        x + sign * 0.202,
        0.021,
        0.042,
        0.009,
      );
      for (const h of [-0.397, 0.397])
        bolt(base, x + sign * 0.24, h, 0.075, 0.029);
    }
    const hood = group(root, "Receiver", x, cy + 0.61 + gap);
    ring(hood, gold, 0.19, 0.11, 0.062);
    cyl(hood, oxide, 0.117, 0.283, 0, 0.063);
    gauge(hood, 0, 0.158, 0.135, 0.112, i);
    if (i < 2) {
      const high = 2.031 + gap + i * 0.061;
      const feed = pipe(
        root,
        i ? "IP receiver" : "HP receiver",
        [
          vec(x, 1.566 + gap, -0.083),
          vec(x, high, -0.123),
          vec(x + pitch * 0.246, high + 0.126, -0.1),
          vec(x + pitch * 0.719, high + 0.068, -0.119),
          vec(x + pitch - 0.19, high - 0.105, -0.196),
          vec(x + pitch - 0.189, 1.532 + gap, -0.136),
        ],
        0.065 + i * 0.021,
        i ? brass : copper,
        "receiver",
      );
      anchor(feed, x + pitch * 0.45, high + 0.121, -0.12);
    }
  }
  const bx = -2.621 - gap * 1.45;
  drum(root, "Boiler", bx, -0.565, -0.19, 0.368, 2.392);
  pipe(
    root,
    "Steam supply",
    [
      vec(bx, 0.884, -0.19),
      vec(bx, 1.583, -0.117),
      vec(bx + 0.189, 1.852, -0.11),
      vec(-pitch - 0.17, 1.806, -0.099),
      vec(-pitch - 0.12, 1.541, 0),
    ],
    0.061,
  );
  const cx = 2.621 + gap * 1.54;
  drum(root, "Condenser", cx, 0.044, -0.467, 0.328, 1.203);
  pipe(
    root,
    "Steam exhaust",
    [
      vec(pitch + 0.401, 1.45, -0.391),
      vec(cx, 1.45, -0.482),
      vec(cx + 0.073, 1.101, -0.467),
      vec(cx, 0.61, -0.467),
    ],
    0.096,
    iron,
    "spent",
  );
  pipe(
    root,
    "Feedwater",
    [
      vec(cx, -0.339, -0.466),
      vec(cx, -0.964, -0.69),
      vec(cx - 0.41, -1.732, -0.707),
      vec(-2.209, -1.765, -0.72),
      vec(bx, -1.476, -0.269),
    ],
    0.041,
    brass,
    "feed",
  );
  for (let j = -3; j <= 3; j++)
    box(base, black, 0.35, 0.032, 0.372, j * 0.669, -1.792, 0.547, 0.005);
  return output(vec(0, 0.111, 0), 4.082);
}
