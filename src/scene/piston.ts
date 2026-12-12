import type { Result } from "../sim/common";
import * as T from "three";
import { bank, offset, type Machine, type Params } from "../sim/catalog";
import { clamp, mod, rad } from "../sim/common";
import { position } from "../sim/thermal";
import { kit, tau, vec, type Rig, type View } from "./parts";
import { ports } from "./ports";
import { workshop } from "./machining";
import { stock } from "../sim/materials";
import { gasShader } from "./gases";
import { propeller } from "./propeller";
export function pistonRig(m: Machine, p: Params, view: View): Rig {
  const root = new T.Group(),
    labels = new Map<string, T.Object3D>();
  const k = kit();
  const tools = workshop(k);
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
  } = k;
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
  const beltX = (j: number) =>
    side + (split && !stir ? step * 0.185 + 0.213 + j * 0.164 : 0.124);
  const snout = beltX(split ? 1 : 0) + 0.208 + 0.65 * explode;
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
  if (!stir)
    for (let j = 0; j < (split ? 2 : 1); j++)
      gear(
        pulley,
        Math.min(0.286, b * 0.52) / 2,
        0.109,
        beltX(j) - snout,
        0,
        0,
        16,
        dark,
      );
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
      ? propeller(root, snout + 0.738, p.diameter * 1.932, 3)
      : null;
  if (split) tools.cradle(root, span, count, r, stir, closed, explode);
  if (prop) {
    cyl(crank, steel, 0.141, 0.719, snout + 0.345, 0, 0, "x");
    ring(crank, iron, 0.221, 0.131, 0.095, snout + 0.397, 0, 0, "x");
  }
  const moving: T.Object3D[] = [crank];
  if (prop) moving.push(prop);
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
    if (split) {
      const carrier = group(block, "Cylinder supports");
      const length = top - (stir ? 2 * r + 0.38 : 1.352);
      for (let i = 0; i <= count; i++) {
        const x = i * step - side;
        const dx = -(j - 0.5) * step * 0.37;
        const base = group(carrier, "", x + dx, 0.301, stir ? -0.151 : -0.236);
        const reach = length - 0.273;
        const height = Math.hypot(dx, reach);
        const web = group(base, "");
        web.rotation.z = Math.atan2(dx, reach);
        box(web, tools.cast, 0.105, height, 0.187, 0, height / 2, 0, 0.019);
        box(web, iron, 0.054, height, 0.033, 0, height / 2, 0.096, 0.014);
        for (const h of [0.082, height - 0.122])
          tools.bolt(web, 0, h, 0.124, 0.037);
        if (stir)
          box(
            carrier,
            tools.titanium,
            0.173,
            0.148,
            0.46,
            x,
            length,
            -0.171,
            0.037,
          );
      }
    }
    if (!stir) {
      tools.blockSection(
        block,
        span,
        b,
        top,
        count,
        closed,
        explode,
        split,
        bank(m, j) > 58,
      );
      const head = group(block, "Cylinder head", 0, top + gap);
      const manifolds = group(head, "");
      manifolds.scale.z = bank(m, j) < 0 ? -1 : 1;
      ports(k, manifolds, count, step, b, closed, j, split, labels);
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
          const end = beltX(j) - block.position.x;
          cyl(
            cam,
            steel,
            0.079,
            side + 0.166 + end + 0.067,
            (end - side - 0.099) / 2,
            0,
            0,
            "x",
          );
          gear(cam, Math.min(0.286, b * 0.52), 0.097, end, 0, 0, 32, steel);
          for (let i = 0; i <= count; i++) {
            const x = i * step - side;
            cyl(cam, iron, 0.138, 0.133, x, 0, 0, "x");
            ring(cam, brass, 0.127, 0.08, 0.151, x, 0, 0, "x");
          }
        }
      }
    }
  }
  const belts: ((angle: number) => void)[] = [];
  if (!explode && !closed && !stir)
    for (let j = 0; j < (split ? 2 : 1); j++) {
      const timing = group(root, "Timing drive", beltX(j));
      timing.rotation.x = bank(m, j) * rad;
      const topR = Math.min(0.286, b * 0.52),
        z = b * 0.61;
      const loop = new T.CurvePath<T.Vector3>();
      const corner = (
        y: number,
        z: number,
        r: number,
        a: number,
        b: number,
      ) => {
        for (let i = 0; i < 16; i++) {
          const point = (j: number) =>
            vec(
              0,
              y + r * Math.cos(a + ((b - a) * j) / 16),
              z + r * Math.sin(a + ((b - a) * j) / 16),
            );
          if (loop.curves.length)
            loop.add(
              new T.LineCurve3(loop.curves.at(-1)!.getPoint(1), point(i)),
            );
          loop.add(new T.LineCurve3(point(i), point(i + 1)));
        }
      };
      corner(camY, z, topR + 0.03, 0, 1.7);
      corner(0, 0, topR / 2 + 0.03, 1.7, tau - 1.7);
      corner(camY, -z, topR + 0.03, tau - 1.7, tau);
      loop.closePath();
      const beltLength = loop.getLength();
      const links = Math.round((beltLength * 32) / (tau * (topR + 0.03))),
        pitch = beltLength / links;
      const track = new T.InstancedMesh(
        new T.BoxGeometry(0.119, pitch * 0.985, 0.051),
        dark,
        links,
      );
      const pins = new T.InstancedMesh(
        new T.CylinderGeometry(pitch * 0.274, pitch * 0.274, 0.145, 8).rotateZ(
          Math.PI / 2,
        ),
        steel,
        links,
      );
      const matrix = new T.Matrix4();
      const points = loop.getSpacedPoints(links * 8);
      const a = vec(),
        d = vec();
      belts.push((angle) => {
        for (let i = 0; i < links; i++) {
          const u = (i + mod((angle * 16) / 360, 1)) * 8;
          const idx = Math.floor(u);
          a.lerpVectors(points[idx], points[idx + 1], u - idx);
          d.subVectors(points[idx + 1], points[idx]);
          matrix.makeRotationX(Math.atan2(d.z, d.y)).setPosition(a);
          track.setMatrixAt(i, matrix);
          pins.setMatrixAt(i, matrix);
        }
        track.instanceMatrix.needsUpdate = true;
        pins.instanceMatrix.needsUpdate = true;
      });
      timing.add(track, pins);
      if (!split)
        for (let j = 0; j <= count; j++)
          for (const dir of [-1, 1]) {
            const x = j * step - side;
            cyl(
              root,
              iron,
              0.052,
              0.223,
              x,
              top + 0.123,
              dir * b * 0.981,
              "y",
              6,
            );
          }
    }
  const glowGeo = new T.CylinderGeometry(1, 1, 1, 64);
  for (let i = 0; i < m.n; i++) {
    const phi = offset(m, i),
      tilt = bank(m, i);
    const x =
      (Math.floor(i / (split ? 2 : 1)) + 0.5) * step -
      side +
      (split ? ((i % 2) - 0.5) * step * 0.37 : 0);
    const bankGroup = group(root, "Cylinder " + (i + 1), x);
    bankGroup.userData.cylinder = i;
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
      for (const h of [-1, 1]) {
        cyl(web, black, 0.059, width + 0.032, 0, -r * 0.76, h * 0.142, "x", 16);
        ring(
          web,
          steel,
          0.06,
          0.045,
          width + 0.034,
          0,
          -r * 0.76,
          h * 0.142,
          "x",
        );
      }
    }
    const rod = group(bankGroup, "Connecting rod");
    const rw = split ? 0.135 : 0.235;
    tools.beam(rod, rw, l);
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
    piston.userData.cylinder = i;
    moving.push(rod, piston);
    tools.crown(
      piston,
      b,
      k.metal(stock(m, p).color, 0.268, 0.82),
      m.kind === "diesel",
      stir,
    );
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
      const flange = group(jacket, "Heat exchanger");
      const bronze = k.metal(0xaf5a2a, 0.23, 0.84);
      ring(flange, steel, b + 0.11, b - 0.02, 0.068, 0, top + 0.108);
      ring(flange, tools.oxide, b + 0.09, b - 0.02, 0.021, 0, top + 0.066);
      ring(flange, i ? dark : bronze, b - 0.012, 0.113, 0.113, 0, top + 0.123);
      cyl(flange, steel, 0.169, 0.075, 0, top + 0.195, 0, "y", 6);
      cyl(flange, brass, 0.114, 0.116, 0, top + 0.263);
      for (const dy of [0.24, 0.28, 0.32])
        ring(flange, iron, 0.124, 0.103, 0.019, 0, top + dy);
      ring(flange, tools.oxide, b + 0.069, b, 0.1, 0, top - 0.718);
      ring(flange, al, b + 0.086, b, 0.04, 0, top - 0.777);
      repeat(8, (a) => {
        const x = Math.sin(a) * (b + 0.04),
          z = Math.cos(a) * (b + 0.04);
        cyl(flange, tools.titanium, 0.021, 0.9, x, top - 0.303, z, "y", 12);
        tools.bolt(flange, x, top + 0.157, z, 0.038, "y");
        cyl(flange, iron, 0.051, 0.068, x, top - 0.813, z, "y", 6);
      });
      if (closed)
        cyl(jacket, dark, b + 0.016, linerHeight, 0, top - linerHeight / 2);
    }
    const gasMaterial = gasShader(false, m.kind === "diesel");
    const gas = mesh(bankGroup, glowGeo, gasMaterial);
    gas.userData.gasIndex = i;
    gas.visible = !closed && !explode;
    const lit = new T.PointLight(0xff590b, 0, 1.64, 1.35);
    if (i < 6 && !closed && !explode) bankGroup.add(lit);
    const intakeSide = tilt < 0 ? 1 : -1;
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
          dir === intakeSide ? "Intake valve" : "Exhaust valve",
          0,
          0,
          z,
        );
        valve.userData.cylinder = i;
        moving.push(valve);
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
        lobe.rotation.x = (-(phi + (dir === intakeSide ? 90 : 630)) * rad) / 2;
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
      const sample = (res.cylinders?.[i] ?? res.cycle)[
        Math.floor(a) % res.cycle.length
      ];
      u.mixColor.value.set(
        stir ? (i ? 0x268efe : 0xff7d20) : a < 360 ? 0x1485eb : 0x82695a,
      );
      u.fraction.value = firing ? sample.burn : 0;
      u.heat.value = firing ? clamp((sample.temp - 530) / 790, 0.4, 2.6) : 0;
      u.phase.value = a * 0.043;
      lit.position.set(0, top - height * 0.49, 0.19);
      lit.intensity = firing ? 2.4 * (1 - (a - 360) / 212) : 0;
      for (const { g, dir } of valves)
        g.position.y =
          -0.1 *
          Math.sin(Math.PI * clamp((a - (dir === intakeSide ? 0 : 540)) / 180));
    });
    if (i === 0) {
      labels.set("Piston", piston);
      labels.set("Connecting rod", rod);
    }
    if (stir) labels.set(jacket.name, jacket.children[0]);
    else if (i === m.n - 1) labels.set("Cylinder liner", jacket.children[0]);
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
    for (const dir of [-1, 1]) {
      for (const [z, r, len] of [
        [0.518, 0.182, 0.095],
        [0.6, 0.143, 0.076],
        [0.664, 0.113, 0.069],
      ]) {
        cyl(
          path,
          r === 0.143 ? brass : steel,
          r,
          len,
          0,
          h + 0.989,
          dir * z,
          "z",
          r === 0.143 ? 6 : 48,
        );
      }
      if (dir > 0)
        repeat(6, (a) => {
          tools.bolt(
            path,
            0.137 * Math.cos(a),
            h + 0.989 + 0.137 * Math.sin(a),
            0.568,
            0.019,
          );
        });
    }
    path.userData.route =
      path.children[0] instanceof T.Mesh
        ? path.children[0].geometry.parameters.path.points
        : [];
    labels.set("Regenerator", path.children[1]);
  }
  if (cams.length) labels.set("Camshaft", cams.at(-1)!);
  labels.set("Flywheel", shaft);
  labels.set("Crankshaft", pulley);
  const boxer = m.layout === "boxer";
  const height = (boxer ? 2.6 : camY + 1.74) + explode * 1.5;
  const width = span + 1.42 + 1.25 * explode;
  return {
    root,
    moving: [...moving, ...cams],
    labels,
    size: Math.max(
      height,
      width * 0.69,
      split && !stir ? (camY + 1.45 * explode) * (boxer ? 1.77 : 1.42) : 0,
      prop ? Math.max(7.24, p.diameter * 3.15) : 0,
    ),
    focus: vec(
      prop ? 0.55 : 0,
      boxer ? 0 : (camY - (split ? 1.58 : 0.48)) / 2 + explode * 0.6,
      0,
    ),
    update: ({ angle, r: res }) => {
      belts.forEach((drive) => drive(angle));
      crank.rotation.x = angle * rad;
      if (prop) prop.rotation.x = angle * rad;
      cams.forEach((g) => (g.rotation.x = (angle * rad) / 2));
      cylinders.forEach((fn) => fn(angle, res));
    },
  };
}
