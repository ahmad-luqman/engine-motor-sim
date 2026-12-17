import * as T from "three";
import { pumpMotion } from "../sim/newcomen";
import { mod } from "../sim/common";
import type { Params } from "../sim/catalog";
import type { Foundry } from "./foundry";
import { vec, tau, type Parent, type Mat } from "./parts";

// The two arch heads are concentric with the trunnion. A chain winds
// along each head, keeping the free, hanging portion perfectly vertical.
function chain(
  parent: Parent,
  name: string,
  material: Mat,
  side: number,
  radius: number,
  pivot: number,
  middle: number,
) {
  const n = Math.round((pivot - middle + 0.42 * radius) / 0.083);
  const links = new T.InstancedMesh(
    new T.TorusGeometry(0.026, 0.009, 6, 14),
    material,
    n,
  );
  links.name = name;
  links.frustumCulled = false;
  links.instanceMatrix.setUsage(T.DynamicDrawUsage);
  parent.add(links);
  const piece = new T.Object3D();
  piece.scale.set(1, 1.845, 1);
  return (bottom: number) => {
    for (let j = 0; j < n; j++) {
      const d = bottom + (j + 0.5) * 0.083 - pivot;
      const theta = Math.max(0, d) / radius;
      piece.position.set(
        side * radius * Math.cos(theta),
        pivot + (d > 0 ? radius * Math.sin(theta) : d),
        0,
      );
      piece.rotation.set(0, j % 2 ? 1.16 : 0, side * theta, "ZYX");
      piece.updateMatrix();
      links.setMatrixAt(j, piece.matrix);
    }
    links.instanceMatrix.needsUpdate = true;
    links.boundingSphere = null;
  };
}

function timber() {
  const width = 256,
    height = 96,
    pixels = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const t = (x * tau) / width,
        fiber =
          y +
          Math.sin(2 * t + y * 0.06) * 1.93 +
          0.32 * Math.cos(9 * t + y * 0.15);
      const ripple =
        Math.sin(fiber * 0.45) +
        0.49 * Math.sin(fiber * 2.4) +
        0.37 * Math.sin(5.32 * fiber + t);
      const noise = mod(4811 * Math.sin(x * 128 + y * 3.11), 1) - 0.5;
      const light = 1 + 0.097 * ripple + 0.081 * noise;
      pixels.set(
        [155 * light, 83 * light, 38 * light, 255],
        (y * width + x) * 4,
      );
    }
  const map = new T.DataTexture(pixels, width, height);
  map.colorSpace = T.SRGBColorSpace;
  map.magFilter = T.LinearFilter;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  const oak = new T.MeshStandardMaterial({ map, roughness: 0.63 });
  oak.addEventListener("dispose", () => map.dispose());
  return oak;
}
export function newcomen(w: Foundry, p: Params) {
  const {
    k,
    root,
    green,
    oxide,
    gold,
    wall,
    bed,
    pipe,
    moving,
    anchor,
    bolt,
    animate,
    closed,
    gap,
    output,
  } = w;
  const {
    group,
    metal,
    cyl,
    box,
    ring,
    mesh,
    iron,
    black,
    steel,
    copper,
    brass,
    repeat,
  } = k;
  const stone = metal(0x837363, 0.86, 0.04),
    brick = metal(0x853f2e, 0.88, 0.04),
    sandstone = metal(0xbe9269, 0.67, 0.02);
  const oak = timber(),
    darkOak = metal(0x552d1d, 0.76, 0.04);
  const water = new T.MeshStandardMaterial({
    color: 0x087290,
    emissive: 0x0a2431,
    metalness: 0.23,
    roughness: 0.15,
    opacity: 0.76,
    transparent: true,
  });
  const span = 2.19 + gap * 0.55,
    pivot = 1.28 + gap * 0.41,
    travel = 1.058;
  const r = (p.bore * 0.001 * travel) / (2 * 1.5),
    left = -span,
    right = span;
  const base = group(root, "Engine house");
  bed(base, 0, -2.431, 0, 2 * span + 2.217, 1.756);
  // Bonded masonry pier with staggered joints and iron bearing caps.
  for (let j = 0; j < 15; j++) {
    const width = j < 2 ? 1.183 : j < 7 ? 0.985 : 0.803;
    for (let z of [-1, 1])
      for (let i = 0; i < 2; i++) {
        const split = ((j + (z > 0 ? 1 : 0)) % 2 ? 0.64 : 0.36) * width;
        const size = i ? width - split : split;
        box(
          base,
          (i + j) % 3 ? stone : sandstone,
          size - 0.007,
          0.202,
          0.51,
          i ? width * 0.5 - size * 0.5 : size * 0.5 - width * 0.5,
          -2.187 + j * 0.209,
          z * 0.256,
          0.011,
        );
      }
    if ([1, 6, 14].includes(j))
      box(
        base,
        oxide,
        width + 0.076,
        0.056,
        1.103,
        0,
        -2.098 + j * 0.209,
        0,
        0.01,
      );
  }
  box(base, darkOak, 1.153, 0.125, 1.21, 0, 0.94 + gap * 0.225, 0, 0.02);
  for (const d of [-1, 1]) {
    const y = pivot;
    box(base, green, 0.53, 0.288, 0.189, 0, y - 0.212, d * 0.428, 0.017);
    cyl(base, green, 0.247, 0.19, 0, y, d * 0.422, "z");
    ring(base, brass, 0.196, 0.126, 0.221, 0, y, d * 0.433, "z");
    box(base, oxide, 0.71, 0.096, 0.243, 0, y - 0.326, d * 0.427, 0.012);
    for (const x of [-0.272, 0.272])
      bolt(base, x, y - 0.259, d * 0.425, 0.042, "y");
  }
  cyl(base, steel, 0.126, 1.247, 0, pivot, 0, "z");
  for (const d of [-1, 1]) {
    cyl(base, brass, 0.151, 0.064, 0, pivot, d * 0.594, "z");
    cyl(base, black, 0.094, 0.083, 0, pivot, d * 0.607, "z", 8);
  }
  const beam = group(root, "Arch beam", 0, pivot);
  moving.push(beam);
  anchor(beam, -0.74, 0.218, 0.17);
  for (const d of [-1, 1]) {
    box(beam, oak, span * 2 - 0.087, 0.164, 0.314, 0, d * 0.085, 0, 0.012);
    for (let i = 1; i <= 5; i++) {
      const x = (d * (span - 0.12) * i) / 5;
      box(beam, oxide, 0.075, 0.389, 0.362, x, 0, 0, 0.007);
      for (const y of [-0.107, 0.105]) bolt(beam, x, y, 0.19, 0.029);
    }
    // Curved timber cheeks with wear strips on the chain line.
    const theta = d > 0 ? Math.PI / 2 : 1.5 * Math.PI;
    for (const [outer, inner, width, mat] of [
      [span - 0.023, span - 0.158, 0.228, oak],
      [span - 0.013, span - 0.052, 0.26, oxide],
      [span - 0.119, span - 0.156, 0.241, brass],
    ] as const)
      ring(beam, mat, outer, inner, width, 0, 0, 0, "z", 1.04, theta - 0.52);
    for (const v of [-1, 1]) {
      const a = vec(
        d * (span - 0.093) * Math.cos(0.451),
        v * (span - 0.093) * Math.sin(0.451),
        0,
      );
      const b = vec(d * (span * 0.43), 0, 0);
      const bar = box(
        beam,
        oak,
        a.distanceTo(b),
        0.11,
        0.154,
        (a.x + b.x) / 2,
        a.y / 2,
        0,
        0.016,
      );
      bar.rotation.z = Math.atan2(a.y, a.x - b.x);
      cyl(beam, oxide, 0.074, 0.28, a.x, a.y, 0, "z");
      bolt(beam, a.x, a.y, 0.15, 0.039);
    }
    for (let j = -3; j <= 3; j++)
      bolt(
        beam,
        d * (span - 0.09) * Math.cos(j * 0.127),
        (span - 0.09) * Math.sin(j * 0.127),
        0.124,
        0.026,
      );
  }
  const loopL = chain(
    root,
    "Piston chain",
    steel,
    -1,
    span,
    pivot,
    -0.77 + travel / 2 + 0.333,
  );
  const loopR = chain(
    root,
    "Pump chain",
    steel,
    1,
    span,
    pivot,
    -1.87 + travel / 2 + 1.48,
  );
  // Copper boiler and brick furnace. The hearth is illustrative.
  const boiler = group(root, "Boiler", left, -1.87 - gap * 0.41);
  mesh(
    boiler,
    new T.LatheGeometry(
      [
        [0.016, 0],
        [0.526, 0],
        [0.579, 0.08],
        [0.583, 0.31],
        [0.555, 0.391],
        [0.48, 0.472],
        [0.31, 0.564],
        [0.089, 0.616],
        [0.068, 0.616],
      ].map(([x, y]) => new T.Vector2(x, y)),
      64,
    ),
    copper,
  );
  for (const h of [0.097, 0.282])
    ring(boiler, oxide, 0.597, 0.562, 0.049, 0, h);
  ring(boiler, gold, 0.591, 0.572, 0.028, 0, 0.345);
  repeat(32, (t) => {
    for (const y of [0.101, 0.282]) {
      const rivet = cyl(
        boiler,
        brass,
        0.021,
        0.052,
        Math.sin(t) * 0.593,
        y,
        Math.cos(t) * 0.593,
        "z",
        10,
      );
      rivet.rotation.set(Math.PI / 2, t, 0, "YXZ");
    }
  });
  anchor(boiler, 0.16, 0.359, 0.462);
  const fire = group(base, "Firebox", left, -2.104);
  for (let j = 0; j < 3; j++) {
    for (let i = 0; i < 5; i++) {
      if (j < 2 && i === 2) continue;
      box(
        fire,
        (i + j) % 3 ? brick : darkOak,
        0.277,
        0.131,
        1.202,
        (i - 2) * 0.283,
        (j - 1) * 0.138,
        0,
        0.012,
      );
    }
  }
  box(fire, oxide, 1.491, 0.059, 1.302, 0, 0.219, 0, 0.01);
  const embers = new T.MeshStandardMaterial({
    color: 0xf95b14,
    emissive: 0xff4501,
    emissiveIntensity: 1.6,
  });
  box(fire, embers, 0.294, 0.252, 0.016, 0, -0.067, 0.54);
  for (let i = -2; i <= 2; i++)
    cyl(fire, black, 0.014, 0.267, 0.055 * i, -0.07, 0.603);
  const supply = pipe(
    root,
    "Steam supply",
    [
      vec(left, -1.29 - gap * 0.41, 0),
      vec(left, -1.117, 0),
      vec(left, -0.941, 0),
    ],
    0.078,
  );
  anchor(supply, left, -1.134, 0.084);
  ring(supply, brass, 0.134, 0.067, 0.083, left, -1.096);
  cyl(supply, brass, 0.038, 0.647, left, -1.104, 0.296, "z");
  ring(supply, oxide, 0.119, 0.093, 0.044, left, -1.104, 0.627, "z");
  const steamValve = group(supply, "Steam valve", left, -1.104, 0.667);
  box(steamValve, brass, 0.251, 0.039, 0.042, 0, 0, 0, 0.006);
  moving.push(steamValve);
  for (let i of [-1, 1]) {
    cyl(base, oxide, 0.049, 0.949, left + 0.49 * i, -1.49, -0.258);
    cyl(base, brass, 0.074, 0.107, left + 0.49 * i, -1.078, -0.258);
    box(base, oxide, 0.281, 0.08, 0.176, left + 0.413 * i, -0.99, -0.258, 0.01);
  }
  // Sectioned single-acting cylinder. It is open at the upper end.
  const chamber = group(root, "Open cylinder", left, -0.292, -gap * 0.85);
  function jacket(g: Parent, radius: number, mat: Mat, h: number) {
    const arc = closed ? tau : Math.PI;
    for (const [rad, thick, len, y, surf] of [
      [radius + 0.067, 0.069, h, 0, mat],
      [radius + 0.091, 0.027, h - 0.074, 0, green],
      [radius + 0.129, 0.112, 0.081, h / 2, oxide],
      [radius + 0.117, 0.114, 0.086, -h / 2, oxide],
      [radius + 0.121, 0.038, 0.042, h / 2 - 0.079, brass],
      [radius + 0.121, 0.038, 0.042, -h / 2 + 0.079, brass],
      [radius + 0.112, 0.029, 0.035, 0, brass],
    ] as const) {
      ring(g, surf, rad, rad - thick, len, 0, y, 0, "y", arc, Math.PI / 2);
    }
    for (let d of [-1, 1]) {
      if (!closed)
        box(
          g,
          brass,
          0.088,
          h + 0.065,
          0.014,
          d * (radius + 0.047),
          0,
          0,
          0.005,
        );
      repeat(20, (t) => {
        if (!closed && Math.sin(t) > 0.01) return;
        bolt(
          g,
          (radius + 0.084) * Math.cos(t),
          d * (h / 2 + 0.04),
          (radius + 0.084) * Math.sin(t),
          0.018,
          "y",
        );
      });
    }
    anchor(g, radius + 0.087, 0.29, 0);
  }
  jacket(chamber, r, wall, 1.325);
  cyl(chamber, wall, r + 0.157, 0.069, 0, -0.673);
  const piston = group(root, "Atmospheric piston", left, 0, 0.45 * gap);
  moving.push(piston);
  function plunger(g: Parent, radius: number, depth: number) {
    cyl(g, iron, radius - 0.006, 0.138);
    for (let y of [-0.051, 0.051])
      ring(g, gold, radius, radius - 0.036, 0.03, 0, y);
    cyl(g, steel, 0.052, depth, 0, depth / 2);
    cyl(g, brass, 0.094, 0.067, 0, 0.092);
    ring(g, oxide, 0.071, 0.038, 0.086, 0, depth, 0, "z");
    bolt(g, 0, depth, 0.05, 0.035);
  }
  plunger(piston, r, 0.333);
  const gasMat = new T.MeshBasicMaterial({
    color: 0xff9635,
    transparent: true,
    opacity: 0.43,
    depthWrite: false,
  });
  const gas = cyl(chamber, gasMat, r - 0.01, 1);
  gas.userData.steamVolume = "atmospheric";
  gas.raycast = () => {};
  moving.push(gas);
  // Gravity tank and injection pipe. Cool water condenses the steam.
  const sx = -0.996;
  const tank = group(root, "Injection tank", sx, 0.105, -0.097);
  for (let d of [-1, 1]) {
    box(tank, darkOak, 0.101, 2.304, 0.14, d * 0.19, -1.273, -0.098, 0.009);
    box(tank, oxide, 0.119, 0.132, 0.183, d * 0.19, -2.322, -0.098, 0.009);
  }
  ring(tank, oak, 0.309, 0.261, 0.479);
  cyl(tank, iron, 0.324, 0.037, 0, -0.219);
  for (const y of [-0.141, 0.137]) ring(tank, brass, 0.326, 0.303, 0.039, 0, y);
  cyl(tank, water, 0.258, 0.045, 0, 0.147);
  const jet = pipe(
    root,
    "Cold spray",
    [
      vec(sx, -0.138, -0.097),
      vec(sx, -0.446, -0.097),
      vec(sx - 0.058, -0.676, 0.06),
      vec(left + r + 0.19, -0.721, 0.083),
      vec(left + r - 0.012, -0.724, 0.05),
    ],
    0.042,
    copper,
    "feed",
  );
  anchor(jet, sx, -0.434, 0.048);
  cyl(jet, brass, 0.078, 0.128, sx, -0.325, -0.078);
  const spray = group(jet, "Cold spray", left + r - 0.021, -0.718, 0.048);
  const drops = new T.InstancedMesh(
    new T.SphereGeometry(0.021, 6, 5),
    new T.MeshBasicMaterial({ color: 0x63e4ff }),
    32,
  );
  spray.add(drops);
  const droplet = new T.Object3D();
  drops.frustumCulled = false;
  const drain = pipe(
    root,
    "Warm drain",
    [
      vec(left - r * 0.69, -0.966, 0.14),
      vec(left - r * 0.69, -1.153, 0.371),
      vec(left - 0.69, -1.251, 0.461),
      vec(left - 0.834, -1.957, 0.491),
      vec(left - 0.839, -2.05, 0.505),
    ],
    0.039,
    copper,
    "spent",
  );
  anchor(drain, left - 0.849, -1.759, 0.49);
  box(base, oxide, 0.326, 0.128, 0.487, left - 0.837, -2.21, 0.52, 0.022);
  box(base, water, 0.299, 0.051, 0.445, left - 0.837, -2.122, 0.52, 0.018);
  // The mine pump is driven on the upstroke. Water in this circuit
  // never enters the boiler or the condensing chamber.
  const well = group(root, "Lift pump", right, -1.349, -gap * 0.85);
  jacket(well, 0.236, copper, 1.445);
  cyl(well, iron, 0.373, 0.092, 0, -0.731);
  cyl(well, oxide, 0.14, 0.214, 0, -0.818);
  const bucket = group(root, "Pump rod", right, 0, 0.45 * gap);
  plunger(bucket, 0.234, 1.48);
  moving.push(bucket);
  for (const y of [0.14, 0.38, 0.61, 0.83]) {
    cyl(bucket, black, 0.111, 0.165, 0, y);
    ring(bucket, brass, 0.118, 0.09, 0.034, 0, y + 0.072);
  }
  anchor(bucket, 0, 1.038, 0);
  const below = cyl(well, water, 0.23, 1),
    above = cyl(well, water, 0.23, 1);
  moving.push(below, above);
  const outlet = pipe(
    root,
    "Delivery spout",
    [
      vec(right + 0.232, -0.684, 0.052),
      vec(right + 0.492, -0.684, 0.052),
      vec(right + 0.729, -0.718, 0.105),
      vec(right + 0.784, -0.849, 0.112),
    ],
    0.081,
    copper,
    "feed",
  );
  anchor(outlet, right + 0.642, -0.708, 0.135);
  const basin = group(base, "Water trough", right + 0.754, -2.111, 0.075);
  box(basin, water, 0.567, 0.216, 1.099, 0, 0.047, 0, 0.026);
  for (const d of [-1, 1]) {
    box(basin, oak, 0.048, 0.374, 1.182, d * 0.307, 0, 0, 0.011);
    box(basin, oak, 0.669, 0.36, 0.056, 0, 0, d * 0.57, 0.011);
    box(basin, oxide, 0.709, 0.047, 1.207, 0, d * 0.124, 0, 0.007);
  }
  box(basin, water, 0.566, 0.022, 1.084, 0, 0.164, 0, 0.01);
  const discharge = group(outlet, "");
  discharge.userData.toggles = true;
  const stream = cyl(discharge, water, 0.064, 1, right + 0.784, -1.393, 0.112);
  moving.push(stream);
  const splash = ring(
    discharge,
    water,
    0.146,
    0.122,
    0.027,
    right + 0.784,
    -1.924,
    0.112,
  );
  moving.push(splash);
  animate.push((f) => {
    const m = f.r.steam!.mine!;
    const s = pumpMotion(m, f.angle);
    beam.rotation.z = ((0.5 - s.height) * travel) / span;
    piston.position.y = -0.77 + s.height * travel;
    bucket.position.y = -1.87 + (1 - s.height) * travel;
    loopL(piston.position.y + 0.333);
    loopR(bucket.position.y + 1.48);
    steamValve.rotation.z = s.rise ? 0 : Math.PI / 2;
    const hot = (s.pressure - m.cold) / (m.air - m.cold);
    gasMat.color.setRGB(
      0.094 + 0.906 * hot,
      0.317 + 0.11 * hot,
      1 - 0.896 * hot,
    );
    gasMat.opacity = 0.141 + 0.301 * hot;
    const volume = piston.position.y - 0.07 - (chamber.position.y - 0.638);
    gas.scale.y = volume;
    gas.position.y = -0.638 + volume / 2;
    embers.emissiveIntensity =
      1.42 + 0.23 * Math.sin(f.flow * 16) + 0.111 * Math.sin(f.flow * 39);
    const pumpY = bucket.position.y - well.position.y;
    below.scale.y = pumpY + 0.609;
    below.position.y = -0.679 + below.scale.y / 2;
    above.scale.y = 0.644 - pumpY;
    above.position.y = 0.714 - above.scale.y / 2;
    const scale = s.lift ? Math.sqrt(Math.sin(s.part * Math.PI)) : 0;
    discharge.visible = scale > 0.015;
    stream.scale.set(0.99 * scale, 1.12, 0.99 * scale);
    splash.scale.setScalar(0.65 + 0.76 * mod(4 * s.part, 1));
    drops.visible = s.spray;
    if (s.spray) {
      for (let j = 0; j < drops.count; j++) {
        const t = mod(3 * s.part + 0.057 * j, 1);
        droplet.position.set(
          -t * r * (0.67 + mod(j * 0.37, 1)),
          (1.4 + 0.51 * Math.cos(j)) * t - 1.53 * t * t,
          0.2 * r * Math.sin(2.2 * j) * t,
        );
        droplet.scale.set(0.677, 1.75, 0.677);
        droplet.rotation.z = t * (Math.PI - 0.7) + 0.28;
        droplet.updateMatrix();
        drops.setMatrixAt(j, droplet.matrix);
      }
      drops.instanceMatrix.needsUpdate = true;
    }
  });
  return {
    ...output(vec(0, -0.136, 0.021), 4.19),
    envelope: [
      vec(-span, pivot + 1.624, 0.146),
      vec(span, pivot + 1.624, 0.146),
    ],
  };
}
