import * as T from "three";
import { kit, vec, tau, type Mat, type Parent, type View } from "./parts";
import { workshop } from "./machining";
import type { Machine, Params } from "../sim/catalog";
import { stock } from "../sim/materials";

export function spacecraft(m: Machine, p: Params, v: View) {
  const k = kit(),
    root = new T.Group(),
    labels = new Map<string, T.Object3D>();
  const {
    group,
    box,
    metal,
    mesh,
    ring,
    cyl,
    repeat,
    brass,
    steel,
    al,
    black,
    dark,
  } = k;
  const { bolt, titanium, oxide } = workshop(k);
  const gold = metal(0xffbc46, 0.248, 0.93),
    ivory = metal(0xf8f6f0, 0.35, 0.32),
    slate = metal(0x667482, 0.268, 0.85),
    foil = metal(0xf6ae42, 0.31, 0.88);
  const closed = v === "Assembled",
    gap = v === "Exploded" ? 0.62 : 0;
  const anchor = (g: Parent, x = 0, y = 0, z = 0) =>
    labels.set(g.name, group(g, "", x, y, z));
  // Patches of metallic insulation have shallow irregular folds. Pin the
  // edges so the reflective foil meets its border at every viewing angle.
  function blanket(
    parent: Parent,
    w: number,
    h: number,
    x: number,
    y: number,
    z: number,
    mat = foil,
  ) {
    const seed = (i: number) => Math.sin(i * 819.249) * 0.5 + 0.5;
    const geo = new T.PlaneGeometry(w, h, Math.ceil(w * 18), Math.ceil(h * 18));
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const u = pos.getX(i),
        v = pos.getY(i);
      const edge = Math.min(w / 2 - Math.abs(u), h / 2 - Math.abs(v));
      const fold =
        Math.sin(u * 45 + v * 6 + Math.sin(v * 11)) * 0.009 + 0.018 * seed(i);
      if (edge > 0.001)
        pos.setXYZ(
          i,
          u + 0.019 * (seed(i + 11) - 0.5),
          v + 0.023 * (seed(i + 17) - 0.5),
          fold,
        );
    }
    geo.computeVertexNormals();
    mesh(parent, geo, mat, x, y, z);
    for (const s of [-1, 1]) {
      box(
        parent,
        brass,
        w + 0.024,
        0.019,
        0.019,
        x,
        y + (s * h) / 2,
        z + 0.003,
      );
      box(parent, brass, 0.018, h, 0.023, x + (s * w) / 2, y, z + 0.003);
    }
  }
  function hoop(
    parent: Parent,
    mat: Mat,
    x: number,
    r: number,
    n: number,
    detail = true,
  ) {
    ring(parent, mat, r, r - 0.083, 0.055, x, 0, 0, "x");
    repeat(n, (a) => {
      const y = Math.cos(a) * (r - 0.041),
        z = Math.sin(a) * (r - 0.041);
      if (detail) bolt(parent, x + 0.031, y, z, 0.019, "x");
      else cyl(parent, steel, 0.024, 0.024, x + 0.032, y, z, "x", 6);
    });
  }
  function band(parent: Parent, x: number, r: number, mat: Mat, half: boolean) {
    ring(
      parent,
      mat,
      r,
      r - 0.04,
      0.052,
      x,
      0,
      0,
      "x",
      half ? Math.PI : tau,
      half ? Math.PI / 2 : 0,
    );
    ring(
      parent,
      black,
      r + 0.004,
      r - 0.008,
      0.013,
      x,
      0,
      0,
      "x",
      half ? Math.PI : tau,
      half ? Math.PI / 2 : 0,
    );
  }
  function brace(
    parent: Parent,
    a: T.Vector3,
    b: T.Vector3,
    w: number,
    mat: Mat = al,
  ) {
    const v = b.clone().sub(a);
    const rod = cyl(parent, mat, w, v.length(), 0, 0, 0, "y", 12);
    rod.position.lerpVectors(a, b, 0.5);
    rod.quaternion.setFromUnitVectors(vec(0, 1, 0), v.normalize());
  }
  function cells(
    parent: Parent,
    w: number,
    h: number,
    x: number,
    y: number,
    z: number,
    nx = 6,
    ny = 4,
  ) {
    const g = group(parent, "Solar array", x, y, z);
    const cell = metal(0x284d90, 0.22, 0.61),
      cell2 = metal(0x203b79, 0.23, 0.65);
    box(g, slate, w + 0.06, h + 0.06, 0.044, 0, 0, 0, 0.016);
    box(g, black, w + 0.027, h + 0.027, 0.037, 0, 0, 0.012);
    for (let i = 0; i < nx; i++) {
      const x = ((i + 0.5) / nx - 0.5) * w;
      for (let j = 0; j < ny; j++) {
        const y = ((j + 0.5) / ny - 0.5) * h;
        box(
          g,
          (i + j) % 2 ? cell : cell2,
          w / nx - 0.013,
          h / ny - 0.011,
          0.025,
          x,
          y,
          0.03,
          0.009,
        );
      }
      for (const s of [-1, 1])
        box(g, gold, 0.005, h, 0.003, x + s * 0.027, 0, 0.044);
    }
    for (let j = 0; j < ny; j++) {
      const y = ((j + 0.5) / ny - 0.5) * h;
      box(g, steel, w, 0.004, 0.003, 0, y, 0.044);
    }
    return g;
  }
  function panel(parent: Parent, x: number, y: number, z: number) {
    const g = group(parent, "Sun panel", x, y, z);
    const coat = metal(stock(m, p).color, 0.35, 0.75);
    box(g, black, 0.58, 0.86, 0.07, 0, 0, 0, 0.03);
    box(g, coat, 0.52, 0.804, 0.049, 0, 0, 0.039, 0.015);
    for (let j = -3; j <= 3; j++) {
      box(g, slate, 0.445, 0.015, 0.024, 0, j * 0.089, 0.058);
      box(g, coat, 0.436, 0.012, 0.025, 0, j * 0.089 + 0.009, 0.065);
    }
    for (const u of [-1, 1])
      for (const v of [-1, 1]) bolt(g, 0.21 * u, 0.349 * v, 0.07, 0.019);
    anchor(g, 0, 0, 0.09);
    return g;
  }
  function service(x: number, solar: boolean) {
    const g = group(root, "Spacecraft bus", x);
    const r = 0.945;
    cyl(g, oxide, r, 0.73, 0, 0, 0, "x", 8).rotation.x = Math.PI / 8;
    for (const d of [-1, 1]) {
      cyl(g, slate, 0.97, 0.043, 0.367 * d, 0, 0, "x", 8).rotation.x =
        Math.PI / 8;
      ring(g, steel, 0.873, 0.655, 0.058, 0.38 * d, 0, 0, "x");
      ring(g, titanium, 0.749, 0.634, 0.06, 0.392 * d, 0, 0, "x");
    }
    repeat(8, (t, i) => {
      const plate = group(g, "");
      plate.rotation.x = t;
      blanket(plate, 0.654, 0.677, 0, 0, 0.884);
      if (i === 0 || i === 4) return;
      for (const u of [-1, 1]) {
        box(plate, oxide, 0.049, 0.684, 0.031, 0.31 * u, 0, 0.893);
        for (const v of [-1, 1]) bolt(plate, 0.31 * u, 0.287 * v, 0.909, 0.023);
      }
      if (i % 2 === 1) box(plate, titanium, 0.53, 0.038, 0.023, 0, 0, 0.91);
    });
    panel(g, 0, 0, 0.94).scale.y = 0.82;
    hoop(g, steel, 0.425, 0.815, 18);
    for (const d of [-1, 1]) {
      const gimbal = group(g, "", 0, d * 0.945);
      cyl(gimbal, dark, 0.145, 0.31, 0, 0, 0, "z");
      cyl(gimbal, titanium, 0.096, 0.36, 0, 0, 0, "z");
      bolt(gimbal, 0, 0, 0.182, 0.057);
      if (solar) {
        cyl(gimbal, steel, 0.052, 0.33, 0, 0.199 * d);
        const array = cells(g, 1.78, 0.64, 0, d * (1.56 + gap * 0.45), 0, 9, 3);
        array.rotation.y = -0.22;
        if (d === 1) anchor(array);
      } else {
        cyl(
          gimbal,
          steel,
          0.03,
          d > 0 ? 0.36 : 0.18,
          0,
          d * (d > 0 ? 0.204 : 0.127),
        );
        cyl(gimbal, ivory, 0.048, 0.095, 0, d * (d > 0 ? 0.41 : 0.224));
      }
    }
    for (let i = -1; i <= 1; i++) {
      const g2 = group(g, "", -0.429, i * 0.35, 0);
      box(g2, dark, 0.16, 0.28, 0.89, 0, 0, 0, 0.023);
      for (let j = -3; j <= 3; j++)
        box(g2, slate, 0.027, 0.241, 0.06, -0.08, 0, j * 0.11);
    }
    return g;
  }
  return {
    k,
    root,
    labels,
    anchor,
    brace,
    blanket,
    hoop,
    band,
    panel,
    service,
    cells,
    gap,
    closed,
    slate,
    ivory,
    foil,
    gold,
    bolt,
    titanium,
    oxide,
  };
}
export type SpaceKit = ReturnType<typeof spacecraft>;
