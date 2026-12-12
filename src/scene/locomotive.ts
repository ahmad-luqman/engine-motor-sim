import * as T from "three";
import { type Foundry } from "./foundry";
import { barrel } from "./steamCylinder";
import { vec, tau } from "./parts";
import { crosshead } from "../sim/steamMotion";
import { mist } from "./vapor";
import { rad } from "../sim/common";

export function locomotive(w: Foundry) {
  const {
    k,
    root,
    green,
    jade,
    red,
    cream,
    oxide,
    gold,
    gap,
    closed,
    bolt,
    anchor,
    wheel,
    link,
    animate,
    pipe,
    gauge,
    output,
  } = w;
  const {
    group,
    ring,
    cyl,
    box,
    mesh,
    steel,
    copper,
    black,
    iron,
    brass,
    repeat,
  } = k;
  const base = group(root, "Frames");
  for (const d of [-1, 1]) {
    const z = d * 0.694;
    box(base, oxide, 6.84, 0.125, 0.174, 0, -1.53, z, 0.025);
    box(base, steel, 6.84, 0.055, 0.105, 0, -1.453, z, 0.016);
    box(base, green, 6.123, 0.228, 0.13, 0, -0.04, d * 0.511, 0.014);
    box(base, black, 6.37, 0.122, 0.166, 0, 0.292, d * 0.764, 0.017);
    box(base, red, 6.39, 0.041, 0.184, 0, 0.32, d * 0.764, 0.006);
    box(base, iron, 6.26, 0.057, 0.28, 0, 0.387, d * 0.711, 0.009);
    for (let j = -12; j <= 12; j++)
      cyl(base, steel, 0.019, 0.044, j * 0.242, 0.269, d * 0.844, "z", 8);
    for (let j = -4; j <= 4; j++)
      box(base, black, 0.31, 0.091, 1.041, j * 0.741, -1.62, d * 0.562, 0.018);
  }
  for (const x of [-2.981, 2.951]) {
    box(base, red, 0.148, 0.321, 1.846, x, 0.187, 0, 0.024);
    for (const d of [-1, 1]) {
      cyl(
        base,
        black,
        0.114,
        0.289,
        x + 0.145 * Math.sign(x),
        0.174,
        0.66 * d,
        "x",
      );
      cyl(
        base,
        iron,
        0.182,
        0.068,
        x + 0.277 * Math.sign(x),
        0.174,
        0.66 * d,
        "x",
      );
    }
  }
  const cy = -0.437,
    cx = 1.55,
    r = 0.5,
    L = 1.95,
    offset = 1.33;
  const z = 0.76 + gap;
  for (const d of [-1, 1]) {
    const front = d > 0;
    const driver = wheel(root, "Driving wheel", cx, cy, d * z, 0.991, 14, red);
    const counterweight = ring(
      driver,
      red,
      0.861,
      0.493,
      0.177,
      0,
      0,
      0,
      "z",
      1.593,
      -0.7965,
    );
    counterweight.rotation.y = Math.PI / 2;
    const rim = group(driver, "Crank pin", -r, 0);
    cyl(rim, black, 0.16, 0.211, 0, 0, 0, "z");
    cyl(rim, steel, 0.092, 0.47, 0, 0, d * 0.157, "z");
    if (front) anchor(driver, 0, 0, 0.187);
    const axle = front ? 0 : 90;
    animate.push((f) => (driver.rotation.z = -(f.angle + axle) * rad));
    for (const x of [-2.47, -0.824]) {
      const truck = wheel(
        root,
        "Leading wheels",
        x,
        -0.896,
        d * (0.647 + gap),
        0.533,
        10,
        red,
      );
      animate.push((f) => (truck.rotation.z = -f.angle * rad * 2));
      box(base, oxide, 0.22, 0.895, 0.191, x, -0.483, d * 0.465, 0.018);
    }
  }
  cyl(base, steel, 0.146, 2 * z, cx, cy, 0, "z");
  const side = 1.015 + gap;
  const centre = cx - L - offset;
  const { piston } = barrel(
    w,
    "Power cylinder",
    vec(centre, cy, side),
    0.358,
    1,
    offset,
    -Math.PI / 2,
  );
  for (const d of [-1, 1]) {
    box(base, steel, 1.478, 0.046, 0.117, cx - L, cy + 0.216 * d, side, 0.013);
    for (const x of [cx - L - 0.683, cx - L + 0.683]) {
      box(base, green, 0.083, 0.084, 0.247, x, cy + 0.216 * d, side, 0.014);
      bolt(base, x, cy + 0.216 * d, side + 0.133, 0.036);
    }
  }
  const rod = link(root, "Connecting rod", L, 0.134);
  const shaft = group(root, "Eccentric", cx, cy, side + 0.219);
  w.moving.push(shaft);
  cyl(shaft, steel, 0.16, 0.069, 0, 0, 0, "z");
  cyl(shaft, brass, 0.144, 0.055, 0, 0.067, 0.043, "z");
  const reach = link(root, "Valve gear", 2.773, 0.052, gold);
  const guide = group(root, "Valve gear", 0, cy + 0.537, side + 0.237);
  w.moving.push(guide);
  box(guide, steel, 1.121, 0.051, 0.06, -0.522, 0, 0, 0.011);
  animate.push((f) => {
    const a = f.angle * rad,
      { along, side: y, pin } = crosshead(f.angle, r, L);
    const xx = cx - pin;
    piston.position.y = xx - offset - centre;
    rod.place(vec(xx, cy, side + 0.106), vec(cx - along, cy + y, side + 0.106));
    shaft.rotation.z = -a;
    const sx = cx + 0.067 * Math.sin(a),
      sy = cy + 0.067 * Math.cos(a);
    const target = sx - Math.sqrt(2.773 ** 2 - (guide.position.y - sy) ** 2);
    guide.position.x = target;
    reach.place(
      vec(target, guide.position.y, guide.position.z),
      vec(sx, sy, guide.position.z),
    );
  });
  const boiler = group(root, "Boiler", -0.106, 1.009 + gap * 1.1);
  const R = 0.623;
  const arc = closed ? tau : Math.PI;
  ring(boiler, green, R, 0.571, 4.223, 0, 0, 0, "x", arc, Math.PI / 2);
  if (!closed) {
    for (let i = -4; i <= 4; i++)
      for (let j = -3; j <= 3; j++) {
        const y = i * 0.116,
          z = j * 0.128;
        if (Math.hypot(y, z) > 0.527) continue;
        cyl(boiler, i % 2 ? brass : copper, 0.05, 4.197, 0, y, z, "x", 16);
        ring(boiler, black, 0.047, 0.032, 0.035, -2.09, y, z, "x");
      }
    for (const d of [-1, 1])
      box(boiler, brass, 4.205, 0.061, 0.059, 0, d * 0.598, 0.022);
  }
  for (let i = -3; i <= 3; i++) {
    const x = i * 0.668;
    ring(boiler, black, 0.65, 0.592, 0.081, x, 0, 0, "x");
    ring(boiler, gold, 0.659, 0.636, 0.042, x, 0, 0, "x");
    box(boiler, steel, 0.098, 0.086, 0.093, x, -0.118, 0.648, 0.013);
    bolt(boiler, x, -0.118, 0.693, 0.021);
  }
  anchor(boiler, 0.25, 0.39, 0.483);
  // Smokebox, chimney and front door.
  const smoke = group(boiler, "Smokebox", -2.413 - gap);
  cyl(smoke, oxide, 0.653, 0.671, 0, 0, 0, "x");
  ring(smoke, black, 0.698, 0.516, 0.081, -0.344, 0, 0, "x");
  cyl(smoke, iron, 0.525, 0.082, -0.361, 0, 0, "x");
  cyl(smoke, black, 0.452, 0.071, -0.407, 0, 0, "x");
  cyl(smoke, brass, 0.11, 0.056, -0.452, 0, 0, "x");
  box(smoke, steel, 0.06, 0.519, 0.042, -0.486, 0, 0, 0.015).rotation.x = -0.57;
  repeat(24, (a) =>
    cyl(
      smoke,
      steel,
      0.031,
      0.062,
      -0.404,
      0.597 * Math.cos(a),
      0.597 * Math.sin(a),
      "x",
      8,
    ),
  );
  const exhaust = group(smoke, "Steam exhaust", 0, 0.75);
  cyl(exhaust, oxide, 0.295, 0.218, 0, -0.128);
  mesh(
    exhaust,
    new T.CylinderGeometry(0.212, 0.158, 0.581, 42, 1, true),
    black,
    0,
    0.168,
  );
  ring(exhaust, copper, 0.249, 0.148, 0.115, 0, 0.438);
  ring(exhaust, black, 0.267, 0.143, 0.062, 0, 0.493);
  anchor(exhaust, 0, 0.398, 0);
  animate.push(mist(exhaust));
  // Rear firebox and top fittings.
  const fire = group(boiler, "Firebox", 2.326 + gap);
  box(fire, green, 0.745, 1.221, 1.326, 0, 0, 0, 0.116);
  for (const i of [-1, 1]) {
    box(fire, black, 0.062, 1.282, 1.386, i * 0.303, 0, 0, 0.028);
    for (let j = -3; j <= 3; j++)
      bolt(fire, i * 0.301, j * 0.142, 0.698, 0.026);
  }
  box(fire, oxide, 0.499, 0.506, 0.084, 0, -0.091, 0.652, 0.034);
  for (let j = 0; j < 5; j++)
    box(
      fire,
      new T.MeshStandardMaterial({
        color: 0xd04d0e,
        emissive: 0xff3c06,
        emissiveIntensity: 1.5,
      }),
      0.306,
      0.031,
      0.018,
      0,
      0.067 - j * 0.078,
      0.697,
      0.004,
    );
  gauge(boiler, 2.118, 0.388, 0.73, 0.183);
  for (const [x, tall] of [
    [-1.094, 0.32],
    [0.962, 0.412],
  ]) {
    cyl(boiler, black, 0.332, 0.106, x, 0.602);
    cyl(boiler, jade, 0.259, tall, x, 0.624 + tall / 2);
    ring(boiler, brass, 0.264, 0.193, 0.053, x, 0.619 + tall);
    mesh(
      boiler,
      new T.SphereGeometry(1, 36, 20),
      gold,
      x,
      0.625 + tall,
    ).scale.set(0.258, 0.139, 0.258);
  }
  const supply = pipe(
    root,
    "Steam supply",
    [
      vec(0.836, 1.887 + gap, 0.228),
      vec(0.823, 1.927 + gap, 0.718),
      vec(0.531, 1.814 + gap, 0.811),
      vec(-1.46, 1.794 + gap, 0.826),
      vec(centre, 1.711 + gap, 0.856),
      vec(centre, 0.498, side),
      vec(centre, 0.088, side),
    ],
    0.057,
  );
  anchor(supply, -0.54, 1.8 + gap, 0.811);
  pipe(
    root,
    "Steam exhaust",
    [
      vec(centre - 0.493, 0.064, side),
      vec(-2.367, 0.226, side),
      vec(-2.528, 0.504, 0.738),
      vec(-2.522 - gap, 1.323 + gap, 0.231),
      vec(-2.522 - gap, 2.264 + gap, 0),
    ],
    0.048,
    iron,
    "spent",
  );
  for (let i = -1; i <= 1; i++) {
    const valve = group(boiler, "Boiler", i * 0.156 + 0.158, 0.676);
    cyl(valve, brass, 0.058, 0.216);
    cyl(valve, black, 0.061, 0.062, 0, 0.128, 0, "y", 8);
    cyl(valve, cream, 0.043, 0.043, 0, 0.169);
  }
  return {
    ...output(vec(0, 0.179, 0.11), 4.09),
    envelope: [vec(-2.55 - gap, 2.97 + gap * 1.1, 0.23)],
  };
}
