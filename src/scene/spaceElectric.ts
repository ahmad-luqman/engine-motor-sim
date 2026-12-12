import * as T from "three";
import type { Machine } from "../sim/catalog";
import type { Frame } from "../sim/bench";
import { vec, tau } from "./parts";
import type { SpaceKit } from "./spaceParts";
import { spacePlume } from "./spacePlume";

export function xenonProbe(s: SpaceKit, m: Machine) {
  const hall = m.kind === "hall";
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
    group,
    mesh,
    box,
    cyl,
    ring,
    metal,
    al,
    steel,
    copper,
    black,
    dark,
    brass,
    tube,
    repeat,
  } = k;
  const bus = service(-1.7 - 2 * gap, true);
  anchor(bus, -0.32, 0.45, 0.42);
  const tank = group(root, "Xenon", -0.725 - gap);
  const bottle = mesh(
    tank,
    new T.SphereGeometry(1, 54, 40),
    metal(0x95bad2, 0.205, 0.91),
  );
  bottle.scale.set(0.621, 0.761, 0.761);
  for (const d of [-1, 1]) {
    band(tank, d * 0.167, 0.758, gold, false);
    ring(tank, steel, 0.686, 0.582, 0.091, d * 0.321, 0, 0, "x");
  }
  hoop(tank, slate, 0.593, 0.759, 18);
  anchor(tank, 0, 0, 0.69);
  repeat(8, (a) => {
    const y = Math.cos(a),
      z = Math.sin(a);
    if (!closed && z > 0.32) return;
    brace(
      tank,
      vec(-0.636, y * 0.831, z * 0.831),
      vec(0.643, y * 0.813, z * 0.813),
      0.038,
      al,
    );
    brace(
      tank,
      vec(-0.636, y * 0.831, z * 0.831),
      vec(0.643, 0.813 * Math.cos(a + tau / 8), 0.813 * Math.sin(a + tau / 8)),
      0.023,
      slate,
    );
  });
  const coil = group(
    root,
    hall ? "Magnetic circuit" : "Discharge",
    0.298 + 0.1 * gap,
  );
  const face = group(
    root,
    hall ? "Plasma annulus" : "Ion grids",
    1.067 + 1.57 * gap,
  );
  const r = hall ? 1.035 : 1.12;
  const ringArc = closed ? tau : Math.PI;
  const plasma = new T.MeshStandardMaterial({
    color: 0x475edc,
    metalness: 0.35,
    roughness: 0.25,
    emissive: 0x339bff,
    emissiveIntensity: 2,
  });
  cyl(coil, dark, r * 0.876, 0.731, 0, 0, 0, "x");
  ring(coil, slate, r, r - 0.11, 0.747, 0, 0, 0, "x", ringArc, Math.PI / 2);
  if (!closed) {
    for (let j = -7; j <= 7; j++) {
      ring(
        coil,
        j % 3 ? copper : gold,
        r - 0.058,
        r - 0.16,
        0.039,
        j * 0.045,
        0,
        0,
        "x",
      );
    }
    repeat(12, (a, i) => {
      if (i > 6) return;
      const g = group(coil, "");
      g.rotation.x = a;
      box(g, oxide, 0.734, 0.104, 0.121, 0, r - 0.015, 0, 0.014);
      box(g, steel, 0.513, 0.119, 0.071, 0, r - 0.006, 0, 0.012);
      for (const d of [-1, 1]) bolt(g, d * 0.303, r + 0.05, 0, 0.031, "y");
    });
  } else {
    for (let j = -5; j <= 5; j++)
      band(coil, j * 0.062, r + 0.036, j % 2 ? steel : titanium, false);
  }
  for (const d of [-1, 1]) {
    hoop(coil, steel, d * 0.36, r + 0.082, 30);
    ring(coil, black, r + 0.043, r - 0.125, 0.081, 0.297 * d, 0, 0, "x");
    hoop(coil, brass, d * 0.267, r + 0.061, 18, false);
  }
  anchor(coil, 0, 0, r);
  ring(face, titanium, r + 0.043, r - 0.134, 0.344, -0.143, 0, 0, "x");
  hoop(face, slate, 0.042, r + 0.066, 32);
  ring(face, steel, r - 0.03, r - 0.149, 0.039, 0.09, 0, 0, "x");
  if (hall) {
    cyl(face, plasma, 0.902, 0.32, -0.146, 0, 0, "x");
    ring(face, ivory, 0.945, 0.784, 0.33, -0.04, 0, 0, "x");
    ring(face, dark, 0.527, 0.39, 0.307, 0, 0, 0, "x");
    ring(face, ivory, 0.55, 0.432, 0.235, 0.013, 0, 0, "x");
    cyl(face, oxide, 0.408, 0.32, 0.034, 0, 0, "x");
    ring(face, slate, 0.393, 0.303, 0.035, 0.199, 0, 0, "x");
    hoop(face, titanium, 0.23, 0.307, 10);
    cyl(face, steel, 0.151, 0.035, 0.201, 0, 0, "x");
    const annulus = mesh(
      face,
      new T.TorusGeometry(0.664, 0.071, 16, 90),
      plasma,
    );
    annulus.rotation.y = Math.PI / 2;
    annulus.position.x = 0.085;
  } else {
    const row = new T.CylinderGeometry(0.032, 0.032, 0.013, 8);
    const targets: T.Vector3[] = [];
    for (let i = -13; i <= 13; i++)
      for (let j = -13; j <= 13; j++) {
        const y = 0.073 * i,
          z = 0.084 * (j + (Math.abs(i) % 2) * 0.5);
        if (y * y + z * z < 0.84) targets.push(vec(0, y, z));
      }
    for (let j = 0; j < 2; j++) {
      const grid = group(face, "", 0.089 - (0.168 + 0.4 * gap) * j);
      cyl(grid, j ? slate : dark, 0.976, 0.053, 0, 0, 0, "x", 80);
      const holes = new T.InstancedMesh(row, plasma, targets.length);
      targets.forEach((v, i) => {
        v.x = 0.028 + 0.043 * (1 - v.y * v.y - v.z * v.z);
        holes.setMatrixAt(
          i,
          new T.Matrix4().makeRotationZ(Math.PI / 2).setPosition(v),
        );
      });
      grid.add(holes);
    }
    for (let j = 0; j < 3; j++)
      ring(
        face,
        j % 2 ? brass : steel,
        0.989 - j * 0.017,
        0.979 - j * 0.017,
        0.063,
        0.095,
        0,
        0,
        "x",
      );
  }
  const arm = group(face, "Electron source", 0.062, 0.937, 0.684);
  box(arm, slate, 0.397, 0.427, 0.131, -0.2, -0.064, -0.057, 0.029).rotation.x =
    0.61;
  cyl(arm, ivory, 0.144, 0.411, 0.069, 0, 0, "x");
  cyl(arm, titanium, 0.139, 0.269, 0.293, 0, 0, "x");
  cyl(arm, plasma, 0.074, 0.026, 0.427, 0, 0, "x");
  for (const d of [-1, 1])
    tube(
      arm,
      d > 0 ? gold : slate,
      [
        vec(-0.126, 0, d * 0.045),
        vec(-0.32, 0.161, d * 0.045),
        vec(-0.508, 0.092, d * 0.043),
        vec(-0.571, -0.05, d * 0.036),
      ],
      0.024,
    );
  anchor(arm, 0.445);
  anchor(face, 0.153, -0.593, 0.24);
  const light = new T.PointLight(hall ? 0x40adff : 0x387aff, 1.2, 2.8);
  face.add(light);
  light.position.x = 0.614;
  const plume = spacePlume(m, face, 0.176, hall ? 0.999 : 1.119);
  return {
    focus: vec(0.052, 0, 0),
    size: 3.48,
    update(f: Frame) {
      const state = f.r.space!;
      const amount =
        state.type === "beam"
          ? Math.min(1.3, Math.sqrt(state.output / 650))
          : 0;
      plasma.emissiveIntensity =
        (2.8 + Math.cos(f.flow * 64 * 7) * 0.19) * amount;
      light.intensity = 1.37 * amount;
      plume(f);
    },
  };
}
