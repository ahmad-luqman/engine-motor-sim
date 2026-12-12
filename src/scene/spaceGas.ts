import * as T from "three";
import type { Machine } from "../sim/catalog";
import type { SpaceKit } from "./spaceParts";
import { spacePlume } from "./spacePlume";
import { vec, tau, type Parent, type Mat } from "./parts";

// A space exhibit with colour-coded storage and process windows. The
// cutaway is a sequence of concepts, not a section through working hardware.
export function gasExhibit(s: SpaceKit, m: Machine) {
  const {
    k,
    root,
    anchor,
    service,
    brace,
    hoop,
    band,
    gold,
    ivory,
    slate,
    bolt,
    gap,
    closed,
    titanium,
    oxide,
  } = s;
  const {
    mesh,
    cyl,
    ring,
    box,
    tube,
    group,
    repeat,
    metal,
    brass,
    steel,
    dark,
    al,
    black,
    copper,
  } = k;
  const solid = m.kind === "solid",
    steam = m.kind === "resistojet",
    hybrid = m.kind === "hybrid";
  const amber = metal(0xff6d21, 0.34, 0.24),
    blue = metal(0x1c9cfa, 0.26, 0.34);
  const bus = service(-2.01 - 2 * gap, steam);
  anchor(bus, -0.18, 0.77, 0);
  const pod = group(root, "Observation bay", -0.84 - gap);
  const shield = group(root, "Heat shield", 0.41 + gap * 0.2);
  const bell = group(root, "Exhaust", 0.86 + gap * 1.43);
  const ball = new T.SphereGeometry(1, 48, 30);
  const r = 1.01;
  // Folded, ribbed cladding on the rear half of the exhibit.
  ring(pod, oxide, r - 0.04, 0.91, 1.45, 0, 0, 0, "x", Math.PI, Math.PI / 2);
  for (let j = 0; j < 8; j++) {
    const a = Math.PI / 2 + (j * Math.PI) / 8;
    ring(
      pod,
      j % 2 ? ivory : al,
      r,
      r - 0.06,
      1.42,
      0,
      0,
      0,
      "x",
      Math.PI / 8 - 0.008,
      a,
    );
  }
  for (const d of [-1, 1]) {
    band(pod, d * 0.56, 1.023, gold, true);
    box(pod, slate, 1.4, 0.065, 0.076, 0, d * 0.965, 0.01, 0.015);
    box(pod, brass, 1.4, 0.018, 0.023, 0, d * 0.968, 0.061);
    for (let j = -3; j <= 3; j++) bolt(pod, j * 0.185, d * 0.97, 0.072, 0.018);
    hoop(pod, steel, d * 0.731, 1.029, 24);
    ring(pod, dark, 1.036, 0.873, 0.058, d * 0.675, 0, 0, "x");
    if (closed) {
      ring(
        pod,
        ivory,
        1.005,
        0.969,
        1.428,
        0,
        0,
        0,
        "x",
        0.797,
        d === 1 ? 0.771 : -Math.PI / 2,
      );
      band(pod, d * 0.587, 1.037, slate, false);
    }
  }
  function vessel(g: Parent, color: Mat, scale: T.Vector3) {
    const globe = mesh(g, ball, color);
    globe.scale.copy(scale);
    const base = g as T.Group;
    for (const d of [-1, 1]) {
      const hoop = ring(
        base,
        titanium,
        1.015,
        0.974,
        0.041,
        d * 0.147,
        0,
        0,
        "x",
      );
      hoop.scale.x = scale.y * 0.977;
      hoop.scale.z = scale.z * 0.977;
      cyl(base, black, 0.148, 0.057, d * scale.x, 0, 0, "x", 12);
      cyl(base, steel, 0.127, 0.042, d * (scale.x + 0.045), 0, 0, "x");
    }
    for (const angle of [0.17, Math.PI - 0.17]) {
      const spine = new T.Mesh(new T.TorusGeometry(1.001, 0.022, 8, 72), gold);
      const body = group(g, "");
      body.scale.copy(scale);
      spine.rotation.x = angle;
      body.add(spine);
    }
    anchor(g, 0, 0, scale.z);
  }
  function matrix(g: Parent, both: boolean) {
    const w = 1.026,
      h = both ? 1.16 : 0.56,
      d = 0.86;
    box(g, metal(0x503e3b, 0.63, 0.15), w, h, d, 0, 0, 0, 0.13);
    const stone = new T.IcosahedronGeometry(0.054, 1);
    const n = both ? 10 : 4;
    for (let i = 0; i < 8; i++)
      for (let j = 0; j < n; j++) {
        const a = Math.sin(23 * i + 341 * j + 0.46);
        const x = (i - 3.5) * 0.108 + a * 0.008,
          y = (j - (n - 1) / 2) * 0.105;
        const mote = mesh(
          g,
          stone,
          both && a > 0 ? blue : amber,
          x,
          y,
          d / 2 - 0.003,
        );
        mote.rotation.set(a, a * 3, a * 9);
        mote.scale.setScalar(0.9 + a * 0.128);
      }
    for (const sign of [-1, 1]) {
      box(g, copper, w + 0.014, 0.034, d, 0, sign * h * 0.44, 0, 0.012);
      box(
        g,
        titanium,
        0.036,
        h - 0.072,
        d + 0.033,
        sign * w * 0.477,
        0,
        0,
        0.012,
      );
    }
    anchor(g, 0, 0, d / 2);
  }
  if (solid) matrix(group(pod, "Solid mixture", 0, 0, 0.135), true);
  else if (steam)
    vessel(
      group(pod, "Water", 0, 0, 0.076),
      metal(0x21d7df, 0.235, 0.44),
      vec(0.583, 0.764, 0.707),
    );
  else {
    const upper = group(
      pod,
      hybrid ? "Solid fuel" : "Liquid fuel",
      0,
      0.402 + gap * 0.57,
      0.13,
    );
    if (hybrid) matrix(upper, false);
    else vessel(upper, amber, vec(0.533, 0.352, 0.595));
    vessel(
      group(pod, "Oxidizer", 0, -0.402 - gap * 0.57, 0.13),
      blue,
      vec(0.533, 0.352, 0.595),
    );
  }
  // Framework around the energy window.
  for (const sign of [-1, 1]) {
    ring(
      shield,
      sign > 0 ? slate : al,
      0.886,
      0.65,
      0.26,
      0.331 * sign,
      0,
      0,
      "x",
      closed ? tau : Math.PI,
      closed ? 0 : Math.PI / 2,
    );
    hoop(shield, sign === 1 ? gold : steel, sign * 0.46, 0.903, 18);
    band(shield, sign * 0.394, 0.917, titanium, !closed);
  }
  repeat(12, (a, i) => {
    const z = Math.sin(a),
      y = Math.cos(a);
    if (!closed && z > 0.15) return;
    const b = a + Math.PI / 6;
    brace(
      shield,
      vec(-0.456, 0.88 * y, 0.88 * z),
      vec(0.456, 0.859 * Math.cos(b), 0.859 * Math.sin(b)),
      0.033,
      i % 2 ? steel : titanium,
    );
    brace(
      shield,
      vec(-0.456, 0.905 * y, 0.905 * z),
      vec(0.456, 0.874 * y, 0.874 * z),
      0.032,
      brass,
    );
  });
  const core = group(shield, steam ? "Electric heater" : "Chemical energy");
  anchor(core, 0, 0, 0.64);
  const energy = new T.MeshStandardMaterial({
    color: steam ? 0x48b8d0 : 0xff7531,
    roughness: 0.39,
    metalness: 0.23,
    emissive: steam ? 0x009fcb : 0xff4202,
    emissiveIntensity: 1.3,
  });
  const glow = mesh(core, ball, energy);
  glow.scale.set(0.498, 0.623, 0.623);
  if (steam) {
    const pts = Array.from({ length: 210 }, (_, j) => {
      const a = j / 209;
      return vec(
        (a - 0.5) * 0.73,
        Math.sin(a * tau * 7) * 0.658,
        Math.cos(a * tau * 7) * 0.658,
      );
    });
    tube(core, copper, pts, 0.039, 210);
  } else {
    for (let j = -4; j <= 4; j++) {
      const radius = Math.sqrt(1 - (j * 0.18) ** 2) * 0.636;
      ring(
        core,
        j % 2 ? titanium : copper,
        radius + 0.046,
        radius - 0.016,
        0.031,
        j * 0.089,
        0,
        0,
        "x",
      );
    }
  }
  const light = new T.PointLight(steam ? 0x41baff : 0xff6023, 0.6, 1.73);
  light.position.z = 0.56;
  core.add(light);
  // The external bell is a stylised exhibit silhouette. Its surface decoration
  // is independent of all gas properties.
  const rim = steam ? 0.6 : solid ? 0.93 : hybrid ? 0.854 : 1.04;
  const span = steam ? 1.03 : 1.34;
  const profile = (u: number) =>
    0.414 + (rim - 0.414) * Math.sin(Math.PI * 0.5 * u) ** 1.41;
  const skin = (inner: boolean) => {
    const pts = Array.from(
      { length: 32 },
      (_, i) =>
        new T.Vector2(profile(i / 31) - (inner ? 0.047 : 0), (i / 31) * span),
    );
    const geo = new T.LatheGeometry(inner ? pts.reverse() : pts, 96);
    const surf = mesh(
      bell,
      geo,
      inner ? metal(0x554340, 0.42, 0.66) : solid ? slate : titanium,
    );
    surf.rotation.z = -Math.PI / 2;
  };
  skin(false);
  skin(true);
  cyl(bell, energy, 0.4, 0.031, 0.072, 0, 0, "x");
  for (let i = 0; i < 4; i++)
    hoop(
      bell,
      i % 2 ? slate : steel,
      0.014 + i * 0.064,
      0.73 - i * 0.064,
      18,
      i === 0,
    );
  for (let j = 3; j <= 15; j++) {
    const u = j / 16;
    ring(
      bell,
      j % 4 ? oxide : gold,
      profile(u) + 0.014,
      profile(u) - 0.021,
      j % 4 ? 0.009 : 0.024,
      u * span,
      0,
      0,
      "x",
    );
  }
  const strip = new T.TubeGeometry(
    new T.CatmullRomCurve3(
      Array.from({ length: 20 }, (_, i) => {
        const u = 0.16 + (0.83 * i) / 19;
        return vec(u * span, profile(u) + 0.007, 0);
      }),
    ),
    22,
    0.011,
    6,
  );
  repeat(64, (a, i) => {
    const line = mesh(bell, strip, i % 8 ? slate : brass);
    line.rotation.x = a;
  });
  ring(bell, steel, rim + 0.038, rim - 0.049, 0.072, span - 0.014, 0, 0, "x");
  ring(bell, copper, rim + 0.044, rim + 0.018, 0.021, span - 0.018, 0, 0, "x");
  anchor(bell, span, 0, rim);
  const plume = spacePlume(m, bell, span, rim);
  return {
    update(f: Parameters<typeof plume>[0]) {
      const pulse = Math.cos(f.flow * 64 * 6.21) * 0.16;
      energy.emissiveIntensity = 1.6 + pulse;
      light.intensity = 0.74 + pulse;
      plume(f);
    },
    focus: vec(0.29, 0, 0),
    size: 3.67,
  };
}
