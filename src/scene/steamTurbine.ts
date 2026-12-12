import * as T from "three";
import type { Foundry } from "./foundry";
import { vec, tau } from "./parts";
import { blade } from "./propeller";
import { rad } from "../sim/common";

export function axialSteam(w: Foundry) {
  const {
    k,
    root,
    green,
    jade,
    wall,
    gold,
    gap,
    closed,
    bolt,
    anchor,
    animate,
    pipe,
    gauge,
    output,
    moving,
    bed,
    drum,
  } = w;
  const { group, cyl, ring, box, brass, steel, iron, black, metal, repeat } = k;
  const base = group(root, "Bearing frame");
  bed(base, 0, -1.517, 0, 7.248, 1.722);
  const span = 2.064 + 1.3 * gap;
  const shaft = group(root, "Turbine shaft");
  moving.push(shaft);
  cyl(shaft, steel, 0.137, 2 * span + 1.725, 0, 0, 0, "x");
  anchor(shaft, -span - 0.671);
  animate.push((f) => (shaft.rotation.x = f.angle * rad));
  const count = 10;
  const exhaust = group(root, "Steam exhaust", span + 0.126);
  const casing = group(root, "Casing", 0, -gap * 0.421, 0);
  const bladeSteel = metal(0xe6dfd5, 0.219, 0.85);
  const arc = closed ? tau : Math.PI;
  const start = closed ? 0 : Math.PI / 2;
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1),
      x = (t - 0.5) * 2 * (span - 0.188);
    const tip = 0.617 + 0.51 * t ** 1.75;
    const hub = 0.306 - 0.08 * t;
    const h = tip + 0.082;
    const shell = group(casing, "", x);
    // Alternate fixed rows and rotating rows. Steam occupies progressively
    // more volume as pressure falls through the axial machine.
    const width = 0.41 + gap * 0.08;
    ring(shell, green, h + 0.111, h, width, 0, 0, 0, "x", arc, start);
    ring(shell, wall, h + 0.03, tip + 0.003, width, 0, 0, 0, "x", arc, start);
    for (const d of [-1, 1]) {
      const end = width * 0.455 * d;
      ring(
        shell,
        jade,
        h + 0.139,
        h + 0.066,
        0.037,
        end,
        0,
        0,
        "x",
        arc,
        start,
      );
      if (!closed) {
        box(shell, green, width, 0.162, 0.218, 0, d * (h + 0.077), 0, 0.019);
        box(shell, gold, width, 0.024, 0.243, 0, d * (h + 0.016), 0, 0.008);
        bolt(shell, d * 0.101, d * (h + 0.093), 0.12, 0.046);
      }
    }
    for (const rotor of [false, true]) {
      const row = group(
        rotor ? shaft : casing,
        rotor ? "Rotating blades" : "Guide vanes",
        x + (rotor ? 0.1 : -0.1),
      );
      const radius = rotor ? hub : hub + 0.043;
      const n = rotor ? 32 : 36;
      const nVisible = rotor || closed ? n : n / 2 + 1;
      const airfoil = blade(
        radius,
        tip + (rotor ? -0.018 : 0.022),
        rotor ? "rotor" : "vane",
      );
      const foils = new T.InstancedMesh(
        airfoil,
        rotor ? bladeSteel : brass,
        nVisible,
      );
      for (let j = 0; j < nVisible; j++)
        foils.setMatrixAt(
          j,
          new T.Matrix4().makeRotationX((rotor ? 0 : Math.PI) + (tau * j) / n),
        );
      row.add(foils);
      if (rotor) {
        cyl(row, iron, hub + 0.012, 0.185, 0, 0, 0, "x");
        ring(row, steel, hub + 0.024, hub - 0.054, 0.162, 0, 0, 0, "x");
        cyl(row, black, hub * 0.67, 0.234, 0, 0, 0, "x");
        ring(row, steel, tip - 0.009, tip - 0.026, 0.091, 0, 0, 0, "x");
        if (i === 7) anchor(row, 0, 0, 0.648);
      } else {
        ring(
          row,
          gold,
          tip + 0.034,
          tip - 0.035,
          0.096,
          0,
          0,
          0,
          "x",
          arc,
          start,
        );
        if (i === 2) anchor(row, 0, tip, 0);
      }
    }
  }
  anchor(casing, 0.227, -0.844, 0.122);
  for (const d of [-1, 1]) {
    const x = d * (span + 0.479);
    const r = d > 0 ? 1.317 : 0.826;
    ring(casing, green, r, 0.209, 0.214, d * span, 0, 0, "x", arc, start);
    ring(
      casing,
      gold,
      r + 0.049,
      r - 0.125,
      0.083,
      d * (span + 0.096),
      0,
      0,
      "x",
    );
    repeat(26, (a) =>
      cyl(
        casing,
        steel,
        0.029,
        0.051,
        d * (span + 0.149),
        (r - 0.034) * Math.cos(a),
        (r - 0.034) * Math.sin(a),
        "x",
        6,
      ),
    );
    cyl(base, green, 0.324, 0.429, x, 0, 0, "x");
    ring(base, brass, 0.286, 0.149, 0.473, x, 0, 0, "x");
    box(base, green, 0.495, 1.237, 0.746, x, -0.818, 0, 0.075);
    box(base, iron, 0.501, 0.136, 0.808, x, -0.14, 0, 0.036);
    for (const z of [-0.304, 0.304]) bolt(base, x, -0.064, z, 0.066, "y");
    box(base, jade, 0.608, 0.137, 0.943, x, -1.379, 0, 0.028);
  }
  cyl(shaft, steel, 0.235, 0.082, -span - 0.799, 0, 0, "x");
  const boiler = drum(
    root,
    "Boiler",
    -span - 1.153,
    -0.391,
    -0.318,
    0.351,
    1.846,
  );
  gauge(boiler, 0, 0.592, 0.409, 0.157);
  const supply = pipe(
    root,
    "Steam supply",
    [
      vec(-span - 1.153, 0.756, -0.318),
      vec(-span - 1.04, 1.244, -0.269),
      vec(-span + 0.018, 1.246, -0.26),
      vec(-span + 0.074, 0.954, -0.166),
      vec(-span + 0.082, 0.676, -0.192),
    ],
    0.111,
  );
  anchor(supply, -span - 0.378, 1.271, -0.271);
  drum(root, "Condenser", span + 1.132, -0.664, -0.347, 0.361, 1.238);
  pipe(
    root,
    "Steam exhaust",
    [
      vec(span - 0.169, 1.09, -0.301),
      vec(span + 0.124, 1.586, -0.42),
      vec(span + 1.009, 1.48, -0.422),
      vec(span + 1.132, 0.737, -0.347),
      vec(span + 1.132, -0.018, -0.347),
    ],
    0.14,
    iron,
    "spent",
  );
  pipe(
    root,
    "Feedwater",
    [
      vec(span + 1.134, -1.18, -0.457),
      vec(span + 0.72, -1.299, -0.722),
      vec(-span - 0.836, -1.302, -0.742),
      vec(-span - 1.137, -1.168, -0.377),
    ],
    0.059,
    brass,
    "feed",
  );
  anchor(exhaust, 0, 1.461, -0.394);
  repeat(5, (a) => {
    const route = group(root, "");
    const coord = (x: number, r: number, t: number) =>
      vec(x, r * Math.cos(a + t), r * Math.sin(a + t));
    route.userData.steamPath = {
      kind: "turbine",
      r: 0.071,
      pts: [
        coord(-span, 0.422, 0),
        coord(-span / 2, 0.46, 0.12),
        coord(0, 0.52, 0.37),
        coord(span / 2, 0.63, 0.55),
        coord(span, 0.78, 0.751),
      ],
    };
  });
  return output(vec(0, 0, 0), 4.059);
}
