import * as T from "three";
import { vec } from "./parts";
import type { SpaceKit } from "./spaceParts";
import type { Frame } from "../sim/bench";

// Triangular bays of lightly creased film. The normal is +X. The incoming
// ray moves with the tilt control, leaving the inspection camera fixed.
function sheet(span: number, phase: number) {
  const steps = 50;
  const vertices: number[] = [],
    indices: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    for (let j = 0; j <= steps - i; j++) {
      const v = j / steps,
        z = 1 - u - v;
      const droop = Math.sin(u * Math.PI) * Math.sin(v * Math.PI);
      const wrinkle =
        Math.sin(v * 127 + u * 11 + phase) * Math.sin(u * 63 - v * 13) +
        Math.cos(z * 76);
      const x =
        -0.115 * droop +
        wrinkle * 0.0058 +
        Math.cos((u - v) * 19) * 0.024 * droop;
      const a = vertices.length / 3;
      vertices.push(x, u * span, v * span);
      if (i + j === steps) continue;
      const b = a + steps - i + 1;
      indices.push(a, b, a + 1);
      if (i + j < steps - 1) indices.push(a + 1, b, b + 1);
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}
export function lightSail(s: SpaceKit) {
  const {
    k,
    root,
    anchor,
    brace,
    gold,
    ivory,
    slate,
    bolt,
    gap,
    closed,
    oxide,
  } = s;
  const { group, box, cyl, mesh, steel, black, brass, repeat } = k;
  const film = new T.MeshStandardMaterial({
    color: 0xd6deef,
    metalness: 0.81,
    roughness: 0.3,
    side: T.DoubleSide,
  });
  const spar = group(root, "Booms");
  const span = 2.64;
  repeat(4, (a, i) => {
    const g = group(spar, "");
    g.rotation.x = a;
    const edge = span + 0.43 * gap;
    cyl(g, slate, 0.042, edge, 0, edge / 2);
    cyl(g, steel, 0.026, edge, 0.041, edge / 2);
    for (let j = 1; j <= 6; j++) cyl(g, gold, 0.056, 0.042, 0, (j * edge) / 6);
    box(g, oxide, 0.147, 0.087, 0.101, 0, edge, 0, 0.018);
    bolt(g, 0.069, edge, 0, 0.022, "x");
    const bay = group(
      g,
      "Reflective film",
      0,
      0.022 + 0.404 * gap,
      0.022 + 0.404 * gap,
    );
    const exposed = !closed && !gap && i === 3;
    if (!exposed) {
      mesh(bay, sheet(span - 0.051, a), film);
      for (const t of [0.28, 0.54, 0.8]) {
        const v = t * span;
        brace(bay, vec(0, v, 0), vec(-0.045, v, span - v), 0.007, brass);
        brace(bay, vec(0, 0, v), vec(-0.045, span - v, v), 0.007, brass);
      }
    } else {
      const net = group(bay, "Tension lines");
      for (let j = 1; j <= 7; j++) {
        const v = (j / 8) * span;
        brace(net, vec(-0.02, v, 0), vec(-0.02, 0, span - v), 0.008, steel);
        brace(net, vec(-0.02, v, 0), vec(-0.02, v, span - v), 0.007, brass);
      }
      anchor(net, 0, 0.91, 0.97);
    }
    brace(bay, vec(0, span - 0.05, 0), vec(0, 0, span - 0.05), 0.014, gold);
    if (!i) anchor(bay, -0.08, 1.06, 0.91);
  });
  anchor(spar, 0, 0, -2.37);
  const bus = group(root, "Spacecraft bus", 0.31 + gap * 1.2);
  box(bus, oxide, 0.587, 0.648, 0.658, 0, 0, 0, 0.028);
  for (const d of [-1, 1]) {
    box(bus, slate, 0.075, 0.734, 0.715, d * 0.317, 0, 0, 0.026);
    for (const e of [-1, 1]) {
      box(bus, gold, 0.61, 0.056, 0.056, 0, d * 0.314, e * 0.314, 0.014);
      bolt(bus, 0.366, d * 0.298, e * 0.297, 0.031, "x");
    }
  }
  s.blanket(bus, 0.54, 0.56, 0, 0, 0.341);
  const patch = s.panel(bus, 0.368, 0, 0);
  patch.rotation.y = Math.PI / 2;
  patch.scale.setScalar(0.636);
  cyl(bus, black, 0.086, 0.151, 0, 0.391);
  cyl(bus, steel, 0.022, 0.48, 0, 0.611);
  cyl(bus, ivory, 0.048, 0.086, 0, 0.872);
  anchor(bus, 0, 0.31, 0.27);
  return {
    size: 3.68,
    focus: vec(0, 0, 0),
    update(f: Frame) {
      const a = f.r.space!;
      if (a.type === "sail") {
        const r = a.reflected / a.incident;
        film.color.setScalar(0.098 + 0.729 * r);
        film.metalness = 0.39 + 0.53 * r;
        film.roughness = 0.41 - 0.14 * r;
      }
    },
  };
}
