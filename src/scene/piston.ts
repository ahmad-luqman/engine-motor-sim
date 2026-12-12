import type { Result } from "../sim/common";
import * as T from "three";
import { bank, offset, type Machine, type Params } from "../sim/catalog";
import { clamp, mod, rad } from "../sim/common";
import { position } from "../sim/thermal";
import { kit, tau, vec, type Rig, type View } from "./parts";
import { propeller } from "./propeller";
export function pistonRig(m: Machine, p: Params, view: View): Rig {
  const root = new T.Group(),
    labels = new Map<string, T.Object3D>();
  const {
    group,
    cyl,
    box,
    ring,
    tube,
    mesh,
    repeat,
    gear,
    steel,
    iron,
    dark,
    black,
    brass,
    copper,
    al,
    red,
    blue,
  } = kit();
  const explode = view === "Exploded" ? 1 : 0,
    closed = view === "Assembled",
    stir = m.kind === "stirling";
  const split = m.layout !== "inline",
    count = split ? m.n / 2 : m.n;
  const b = p.bore / 172,
    r = p.stroke / 172,
    l = p.rod / 86,
    step = 2 * b + 0.205,
    span = count * step;
  const crown = 0.33,
    top = l + r + crown + (stir ? 0.08 : 1 / (p.cr - 1)) * 2 * r;
  const camY = top + 0.72,
    side = span / 2,
    crank = group(root, "Crankshaft");
  const shaft = group(crank, "Flywheel", -side - 0.29 - 0.65 * explode);
  const flyR = stir ? 1.04 : Math.max(0.82, r + 0.39);
  gear(shaft, flyR, 0.16, 0, 0, 0, 70, iron);
  cyl(shaft, dark, flyR * 0.78, 0.13, 0, 0, 0, "x");
  ring(shaft, steel, flyR * 0.73, flyR * 0.35, 0.18, 0, 0, 0, "x");
  cyl(shaft, steel, 0.28, 0.29, 0, 0, 0, "x");
  repeat(10, (t) => {
    const y = flyR * 0.55 * Math.cos(t),
      z = flyR * 0.55 * Math.sin(t);
    cyl(shaft, black, 0.075, 0.192, 0, y, z, "x", 20);
    cyl(shaft, iron, 0.052, 0.2, 0, y, z, "x", 6);
  });
  const snout = side + 0.33 + 0.65 * explode;
  for (const dir of [-1, 1])
    cyl(
      crank,
      steel,
      0.154,
      snout - side,
      (dir * (side + snout)) / 2,
      0,
      0,
      "x",
    );
  for (let i = 0; i <= count; i++) {
    const x = i * step - side;
    cyl(crank, steel, 0.197, step * (split ? 0.52 : 0.67), x, 0, 0, "x");
    ring(crank, brass, 0.24, 0.22, 0.045, x, 0, 0, "x");
  }
  const pulley = group(crank, "Crank pulley", snout);
  gear(pulley, Math.min(0.286, b * 0.52) / 2, 0.11, -0.21, 0, 0, 16, dark);
  cyl(pulley, black, 0.49, 0.26, 0, 0, 0, "x");
  for (let i = -3; i <= 3; i++)
    ring(pulley, iron, 0.508, 0.473, 0.019, i * 0.038, 0, 0, "x");
  ring(pulley, steel, 0.47, 0.4, 0.031, 0.141, 0, 0, "x");
  cyl(pulley, dark, 0.32, 0.08, 0.153, 0, 0, "x");
  repeat(6, (t) =>
    cyl(
      pulley,
      steel,
      0.043,
      0.066,
      0.2,
      0.244 * Math.cos(t),
      0.244 * Math.sin(t),
      "x",
      6,
    ),
  );
  cyl(pulley, al, 0.127, 0.11, 0.23, 0, 0, "x", 6);
  const prop =
    m.kind === "prop"
      ? propeller(root, snout + 0.61, p.diameter * 1.45, 3)
      : null;
  const cams: T.Group[] = [],
    cylinders: ((angle: number, res: Result) => void)[] = [];
  for (let j = 0; j < (split ? 2 : 1); j++) {
    const block = group(
      root,
      "Cylinder block",
      split ? (j - 0.5) * step * 0.37 : 0,
    );
    block.rotation.x = bank(m, j) * rad;
    const gap = explode * 0.85;
    if (!stir) {
      const head = group(block, "Cylinder head", 0, top + gap);
      box(head, iron, span - 0.025, 0.137, 2 * b + 0.19, 0, 0.07, 0, 0.039);
      box(head, dark, span - 0.01, 0.033, 2 * b + 0.2, 0, -0.01, 0, 0.01);
      box(head, steel, span - 0.01, 0.022, 2 * b + 0.2, 0, 0.125, 0);
      if (closed) {
        box(
          block,
          iron,
          span,
          top - 0.12,
          2 * b + 0.21,
          0,
          top * 0.5 + 0.06,
          0,
          0.08,
        );
        box(head, dark, span, 0.87, 2 * b + 0.22, 0, 0.59, 0, 0.11);
        box(head, red, span - 0.04, 0.21, 2 * b + 0.18, 0, 1.01, 0, 0.085);
        for (let h = -2; h <= 2; h++)
          box(head, steel, span * 0.85, 0.04, 0.038, 0, 1.12, h * 0.15);
        box(block, black, span, 0.69, 2 * b + 0.18, 0, -0.22, 0, 0.13);
        for (let i = 0; i < count; i++) {
          const x = (i + 0.5) * step - side;
          tube(
            head,
            steel,
            [
              vec(x, 0.24, b),
              vec(x, 0.25, b + 0.4),
              vec(x, -0.15, b + 0.68),
              vec(x, -0.8, b + 0.68),
              vec(x - 0.42, -1, b + 0.65),
            ],
            0.14,
          );
          cyl(head, iron, 0.2, 0.22, x, 0.24, b + 0.17, "z");
        }
      } else {
        for (const dir of [-1, 1]) {
          const cam = group(
            head,
            "Camshaft",
            0,
            0.72 + 0.6 * explode,
            dir * b * 0.61,
          );
          cams.push(cam);
          cyl(cam, steel, 0.079, span + 0.4, 0, 0, 0, "x");
          gear(
            cam,
            Math.min(0.286, b * 0.52),
            0.097,
            side + 0.124,
            0,
            0,
            32,
            steel,
          );
          for (let i = 0; i <= count; i++) {
            const x = i * step - side;
            cyl(cam, iron, 0.138, 0.133, x, 0, 0, "x");
            ring(cam, brass, 0.127, 0.08, 0.151, x, 0, 0, "x");
          }
        }
      }
    }
  }
  if (!split && !explode && !closed) {
    const timing = group(root, "Timing belt", side + 0.124);
    const topR = Math.min(0.286, b * 0.52),
      z = b * 0.61;
    const loop = new T.CurvePath<T.Vector3>();
    const corner = (y: number, z: number, r: number, a: number, b: number) => {
      for (let i = 0; i < 16; i++) {
        const point = (j: number) =>
          vec(
            0,
            y + r * Math.cos(a + ((b - a) * j) / 16),
            z + r * Math.sin(a + ((b - a) * j) / 16),
          );
        if (loop.curves.length)
          loop.add(new T.LineCurve3(loop.curves.at(-1)!.getPoint(1), point(i)));
        loop.add(new T.LineCurve3(point(i), point(i + 1)));
      }
    };
    corner(camY, z, topR + 0.03, 0, 1.7);
    corner(0, 0, topR / 2 + 0.03, 1.7, tau - 1.7);
    corner(camY, -z, topR + 0.03, tau - 1.7, tau);
    loop.closePath();
    const pts = loop.getSpacedPoints(125);
    const track = new T.InstancedMesh(
      new T.BoxGeometry(0.132, 0.078, 0.054),
      black,
      125,
    );
    for (let i = 0; i < 125; i++) {
      const d = pts[i + 1].clone().sub(pts[i]);
      track.setMatrixAt(
        i,
        new T.Matrix4().makeRotationX(Math.atan2(d.z, d.y)).setPosition(pts[i]),
      );
    }
    timing.add(track);
    for (let j = 0; j <= count; j++)
      for (const dir of [-1, 1]) {
        const x = j * step - side;
        cyl(root, iron, 0.052, 0.223, x, top + 0.123, dir * b * 0.981, "y", 6);
      }
  }
  const glowGeo = new T.CylinderGeometry(1, 1, 1, 48, 1, true);
  for (let i = 0; i < m.n; i++) {
    const phi = offset(m, i),
      tilt = bank(m, i);
    const x =
      (Math.floor(i / (split ? 2 : 1)) + 0.5) * step -
      side +
      (split ? ((i % 2) - 0.5) * step * 0.37 : 0);
    const bankGroup = group(root, "Cylinder " + (i + 1), x);
    bankGroup.rotation.x = tilt * rad;
    const throwGroup = group(crank, "Crankshaft", x);
    throwGroup.rotation.x = (tilt - phi) * rad;
    cyl(throwGroup, al, 0.145, split ? 0.32 : 0.5, 0, r, 0, "x");
    for (const dir of [-1, 1]) {
      const web = group(
        throwGroup,
        "Counterweight",
        dir * (split ? 0.137 : 0.246),
      );
      const width = split ? 0.091 : 0.163;
      box(web, iron, width, r + 0.46, 0.414, 0, r / 2, 0, 0.07);
      cyl(web, iron, 0.208, width, 0, r, 0, "x");
      cyl(web, dark, 0.234, width + 0.012, 0, 0, 0, "x");
      const weight = new T.Shape();
      weight.absarc(
        0,
        0,
        r + 0.139,
        -Math.PI / 2 - 0.77,
        -Math.PI / 2 + 0.77,
        false,
      );
      weight.lineTo(0.156, 0.03);
      weight.lineTo(-0.156, 0.03);
      weight.closePath();
      const mass = mesh(
        web,
        new T.ExtrudeGeometry(weight, {
          depth: width,
          bevelSize: 0.014,
          bevelThickness: 0.014,
          bevelSegments: 2,
        }),
        iron,
        -width / 2,
      );
      mass.rotation.y = Math.PI / 2;
      box(web, iron, width, 0.36, 0.4, 0, -0.241, 0, 0.04);
    }
    const rod = group(bankGroup, "Connecting rod");
    const rw = split ? 0.135 : 0.235;
    box(rod, steel, rw * 0.63, l, 0.176, 0, l * 0.5, 0, 0.026);
    for (const dir of [-1, 1])
      box(rod, al, rw, l - 0.11, 0.045, 0, l * 0.5, 0.093 * dir, 0.018);
    cyl(rod, steel, 0.209, rw * 1.24, 0, 0, 0, "x");
    box(rod, iron, rw * 1.12, 0.126, 0.485, 0, -0.035, 0, 0.02);
    for (const dir of [-1, 1]) {
      cyl(rod, al, 0.041, 0.23, 0, -0.025, 0.206 * dir, "y", 8);
      cyl(rod, dark, 0.052, 0.064, 0, -0.121, 0.206 * dir, "y", 6);
    }
    cyl(rod, brass, 0.16, rw * 1.3, 0, 0, 0, "x");
    cyl(rod, iron, 0.141, rw * 1.35, 0, 0, 0, "x");
    cyl(rod, steel, 0.142, rw, 0, l, 0, "x");
    const piston = group(bankGroup, "Piston");
    cyl(piston, al, b * 0.973, 0.535, 0, 0.055);
    cyl(piston, steel, b * 0.976, 0.19, 0, 0.215);
    for (let j = 0; j < 3; j++) {
      const y = 0.153 + j * 0.063;
      ring(piston, black, b * 0.993, b * 0.953, 0.036, 0, y);
      ring(
        piston,
        j === 0 ? brass : steel,
        b * 0.998,
        b * 0.963,
        0.015,
        0,
        y + 0.004,
      );
    }
    ring(piston, steel, b * 0.978, b * 0.87, 0.053, 0, -0.22);
    cyl(piston, al, b * 0.983, 0.048, 0, 0.306);
    cyl(piston, dark, 0.117, b * 1.966, 0, 0, 0, "z");
    cyl(piston, steel, 0.096, b * 1.98, 0, 0, 0, "z");
    cyl(piston, black, 0.066, b * 1.989, 0, 0, 0, "z");
    const jacket = group(
      bankGroup,
      stir ? (i ? "Cold cylinder" : "Hot cylinder") : "Cylinder liner",
      0,
      explode * 0.85,
    );
    const linerHeight = 2 * r + 0.38;
    const glass = new T.MeshPhysicalMaterial({
      color: 0x91c9ee,
      transparent: true,
      opacity: 0.098,
      metalness: 0.4,
      roughness: 0.21,
      depthWrite: false,
      side: T.DoubleSide,
    });
    ring(
      jacket,
      glass,
      b + 0.034,
      b + 0.011,
      linerHeight,
      0,
      top - linerHeight / 2,
    );
    for (const y of [top - 0.064, top - linerHeight]) {
      ring(jacket, steel, b + 0.037, b, 0.047, 0, y);
      ring(jacket, dark, b + 0.043, b, 0.014, 0, y + 0.035);
    }
    if (stir) {
      for (let j = 0; j < 10; j++)
        ring(jacket, i ? blue : copper, b + 0.12, b, 0.041, 0, top - 0.069 * j);
      cyl(jacket, iron, b + 0.04, 0.12, 0, top + 0.06);
      if (closed)
        cyl(jacket, dark, b + 0.016, linerHeight, 0, top - linerHeight / 2);
    }
    const gasMaterial = new T.ShaderMaterial({
      uniforms: {
        color: { value: new T.Color() },
        intensity: { value: 0 },
        phase: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      vertexShader:
        "varying vec2 v; void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
      fragmentShader: `varying vec2 v; uniform vec3 color; uniform float intensity,phase;
 void main(){float t=v.y;float wave=sin(v.x*75.+phase+sin(v.x*23.+t*3.))+sin(v.x*38.-phase*.5+t*5.);
 float a=.27+.73*pow(t,2.)+.13*wave*(1.-t);gl_FragColor=vec4(color*intensity*a,1.);}`,
    });
    const gas = mesh(bankGroup, glowGeo, gasMaterial);
    gas.visible = !closed && !explode;
    const lit = new T.PointLight(0xff590b, 0, 1.64, 1.35);
    if (i < 6 && !closed && !explode) bankGroup.add(lit);
    const valves: { g: T.Group; dir: number }[] = [];
    if (!stir && !closed) {
      const cap = group(bankGroup, "Cylinder head", 0, top + 0.85 * explode);
      const plug = group(cap, m.kind === "diesel" ? "Injector" : "Spark plug");
      cyl(plug, al, 0.067, 0.3, 0, 0.22);
      cyl(plug, brass, 0.083, 0.093, 0, 0.212, 0, "y", 6);
      cyl(plug, black, 0.058, 0.16, 0, 0.439);
      for (const dir of [-1, 1]) {
        const z = dir * b * 0.61;
        const valve = group(
          cap,
          dir === 1 ? "Intake valve" : "Exhaust valve",
          0,
          0,
          z,
        );
        valves.push({ g: valve, dir });
        cyl(valve, steel, 0.038, 0.63, 0, 0.245);
        cyl(valve, dark, b * 0.31, 0.038, 0, -0.05);
        cyl(valve, brass, 0.107, 0.045, 0, 0.498);
        cyl(valve, steel, 0.102, 0.041, 0, 0.537);
        const coil = Array.from({ length: 61 }, (_, j) =>
          vec(
            0.079 * Math.cos(j * 0.65),
            0.168 + (0.314 * j) / 60,
            0.079 * Math.sin(j * 0.65),
          ),
        );
        tube(valve, dark, coil, 0.018, 72);
        const cam = cams[(split ? i % 2 : 0) * 2 + (dir + 1) / 2];
        const lobe = group(
          cam,
          "Cam lobe",
          x - (split ? ((i % 2) - 0.5) * step * 0.37 : 0),
        );
        lobe.rotation.x = (-(phi + (dir === 1 ? 90 : 630)) * rad) / 2;
        cyl(lobe, steel, 0.134, 0.205, 0, -0.044, 0, "x");
        cyl(lobe, brass, 0.105, 0.212, 0, 0, 0, "x");
      }
    }
    cylinders.push((angle, res) => {
      const a = mod(angle - phi, 720),
        s = Math.sin(a * rad) * r;
      const y = l + r - position(a, p.stroke, p.rod) / 86;
      piston.position.y = y + explode * 0.5;
      rod.position.set(0, r * Math.cos(a * rad), s);
      rod.rotation.x = -Math.asin(s / l);
      const height = Math.max(0.002, top - y - crown);
      gas.scale.set(b * 0.97, height, b * 0.97);
      gas.position.y = top - height / 2;
      const u = gasMaterial.uniforms;
      const firing =
        !stir &&
        (res.cylinders?.[i] ?? res.cycle)[Math.floor(a)].burn > 0 &&
        a < 540 &&
        res.fuel > 0;
      u.color.value.set(
        stir
          ? i
            ? 0x2488ff
            : 0xff540a
          : firing
            ? 0xff6207
            : a < 360
              ? 0x1784ff
              : 0x817669,
      );
      u.intensity.value = stir
        ? 0.75
        : firing
          ? 3.6 * (1 - (a - 360) / 240)
          : a < 360
            ? 0.62
            : 0.26;
      u.phase.value = a * 0.095;
      lit.position.set(0, top - height * 0.49, 0.19);
      lit.intensity = firing ? 0.92 * (1 - (a - 360) / 212) : 0;
      for (const { g, dir } of valves)
        g.position.y =
          -0.1 * Math.sin(Math.PI * clamp((a - (dir === 1 ? 0 : 540)) / 180));
    });
    if (i === 0) {
      labels.set("Piston", piston);
      labels.set("Connecting rod", rod);
    }
    if (i === m.n - 1) labels.set("Cylinder liner", jacket.children[0]);
  }
  if (stir) {
    const path = group(root, "Regenerator");
    const h = (top + 0.85 * explode + 0.1) / Math.SQRT2,
      x = 0.185 * step;
    tube(
      path,
      copper,
      [
        vec(-x, h, -h),
        vec(-x, h + 0.43, -h - 0.13),
        vec(0, h + 0.94, -h * 0.56),
        vec(0, h + 0.94, h * 0.56),
        vec(x, h + 0.43, h + 0.13),
        vec(x, h, h),
      ],
      0.085,
    );
    cyl(path, brass, 0.164, 0.93, 0, h + 0.99, 0, "z");
    for (let j = -4; j <= 4; j++)
      ring(path, iron, 0.18, 0.14, 0.044, 0, h + 0.99, j * 0.1, "z");
    labels.set("Regenerator", path.children[1]);
  }
  if (cams.length) labels.set("Camshaft", cams.at(-1)!);
  labels.set("Flywheel", shaft);
  labels.set("Crankshaft", pulley);
  const boxer = m.layout === "boxer";
  const height = (boxer ? 2.6 : camY + 1.2) + explode * 1.5;
  const width = span + 1.42 + 1.25 * explode;
  return {
    root,
    labels,
    size: Math.max(
      height,
      width * 0.69,
      split && !stir ? (camY + 1.45 * explode) * (boxer ? 1.77 : 1.42) : 0,
      prop ? Math.max(7.24, p.diameter * 3.15) : 0,
    ),
    focus: vec(
      prop ? 0.55 : 0,
      boxer ? 0 : (camY - (split ? 1.58 : 0.93)) / 2 + explode * 0.6,
      0,
    ),
    update: ({ angle, r: res }) => {
      crank.rotation.x = angle * rad;
      if (prop) prop.rotation.x = angle * rad;
      cams.forEach((g) => (g.rotation.x = (angle * rad) / 2));
      cylinders.forEach((fn) => fn(angle, res));
    },
  };
}
