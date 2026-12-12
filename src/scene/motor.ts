import * as T from "three";
import type { Machine, Params } from "../sim/catalog";
import { rad } from "../sim/common";
import { kit, vec, tau, type View, type Rig } from "./parts";
export function motorRig(m: Machine, p: Params, view: View): Rig {
  const {
    group,
    cyl,
    ring,
    box,
    repeat,
    tube,
    al,
    steel,
    brass,
    copper,
    black,
    dark,
    red,
    blue,
    iron,
  } = kit();
  const root = new T.Group(),
    labels = new Map<string, T.Object3D>();
  const gap = view === "Exploded" ? 1 : 0,
    closed = view === "Assembled";
  const dc = m.kind === "dc",
    ac = m.kind === "induction",
    pairs = p.pairs ?? 1;
  const rotor = group(root, "Rotor", 1.5 * gap),
    stator = group(root, "Stator", -1.7 * gap);
  const housing = group(stator, "Housing");
  const arc = closed ? tau : tau * 0.62;
  ring(housing, dark, 1.48, 1.31, 2.83, 0, 0, 0, "x", arc, 0.31);
  for (let j = 0; j < 16; j++)
    ring(
      housing,
      iron,
      1.565,
      1.46,
      0.05,
      -1.31 + j * 0.174,
      0,
      0,
      "x",
      arc,
      0.31,
    );
  for (const d of [-1, 1]) {
    const cap = group(root, "End bell", d * (1.56 + 2.86 * gap));
    ring(cap, iron, 1.55, 1.32, 0.257, 0, 0, 0, "x");
    if (closed || gap || d === -1) {
      ring(cap, dark, 1.32, 0.43, 0.178, 0, 0, 0, "x");
      repeat(
        10,
        (t) =>
          (box(
            cap,
            iron,
            0.24,
            0.96,
            0.08,
            0,
            0.882 * Math.cos(t),
            0.882 * Math.sin(t),
            0.023,
          ).rotation.x = t),
      );
    }
    repeat(12, (t) =>
      cyl(
        cap,
        al,
        0.066,
        0.34,
        0,
        1.43 * Math.cos(t),
        1.43 * Math.sin(t),
        "x",
        6,
      ),
    );
    ring(cap, steel, 0.52, 0.241, 0.386, 0, 0, 0, "x");
    ring(cap, brass, 0.38, 0.247, 0.4, 0, 0, 0, "x");
  }
  const shaft = group(rotor, "Output shaft");
  cyl(shaft, steel, 0.24, 4.85, 0.314, 0, 0, "x");
  cyl(shaft, black, 0.083, 0.04, 2.74, 0, 0, "x");
  box(shaft, iron, 0.71, 0.053, 0.097, 2.277, 0.239, 0, 0.013);
  for (let i = 0; i < 36; i++)
    cyl(
      rotor,
      i % 2 ? iron : steel,
      0.693,
      0.062,
      -1.117 + i * 0.063,
      0,
      0,
      "x",
    );
  for (const d of [-1, 1])
    ring(rotor, al, 0.75, 0.236, 0.081, d * 1.16, 0, 0, "x");
  const winding = group(dc ? rotor : stator, "Copper windings");
  const slots = dc ? 12 : Math.max(12, pairs * 6);
  const radius = dc ? 0.69 : 1.095;
  repeat(slots, (t) => {
    if (!dc && !closed && Math.sin(t) > 0.52) return;
    const coil = group(winding, "");
    coil.rotation.x = t;
    const w = ((tau * radius) / slots) * 0.31;
    box(coil, iron, 2.14, 0.313, w, 0, radius, 0, 0.024);
    box(coil, steel, 2.19, 0.092, w * 2.65, 0, radius - 0.184, 0, 0.016);
    for (let j = 0; j < 6; j++) {
      const y = radius + (j - 2.5) * 0.044;
      tube(
        coil,
        j % 2 ? copper : brass,
        [
          vec(-1.05, y, -w),
          vec(-1.2, y, 0),
          vec(-1.05, y, w),
          vec(0, y, w),
          vec(1.05, y, w),
          vec(1.2, y, 0),
          vec(1.05, y, -w),
          vec(0, y, -w),
          vec(-1.05, y, -w),
        ],
        0.025,
      );
    }
  });
  if (ac || dc) {
    repeat(ac ? 26 : 18, (t) => {
      const g = group(rotor, dc ? "Commutator" : "Squirrel cage");
      g.rotation.x = t;
      box(
        g,
        copper,
        dc ? 0.39 : 2.24,
        0.085,
        dc ? 0.096 : 0.115,
        dc ? -1.407 : 0,
        dc ? 0.35 : 0.699,
        0,
        0.021,
      );
    });
  } else
    repeat(2 * pairs, (t, i) => {
      ring(
        rotor,
        i % 2 ? red : blue,
        0.79,
        0.68,
        2.19,
        0,
        0,
        0,
        "x",
        (Math.PI / pairs) * 0.92,
        t,
      );
    });
  if (dc) {
    const brushes = group(stator, "Brushes", -1.377);
    for (const d of [-1, 1]) {
      box(brushes, black, 0.228, 0.244, 0.19, 0, d * 0.506, 0, 0.018);
      box(brushes, brass, 0.271, 0.133, 0.236, 0, d * 0.684, 0, 0.018);
      tube(
        brushes,
        copper,
        [
          vec(0, d * 0.68, 0),
          vec(0.03, d * 0.892, 0.06),
          vec(0.21, d * 1.21, 0.21),
        ],
        0.039,
      );
    }
    labels.set("Brushes", brushes.children[1]);
  }
  if (dc)
    repeat(2, (t, i) =>
      ring(
        stator,
        i ? red : blue,
        1.29,
        0.913,
        2.34,
        0,
        0,
        0,
        "x",
        closed ? 2.65 : 1.81,
        t + 0.7,
      ),
    );
  labels.set("Rotor", rotor);
  labels.set("Stator", housing.children[1]);
  labels.set("Output shaft", shaft.children[1]);
  labels.set("Windings", winding.children[1]);
  return {
    root,
    labels,
    size: 4.25 + gap * 2.45,
    focus: vec(0.25),
    update: (f) => {
      rotor.rotation.x = f.angle * rad;
    },
  };
}
