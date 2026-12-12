import * as T from "three";
import type { Machine, Params } from "../sim/catalog";
import { rad } from "../sim/common";
import { stock } from "../sim/materials";
import { kit, vec, tau, type View, type Rig } from "./parts";
import { workshop } from "./machining";

export function motorRig(m: Machine, p: Params, view: View): Rig {
  const k = kit(),
    {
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
      iron,
      metal,
    } = k;
  const { bearing, bolt, circleBolts, cast, titanium, oxide } = workshop(k);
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
  const enamel = metal(0x364558, 0.39, 0.73),
    mark = metal(0xe04c22, 0.33, 0.39),
    varnish = metal(stock(m, p).color, 0.204, 0.83),
    shade = metal(p.material === 1 ? 0xb5bcca : 0xb74f21, 0.214, 0.87);
  const arc = closed ? tau : tau * 0.651,
    start = closed ? 0 : 1.045;
  ring(housing, enamel, 1.486, 1.315, 2.81, 0, 0, 0, "x", arc, start);
  ring(housing, iron, 1.362, 1.241, 2.252, 0, 0, 0, "x", arc, start);
  for (let j = 0; j < 18; j++) {
    const x = -1.256 + j * 0.148;
    ring(housing, cast, 1.571, 1.456, 0.038, x, 0, 0, "x", arc, start);
  }
  for (const d of [-1, 1]) {
    if (!closed) {
      const edge = group(housing, "");
      edge.rotation.x = d * (Math.PI / 2 - start);
      box(edge, al, 2.77, 0.245, 0.027, 0, d * 1.365, 0, 0.006);
      box(edge, mark, 2.759, 0.027, 0.032, 0, d * 1.442, 0, 0.006);
    }
    const foot = group(stator, "Mounting foot", 0, -1.478, d * 0.886);
    box(foot, cast, 2.51, 0.18, 0.738, 0, 0, 0, 0.061);
    box(foot, iron, 2.55, 0.079, 0.768, 0, -0.117, 0, 0.025);
    for (const i of [-1, 1]) {
      box(
        foot,
        cast,
        0.172,
        0.674,
        0.352,
        i * 0.771,
        0.344,
        -d * 0.147,
        0.06,
      ).rotation.x = -d * 0.42;
      bolt(foot, i * 1.026, 0.101, d * 0.202, 0.09, "y");
    }
  }
  const port = group(stator, "Terminal box", -0.646, 1.546, -0.178);
  box(port, cast, 1.071, 0.27, 0.972, 0, 0, 0, 0.071);
  box(port, oxide, 1.118, 0.05, 0.982, 0, 0.142, 0, 0.016);
  box(port, enamel, 1.128, 0.087, 0.986, 0, 0.198, 0, 0.038);
  for (const a of [-1, 1])
    for (const b of [-1, 1]) bolt(port, 0.46 * a, 0.245, 0.384 * b, 0.036, "y");
  const phases = dc ? 2 : 3;
  for (let j = 0; j < phases; j++) {
    const x = (j - (phases - 1) / 2) * 0.264;
    cyl(port, brass, 0.094, 0.108, x, 0.047, 0.508, "z", 6);
    cyl(port, black, 0.071, 0.146, x, 0.047, 0.628, "z");
    const sleeve = [0xcc5321, 0x196aad, 0xb18751][j];
    tube(
      port,
      metal(sleeve, 0.345, 0.355),
      [
        vec(x, 0.047, 0.67),
        vec(x, 0.015, 0.791),
        vec(x, -0.105, 0.86),
        vec(x, -0.327, 0.82),
        vec(x, -0.46, 0.665),
        vec(x, -0.52, 0.48),
      ],
      0.048,
    );
    for (const z of [0.586, 0.634, 0.676])
      ring(port, iron, 0.079, 0.06, 0.019, x, 0.047, z, "z");
  }
  for (const d of [-1, 1]) {
    const cap = group(root, "End bell", d * (1.557 + 2.86 * gap));
    const open = !closed && !gap && d === 1;
    if (d < 0) cap.rotation.y = Math.PI;
    ring(cap, enamel, 1.563, 1.306, 0.261, 0, 0, 0, "x");
    for (const x of [-0.112, 0.132]) {
      ring(cap, steel, 1.568, 1.489, 0.042, x, 0, 0, "x");
      ring(cap, iron, 1.485, 1.363, 0.038, x, 0, 0, "x");
    }
    ring(cap, oxide, 1.455, 1.385, 0.022, 0.149, 0, 0, "x");
    ring(cap, al, 1.335, 1.285, 0.027, 0.127, 0, 0, "x");
    ring(cap, cast, 0.573, 0.472, 0.323, 0.01, 0, 0, "x");
    ring(cap, titanium, 0.529, 0.456, 0.048, 0.152, 0, 0, "x");
    const journal = bearing(cap, 0.105);
    if (d > 0) labels.set("Ball bearing", journal);
    if (!open) {
      ring(cap, cast, 1.33, 0.419, 0.138, -0.078, 0, 0, "x");
      ring(cap, iron, 1.224, 1.142, 0.062, 0.046, 0, 0, "x");
      ring(cap, dark, 0.876, 0.811, 0.054, 0.059, 0, 0, "x");
      circleBolts(cap, 8, 0.062, 0.979, 0.042);
    }
    const number = open ? 3 : 12;
    repeat(number, (t) => {
      const rib = group(cap, "");
      rib.rotation.x = t + 0.269;
      box(
        rib,
        cast,
        0.139,
        0.829,
        open ? 0.081 : 0.118,
        0.016,
        0.924,
        0,
        0.036,
      );
      box(rib, iron, 0.063, 0.736, 0.037, 0.092, 0.937, 0, 0.015);
      box(rib, cast, 0.166, 0.148, 0.171, 0.014, 0.596, 0, 0.033);
      bolt(rib, 0.103, 0.608, 0, 0.046, "x");
    });
    circleBolts(cap, 14, 0.169, 1.421, 0.059);
  }
  const shaft = group(rotor, "Output shaft");
  cyl(shaft, steel, 0.24, 4.917, 0.31, 0, 0, "x");
  ring(shaft, titanium, 0.247, 0.231, 0.174, 1.932, 0, 0, "x");
  for (const x of [1.876, 1.914, 1.959, 2.003])
    ring(shaft, iron, 0.251, 0.241, 0.012, x, 0, 0, "x");
  cyl(shaft, black, 0.094, 0.017, 2.764, 0, 0, "x");
  ring(shaft, al, 0.186, 0.092, 0.009, 2.769, 0, 0, "x");
  ring(shaft, iron, 0.128, 0.102, 0.016, 2.765, 0, 0, "x");
  cyl(shaft, oxide, 0.062, 0.013, 2.769, 0, 0, "x", 6);
  box(shaft, iron, 0.614, 0.066, 0.087, 2.37, 0.244, 0, 0.013);
  // Stacked electrical steel and balanced end plates.
  const shaftR = dc ? 0.489 : 0.686;
  cyl(rotor, iron, shaftR, 2.266, 0, 0, 0, "x");
  for (let j = 0; j < 46; j++)
    ring(
      rotor,
      j % 2 ? dark : steel,
      shaftR + 0.007,
      shaftR - 0.02,
      0.017,
      -1.11 + j * 0.049,
      0,
      0,
      "x",
    );
  for (const d of [-1, 1]) {
    const plate = group(rotor, "Balance plate", d * 1.149);
    if (d < 0) plate.rotation.y = Math.PI;
    const radius = dc ? 0.505 : 0.755;
    ring(plate, titanium, radius, 0.238, 0.068, 0, 0, 0, "x");
    ring(plate, al, radius - 0.023, radius - 0.066, 0.017, 0.038, 0, 0, "x");
    ring(plate, steel, 0.382, 0.23, 0.076, 0.038, 0, 0, "x");
    if (!dc) {
      circleBolts(plate, 9, 0.051, 0.633, 0.037);
      repeat(9, (t) => {
        const y = 0.519 * Math.cos(t),
          z = 0.519 * Math.sin(t);
        cyl(plate, black, 0.076, 0.027, 0.038, y, z, "x", 24);
        ring(plate, al, 0.084, 0.07, 0.016, 0.046, y, z, "x");
      });
    }
  }
  const owner = dc ? rotor : stator;
  const winding = group(owner, "Windings"),
    core = group(owner, "Laminations");
  const slots = dc ? 12 : Math.max(12, pairs * 6);
  const radius = dc ? 0.68 : 1.086;
  const w = ((tau * radius) / slots) * 0.318;
  const conductor = Math.min(0.021, w * 0.25);
  repeat(slots, (t, i) => {
    if (!dc && !closed && Math.sin(t) > 0.48) return;
    const coil = group(winding, ""),
      tooth = group(core, "");
    coil.rotation.x = tooth.rotation.x = t;
    coil.userData.phase = dc ? i : Math.round((i * 6 * pairs) / slots) % 6;
    box(tooth, iron, 2.134, 0.296, w * 1.36, 0, radius, 0, 0.018);
    const edge = radius + (dc ? 0.164 : -0.182);
    box(tooth, steel, 2.226, 0.074, w * 2.35, 0, edge, 0, 0.014);
    box(tooth, dark, 2.134, 0.031, w * 2.351, 0, edge, 0, 0.008);
    for (const d of [-1, 1]) {
      box(tooth, oxide, 0.051, 0.318, w * 1.713, d * 1.076, radius, 0, 0.012);
      box(tooth, iron, 0.031, 0.129, w * 1.28, d * 1.116, edge, 0, 0.014);
    }
    for (let j = 0; j < 7; j++) {
      const y = radius + (j - 3) * 0.042;
      const curve = [
        vec(-1.053, y, -w),
        vec(-1.144, y, -w * 0.8),
        vec(-1.197, y, 0),
        vec(-1.144, y, w * 0.8),
        vec(-1.053, y, w),
        vec(0, y, w),
        vec(1.053, y, w),
        vec(1.144, y, w * 0.8),
        vec(1.197, y, 0),
        vec(1.144, y, -w * 0.8),
        vec(1.053, y, -w),
        vec(0, y, -w),
      ];
      const geo = new T.TubeGeometry(
        new T.CatmullRomCurve3(curve, true),
        44,
        conductor,
        9,
        true,
      );
      k.mesh(coil, geo, j % 3 ? varnish : shade);
    }
    for (const d of [-1, 1]) {
      const lacing = group(tooth, "");
      box(
        lacing,
        oxide,
        0.085,
        0.312,
        2 * w + 0.047,
        d * 0.916,
        radius,
        0,
        0.014,
      );
      box(
        lacing,
        titanium,
        0.022,
        0.314,
        2 * w + 0.049,
        d * 0.915,
        radius,
        0,
        0.008,
      );
    }
  });
  if (ac || dc) {
    const cage = group(rotor, dc ? "Commutator" : "Squirrel cage");
    if (dc) cyl(cage, black, 0.35, 0.419, -1.406, 0, 0, "x");
    repeat(ac ? 28 : 18, (t) => {
      const g = group(cage, "");
      g.rotation.x = t;
      box(
        g,
        copper,
        dc ? 0.396 : 2.215,
        0.075,
        dc ? 0.096 : 0.106,
        dc ? -1.407 : 0,
        dc ? 0.348 : 0.705,
        0,
        0.013,
      ).rotation.y = dc ? 0 : 0.041;
    });
    if (ac)
      for (const d of [-1, 1])
        ring(cage, copper, 0.753, 0.702, 0.102, d * 1.082, 0, 0, "x");
    labels.set(cage.name, cage.children[0]);
  } else {
    const magnets = group(rotor, "Permanent magnets");
    repeat(2 * pairs, (t, i) => {
      const arc = (Math.PI / pairs) * 0.93;
      const a = t - arc / 2 - Math.PI / 2;
      const surface =
        p.magnet === 1
          ? metal(0x3c4046, 0.45, 0.51)
          : metal(0x85919f, 0.205, 0.89);
      for (let j = 0; j < 4; j++) {
        const x = (j - 1.5) * 0.546;
        ring(magnets, surface, 0.785, 0.689, 0.532, x, 0, 0, "x", arc, a);
        ring(
          magnets,
          metal(i % 2 ? 0x27527d : 0x933c2f, 0.287, 0.73),
          0.787,
          0.782,
          0.512,
          x,
          0,
          0,
          "x",
          arc * 0.67,
          a + arc * 0.165,
        );
      }
      for (const d of [-1, 1])
        ring(
          magnets,
          i % 2 ? k.blue : k.red,
          0.788,
          0.699,
          0.057,
          d * 1.077,
          0,
          0,
          "x",
          arc,
          a,
        );
    });
    labels.set("Permanent magnets", magnets.children[0]);
  }
  if (dc) {
    const brushes = group(stator, "Brushes", -1.377);
    for (const d of [-1, 1]) {
      box(brushes, black, 0.228, 0.244, 0.19, 0, d * 0.507, 0, 0.018);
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
    const magnets = group(stator, "Permanent magnets");
    repeat(2, (t, i) => {
      const len = closed ? 2.65 : 1.78;
      const a = t - len / 2 - Math.PI / 2;
      ring(
        magnets,
        metal(i ? 0x35526e : 0x873e34, 0.32, 0.68),
        1.269,
        0.935,
        2.325,
        0,
        0,
        0,
        "x",
        len,
        a,
      );
      for (const d of [-1, 1])
        ring(magnets, steel, 1.286, 0.926, 0.077, d * 1.155, 0, 0, "x", len, a);
    });
  }
  labels.set("Rotor", rotor);
  labels.set("Stator", housing.children[1]);
  labels.set("Output shaft", shaft.children[1]);
  labels.set("Windings", winding.children[1]);
  return {
    root,
    moving: [rotor],
    labels,
    size: 4.47 + gap * 2.77,
    focus: vec(0.255, 0.073),
    update: (f) => {
      rotor.rotation.x = f.angle * rad;
    },
  };
}
