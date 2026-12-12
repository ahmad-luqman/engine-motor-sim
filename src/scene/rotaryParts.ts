import type * as T from "three";
import { type Parent, vec, tau } from "./parts";
import { type Tools, workshop } from "./machining";

export function rotaryParts(k: Tools) {
  const {
    group,
    cyl,
    ring,
    box,
    tube,
    steel,
    al,
    brass,
    metal,
    dark,
    black,
    repeat,
  } = k;
  const { bolt, titanium, oxide, cast, bearing } = workshop(k);
  const blue = metal(0x255989, 0.35, 0.61),
    bronze = metal(0xac7141, 0.247, 0.864);
  function airway(
    housing: Parent,
    R: number,
    e: number,
    w: number,
    index: number,
  ) {
    for (const d of [-1, 1]) {
      const intake = d === -1;
      const route = group(
        housing,
        intake ? "Intake runner" : "Exhaust header",
        d * R * 0.53,
        R - e + 0.186,
        0,
      );
      const pipe = [
        vec(0, 0.04, 0),
        vec(0, 0.254, 0),
        vec(0.117 * d, 0.414, 0),
        vec(0.394 * d, 0.508, 0),
        vec(0.88 * d, 0.508, 0),
      ];
      const points = [
        vec(-0.07 * d, -0.641, 0.25 * w),
        vec(0, -0.229, 0.059),
        ...pipe,
        vec(1.497 * d, 0.508, 0),
      ];
      route.userData.route = intake ? points.reverse() : points;
      route.userData.cylinder = index;
      box(route, oxide, 0.627, 0.174, 0.574, 0, 0.071, 0, 0.063);
      box(route, titanium, 0.637, 0.071, 0.562, 0, 0.172, 0, 0.032);
      for (const a of [-1, 1])
        for (const b of [-1, 1])
          bolt(route, a * 0.218, 0.214, b * 0.199, 0.037, "y");
      tube(route, intake ? cast : bronze, pipe, 0.202, 48);
      for (const y of [0.19, 0.249])
        ring(route, steel, 0.225, 0.171, 0.026, 0, y, 0);
      cyl(
        route,
        intake ? blue : bronze,
        0.221,
        0.342,
        d * 0.682,
        0.508,
        0,
        "x",
      );
      for (const x of [0.577, 0.797, 0.867])
        ring(route, steel, 0.232, 0.202, 0.036, d * x, 0.508, 0, "x");
      ring(
        route,
        intake ? al : cast,
        0.263,
        0.17,
        0.081,
        d * 0.909,
        0.508,
        0,
        "x",
      );
      cyl(route, black, 0.189, 0.017, d * 0.885, 0.508, 0, "x");
      const cap = group(housing, "Coil lead", d * 0.31, -R + e, 0);
      cyl(cap, oxide, 0.129, 0.214, 0, -0.589);
      cyl(cap, blue, 0.104, 0.081, 0, -0.716);
      for (let j = 0; j < 3; j++)
        ring(cap, dark, 0.134, 0.117, 0.032, 0, -0.569 - 0.048 * j);
      tube(
        cap,
        oxide,
        [
          vec(0, -0.693, 0),
          vec(0.055 * d, -0.822, -0.052),
          vec(0.306 * d, -0.851, -0.112),
          vec(0.731 * d, -0.617, -0.302),
          vec(0.792 * d, -0.375, -0.351),
        ],
        0.052,
        36,
      );
      cyl(cap, titanium, 0.08, 0.144, 0.796 * d, -0.362, -0.347, "y", 6);
    }
  }
  function plate(
    housing: Parent,
    R: number,
    e: number,
    w: number,
    closed: boolean,
  ) {
    const flange = group(housing, "Side plate", 0, 0, w / 2 + 0.127);
    const at = (a: number, r: number) =>
      vec(
        r * Math.cos(a) + e * Math.cos(3 * a),
        r * Math.sin(a) + e * Math.sin(3 * a),
      );
    for (const [margin, r] of [
      [0.038, 0.01],
      [0.064, 0.012],
      [0.269, 0.016],
    ]) {
      tube(
        flange,
        margin === 0.064 ? bronze : steel,
        Array.from({ length: 129 }, (_, i) => at((i * tau) / 128, R + margin)),
        r,
        156,
      );
    }
    repeat(18, (t) => {
      const p = at(t, R + 0.183);
      ring(flange, titanium, 0.098, 0.066, 0.036, p.x, p.y, 0.008, "z");
      cyl(flange, black, 0.024, 0.018, p.x, p.y, 0.054, "z", 6);
      const q = at(t + tau / 36, R + 0.161);
      ring(flange, al, 0.053, 0.031, 0.017, q.x, q.y, 0.002, "z");
      cyl(flange, oxide, 0.038, 0.012, q.x, q.y, 0.001, "z", 16);
    });
    if (closed) {
      const cover = group(flange, "Bearing housing", 0, 0, 0.063);
      cover.rotation.y = -Math.PI / 2;
      ring(cover, cast, 0.732, 0.324, 0.238, 0, 0, 0, "x");
      ring(cover, steel, 0.741, 0.553, 0.057, 0.123, 0, 0, "x");
      ring(cover, titanium, 0.584, 0.438, 0.087, 0.145, 0, 0, "x");
      bearing(cover, 0.188);
      repeat(8, (t) => {
        const rib = group(cover, "");
        rib.rotation.x = t;
        box(rib, cast, 0.176, 0.736, 0.135, 0.035, 1.032, 0, 0.041);
        box(rib, steel, 0.074, 0.603, 0.048, 0.094, 1.015, 0, 0.023);
        bolt(rib, 0.166, 0.654, 0, 0.053, "x");
      });
    }
  }
  function seals(
    body: Parent,
    w: number,
    R: number,
    i: number,
    line: T.Vector2[],
  ) {
    const part = group(body, "Side seal", 0, 0, w / 2 - 0.023);
    for (const [scale, depth] of [
      [0.937, 0.014],
      [0.897, 0.009],
    ]) {
      tube(
        part,
        scale > 0.92 ? brass : oxide,
        line.slice(1, -1).map((v) => vec(v.x * scale, v.y * scale, 0)),
        depth,
        50,
      );
    }
    const a = (i * tau) / 3;
    for (const d of [-1, 1]) {
      const angle = a + 0.151 * d;
      const x = Math.cos(angle) * R * 0.684,
        y = Math.sin(angle) * R * 0.684;
      bolt(part, x, y, 0.005, 0.037);
    }
    const x = Math.cos(a) * R * 0.917,
      y = Math.sin(a) * R * 0.917;
    ring(part, steel, 0.074, 0.045, 0.028, x, y, 0.001, "z");
    cyl(part, black, 0.046, 0.033, x, y, 0.002, "z", 6);
  }
  return { airway, plate, seals };
}
