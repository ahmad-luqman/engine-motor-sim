import * as T from "three";
import { vec, type Parent } from "./parts";
import { workshop, type Tools } from "./machining";
export function ports(
  k: Tools,
  head: Parent,
  count: number,
  step: number,
  b: number,
  closed: boolean,
  bank: number,
  split: boolean,
  labels: Map<string, T.Object3D>,
) {
  const { bolt, titanium, lathe, oxide, cast } = workshop(k);
  const { cyl, ring, steel, box, group, dark, al, black, brass, metal } = k;
  const span = step * count;
  const bronze = metal(0xb77f4d, 0.32, 0.84),
    blue = metal(0x2b5981, 0.31, 0.64);
  const depth = b + 0.108;
  const gallery = group(head, "Cam carrier");
  box(gallery, cast, span + 0.03, 0.209, depth * 2, 0, 0.158, 0, 0.038);
  for (const y of [0.011, 0.081, 0.247])
    box(
      gallery,
      y === 0.081 ? oxide : al,
      span + 0.072,
      0.025,
      depth * 2 + 0.023,
      0,
      y,
      0,
      0.009,
    );
  for (let i = 0; i <= count; i++) {
    const x = (i - count / 2) * step;
    if (!closed)
      for (const d of [-1, 1]) {
        const z = d * b * 0.61;
        box(gallery, cast, 0.13, 0.44, 0.214, x, 0.441, z, 0.048);
        ring(gallery, k.iron, 0.188, 0.136, 0.139, x, 0.72, z, "x");
        box(gallery, steel, 0.145, 0.049, 0.449, x, 0.72, z, 0.012);
        for (const s of [-1, 1])
          bolt(gallery, x, 0.78, z + s * 0.181, 0.039, "y");
      }
    bolt(gallery, x, 0.174, depth + 0.012, 0.04);
  }

  const collector = group(head, "Exhaust collector", 0, -1.29, b + 1.09);
  collector.visible = closed;
  cyl(collector, titanium, 0.213, span + 0.31, -0.12, 0, 0, "x");
  ring(collector, al, 0.244, 0.183, 0.098, -span / 2 - 0.28, 0, 0, "x");
  cyl(collector, black, 0.186, 0.055, -span / 2 - 0.311, 0, 0, "x");
  if (closed) {
    const rail = group(head, "Fuel rail");
    cyl(rail, steel, 0.065, span - 0.037, 0, 0.74, depth + 0.079, "x");
    for (const d of [-1, 1])
      cyl(
        rail,
        brass,
        0.088,
        0.105,
        d * (span / 2 - 0.047),
        0.74,
        depth + 0.079,
        "x",
        6,
      );
    for (let j = 0; j <= count; j++) {
      const x = (j - count / 2) * step;
      box(rail, oxide, 0.084, 0.329, 0.12, x, 0.729, depth + 0.08, 0.025);
      bolt(rail, x, 0.815, depth + 0.161, 0.037);
    }
    for (let a = 0; a < 3; a++)
      box(head, cast, span, 0.03, 0.064, 0, 0.447 + 0.062 * a, depth, 0.013);
  }
  for (let i = 0; i < count; i++) {
    const x = (i + 0.5 - count / 2) * step;
    const intake = group(head, "Intake runner", x);
    const exhaust = group(head, "Exhaust header", x);
    const z = -b - 0.53;
    if (bank === 0 && i === 0)
      labels.set("Exhaust header", group(exhaust, "", 0, 0.144, b + 0.158));
    if (bank === 0 && i === count - 1)
      labels.set("Intake runner", group(intake, "", 0, 1.134, z));
    const intakePath = [
      vec(0, 0.98, z),
      vec(0, 0.55, z),
      vec(0, 0.31, z + 0.065),
      vec(0, 0.149, -depth),
      vec(0, 0.105, -b * 0.44),
    ];
    const exhaustPath = [
      vec(0, 0.073, b * 0.46),
      vec(0, 0.155, depth),
      vec(0, 0.158, depth + 0.211),
      vec(0, 0.053, b + 0.79),
      vec(0, -0.34, b + 1.09),
      vec(-0.074, -0.97, b + 1.09),
      vec(-0.082, -1.28, b + 1.09),
    ];
    const cylinder = split ? 2 * i + bank : i;
    intake.userData.cylinder = exhaust.userData.cylinder = cylinder;
    intake.userData.route = [
      vec(0, 1.68, z),
      ...intakePath,
      vec(0, -0.128, -b * 0.38),
      vec(0, -0.36, 0),
    ];
    exhaust.userData.route = [
      vec(0, -0.374, 0),
      vec(0, -0.118, b * 0.36),
      ...exhaustPath,
      vec(-0.211, -1.29, b + 1.09),
      vec(-span / 2 - x - 0.78, -1.29, b + 1.09),
    ];
    function elbow(
      parent: Parent,
      points: T.Vector3[],
      mat: T.Material,
      radius: number,
    ) {
      const path = new T.CatmullRomCurve3(points);
      return k.mesh(parent, new T.TubeGeometry(path, 32, radius, 24), mat);
    }
    elbow(intake, intakePath, cast, 0.176);
    cyl(intake, blue, 0.189, 0.367, 0, 0.706, z);
    for (const y of [0.536, 0.613, 0.861, 0.906])
      ring(intake, steel, 0.196, 0.169, 0.029, 0, y, z);
    lathe(
      intake,
      steel,
      [
        [0.167, 0.908],
        [0.18, 0.973],
        [0.193, 1.046],
        [0.247, 1.097],
        [0.288, 1.11],
        [0.303, 1.13],
        [0.294, 1.158],
        [0.267, 1.162],
        [0.211, 1.129],
        [0.172, 1.057],
        [0.148, 0.969],
        [0.147, 0.91],
        [0.167, 0.908],
      ],
      0,
      0,
      z,
    );
    cyl(intake, black, 0.159, 0.029, 0, 0.953, z);
    box(exhaust, oxide, 0.571, 0.248, 0.092, 0, 0.137, depth, 0.041);
    ring(exhaust, titanium, 0.174, 0.121, 0.13, 0, 0.14, depth + 0.057, "z");
    for (const d of [-1, 1])
      bolt(exhaust, d * 0.222, 0.155, depth + 0.08, 0.041, "z", brass);
    ring(exhaust, bronze, 0.169, 0.112, 0.105, 0, 0.14, depth + 0.147, "z");
    ring(exhaust, al, 0.173, 0.115, 0.02, 0, 0.14, depth + 0.206, "z");
    cyl(exhaust, black, 0.122, 0.016, 0, 0.14, depth + 0.132, "z");
    if (closed) {
      elbow(exhaust, exhaustPath, bronze, 0.147);
      for (const y of [-0.64, -0.712, -1.056])
        ring(exhaust, steel, 0.16, 0.135, 0.038, -0.046, y, b + 1.09);
    }
    if (closed) {
      const coil = group(head, "Ignition coil", x);
      k.tube(
        coil,
        oxide,
        [
          vec(0, 1.19, 0.021),
          vec(0.13, 1.222, b + 0.151),
          vec(0.144, 1, depth + 0.12),
          vec(0, 0.801, depth + 0.13),
        ],
        0.036,
      );
      cyl(coil, brass, 0.059, 0.108, 0, 0.814, depth + 0.102);
      cyl(coil, blue, 0.071, 0.22, 0, 0.598, depth + 0.078);
      for (const dir of [-1, 1])
        bolt(coil, dir * step * 0.338, 1.111, b * 0.86, 0.041, "y");

      box(coil, dark, 0.281, 0.113, 0.372, 0, 1.151, 0, 0.045);
      cyl(coil, black, 0.132, 0.144, 0, 1.171, 0);
      bolt(coil, 0, 1.252, 0, 0.056, "y");
    }
  }
}
