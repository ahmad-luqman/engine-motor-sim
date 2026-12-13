import { finishMetal } from "./finish";
import * as T from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { Frame } from "../sim/bench";
import type { View } from "../sim/registry";
export type { View };
export type Rig = {
  root: T.Group;
  moving?: Parent[];
  envelope?: T.Vector3[];
  update: (frame: Frame) => void;
  focus: T.Vector3;
  size: number;
  labels: Map<string, T.Object3D>;
};
export type Parent = T.Object3D;
export type Mat = T.Material;
// Labels and ray hits can land on a child mesh or a draw batch. Keep
// the nearest cylinder or rotor identity when resolving the named part.
export function unitIndex(item: T.Object3D | null): number | undefined {
  while (item) {
    if (item.userData.cylinder !== undefined) return item.userData.cylinder;
    item = item.parent;
  }
}
export const tau = 2 * Math.PI;
export const vec = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
export function studio() {
  const w = 512,
    h = 256,
    data = new Float32Array(w * h * 4);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const a = (i / w) * tau,
        b = j / h;
      let v = 0.016 + 0.049 * b;
      for (const [x, y, width, height, strength] of [
        [0.09, 0.6, 0.022, 0.24, 5],
        [0.28, 0.7, 0.064, 0.034, 8],
        [0.53, 0.51, 0.016, 0.3, 3.3],
        [0.75, 0.73, 0.046, 0.095, 5.5],
        [0.93, 0.49, 0.014, 0.36, 5],
        [0.54, 0.96, 0.5, 0.065, 3],
        [0.35, 0.24, 0.2, 0.02, 2.6],
        [0.75, 0.39, 0.16, 0.013, 2.4],
      ]) {
        v +=
          strength *
          Math.exp(
            -(
              Math.abs((a / tau - x) / width) ** 6 +
              Math.abs((b - y) / height) ** 6
            ),
          );
      }
      const warm =
        Math.exp(-((i / w - 0.62) ** 2 * 640 + (b - 0.45) ** 2 * 110)) * 4;
      const cool =
        Math.exp(-((i / w - 0.19) ** 2 * 450 + (b - 0.59) ** 2 * 50)) * 4;
      data.set(
        [
          v * 0.87 + warm + cool * 0.31,
          v * 0.96 + warm * 0.53 + cool * 0.72,
          v * 1.11 + warm * 0.22 + cool,
          1,
        ],
        4 * (j * w + i),
      );
    }
  const texture = new T.DataTexture(data, w, h, T.RGBAFormat, T.FloatType);
  texture.mapping = T.EquirectangularReflectionMapping;
  texture.needsUpdate = true;
  return texture;
}
export function kit() {
  const materials = new Map<string, T.Material>(),
    geometries = new Map<string, T.BufferGeometry>();
  function metal(color: number, roughness = 0.29, metalness = 0.84) {
    const key = [color, roughness, metalness].join();
    if (!materials.has(key))
      materials.set(
        key,
        finishMetal(
          new T.MeshStandardMaterial({ color, roughness, metalness }),
          roughness >= 0.34,
        ),
      );
    return materials.get(key)!;
  }
  const steel = metal(0xb1bbc1, 0.205, 0.91),
    al = metal(0xe1dfd9, 0.26, 0.86),
    dark = metal(0x434854, 0.355, 0.69),
    iron = metal(0x70777e, 0.39, 0.72),
    black = metal(0x161a20, 0.42, 0.55),
    brass = metal(0xefaa54, 0.225, 0.91),
    copper = metal(0xe57d48, 0.235, 0.87),
    red = metal(0xe34c20, 0.32, 0.43),
    blue = metal(0x278bcb, 0.32, 0.45);
  function group(parent: Parent, name: string, x = 0, y = 0, z = 0) {
    const g = new T.Group();
    g.name = name;
    g.position.set(x, y, z);
    parent.add(g);
    return g;
  }
  function mesh(
    parent: Parent,
    geo: T.BufferGeometry,
    mat: Mat,
    x = 0,
    y = 0,
    z = 0,
  ) {
    const g = new T.Mesh(geo, mat);
    g.position.set(x, y, z);
    parent.add(g);
    return g;
  }
  function cached(key: string, fn: () => T.BufferGeometry) {
    if (!geometries.has(key)) geometries.set(key, fn());
    return geometries.get(key)!;
  }
  function box(
    parent: Parent,
    mat: Mat,
    w: number,
    h: number,
    d: number,
    x = 0,
    y = 0,
    z = 0,
    r = 0,
  ) {
    return mesh(
      parent,
      cached("b" + [w, h, d, r].join(), () =>
        r ? new RoundedBoxGeometry(w, h, d, 1, r) : new T.BoxGeometry(w, h, d),
      ),
      mat,
      x,
      y,
      z,
    );
  }
  type Axis = "x" | "y" | "z";
  function axis(g: Parent, a: Axis) {
    if (a === "x") g.rotation.z = -Math.PI / 2;
    if (a === "z") g.rotation.x = Math.PI / 2;
  }
  function cyl(
    parent: Parent,
    mat: Mat,
    r: number,
    len: number,
    x = 0,
    y = 0,
    z = 0,
    a: Axis = "y",
    sides = 48,
    bevel = 0.012,
  ) {
    const geo = cached("c" + [r, len, sides, bevel].join(), () => {
      if (!bevel || sides < 10) return new T.CylinderGeometry(r, r, len, sides);
      const b = Math.min(bevel, r * 0.18, len * 0.23),
        l = len * 0.5;
      return new T.LatheGeometry(
        [
          [0, -l],
          [r - b, -l],
          [r - b * 0.28, -l + b * 0.28],
          [r, -l + b],
          [r, l - b],
          [r - b * 0.28, l - b * 0.28],
          [r - b, l],
          [0, l],
        ].map(([x, y]) => new T.Vector2(x, y)),
        sides,
      );
    });
    const g = mesh(parent, geo, mat, x, y, z);
    axis(g, a);
    return g;
  }
  function ring(
    parent: Parent,
    mat: Mat,
    r: number,
    bore: number,
    len: number,
    x = 0,
    y = 0,
    z = 0,
    a: Axis = "y",
    arc = tau,
    start = 0,
  ) {
    const geo = cached("r" + [r, bore, len, arc, start].join(), () => {
      const l = len / 2,
        b = Math.min(0.012, (r - bore) * 0.3, l * 0.4);
      return new T.LatheGeometry(
        [
          [bore, -l],
          [r - b, -l],
          [r, -l + b],
          [r, l - b],
          [r - b, l],
          [bore, l],
          [bore, -l],
        ].map(([x, y]) => new T.Vector2(x, y)),
        64,
        start,
        arc,
      );
    });
    const g = mesh(parent, geo, mat, x, y, z);
    axis(g, a);
    return g;
  }
  function tube(
    parent: Parent,
    mat: Mat,
    points: T.Vector3[],
    radius: number,
    segments = 32,
  ) {
    return mesh(
      parent,
      new T.TubeGeometry(new T.CatmullRomCurve3(points), segments, radius, 16),
      mat,
    );
  }
  function repeat(n: number, fn: (angle: number, i: number) => void) {
    for (let i = 0; i < n; i++) fn((i * tau) / n, i);
  }
  function gear(
    parent: Parent,
    rad: number,
    width: number,
    x: number,
    y: number,
    z: number,
    n: number,
    mat = steel,
  ) {
    const g = group(parent, "", x, y, z);
    ring(g, mat, rad, rad * 0.76, width, 0, 0, 0, "x");
    cyl(g, iron, rad * 0.32, width * 1.2, 0, 0, 0, "x");
    repeat(6, (t) => {
      box(
        g,
        mat,
        width * 0.72,
        rad * 0.6,
        rad * 0.14,
        0,
        0.54 * rad * Math.cos(t),
        0.54 * rad * Math.sin(t),
        0.012,
      ).rotation.x = t;
    });
    const teeth = new T.InstancedMesh(
      new T.BoxGeometry(width, (rad * 3.6) / n, (rad * 2.9) / n),
      mat,
      n,
    );
    repeat(n, (t, i) => {
      teeth.setMatrixAt(
        i,
        new T.Matrix4()
          .makeRotationX(t)
          .setPosition(0, rad * Math.cos(t), rad * Math.sin(t)),
      );
    });
    g.add(teeth);
    cyl(g, black, rad * 0.22, width * 0.04, width * 0.61, 0, 0, "x");
    cyl(g, al, rad * 0.16, width * 0.18, width * 0.7, 0, 0, "x", 6);
    return g;
  }
  return {
    metal,
    steel,
    al,
    dark,
    iron,
    black,
    brass,
    copper,
    red,
    blue,
    group,
    mesh,
    box,
    cyl,
    ring,
    tube,
    repeat,
    gear,
  };
}
export function dispose(root: Parent) {
  const resources = new Set<T.Material | T.BufferGeometry>();
  root.traverse((o) => {
    if (o instanceof T.Mesh || o instanceof T.Points) {
      resources.add(o.geometry);
      for (const m of Array.isArray(o.material) ? o.material : [o.material])
        resources.add(m);
      if (o instanceof T.InstancedMesh) o.dispose();
    }
  });
  resources.forEach((r) => r.dispose());
}
