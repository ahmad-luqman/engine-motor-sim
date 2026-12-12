import * as T from "three";
import type { Machine, Params } from "../sim/catalog";
import { rad } from "../sim/common";
import { kit, tau, vec, type Rig, type View } from "./parts";
import { blade, propeller } from "./propeller";
export function jetRig(m: Machine, p: Params, view: View): Rig {
  const root = new T.Group(),
    labels = new Map<string, T.Object3D>();
  const {
    group,
    cyl,
    ring,
    mesh,
    repeat,
    gear,
    iron,
    al,
    steel,
    dark,
    copper,
    brass,
    red,
  } = kit();
  const gap = view === "Exploded" ? 0.63 : 0,
    closed = view === "Assembled",
    arc = closed ? tau : tau * 0.61;
  const fan = m.kind === "turbofan",
    ram = m.kind === "ramjet",
    prop = m.kind === "turboprop";
  const front = group(root, "Inlet", 2.06 + gap * 2),
    compressor = group(root, "Compressor", 0.74 + gap),
    burner = group(root, "Combustor", -0.49),
    turbine = group(root, "Turbine", -1.47 - gap),
    nozzle = group(root, "Nozzle", -2.48 - gap * 2);
  const wheels: T.Group[] = [],
    rotor = group(front, fan ? "Fan" : "Spinner");
  function stage(
    parent: T.Group,
    x: number,
    r: number,
    h: number,
    n: number,
    reverse = false,
  ) {
    const g = group(parent, "", x);
    cyl(g, dark, h, 0.171, 0, 0, 0, "x");
    ring(g, steel, h + 0.042, h - 0.036, 0.18, 0, 0, 0, "x");
    const foil = blade(h, r, r > 1 ? "fan" : reverse ? "vane" : "rotor");
    const blades = new T.InstancedMesh(foil, reverse ? iron : al, n);
    repeat(n, (t, i) =>
      blades.setMatrixAt(i, new T.Matrix4().makeRotationX(t)),
    );
    g.add(blades);
    if (!reverse) wheels.push(g);
  }
  const radius = fan ? 1.73 : 0.94;
  const casing = group(front, "Nacelle");
  ring(casing, steel, radius + 0.152, radius, 0.21, 0.63, 0, 0, "x");
  ring(
    casing,
    al,
    radius + 0.159,
    radius,
    fan ? 1.76 : 0.96,
    fan ? -0.342 : 0.06,
    0,
    0,
    "x",
    arc,
    0.4,
  );
  ring(casing, dark, radius + 0.13, radius, 0.065, 0.487, 0, 0, "x");
  ring(casing, red, radius + 0.163, radius, 0.047, 0.37, 0, 0, "x", arc, 0.4);
  if (!ram) {
    cyl(root, steel, 0.14, 5.42 + 4 * gap, 0, 0, 0, "x");
    stage(rotor, 0.04, radius - 0.022, 0.357, fan ? 26 : 19);
    mesh(rotor, new T.ConeGeometry(0.364, 0.867, 48), dark, 0.55).rotation.z =
      -Math.PI / 2;
    if (m.kind === "turboshaft") {
      const output = group(front, "Output shaft", 1.06);
      cyl(output, al, 0.172, 1.58, 0, 0, 0, "x");
      gear(output, 0.45, 0.19, 0.5, 0, 0, 31, brass);
      ring(output, steel, 0.271, 0.11, 0.14, 0.784, 0, 0, "x");
      repeat(8, (t) =>
        cyl(
          output,
          iron,
          0.031,
          0.159,
          0.794,
          0.218 * Math.cos(t),
          0.218 * Math.sin(t),
          "x",
          6,
        ),
      );
      wheels.push(output);
      labels.set("Output shaft", output);
    }
    if (prop) {
      const blades = propeller(front, 1.31, p.diameter * 0.75, 5);
      wheels.push(blades);
      cyl(front, steel, 0.18, 1.1, 0.63, 0, 0, "x");
    }
    for (let i = 0; i < 7; i++)
      stage(
        compressor,
        0.622 - i * 0.198,
        0.89 - i * 0.027,
        0.326 + i * 0.039,
        24,
        i % 2 === 1,
      );
    for (let i = 0; i < 4; i++)
      stage(
        turbine,
        0.282 - i * 0.209,
        0.731 + i * 0.041,
        0.46 - i * 0.029,
        23,
        i === 1,
      );
    ring(compressor, iron, 0.946, 0.906, 1.47, 0, 0, 0, "x", arc, 0.4);
    ring(turbine, iron, 0.948, 0.89, 0.879, 0, 0, 0, "x", arc, 0.4);
    labels.set(fan ? "Fan" : "Inlet", front);
    labels.set("Compressor", compressor);
    labels.set("Turbine", turbine);
  } else {
    mesh(front, new T.ConeGeometry(0.609, 1.64, 48), iron, 0.469).rotation.z =
      -Math.PI / 2;
    mesh(front, new T.ConeGeometry(0.609, 1.31, 48), dark, -1).rotation.z =
      Math.PI / 2;
    ring(compressor, steel, 1.035, 0.941, 1.78, 0, 0, 0, "x", arc, 0.4);
    ring(turbine, iron, 1.05, 0.95, 1.12, 0, 0, 0, "x", arc, 0.4);
    labels.set("Diffuser", front);
  }
  ring(burner, iron, 0.976, 0.91, 1.03, 0, 0, 0, "x", arc, 0.4);
  for (const d of [-1, 1])
    ring(burner, steel, 1.023, 0.904, 0.072, 0.462 * d, 0, 0, "x", arc, 0.4);
  const glow = new T.MeshStandardMaterial({
    color: 0xff701b,
    emissive: 0xff4100,
    emissiveIntensity: 2,
    roughness: 0.5,
  });
  repeat(14, (t) => {
    const y = 0.594 * Math.cos(t),
      z = 0.594 * Math.sin(t);
    cyl(burner, copper, 0.128, 0.184, 0.352, y, z, "x");
    cyl(burner, brass, 0.111, 0.199, 0.178, y, z, "x");
    cyl(burner, glow, 0.123, 0.565, -0.164, y, z, "x");
  });
  for (let i = 0; i < 7; i++)
    ring(
      nozzle,
      i % 2 ? iron : dark,
      0.956 - 0.035 * i,
      0.86 - 0.035 * i,
      0.17,
      0.51 - 0.155 * i,
      0,
      0,
      "x",
      arc,
      0.4,
    );
  mesh(nozzle, new T.ConeGeometry(0.381, 1.46, 48), iron, -0.091).rotation.z =
    Math.PI / 2;
  labels.set("Combustor", burner);
  labels.set("Nozzle", nozzle);
  const flow = new T.BufferGeometry(),
    points = new Float32Array(240 * 3);
  flow.setAttribute("position", new T.BufferAttribute(points, 3));
  const stream = new T.Points(
    flow,
    new T.PointsMaterial({
      color: 0xff964d,
      size: 0.03,
      transparent: true,
      opacity: 0.6,
    }),
  );
  nozzle.add(stream);
  return {
    root,
    labels,
    focus: vec(prop ? 0.44 : 0),
    size: (prop ? Math.max(5.6, p.diameter * 1.62) : 4.57) + gap * 2.66,
    update: (f) => {
      for (const wheel of wheels)
        wheel.rotation.x =
          rad *
          f.angle *
          (wheel.parent === rotor && fan
            ? 0.5
            : wheel.name === "Propeller"
              ? 0.1
              : 1);
      glow.emissiveIntensity = f.r.fuel
        ? Math.min(2.5, Math.sqrt(f.r.fuel) * 2.3)
        : 0;
      glow.color.set(f.r.fuel ? 0xff7319 : 0x42434a);
      stream.visible = f.r.fuel > 0;
      for (let i = 0; i < 240; i++) {
        const t = (i * 0.618 + f.flow * 108) % 1;
        points.set(
          [
            -0.54 - t * 1.93,
            (0.28 + 0.34 * Math.sin(i * 61)) *
              (1 + t * 0.36) *
              Math.sin(i * 12),
            (0.28 + 0.34 * Math.sin(i * 61)) *
              (1 + t * 0.36) *
              Math.cos(i * 12),
          ],
          i * 3,
        );
      }
      flow.attributes.position.needsUpdate = true;
    },
  };
}
