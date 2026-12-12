import * as T from "three";
import { workshop } from "./machining";
import { kit, type Parent, tau } from "./parts";

// Loft cambered sections along the span, varying chord, twist and sweep.
// Visual geometry only. The propulsive force uses the actuator-disk model.
export function blade(
  root: number,
  tip: number,
  kind: "prop" | "fan" | "rotor" | "vane",
) {
  const prop = kind === "prop",
    fan = kind === "fan";
  const geo = new T.BufferGeometry(),
    positions: number[] = [],
    indices: number[] = [],
    colors: number[] = [];
  const n = prop ? 42 : fan ? 20 : 7,
    sides = prop ? 24 : 16;
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      y = root + (tip - root) * t;
    const pitch = prop
      ? 1.12 - 0.85 * Math.sqrt(t)
      : fan
        ? 1.24 - 0.91 * t
        : (kind === "rotor" ? 1 : -1) * (1.16 - 0.36 * t);
    const chord = prop
      ? (0.22 + 0.19 * Math.sin(t * 2.97)) * (1 - 0.81 * t ** 12)
      : fan
        ? 0.24 + 0.26 * t
        : 0.16;
    const sweep = prop ? -0.17 * t ** 4 : fan ? -0.29 * t ** 2 : 0;
    for (let j = 0; j < sides; j++) {
      const a = (j * tau) / sides;
      const z = chord * 0.5 * Math.cos(a);
      const x =
        chord *
        (0.082 * Math.sin(a) * (1 + 0.42 * Math.cos(a)) +
          0.07 * Math.sin(a) ** 2);
      positions.push(
        x * Math.cos(pitch) + z * Math.sin(pitch),
        y,
        z * Math.cos(pitch) - x * Math.sin(pitch) + sweep,
      );
      const color = new T.Color(
        prop
          ? t > 0.947
            ? 0xf3551c
            : t > 0.897
              ? 0xf2ebe2
              : Math.cos(a) > 0.84
                ? 0x9caab2
                : 0x292f3c
          : 0xffffff,
      );
      colors.push(color.r, color.g, color.b);
      if (i === n) continue;
      const k = i * sides + j,
        next = i * sides + ((j + 1) % sides);
      indices.push(k, next, k + sides, next, next + sides, k + sides);
    }
  }
  for (let j = 1; j < sides - 1; j++) {
    const k = sides * n;
    indices.push(0, j + 1, j, k, k + j, k + j + 1);
  }
  geo.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}
export function propeller(parent: Parent, x: number, r: number, n: number) {
  const k = kit();
  const { group, cyl, al, brass, repeat, mesh, steel, iron, ring, red, dark } =
    k;
  const { lathe, circleBolts } = workshop(k);
  const hub = group(parent, "Propeller", x);
  hub.userData.sweptRadius = r;
  cyl(hub, al, 0.29, 0.63, 0, 0, 0, "x");
  ring(hub, steel, 0.353, 0.204, 0.082, 0.271, 0, 0, "x");
  ring(hub, iron, 0.349, 0.206, 0.057, -0.276, 0, 0, "x");
  circleBolts(hub, 12, 0.316, 0.306, 0.024);
  lathe(hub, dark, [
    [0, 0.297],
    [0.28, 0.297],
    [0.279, 0.396],
    [0.231, 0.54],
    [0.161, 0.687],
    [0.101, 0.764],
    [0.046, 0.812],
    [0, 0.821],
  ]).rotation.z = -Math.PI / 2;
  ring(hub, red, 0.285, 0.249, 0.043, 0.376, 0, 0, "x");
  ring(hub, al, 0.278, 0.24, 0.016, 0.422, 0, 0, "x");
  const airfoil = blade(0.32, r, "prop"),
    coating = new T.MeshStandardMaterial({
      vertexColors: true,
      metalness: 0.34,
      roughness: 0.34,
      side: T.DoubleSide,
    });
  repeat(n, (t) => {
    const g = group(hub, "");
    g.rotation.x = t;
    cyl(g, iron, 0.132, 0.372, 0, 0.328);
    cyl(g, brass, 0.155, 0.162, 0, 0.371);
    for (const y of [0.323, 0.422, 0.474])
      ring(g, steel, 0.166, 0.118, 0.031, 0, y);
    ring(g, dark, 0.148, 0.096, 0.068, 0, 0.519);
    mesh(g, airfoil, coating);
  });
  return hub;
}
