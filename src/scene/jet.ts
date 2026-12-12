import * as T from "three";
import type { Machine, Params } from "../sim/catalog";
import { rad } from "../sim/common";
import { stock } from "../sim/materials";
import { kit, vec, type Rig, type View } from "./parts";
import { blade, propeller } from "./propeller";
import { aero } from "./aero";
import { workshop } from "./machining";

export function jetRig(m: Machine, p: Params, view: View): Rig {
  const root = new T.Group(),
    labels = new Map<string, T.Object3D>(),
    k = kit();
  const { group, cyl, ring, repeat, gear, iron, steel, dark, brass, metal } = k;
  const gap = view === "Exploded" ? 0.63 : 0,
    closed = view === "Assembled";
  const { titanium, oxide, circleBolts } = workshop(k);
  const { nacelle, spinner, core, hotSection, exhaust, drive, skin, band } =
    aero(k, closed);
  const hotMetal = metal(stock(m, p).color, 0.278, 0.87);
  const fan = m.kind === "turbofan",
    ram = m.kind === "ramjet",
    prop = m.kind === "turboprop",
    shaft = m.kind === "turboshaft";
  const front = group(root, "Inlet", 2.06 + gap * 2),
    compressor = group(root, "Compressor", 0.74 + gap),
    burner = group(root, "Combustor", -0.49),
    turbine = group(root, "Turbine", -1.47 - gap),
    nozzle = group(root, "Nozzle", -2.48 - gap * 2);
  const wheels: { object: T.Group; ratio: number }[] = [];
  function stage(
    parent: T.Group,
    x: number,
    r: number,
    h: number,
    n: number,
    reverse = false,
    ratio = 1,
  ) {
    const hot = parent === turbine;
    const g = group(parent, hot && reverse ? "Turbine vane" : "", x);
    cyl(g, oxide, h, 0.174, 0, 0, 0, "x");
    ring(g, hot ? titanium : steel, h + 0.024, h - 0.045, 0.176, 0, 0, 0, "x");
    ring(g, iron, h + 0.031, h - 0.011, 0.022, 0.062, 0, 0, "x");
    ring(g, dark, h + 0.031, h - 0.011, 0.029, -0.065, 0, 0, "x");
    const foil = blade(h, r, r > 1 ? "fan" : reverse ? "vane" : "rotor");
    const finish = hot
      ? reverse
        ? hotMetal
        : titanium
      : r > 1
        ? metal(0x808c9b, 0.215, 0.91)
        : reverse
          ? iron
          : steel;
    const row = new T.InstancedMesh(foil, finish, n);
    repeat(n, (a, i) => row.setMatrixAt(i, new T.Matrix4().makeRotationX(a)));
    g.add(row);
    if (!reverse) wheels.push({ object: g, ratio });
    if (hot && reverse) labels.set("Turbine vane", row);
    return g;
  }
  const radius = fan ? 1.73 : 0.94;
  const casing = group(front, "Nacelle");
  nacelle(casing, radius, fan);
  core(compressor, turbine, ram);
  if (!ram) {
    const spool = group(root, "Core shaft");
    cyl(spool, steel, 0.151, 5.32 + 4 * gap, 0, 0, 0, "x");
    cyl(spool, dark, 0.217, 3.64 + 2 * gap, -0.264, 0, 0, "x");
    for (const x of [-1.987 - gap, 1.49 + gap])
      ring(spool, titanium, 0.258, 0.145, 0.262, x, 0, 0, "x");
    const rotor = group(front, fan ? "Fan" : "Inlet rotor");
    const disk = stage(
      rotor,
      0.04,
      radius - 0.026,
      0.349,
      fan ? 23 : 19,
      false,
      fan ? 0.5 : 1,
    );
    spinner(disk);
    if (shaft || prop) labels.set("Reduction gearbox", drive(front));
    if (shaft) {
      const output = group(front, "Output shaft", 1.06);
      cyl(output, steel, 0.172, 1.58, 0, 0, 0, "x");
      gear(output, 0.427, 0.19, 0.5, 0, 0, 31, brass);
      ring(output, steel, 0.271, 0.11, 0.14, 0.784, 0, 0, "x");
      circleBolts(output, 8, 0.854, 0.224, 0.028);
      wheels.push({ object: output, ratio: 1 });
      labels.set("Output shaft", output);
    }
    if (prop) {
      const blades = propeller(front, 1.47, p.diameter * 0.75, 5);
      wheels.push({ object: blades, ratio: 0.1 });
      cyl(front, steel, 0.18, 1.2, 0.797, 0, 0, "x");
      labels.set("Propeller", blades);
    }
    for (let i = 0; i < 7; i++)
      stage(
        compressor,
        0.622 - i * 0.198,
        0.881 - i * 0.026,
        0.319 + i * 0.039,
        23 + (i % 2) * 8,
        i % 2 === 1,
      );
    for (let i = 0; i < 4; i++)
      stage(
        turbine,
        0.282 - i * 0.209,
        0.732 + i * 0.041,
        0.453 - i * 0.029,
        i === 1 ? 29 : 22,
        i === 1,
        fan && i >= 2 ? 0.5 : 1,
      );
    labels.set(fan ? "Fan" : "Inlet", front);
    labels.set("Compressor", compressor);
    labels.set("Turbine", turbine);
  } else {
    const diffuser = group(front, "Diffuser");
    skin(
      diffuser,
      iron,
      [
        [-1.858, 0],
        [-1.201, 0.386],
        [-0.651, 0.554],
        [-0.297, 0.611],
        [0.096, 0.603],
        [0.55, 0.454],
        [1.374, 0],
      ],
      false,
    );
    for (const x of [-0.484, -0.297, -0.124, 0.075])
      band(diffuser, titanium, x, 0.618, 0.079, 0.055, false);
    repeat(6, (t) => {
      const strut = group(diffuser, "");
      strut.rotation.x = t;
      k.box(strut, dark, 0.283, 0.427, 0.049, -0.216, 0.766, 0, 0.02);
    });
    labels.set("Diffuser", front);
  }
  const burn = hotSection(burner, hotMetal, ram);
  exhaust(nozzle, ram);
  labels.set("Combustor", burner);
  labels.set("Nozzle", nozzle);
  return {
    root,
    moving: wheels.map((s) => s.object),
    labels,
    focus: vec(prop ? 0.52 : 0.045),
    size: (prop ? Math.max(5.76, p.diameter * 1.72) : 4.85) + gap * 2.77,
    update: (f) => {
      for (const { object, ratio } of wheels)
        object.rotation.x = f.angle * rad * ratio;
      burn(f);
    },
  };
}
