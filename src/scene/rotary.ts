import * as T from "three";
import type { Machine, Params } from "../sim/catalog";
import { mod, rad, type Result } from "../sim/common";
import { kit, tau, vec, type Rig, type View } from "./parts";
export function trochoid(t: number, R: number, e: number) {
  return new T.Vector2(
    R * Math.cos(t) + e * Math.cos(3 * t),
    R * Math.sin(t) + e * Math.sin(3 * t),
  );
}
function outline(R: number, e: number, margin: number) {
  const path = new T.Shape();
  for (let i = 0; i <= 180; i++) {
    const v = trochoid((i * tau) / 180, R + margin, e);
    if (!i) path.moveTo(v.x, v.y);
    else path.lineTo(v.x, v.y);
  }
  return path;
}
export function rotaryRig(m: Machine, p: Params, view: View): Rig {
  const root = new T.Group(),
    labels = new Map<string, T.Object3D>();
  const {
    group,
    mesh,
    cyl,
    ring,
    box,
    repeat,
    gear,
    al,
    steel,
    brass,
    iron,
    dark,
    black,
  } = kit();
  const R = p.radius / 60,
    e = p.ecc / 60,
    w = p.width / 60,
    exploded = view === "Exploded",
    closed = view === "Assembled",
    gap = exploded ? 1.1 : 0.23;
  const depth = m.n * w + (m.n - 1) * gap;
  const shaft = group(root, "Eccentric shaft");
  cyl(shaft, steel, 0.23, depth + 1.4, 0, 0, 0, "z");
  cyl(shaft, black, 0.09, 0.02, 0, 0, depth / 2 + 0.704, "z");
  const fly = group(shaft, "Flywheel", 0, 0, -depth / 2 - 0.35);
  fly.rotation.y = -Math.PI / 2;
  gear(fly, 1.29, 0.24, 0, 0, 0, 68, iron);
  const animate: ((a: number, r: Result) => void)[] = [];
  for (let j = 0; j < m.n; j++) {
    const z = j * (w + gap) - (depth - w) / 2;
    const housing = group(root, "Rotor housing", 0, 0, z);
    function shell(
      margin: number,
      thickness: number,
      at: number,
      material: T.Material,
      solid = false,
    ) {
      const shape = outline(R, e, margin);
      if (!solid) shape.holes.push(outline(R, e, 0.012));
      else shape.holes.push(new T.Path().absarc(0, 0, 0.282, 0, tau, true));
      return mesh(
        housing,
        new T.ExtrudeGeometry(shape, {
          depth: thickness,
          bevelSize: 0.014,
          bevelThickness: 0.014,
          bevelSegments: 2,
        }),
        material,
        0,
        0,
        at,
      );
    }
    shell(0.255, w, -w / 2, dark);
    shell(0.35, 0.145, -w / 2 - 0.149, steel, true);
    for (let i = 0; i < 7; i++) shell(0.302, 0.041, w * (i / 7 - 0.435), iron);
    const face = shell(0.353, 0.087, w / 2, al, closed);
    shell(0.28, 0.027, w / 2 + 0.098, black);
    if (closed) shell(0.18, 0.05, w / 2 + 0.116, iron, true);
    repeat(18, (t) => {
      const v = trochoid(t, R + 0.176, e);
      cyl(housing, dark, 0.075, 0.061, v.x, v.y, w / 2 + 0.141, "z", 6);
      cyl(housing, steel, 0.042, 0.068, v.x, v.y, w / 2 + 0.146, "z", 6);
    });
    for (const d of [-1, 1]) {
      const plug = group(housing, "Spark plug", d * 0.31, -R + e);
      cyl(plug, al, 0.09, 0.56, 0, -0.266);
      cyl(plug, brass, 0.127, 0.138, 0, -0.399, 0, "y", 6);
      cyl(plug, black, 0.11, 0.172, 0, -0.61);
    }
    const body = group(root, "Triangular rotor");
    const apex = (i: number) =>
      new T.Vector2(R, 0).rotateAround(new T.Vector2(), (tau * i) / 3);
    const flank = (i: number) =>
      new T.QuadraticBezierCurve(
        apex(i),
        apex(i + 0.5).multiplyScalar(0.715),
        apex(i + 1),
      );
    const shape = new T.Shape();
    shape.moveTo(R, 0);
    for (let i = 0; i < 3; i++) {
      const f = flank(i);
      shape.quadraticCurveTo(f.v1.x, f.v1.y, f.v2.x, f.v2.y);
    }
    const hole = 3 * e + 0.024;
    shape.holes.push(new T.Path().absarc(0, 0, hole, 0, tau, true));
    mesh(
      body,
      new T.ExtrudeGeometry(shape, {
        depth: w - 0.09,
        bevelSize: 0.022,
        bevelThickness: 0.018,
        bevelSegments: 3,
      }),
      iron,
      0,
      0,
      -w / 2 + 0.044,
    );
    ring(body, al, hole + 0.087, hole, 0.051, 0, 0, w / 2 - 0.025, "z");
    ring(body, brass, hole, hole - 0.061, 0.11, 0, 0, w / 2 - 0.118, "z");
    const sun = group(root, "Stationary gear", 0, 0, z + w / 2 - 0.101);
    sun.rotation.y = -Math.PI / 2;
    gear(sun, 2 * e - 0.025, 0.095, 0, 0, 0, 26, steel);
    repeat(
      39,
      (t) =>
        (box(
          body,
          brass,
          0.045,
          0.062,
          0.094,
          (3 * e - 0.042) * Math.cos(t),
          (3 * e - 0.042) * Math.sin(t),
          w / 2 - 0.119,
        ).rotation.z = t),
    );
    const front = z + (exploded ? w * 0.97 : 0);
    for (let i = 0; i < 3; i++) {
      const v = apex(i),
        a = group(body, "Apex seal", v.x * 0.978, v.y * 0.978);
      a.rotation.z = (i * tau) / 3;
      box(a, brass, 0.055, 0.097, w, 0, 0, 0, 0.012);
      const at = v.clone().multiplyScalar(0.675);
      cyl(body, black, 0.207, 0.034, at.x, at.y, w / 2 - 0.026, "z");
      ring(body, steel, 0.216, 0.18, 0.043, at.x, at.y, w / 2 - 0.028, "z");
      cyl(body, dark, 0.127, 0.042, at.x, at.y, w / 2 - 0.024, "z", 6);
      const contour = flank(i).getPoints(60);
      const region = new T.BufferGeometry(),
        coords = new T.BufferAttribute(new Float32Array(contour.length * 6), 3);
      const triangles: number[] = [];
      for (let i = 0; i < 60; i++) {
        const k = 2 * i;
        triangles.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
      }
      region.setIndex(triangles);
      region.setAttribute("position", coords);
      const gas = new T.MeshBasicMaterial({
        color: 0xff6123,
        side: T.DoubleSide,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      });
      const patch = mesh(housing, region, gas, 0, 0, w / 2 - 0.067);
      patch.userData.gasIndex = j * 3 + i;
      patch.frustumCulled = false;
      patch.visible = !closed && !exploded;
      animate.push((a, r) => {
        if (!patch.visible) return;
        const phase = mod(a + j * 180 + i * 360, 1080);
        const t = ((phase + 90) * rad) / 3;
        const flame =
          phase < 810 && r.cycle[Math.floor(phase)].burn > 0 && r.fuel > 0;
        gas.color.set(flame ? 0xff7220 : phase < 540 ? 0x3198ff : 0x716354);
        gas.opacity = flame ? 0.94 : phase < 540 ? 0.58 : 0.35;
        const rot = ((a + j * 180 + 90) * rad) / 3;
        contour.forEach((pt, k) => {
          const outer = trochoid(t + (k * tau) / 180, R, e);
          coords.setXYZ(k * 2, outer.x, outer.y, 0);
          coords.setXYZ(
            k * 2 + 1,
            e * Math.cos(rot * 3) + pt.x * Math.cos(rot) - pt.y * Math.sin(rot),
            e * Math.sin(rot * 3) + pt.x * Math.sin(rot) + pt.y * Math.cos(rot),
            0,
          );
        });
        coords.needsUpdate = true;
      });
    }
    animate.push((a) => {
      const theta = (a + 90 + 180 * j) * rad;
      body.position.set(e * Math.cos(theta), e * Math.sin(theta), front);
      body.rotation.z = theta / 3;
    });
    labels.set("Rotor housing", face);
    labels.set("Triangular rotor", body);
    labels.set("Stationary gear", sun);
  }
  labels.set("Eccentric shaft", shaft.children[1]);
  return {
    root,
    labels,
    size: Math.max(4.43, R * 2 + 1.1) + (exploded ? 1.63 : 0),
    focus: vec(0, -0.16, exploded ? 0.46 : 0),
    update: (f) => {
      shaft.rotation.z = (f.angle + 90) * rad;
      animate.forEach((fn) => fn(f.angle, f.r));
    },
  };
}
