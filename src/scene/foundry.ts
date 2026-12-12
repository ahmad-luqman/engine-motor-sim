import * as T from "three";
import { kit, vec, tau, type Mat, type Parent, type View } from "./parts";
import { workshop } from "./machining";
import type { Machine, Params } from "../sim/catalog";
import type { Frame } from "../sim/bench";
import { marineDials, marineRanges } from "../steamData";
import { stock } from "../sim/materials";

export function foundry(m: Machine, p: Params, v: View) {
  const root = new T.Group(),
    labels = new Map<string, Parent>();
  const moving: Parent[] = [],
    animate: ((f: Frame) => void)[] = [];
  const k = kit();
  const {
    group,
    metal,
    cyl,
    box,
    ring,
    tube,
    mesh,
    repeat,
    brass,
    steel,
    black,
    iron,
    dark,
    copper,
  } = k;
  const { bolt, oxide } = workshop(k);
  const gap = v === "Exploded" ? 0.49 : 0,
    closed = v === "Assembled";
  const green = metal(0x165646, 0.313, 0.48),
    jade = metal(0x257969, 0.322, 0.45);
  const red = metal(0x9e2822, 0.311, 0.47),
    enamel = metal(0x6f1f19, 0.385, 0.44);
  const cream = metal(0xf5d5a1, 0.38, 0.25),
    gold = metal(0xe7a844, 0.225, 0.83);
  const wall = metal(stock(m, p).color, 0.279, 0.823);
  function anchor(g: Parent, x = 0, y = 0, z = 0, name = g.name) {
    const mark = group(g, "", x, y, z);
    labels.set(name, mark);
    return mark;
  }
  function link(
    parent: Parent,
    name: string,
    length: number,
    w: number,
    mat: Mat = steel,
    plane: "xy" | "yz" = "xy",
  ) {
    const g = group(parent, name);
    moving.push(g);
    box(g, mat, length, w, w * 0.75, 0, 0, 0, w * 0.16);
    if (length > 0.45) {
      box(g, iron, length * 0.76, w * 0.49, w * 0.785, 0, 0, 0, w * 0.15);
      box(g, mat, length * 0.72, w * 0.15, w * 0.81, 0, 0, 0, w * 0.08);
    }
    for (const sign of [-1, 1]) {
      const x = (length / 2) * sign;
      cyl(g, mat, w * 1.01, w * 1.07, x, 0, 0, "z");
      ring(g, gold, w * 0.79, w * 0.493, w * 1.27, x, 0, 0, "z");
      cyl(g, oxide, w * 0.481, w * 1.34, x, 0, 0, "z");
      bolt(g, x, 0, w * 0.699, w * 0.35);
      box(g, brass, w * 0.449, w * 0.314, w * 0.573, x, w, 0, 0.009);
    }
    // Local X always joins the exact two pins. Pivot axes remain parallel.
    const axis = plane === "xy" ? vec(0, 0, 1) : vec(1, 0, 0);
    const along = vec(),
      across = vec(),
      basis = new T.Matrix4();
    function place(a: T.Vector3, b: T.Vector3) {
      g.position.lerpVectors(a, b, 0.5);
      along.subVectors(b, a).normalize();
      across.crossVectors(axis, along);
      g.quaternion.setFromRotationMatrix(basis.makeBasis(along, across, axis));
    }
    return { g, place };
  }
  function stay(
    parent: Parent,
    a: T.Vector3,
    b: T.Vector3,
    w: number,
    mat: Mat,
  ) {
    const dir = b.clone().sub(a);
    const strut = cyl(parent, mat, w, dir.length(), 0, 0, 0, "y", 16);
    strut.position.lerpVectors(a, b, 0.5);
    strut.quaternion.setFromUnitVectors(vec(0, 1, 0), dir.normalize());
  }
  function wheel(
    parent: Parent,
    name: string,
    x: number,
    y: number,
    z: number,
    r: number,
    spokes: number,
    mat: Mat = red,
  ) {
    const g = group(parent, name, x, y, z);
    moving.push(g);
    const thick = 0.184 * r;
    ring(g, steel, r, r * 0.94, thick, 0, 0, 0, "z");
    ring(g, mat, r * 0.958, r * 0.842, thick * 0.953, 0, 0, 0, "z");
    ring(g, mat, r * 0.88, r * 0.826, thick * 1.08, 0, 0, 0, "z");
    ring(g, cream, r * 0.926, r * 0.913, thick * 1.035, 0, 0, 0, "z");
    cyl(g, mat, r * 0.212, thick * 1.27, 0, 0, 0, "z");
    ring(g, black, r * 0.169, r * 0.102, thick * 1.413, 0, 0, 0, "z");
    cyl(g, steel, r * 0.121, thick * 1.728, 0, 0, 0, "z");
    ring(g, gold, r * 0.116, r * 0.085, thick * 1.797, 0, 0, 0, "z");
    bolt(g, 0, 0, r * 0.171, 0.045 * r);
    repeat(spokes, (a, i) => {
      const arm = group(g, "");
      arm.rotation.z = a;
      box(
        arm,
        mat,
        r * 0.076,
        r * 0.697,
        r * 0.091,
        0,
        r * 0.509,
        0,
        0.025 * r,
      );
      box(
        arm,
        mat,
        r * 0.037,
        r * 0.652,
        r * 0.133,
        0,
        r * 0.511,
        0,
        0.014 * r,
      );
      for (const d of [-1, 1]) {
        const wedge = box(
          arm,
          mat,
          0.047 * r,
          0.162 * r,
          0.092 * r,
          d * r * 0.064,
          r * 0.803,
          0,
          0.014,
        );
        wedge.rotation.z = -0.58 * d;
      }
      bolt(
        arm,
        0,
        0.878 * r,
        thick * 0.53,
        0.0185 * r,
        "z",
        i % 2 ? steel : gold,
      );
    });
    return g;
  }
  function gauge(
    parent: Parent,
    x: number,
    y: number,
    z: number,
    r = 0.17,
    stage?: number,
  ) {
    const g = group(
      parent,
      stage === undefined ? "Pressure gauge" : marineDials[stage],
      x,
      y,
      z,
    );
    cyl(g, oxide, r, 0.089, 0, 0, 0, "z");
    cyl(g, cream, r * 0.9, 0.047, 0, 0, 0.042, "z");
    ring(g, brass, r * 1.021, r * 0.869, 0.115, 0, 0, 0.025, "z");
    for (let i = 0; i <= 30; i++) {
      const angle = (i / 30 - 0.5) * 4.66;
      const h = (i % 5 === 0 ? 0.191 : 0.103) * r;
      const tick = box(
        g,
        i > 26 ? red : black,
        r * 0.029,
        h,
        0.005,
        Math.sin(angle) * (r * 0.815 - h / 2),
        Math.cos(angle) * (r * 0.815 - h / 2),
        0.07,
      );
      tick.rotation.z = -angle;
    }
    const hand = group(g, "");
    moving.push(hand);
    box(hand, red, 0.061 * r, 0.896 * r, 0.008, 0, 0.283 * r, 0.078, 0.003);
    cyl(g, black, 0.107 * r, 0.019, 0, 0, 0.088, "z");
    const max =
      stage !== undefined
        ? marineRanges[stage]
        : m.kind === "beam"
          ? 4
          : m.kind === "steamTurbine"
            ? 65
            : 22;
    animate.push((f) => {
      const s = f.r.steam!;
      const inlet = stage === undefined ? s.inlet : s.stages[stage].inlet;
      hand.rotation.z = 2.33 - (4.66 * inlet.P) / (max * 1e5);
    });
    return g;
  }
  function column(
    parent: Parent,
    x: number,
    y: number,
    z: number,
    h: number,
    r: number,
    mat: Mat = green,
  ) {
    const g = group(parent, "", x, y, z);
    cyl(g, mat, r, h, 0, h / 2, 0, "y", 16);
    for (const sign of [-1, 1]) {
      const base = sign > 0 ? 0 : h;
      for (const [a, b, w, metal] of [
        [0.36, 1.67, 0.68, mat],
        [0.83, 1.42, 0.31, mat],
        [1.176, 1.18, 0.19, gold],
        [1.55, 1.08, 0.11, brass],
      ] as const) {
        cyl(g, metal, b * r, w * r, 0, base + a * r * sign);
      }
      box(
        g,
        mat,
        r * 3.85,
        r * 0.436,
        r * 3.85,
        0,
        base + sign * r * 0.18,
        0,
        0.021,
      );
    }
    return g;
  }
  function bed(
    parent: Parent,
    x: number,
    y: number,
    z: number,
    w: number,
    d: number,
  ) {
    const g = group(parent, "Bedplate", x, y, z);
    box(g, oxide, w, 0.15, d, 0, -0.099, 0, 0.032);
    box(g, green, w - 0.091, 0.151, d - 0.082, 0, 0, 0, 0.021);
    box(g, gold, w - 0.067, 0.022, d - 0.067, 0, 0.031, 0, 0.008);
    box(g, green, w - 0.017, 0.054, d - 0.012, 0, 0.085, 0, 0.013);
    for (const sign of [-1, 1])
      for (let i = 0; i < 13; i++) {
        const x = (i / 12 - 0.5) * (w - 0.216);
        bolt(g, x, 0.116, sign * (d / 2 - 0.093), 0.039, "y");
      }
  }
  function pipe(
    parent: Parent,
    name: string,
    pts: T.Vector3[],
    r: number,
    mat: Mat = copper,
    kind: "live" | "spent" | "feed" | "receiver" = "live",
  ) {
    const g = group(parent, name);
    g.userData.steamPath = { pts, kind, r };
    tube(g, mat, pts, r, Math.max(20, pts.length * 8));
    for (const sign of [-1, 1]) {
      const end = sign > 0 ? pts.at(-1)! : pts[0];
      const near = sign > 0 ? pts.at(-2)! : pts[1];
      const tangent = near.clone().sub(end).normalize();
      const cuff = group(g, "");
      cuff.position.copy(end);
      cuff.quaternion.setFromUnitVectors(vec(0, 1, 0), tangent);
      cyl(cuff, brass, r * 1.51, r * 0.84, 0, 0.43 * r, 0, "y", 8);
      ring(cuff, steel, 1.227 * r, 0.965 * r, 0.37 * r, 0, 1.27 * r);
    }
    return g;
  }
  function drum(
    parent: Parent,
    name: string,
    x: number,
    y: number,
    z: number,
    r: number,
    h: number,
    horizontal = false,
  ) {
    const g = group(parent, name, x, y, z);
    const condenser = name === "Condenser";
    const shell = condenser ? slate() : green;
    if (horizontal) g.rotation.z = -Math.PI / 2;
    ring(
      g,
      shell,
      r,
      r - 0.06,
      h,
      0,
      0,
      0,
      "y",
      closed ? tau : Math.PI,
      Math.PI / 2,
    );
    for (const sign of [-1, 1]) {
      cyl(g, shell, r + 0.043, 0.08, 0, (sign * h) / 2);
      ring(g, gold, r + 0.054, r - 0.045, 0.033, 0, sign * (h / 2 - 0.065));
      repeat(16, (a) =>
        bolt(
          g,
          (r - 0.063) * Math.cos(a),
          (sign * h) / 2 + 0.044,
          (r - 0.063) * Math.sin(a),
          0.018,
          "y",
        ),
      );
    }
    if (!closed) {
      cyl(g, condenser ? dark : oxide, r - 0.071, h - 0.04, 0, 0, 0, "y", 32);
      for (let j = -4; j <= 4; j++) {
        const x = j * r * 0.18,
          z = Math.sqrt((r - 0.068) ** 2 - x * x);
        cyl(g, condenser ? steel : copper, 0.064 * r, h * 0.937, x, 0, z);
      }
      for (const d of [-1, 1])
        box(g, brass, 0.044, h, 0.026, d * (r - 0.022), 0, 0.017);
    }
    for (const t of [-0.26, 0.26]) {
      ring(g, black, r + 0.029, r - 0.05, 0.12, 0, t * h);
      ring(g, gold, r + 0.038, r + 0.003, 0.043, 0, t * h);
    }
    const cap = mesh(g, new T.SphereGeometry(1, 36, 24), shell, 0, h / 2, 0);
    cap.scale.set(r, 0.401 * r, r);
    if (!condenser) {
      cyl(g, brass, 0.301 * r, r * 0.285, 0, h / 2 + 0.405 * r);
      cyl(g, black, 0.203 * r, r * 0.272, 0, h / 2 + 0.547 * r);
    }
    anchor(g, 0, 0, r + 0.078);
    return g;
  }
  function slate() {
    return metal(0x4a6071, 0.285, 0.774);
  }
  function output(focus: T.Vector3, size: number) {
    return {
      root,
      labels,
      moving,
      focus,
      size,
      update(f: Frame) {
        for (const fn of animate) fn(f);
      },
    };
  }
  return {
    root,
    m,
    k,
    green,
    jade,
    red,
    enamel,
    cream,
    gold,
    wall,
    oxide,
    dark,
    closed,
    gap,
    bolt,
    anchor,
    link,
    stay,
    wheel,
    gauge,
    column,
    bed,
    pipe,
    drum,
    output,
    moving,
    animate,
  };
}
export type Foundry = ReturnType<typeof foundry>;
