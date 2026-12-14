import * as T from "three";
import { batchRigid } from "./batch";
import { kit, tau, vec, type Mat, type Parent } from "./parts";
import type { Params } from "../sim/catalog";
import { shipDieselPoint } from "../sim/workshop/marine/diesel";
import { shipPower } from "../sim/workshop/marine/electricShip";
import { researchDive } from "../sim/workshop/marine/submersible";

type Point = [number, number, number];
type Style = ReturnType<typeof yard>;
type Motion = {
  rpm: number;
  pitch: number;
  trim: number;
  ballast: number;
  hot: boolean;
};

export function vesselMotion(id: string, p: Params): Motion {
  if (id === "research-submersible") {
    const r = researchDive(p);
    return {
      rpm: p.speed * 30,
      pitch: 85,
      trim: r.lift_N,
      ballast: p.ballast,
      hot: false,
    };
  }
  const r = id === "ship-diesel" ? shipDieselPoint(p) : shipPower(p);
  return {
    rpm: r.rpm,
    pitch: p.pitch,
    trim: 0,
    ballast: 0,
    hot: "heat_W" in r && r.heat_W > 0,
  };
}

// A scale model. The hull proportions and open machinery bays are chosen
// for visibility. Engine motion and linked controls follow the bench.
function yard() {
  const k = kit();
  const { metal, mesh, group, cyl, tube } = k;
  const root = new T.Group();
  const skin = group(root, "Removable plating");
  const moving: Parent[] = [skin];
  const actions: ((a: number, m: Motion) => void)[] = [];
  const paint = (color: number, gloss = 0.35) => metal(color, gloss, 0.26);
  const navy = paint(0x124668),
    deck = paint(0x2b5963),
    white = paint(0xe4edf0),
    rust = paint(0xb23023),
    orange = paint(0xff6321),
    yellow = paint(0xffb321),
    emerald = paint(0x0ba78e),
    window = metal(0x195276, 0.135, 0.55);
  function sphere(
    g: Parent,
    mat: Mat,
    r: number,
    x: number,
    y: number,
    z: number,
  ) {
    return mesh(g, new T.SphereGeometry(r, 36, 24), mat, x, y, z);
  }
  function pipe(g: Parent, mat: Mat, r: number, ...points: Point[]) {
    return tube(
      g,
      mat,
      points.map((v) => vec(...v)),
      r,
      Math.max(8, points.length * 5),
    );
  }
  function rod(g: Parent, mat: Mat, r: number, a: Point, b: Point) {
    const v = vec(...b).sub(vec(...a));
    const mid = vec(...a).addScaledVector(v, 0.5);
    const c = cyl(g, mat, r, v.length(), mid.x, mid.y, mid.z, "y", 12, 0);
    c.quaternion.setFromUnitVectors(vec(0, 1, 0), v.normalize());
    return c;
  }
  function movingGroup(g: Parent, x = 0, y = 0, z = 0) {
    const child = group(g, "", x, y, z);
    moving.push(child);
    return child;
  }
  return {
    ...k,
    root,
    skin,
    moving,
    actions,
    movingGroup,
    navy,
    deck,
    white,
    rust,
    orange,
    yellow,
    emerald,
    window,
    sphere,
    pipe,
    rod,
  };
}

// Parametric patches keep the sheer line, waterline and rake continuous.
function patch(nx: number, ny: number, at: (u: number, v: number) => Point) {
  const positions: number[] = [],
    indices: number[] = [];
  for (let j = 0; j <= ny; j++)
    for (let i = 0; i <= nx; i++) {
      positions.push(...at(i / nx, j / ny));
      if (j && i) {
        const d = j * (nx + 1) + i,
          c = d - 1,
          b = d - nx - 1,
          a = b - 1;
        indices.push(a, b, d, a, d, c);
      }
    }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

function propeller(k: Style, mount: Parent, r: number, vertical = false) {
  const { brass, copper, steel, cyl, movingGroup, mesh, actions, repeat } = k;
  const hub = movingGroup(mount);
  cyl(hub, copper, r * 0.19, r * 0.53, 0, 0, 0, "x");
  cyl(hub, steel, r * 0.12, r * 0.16, -r * 0.28, 0, 0, "x");
  // Swept, tapered blades. Vary their collective angle about the span.
  const blade = patch(18, 10, (u, v) => {
    const y = r * (0.14 + 0.86 * u),
      chord = r * (0.16 + 0.35 * Math.sin(Math.PI * u ** 1.4) ** 0.6);
    const x = (v - 0.5) * chord;
    const beta = 0.37 * (1 - u);
    return [
      x * Math.sin(beta) + r * 0.045 * Math.sin(v * Math.PI),
      y,
      x * Math.cos(beta) + r * 0.24 * u * u,
    ];
  });
  brass.side = T.DoubleSide;
  repeat(4, (angle) => {
    const span = k.group(hub, "");
    span.rotation.x = angle;
    const foil = mesh(span, blade, brass);
    k.moving.push(foil);
    actions.push((_, m) => {
      foil.rotation.y = 0.025 + (vertical ? 0.52 : m.pitch * 0.005);
    });
  });
  actions.push((a, m) => {
    hub.rotation.x = vertical ? Math.sign(m.trim) * a * 2 : m.rpm > 0 ? -a : 0;
  });
}

function buildShell(k: Style, diesel: boolean) {
  const {
    root,
    skin,
    mesh,
    navy,
    deck,
    white,
    rust,
    orange,
    steel,
    dark,
    black,
    window,
    box,
    cyl,
    ring,
    rod,
    group,
    sphere,
  } = k;
  // The sectional half-breadth narrows aft for the shaft and towards
  // the stem. Its flared topsides widen towards deck height.
  const width = (x: number) => {
    const t = (x + 4.9) / 10.1;
    return (
      1.06 *
      Math.sqrt(Math.max(0, 1 - Math.max(0, (t - 0.65) / 0.35) ** 2)) *
      Math.sqrt(Math.max(0, 1 - Math.max(0, (0.24 - t) / 0.24) ** 3))
    );
  };
  const side = (x: number, f: number, z: number): Point => {
    const aft = Math.max(0, (-x - 3.5) / 1.4);
    const bow = Math.max(0, (x - 3.4) / 1.8);
    return [
      x - (1 - f) * bow * 0.76,
      -0.89 + 1.84 * f + (1 - f) * aft * 0.99 + bow ** 2 * 0.22,
      z * width(x) * Math.sqrt(Math.max(0, 1 - (1 - f) ** 5)),
    ];
  };
  for (const material of [white, navy, deck, rust])
    material.side = T.DoubleSide;
  for (const sign of [-1, 1]) {
    for (const [left, right] of [
      [-4.9, -3.62],
      [-3.62, 2.76],
      [2.76, 5.2],
    ]) {
      for (const [a, b, material] of [
        [0, 0.14, rust],
        [0.14, 0.32, rust],
        [0.32, 0.86, navy],
        [0.86, 0.905, white],
        [0.905, 1, navy],
      ] as const) {
        const removable =
          sign === 1 && left === -3.62 && a >= 0.14 && b <= 0.86;
        mesh(
          removable ? skin : root,
          patch(32, 6, (u, v) =>
            side(left + (right - left) * u, a + (b - a) * v, sign),
          ),
          material,
        );
      }
    }
  }
  mesh(
    root,
    patch(108, 2, (u, v) => side(-4.9 + 10.1 * u, 1, v * 2 - 1)),
    deck,
  );
  box(root, dark, 6.4, 0.08, 1.82, -0.43, -0.62, 0);
  for (const x of [-3.62, 2.76]) box(root, deck, 0.05, 1.35, 1.9, x, 0.04, 0);
  for (const y of [-0.6, 0.7])
    box(root, orange, 6.41, 0.035, 0.04, -0.43, y, y < 0 ? 0.79 : 1.06);
  // Deck edge rails, centre stanchions, stairs and bollards.
  for (const sign of [-1, 1]) {
    for (let i = 0; i < 35; i++) {
      const x = -4.55 + i * 0.272,
        z = width(x) * sign * 0.95;
      const h = side(x, 1, sign)[1];
      cyl(root, white, 0.009, 0.19, x, h + 0.092, z, "y", 8, 0);
      if (i > 0) {
        const prev = x - 0.272;
        rod(
          root,
          white,
          0.012,
          [prev, side(prev, 1, sign)[1] + 0.19, sign * width(prev) * 0.95],
          [x, h + 0.19, z],
        );
      }
    }
    for (const x of [-4.05, 3.85]) {
      cyl(root, black, 0.058, 0.15, x, 1.04, sign * 0.56);
      cyl(root, steel, 0.08, 0.025, x, 1.12, sign * 0.56);
    }
    for (let i = 0; i < 10; i++)
      cyl(
        root,
        black,
        0.039,
        0.045,
        -2.68 + i * 0.56,
        0.8,
        sign * 1.061,
        "z",
        16,
      );
  }
  for (const x of [-1.03, 0.06, 1.15]) {
    box(root, navy, 1, 0.11, 1.35, x, 1, 0, 0.035);
    for (let i = 0; i < 6; i++)
      box(root, deck, 0.082, 0.028, 1.21, x - 0.4 + i * 0.16, 1.063, 0, 0.01);
  }
  for (const x of [-3.64, -2.92]) {
    box(root, white, 0.57, 0.28, 1.18, x, 1.09, 0, 0.03);
    for (let i = 0; i < 4; i++)
      box(root, dark, 0.034, 0.22, 1.21, x - 0.175 + i * 0.114, 1.1, 0);
  }
  if (diesel) {
    const stack = group(root, "Funnel", -2.12, 1.39, 0);
    stack.rotation.z = 0.16;
    box(stack, orange, 0.58, 0.88, 0.66, 0, 0, 0, 0.092);
    box(stack, white, 0.596, 0.1, 0.678, 0, 0.16, 0, 0.024);
    box(stack, black, 0.61, 0.2, 0.71, 0, 0.38, 0, 0.042);
    for (const z of [-0.16, 0.16])
      ring(stack, steel, 0.121, 0.091, 0.145, 0, 0.51, z);
  } else {
    box(root, k.emerald, 0.85, 0.38, 1, -2.1, 1.13, 0, 0.04);
    for (let i = 0; i < 6; i++)
      box(root, steel, 0.035, 0.05, 0.95, -2.4 + i * 0.12, 1.33, 0);
  }
  const bridge = group(root, "Bridge", 2.61, 0.95, 0);
  for (let i = 0; i < 3; i++) {
    const y = 0.16 + i * 0.31;
    const w = i === 2 ? 1.38 : 1.15;
    box(bridge, white, w, 0.34, 1.32, 0, y, 0, 0.035);
    box(
      bridge,
      i === 2 ? orange : deck,
      w + 0.13,
      0.044,
      1.5,
      0,
      y + 0.172,
      0,
      0.014,
    );
    for (const z of [-0.669, 0.669])
      for (let j = 0; j < 5; j++)
        box(
          bridge,
          window,
          0.157,
          i === 2 ? 0.181 : 0.105,
          0.021,
          (j - 2) * w * 0.18,
          y + 0.025,
          z,
          0.012,
        );
    for (let j = 0; j < 6; j++)
      box(
        bridge,
        window,
        0.02,
        0.157,
        0.155,
        w * 0.5,
        y + 0.025,
        (j - 2.5) * 0.21,
        0.01,
      );
  }
  for (const z of [-0.84, 0.84]) {
    cyl(bridge, orange, 0.117, 0.78, -0.96, 0.32, z, "x");
    for (const i of [-1, 1])
      cyl(bridge, white, 0.12, 0.043, -0.96 + 0.23 * i, 0.32, z, "x");
  }
  rod(bridge, steel, 0.034, [-0.1, 0.97, 0], [-0.16, 1.65, 0]);
  rod(bridge, white, 0.025, [-0.14, 1.43, -0.42], [-0.14, 1.43, 0.42]);
  box(bridge, white, 0.12, 0.052, 0.59, -0.18, 1.68, 0, 0.012);
  for (const z of [-0.46, 0.46]) {
    cyl(bridge, dark, 0.065, 0.16, 0.35, 1, z);
    sphere(bridge, white, 0.126, 0.35, 1.14, z);
  }
  // Direct shaft, stern tube and outboard bearing.
  cyl(root, steel, 0.076, 2.7, -3.35, -0.39, 0, "x");
  for (const x of [-3.76, -3.48, -2.98])
    cyl(root, navy, 0.14, 0.21, x, -0.39, 0, "x");
  const screw = group(root, "Propeller", -4.61, -0.39, 0);
  propeller(k, screw, 0.563);
  box(root, navy, 0.29, 0.93, 0.07, -4.99, -0.33, 0, 0.035);
  cyl(root, steel, 0.047, 0.36, -4.96, 0.17, 0);
  box(root, navy, 0.32, 0.16, 0.19, -4.87, 0.36, 0, 0.036);
}

function dieselDrive(k: Style) {
  const {
    root,
    emerald,
    steel,
    brass,
    dark,
    white,
    copper,
    black,
    al,
    box,
    cyl,
    ring,
    pipe,
    movingGroup,
    actions,
  } = k;
  // One throw every 60 degrees. Each rod retains its length as the
  // crosshead translates vertically. All supports share the fixed crank axis.
  box(root, emerald, 4.32, 0.095, 1.03, 0.03, -0.567, 0, 0.02);
  box(root, dark, 4.29, 0.07, 0.76, 0.03, 0.58, 0, 0.014);
  for (const side of [-1, 1]) {
    pipe(
      root,
      copper,
      0.044,
      [-2.27, 0.505, 0.36 * side],
      [-1.75, 0.51, 0.36 * side],
      [1.95, 0.51, 0.36 * side],
      [2.24, 0.42, 0.36 * side],
      [2.27, -0.31, 0.36 * side],
    );
    box(root, emerald, 4.3, 0.038, 0.056, 0, 0.017, 0.41 * side);
  }
  const flywheel = movingGroup(root, -2.38, -0.39, 0);
  k.gear(flywheel, 0.319, 0.084, 0, 0, 0, 28, brass);
  cyl(root, steel, 0.064, 4.7, -0.085, -0.39, 0, "x");
  actions.push((a, m) => {
    flywheel.rotation.x = m.rpm > 0 ? -a : 0;
  });
  for (let i = 0; i < 7; i++) {
    const x = -2.04 + i * 0.68;
    for (const z of [-0.33, 0.33])
      box(root, emerald, 0.063, 0.92, 0.062, x, -0.04, z, 0.01);
    box(root, emerald, 0.082, 0.15, 0.85, x, -0.44, 0, 0.01);
    cyl(root, brass, 0.051, 0.037, x, -0.447, 0.44, "z", 6);
  }
  [0, 4, 2, 5, 1, 3].forEach((offset, i) => {
    const x = -1.7 + i * 0.68;
    const throwGroup = movingGroup(root, x, -0.39, 0);
    const radius = 0.141,
      length = 0.31;
    cyl(throwGroup, brass, 0.046, 0.39, 0, radius, 0, "x");
    for (const d of [-0.193, 0.193]) {
      box(throwGroup, dark, 0.074, 0.34, 0.105, d, 0.031, 0, 0.034);
      cyl(throwGroup, copper, 0.09, 0.078, d, -0.087, 0, "x");
    }
    const rod = movingGroup(root, x, -0.39, 0);
    cyl(rod, steel, 0.031, length, 0, length * 0.5, 0);
    cyl(rod, al, 0.074, 0.145, 0, 0, 0, "x");
    const piston = movingGroup(root, x, 0, 0);
    box(piston, al, 0.36, 0.058, 0.14, 0, 0, 0, 0.012);
    cyl(piston, brass, 0.046, 0.19, 0, 0, 0, "z");
    cyl(piston, steel, 0.042, 0.28, 0, 0.14, 0);
    cyl(piston, al, 0.186, 0.137, 0, 0.332, 0);
    for (let j = 0; j < 3; j++)
      ring(piston, black, 0.19, 0.178, 0.013, 0, 0.32 + j * 0.028, 0);
    ring(
      root,
      emerald,
      0.252,
      0.192,
      0.441,
      x,
      0.302,
      0,
      "y",
      Math.PI,
      Math.PI * 0.5,
    );
    cyl(root, steel, 0.256, 0.05, x, 0.55, 0);
    for (const h of [0.1, 0.47])
      ring(
        root,
        steel,
        0.258,
        0.205,
        0.028,
        x,
        h,
        0,
        "y",
        Math.PI,
        Math.PI * 0.5,
      );
    for (const sign of [-1, 1])
      cyl(root, brass, 0.024, 0.51, x + sign * 0.242, 0.317, 0.116);
    const gas = new T.MeshBasicMaterial({
      color: 0xff6923,
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
    });
    const charge = cyl(root, gas, 0.177, 1, x, 0.42, 0, "y", 24, 0);
    k.moving.push(charge);
    pipe(
      root,
      white,
      0.026,
      [x, 0.57, -0.16],
      [x, 0.68, -0.16],
      [x, 0.69, -0.42],
    );
    actions.push((a, m) => {
      const theta = (m.rpm > 0 ? -a : 0) + (offset * tau) / 6;
      throwGroup.rotation.x = theta;
      const z = radius * Math.sin(theta);
      const y = -0.39 + radius * Math.cos(theta);
      rod.position.set(x, y, z);
      rod.rotation.x = -Math.asin(z / length);
      piston.position.y = y + Math.sqrt(length * length - z * z);
      const crown = piston.position.y + 0.401;
      charge.scale.y = 0.526 - crown;
      charge.position.y = (0.526 + crown) / 2;
      charge.visible = m.rpm > 0;
      const pulse = Math.max(0, Math.cos(theta + 0.46));
      gas.opacity = 0.07 + 0.68 * pulse ** 6;
    });
  });
}

function steamDrive(k: Style) {
  const {
    root,
    steel,
    brass,
    dark,
    al,
    emerald,
    copper,
    black,
    orange,
    blue,
    cyl,
    box,
    ring,
    pipe,
    repeat,
    movingGroup,
    actions,
  } = k;
  // Steam heat exchanger, turbine train, generator and propulsion motor.
  // The external heat source is outside this model.
  box(root, dark, 4.97, 0.085, 1.1, -0.12, -0.566, 0, 0.022);
  box(root, orange, 0.8, 0.91, 0.8, 1.92, -0.037, 0, 0.09);
  box(root, dark, 0.84, 0.08, 0.81, 1.92, -0.5, 0, 0.02);
  for (const x of [-1.13, -0.53])
    box(root, blue, 0.13, 0.21, 0.4, x, -0.347, 0, 0.025);
  for (const x of [-2, -0.83]) {
    const y = x === -2 ? 0.095 : 0.37;
    box(root, emerald, 0.29, 0.14, 0.35, x, y, 0, 0.025);
    for (const z of [-0.12, 0.12])
      cyl(root, brass, 0.047, 0.09, x, y + 0.065, z);
  }
  for (const x of [1.62, 2.22])
    box(root, steel, 0.055, 0.939, 0.83, x, -0.037, 0, 0.02);
  for (let j = 0; j < 6; j++)
    box(root, copper, 0.66, 0.045, 0.1, 1.93, -0.33 + j * 0.118, 0.4, 0.02);
  for (const [x, mat] of [
    [-2, emerald],
    [-0.83, blue],
  ] as const) {
    box(root, mat, 0.83, 0.105, 0.65, x, -0.48, 0, 0.02);
    const y = x === -2 ? -0.22 : 0.053;
    ring(root, mat, 0.36, 0.292, 0.79, x, y, 0, "x", Math.PI, Math.PI * 0.5);
    const rotor = movingGroup(root, x, y, 0);
    cyl(rotor, dark, 0.221, 0.78, 0, 0, 0, "x");
    repeat(14, (angle) => {
      const yy = 0.222 * Math.cos(angle),
        zz = 0.222 * Math.sin(angle);
      box(rotor, copper, 0.69, 0.077, 0.06, 0, yy, zz, 0.017).rotation.x =
        angle;
    });
    for (const side of [-1, 1]) {
      cyl(root, mat, 0.352, 0.084, x + side * 0.389, y, 0, "x");
      cyl(root, steel, 0.185, 0.116, x + side * 0.42, y, 0, "x");
      ring(root, brass, 0.281, 0.243, 0.054, x + side * 0.31, y, 0, "x");
    }
    actions.push((a, m) => {
      rotor.rotation.x = x === -2 ? (m.rpm > 0 ? -a : 0) : m.hot ? -a * 3 : 0;
    });
  }
  box(root, dark, 0.25, 0.54, 0.37, -2.58, -0.32, 0, 0.035);
  cyl(root, steel, 0.072, 2.1, 0.426, 0.053, 0, "x");
  const train = movingGroup(root, 0, 0.053, 0);
  for (let i = 0; i < 5; i++) {
    const x = -0.12 + i * 0.272,
      r = 0.335 - 0.031 * i;
    cyl(train, dark, r * 0.54, 0.155, x, 0, 0, "x");
    repeat(18, (angle) => {
      const s = groupBlade(train, x, angle);
      box(
        s,
        i % 2 === 0 ? al : brass,
        0.096,
        0.59 * r,
        0.031,
        0,
        r * 0.68,
        0,
        0.009,
      ).rotation.y = 0.43;
    });
  }
  function groupBlade(g: Parent, x: number, angle: number) {
    const station = k.group(g, "", x);
    station.rotation.x = angle;
    return station;
  }
  for (const x of [-0.319, 1.174]) {
    cyl(root, steel, 0.14, 0.08, x, 0.053, 0, "x");
    box(root, blue, 0.073, 0.57, 0.17, x, -0.23, 0, 0.02);
  }
  box(root, blue, 1.27, 0.2, 0.61, 0.395, -0.412, 0, 0.04);
  actions.push((a, m) => {
    train.rotation.x = m.hot ? -a * 3 : 0;
  });
  pipe(
    root,
    orange,
    0.069,
    [1.92, 0.41, 0],
    [1.82, 0.607, 0],
    [1.18, 0.6, 0],
    [1.04, 0.42, 0],
    [1.04, 0.18, 0],
  );
  pipe(
    root,
    blue,
    0.057,
    [0.08, -0.12, 0.23],
    [0.08, -0.4, 0.39],
    [1.18, -0.435, 0.39],
    [1.54, -0.35, 0.38],
  );
  for (const z of [-0.12, 0.12])
    pipe(
      root,
      emerald,
      0.029,
      [-0.83, 0.44, z],
      [-0.96, 0.58, z],
      [-1.87, 0.52, z],
      [-2, 0.21, z],
      [-2, 0.16, z],
    );
  for (let i = 0; i < 3; i++)
    cyl(root, black, 0.044, 0.047, 1.7 + i * 0.223, 0.443, 0.24);
}

function submersible(k: Style) {
  const {
    root,
    skin,
    yellow,
    steel,
    al,
    black,
    orange,
    white,
    blue,
    emerald,
    window,
    brass,
    group,
    cyl,
    box,
    ring,
    pipe,
    rod,
    sphere,
    actions,
  } = k;
  // Pressure sphere, viewport, syntactic foam fairing and protective frame.
  sphere(root, white, 1.16, 1.53, 0.03, 0);
  for (const side of [-1, 1]) {
    const port = group(root, "View port", 2.12, 0.19, side * 0.784);
    port.rotation.y = side * 0.64;
    cyl(port, black, 0.574, 0.28, 0, 0, 0.058 * side, "z");
    ring(port, brass, 0.54, 0.45, 0.11, 0, 0, 0.211 * side, "z");
    sphere(port, window, 0.456, 0, 0, 0.183 * side).scale.z = 0.45;
    k.repeat(12, (a) =>
      cyl(
        port,
        al,
        0.026,
        0.074,
        0.5 * Math.cos(a),
        0.5 * Math.sin(a),
        0.27 * side,
        "z",
        6,
        0,
      ),
    );
    for (const x of [-2.27, 0.03, 2.03]) {
      rod(root, steel, 0.06, [x, -1.31, side * 0.91], [x, 0, side * 0.91]);
    }
    pipe(
      root,
      steel,
      0.083,
      [-2.81, -1.18, 0.91 * side],
      [-2.6, -1.4, 0.91 * side],
      [-1.55, -1.4, 0.91 * side],
      [1.8, -1.4, 0.91 * side],
      [2.59, -1.35, 0.91 * side],
      [2.79, -1.15, 0.91 * side],
    );
    pipe(
      root,
      yellow,
      0.054,
      [-2.55, -0.4, side * 0.91],
      [-2.65, 0.48, side * 0.91],
      [-2.16, 0.94, 0.91 * side],
      [-0.16, 0.96, 0.91 * side],
      [0.89, 0.66, 0.91 * side],
      [1.2, -0.37, 0.91 * side],
    );
    // Vertical tunnel thruster, fixed to the frame.
    const unit = group(root, "Vertical thruster", -0.12, 0.76, side * 0.94);
    ring(unit, black, 0.347, 0.291, 0.334);
    ring(unit, yellow, 0.36, 0.293, 0.052, 0, 0.16);
    const shaft = group(unit, "");
    shaft.rotation.z = Math.PI / 2;
    propeller(k, shaft, 0.28, true);
    cyl(root, black, 0.143, 0.32, 2.49, -0.46, side * 0.64, "x");
    cyl(
      root,
      new T.MeshBasicMaterial({ color: 0xbdeeff }),
      0.109,
      0.04,
      2.66,
      -0.46,
      side * 0.64,
      "x",
    );
  }
  box(root, black, 3.91, 0.13, 1.72, -0.97, -0.89, 0, 0.05);
  box(root, black, 3.18, 0.17, 1.14, -1.04, -0.746, 0, 0.035);
  for (const x of [-2.27, 0.03, 2.03]) {
    rod(root, steel, 0.066, [x, -0.92, -0.93], [x, -0.92, 0.93]);
    rod(root, steel, 0.06, [x, 0, -0.91], [x, 0, 0.91]);
  }
  box(root, al, 1.54, 0.047, 0.36, -0.48, -0.68, 0.48, 0.015);
  box(root, black, 1.62, 0.048, 0.1, -0.47, -0.4, 0.61, 0.012);
  box(root, yellow, 3.61, 0.61, 1.6, -1.15, 0.59, 0, 0.23);
  box(root, orange, 2.45, 0.19, 0.97, -1.25, 0.887, 0, 0.08);
  box(root, yellow, 1.69, 0.43, 1.24, 0.1, 1.02, 0, 0.156);
  box(skin, yellow, 3.48, 1.02, 0.17, -1.16, -0.18, 0.79, 0.084);
  box(root, yellow, 3.48, 1.02, 0.17, -1.16, -0.18, -0.79, 0.084);
  for (let i = 0; i < 6; i++) {
    const x = -1.1 + i * 0.249;
    cyl(root, emerald, 0.109, 0.735, x, -0.278, 0.48);
    cyl(root, black, 0.08, 0.05, x, 0.107, 0.48);
    cyl(root, brass, 0.037, 0.071, x, 0.14, 0.48);
  }
  pipe(
    root,
    orange,
    0.034,
    [0.15, 0.17, 0.48],
    [-1.68, 0.17, 0.48],
    [-2.63, 0.12, 0.21],
    [-2.98, -0.03, 0],
  );
  box(root, black, 1.33, 0.78, 0.94, -2.02, -0.29, -0.023, 0.072);
  const ballast = box(root, blue, 1.21, 0.68, 0.39, -2.02, -0.29, 0.474, 0.033);
  k.moving.push(ballast);
  actions.push((_, m) => {
    ballast.scale.y = Math.max(0.001, m.ballast / 1000);
    ballast.position.y = -0.63 + 0.34 * ballast.scale.y;
  });
  for (const x of [-2.55, -1.51])
    box(root, steel, 0.053, 0.83, 1.37, x, -0.29, 0.058, 0.026);
  cyl(root, black, 0.21, 0.93, -2.96, -0.183, 0, "x");
  ring(root, yellow, 0.75, 0.675, 0.555, -3.36, -0.183, 0, "x");
  for (const a of [0, 1, 2, 3])
    rod(
      root,
      steel,
      0.033,
      [-3.1, -0.183, 0],
      [
        -3.1,
        -0.183 + 0.68 * Math.cos((a * Math.PI) / 2),
        0.68 * Math.sin((a * Math.PI) / 2),
      ],
    );
  propeller(k, group(root, "Propulsor", -3.39, -0.183, 0), 0.639);
  cyl(root, steel, 0.452, 0.16, 1.463, 1.13, 0);
  cyl(root, orange, 0.384, 0.09, 1.463, 1.24, 0);
  ring(root, black, 0.252, 0.217, 0.037, 1.463, 1.31, 0);
  cyl(root, white, 0.088, 0.652, 0.4, 1.53, 0);
  box(root, black, 0.271, 0.17, 0.28, 0.441, 1.85, 0, 0.038);
  cyl(root, window, 0.066, 0.08, 0.599, 1.849, 0, "x");
  // Grab sampler with a shoulder, elbow and two open fingers.
  const arm: Point[] = [
    [2, -0.665, 0.73],
    [2.379, -1.056, 0.73],
    [3.157, -0.799, 0.73],
  ];
  for (let i = 0; i < arm.length; i++) {
    if (i) rod(root, orange, 0.087, arm[i - 1], arm[i]);
    cyl(root, steel, 0.123, 0.26, ...arm[i], "z");
    cyl(root, black, 0.076, 0.285, ...arm[i], "z", 8);
  }
  for (const s of [-1, 1])
    pipe(
      root,
      steel,
      0.048,
      arm[2],
      [3.35, -0.8 + s * 0.17, 0.73],
      [3.57, -0.8 + s * 0.12, 0.73],
    );
}

export function vessel(id: string) {
  const k = yard(),
    sub = id === "research-submersible";
  if (sub) submersible(k);
  else {
    const diesel = id === "ship-diesel";
    buildShell(k, diesel);
    if (diesel) dieselDrive(k);
    else steamDrive(k);
  }
  const { root, skin, actions, moving } = k;
  batchRigid({
    root,
    moving,
    focus: vec(),
    size: 1,
    labels: new Map(),
    update: () => {},
  });
  root.traverse((o) => {
    if (o instanceof T.Mesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  return {
    root,
    width: sub ? 8.35 : 11.32,
    focus: vec(sub ? 0.24 : -0.44, sub ? 0.1 : 0.45, 0),
    update(phase: number, motion: Motion, enclosed: boolean) {
      skin.visible = enclosed;
      actions.forEach((fn) => fn(phase * tau, motion));
    },
  };
}
