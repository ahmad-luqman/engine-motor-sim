import * as T from "three";
import { kit, tau, type Parent, type Mat } from "./parts";

export type Tools = ReturnType<typeof kit>;
export function workshop(k: Tools) {
  const {
    group,
    metal,
    mesh,
    cyl,
    ring,
    steel,
    iron,
    dark,
    black,
    brass,
    box,
    al,
    repeat,
  } = k;
  const cast = metal(0x57606b, 0.52, 0.64),
    oxide = metal(0x222831, 0.46, 0.53),
    cut = metal(0xcf5125, 0.36, 0.57);
  const titanium = metal(0xad9a87, 0.25, 0.94);
  function bolt(
    parent: Parent,
    x: number,
    y: number,
    z: number,
    size = 0.046,
    a: "x" | "y" | "z" = "z",
    finish: Mat = steel,
  ) {
    const g = group(parent, "", x, y, z);
    g.rotation.x = a === "y" ? -Math.PI / 2 : 0;
    g.rotation.y = a === "x" ? Math.PI / 2 : 0;
    cyl(g, oxide, size * 1.42, size * 0.44, 0, 0, 0, "z", 16);
    cyl(g, finish, size * 1.07, size * 0.78, 0, 0, size * 0.42, "z", 16);
    cyl(g, black, size * 0.56, size * 0.04, 0, 0, size * 0.819, "z", 6);
    return g;
  }
  function lathe(
    parent: Parent,
    mat: Mat,
    pts: number[][],
    x = 0,
    y = 0,
    z = 0,
  ) {
    return mesh(
      parent,
      new T.LatheGeometry(
        pts.map(([r, h]) => new T.Vector2(r, h)),
        64,
      ),
      mat,
      x,
      y,
      z,
    );
  }
  function blockSection(
    block: Parent,
    span: number,
    b: number,
    top: number,
    count: number,
    closed: boolean,
    explode: number,
    banked: boolean,
    invert = false,
  ) {
    const step = span / count;
    const gap = explode * 0.85;
    const shell = group(block, "Water jacket", 0, gap);
    if (invert) shell.scale.z = -1;
    // Rear casting and exposed galleries behind the moving assembly.
    const ribY = top - 0.67,
      depth = b + 0.14;
    box(shell, cast, span + 0.05, 1.4, 0.19, 0, ribY, -depth, 0.055);
    for (let i = 0; i <= count; i++) {
      const x = (i - count / 2) * step;
      box(shell, iron, 0.123, 1.39, depth, x, ribY, -depth * 0.57, 0.04);
      box(shell, al, 0.107, 1.33, 0.031, x, ribY, -0.07, 0.012);
      for (const dy of [-0.49, 0, 0.49])
        bolt(shell, x, ribY + dy, -0.044, 0.031);
    }
    for (let i = 0; i < count; i++) {
      const x = (i + 0.5 - count * 0.5) * step;
      ring(
        shell,
        dark,
        b + 0.081,
        b + 0.009,
        1.32,
        x,
        ribY,
        0,
        "y",
        Math.PI,
        Math.PI / 2,
      );
      ring(
        shell,
        steel,
        b + 0.091,
        b,
        0.056,
        x,
        ribY - 0.66,
        0,
        "y",
        Math.PI,
        Math.PI / 2,
      );
      for (const dir of [-1, 1])
        box(
          shell,
          cut,
          0.038,
          1.37,
          0.028,
          x + dir * (b + 0.043),
          ribY,
          -0.011,
        );
    }
    if (banked) {
      const end = group(
        shell,
        "Water jacket",
        span / 2 + 0.076,
        ribY,
        -depth * 0.536,
      );
      box(end, iron, 0.079, 1.309, depth * 1.045, 0, 0, 0, 0.038);
      box(end, oxide, 0.055, 1.215, depth * 0.766, 0.027, 0, 0, 0.023);
      for (const dy of [-0.484, 0.498])
        for (const d of [-1, 1])
          bolt(end, 0.067, dy, d * depth * 0.292, 0.041, "x");
      for (const dy of [-0.209, 0.209]) {
        const size = Math.min(depth * 0.273, 0.167);
        cyl(end, cast, size, 0.113, 0.045, dy, 0, "x");
        ring(end, steel, size, size * 0.789, 0.027, 0.102, dy, 0, "x");
        cyl(end, titanium, size * 0.737, 0.043, 0.092, dy, 0, "x");
        bolt(end, 0.115, dy, 0, 0.045, "x");
      }
      for (const d of [-1, 1]) {
        box(end, al, 0.038, 1.241, 0.034, 0.052, 0, d * depth * 0.44, 0.008);
        box(end, cut, 0.034, 0.021, depth * 0.842, 0.048, d * 0.614, 0, 0.008);
      }
      return;
    }
    const saddle = group(block, "Main bearings", 0, -explode * 0.7);
    box(saddle, oxide, span + 0.05, 0.83, 0.165, 0, -0.14, -0.83, 0.08);
    // Crankcase wall behind the rods and ribs that carry bearing loads.
    const height = top - 1.44;
    box(
      saddle,
      cast,
      span + 0.04,
      height + 0.1,
      0.11,
      0,
      0.23 + height * 0.5,
      -0.85,
      0.038,
    );
    for (let j = 0; j <= count; j++) {
      const x = (j - count * 0.5) * step;
      box(
        saddle,
        iron,
        0.123,
        height + 0.11,
        0.29,
        x,
        0.28 + height * 0.5,
        -0.719,
        0.04,
      );
      box(saddle, cast, 0.117, 0.196, 0.79, x, height + 0.08, -0.453, 0.033);
      bolt(saddle, x, height + 0.09, -0.049, 0.038);
    }
    for (const h of [0.295, height + 0.206]) {
      box(saddle, iron, span + 0.088, 0.093, 0.2, 0, h, -0.8, 0.025);
    }
    box(saddle, cast, span + 0.12, 0.12, 0.86, 0, -0.75, -0.498, 0.03);
    box(saddle, black, span + 0.03, 0.17, 0.78, 0, -0.873, -0.51, 0.057);
    box(saddle, al, span + 0.12, 0.038, 0.086, 0, -0.699, -0.071, 0.013);
    for (let i = 0; i <= count; i++) {
      const x = (i - count / 2) * step;
      const cap = group(saddle, "", x);
      ring(cap, cast, 0.343, 0.217, 0.16, 0, 0, 0, "x", 4.68, 1.58);
      ring(cap, brass, 0.232, 0.2, 0.172, 0, 0, 0, "x", 4.68, 1.58);
      box(cap, iron, 0.178, 0.115, 0.584, 0, -0.322, -0.084, 0.032);
      box(cap, cast, 0.17, 0.72, 0.175, 0, -0.345, -0.528, 0.032);
      box(cap, oxide, 0.139, 0.19, 0.628, 0, -0.037, -0.548, 0.025);
      for (const d of [-1, 1])
        cyl(cap, steel, 0.051, 0.116, 0, -0.39, d * 0.216, "y", 6);
      bolt(cap, 0, -0.752, -0.049, 0.044);
    }
    if (closed) {
      const sump = group(block, "Oil sump");
      box(sump, cast, span + 0.025, 1.07, 1.94, 0, -0.135, 0, 0.117);
      box(sump, oxide, span - 0.065, 0.33, 1.88, 0, -0.763, 0, 0.081);
      for (const y of [0.36, -0.52, -0.65])
        box(sump, iron, span + 0.077, 0.057, 1.98, 0, y, 0, 0.023);
      for (let i = 0; i <= count * 3; i++) {
        const x = span * (i / (count * 3) - 0.5) * 0.92;
        box(sump, iron, 0.052, 0.786, 1.99, x, -0.072, 0, 0.015);
        bolt(sump, x, 0.29, 1, 0.044);
      }
      const cover = group(block, "Timing cover", span / 2 + 0.077);
      box(
        cover,
        oxide,
        0.149,
        top + 0.75,
        2 * b + 0.31,
        0,
        top / 2 + 0.342,
        0,
        0.071,
      );
      for (const dir of [-1, 1])
        for (let j = 0; j < 4; j++)
          bolt(
            cover,
            0.087,
            0.1 + (j * (top + 0.41)) / 3,
            dir * (b + 0.041),
            0.047,
            "x",
          );

      for (let j = 0; j < 2; j++) {
        const dir = j ? 1 : -1;
        for (let i = 0; i <= count; i++) {
          const x = (i - count / 2) * step;
          box(
            shell,
            cast,
            0.116,
            top - 0.19,
            0.139,
            x,
            -top / 2 + top + 0.08,
            dir * (b + 0.132),
            0.03,
          );
          for (const h of [0.41, 1.01, top - 0.26])
            bolt(shell, x, h, dir * (b + 0.21), 0.05);
        }
        for (let h = 0; h < 4; h++)
          box(
            shell,
            iron,
            span + 0.08,
            0.044,
            0.089,
            0,
            0.47 + h * 0.175,
            dir * (b + 0.133),
            0.015,
          );
      }
    }
  }
  function cradle(
    root: Parent,
    span: number,
    count: number,
    r: number,
    stir: boolean,
    closed: boolean,
    explode: number,
  ) {
    const bearing = group(root, "Main bearings", 0, -0.77 * explode);
    const base = -(stir ? 1.138 : r + 0.368);
    const width = span + 0.19;
    for (let j = 0; j <= count; j++) {
      const x = span * (j / count - 0.5);
      const support = group(bearing, "", x);
      ring(support, cast, 0.352, 0.213, 0.166, 0, 0, 0, "x");
      ring(support, brass, 0.234, 0.192, 0.184, 0, 0, 0, "x");
      ring(support, steel, 0.324, 0.271, 0.028, 0.084, 0, 0, "x");
      for (const d of [-1, 1]) {
        const leg = box(
          support,
          cast,
          0.156,
          -base - 0.058,
          0.161,
          0,
          base * 0.536,
          d * 0.308,
          0.036,
        );
        leg.rotation.x = -d * 0.164;
        box(
          support,
          iron,
          0.184,
          0.116,
          0.236,
          0,
          base + 0.118,
          d * 0.378,
          0.024,
        );
        bolt(support, 0.091, 0, d * 0.294, 0.04, "x");
        cyl(
          support,
          titanium,
          0.039,
          -base * 0.633,
          0,
          base * 0.573,
          d * 0.415,
          "y",
          12,
        );
      }
      box(support, cast, 0.168, 0.173, 0.423, 0, -0.392, 0, 0.038);
      bolt(support, 0.09, -0.389, 0, 0.054, "x");
    }
    if (stir) {
      const foot = group(bearing, "Engine stand");
      box(foot, cast, width + 0.85, 0.184, 1.94, 0.241, base, 0, 0.081);
      box(
        foot,
        dark,
        width + 0.87,
        0.092,
        1.974,
        0.243,
        base - 0.101,
        0,
        0.034,
      );
      for (const d of [-1, 1])
        for (const s of [-1, 1]) {
          const x = 0.24 + d * (width / 2 + 0.284);
          cyl(foot, black, 0.152, 0.113, x, base - 0.176, s * 0.791);
          bolt(foot, x, base + 0.088, s * 0.791, 0.067, "y");
        }
    } else {
      const sump = group(bearing, "Oil sump");
      box(sump, oxide, width, 0.14, 1.32, 0, base, 0, 0.044);
      box(sump, cast, width - 0.067, 0.168, 1.166, 0, base - 0.127, 0, 0.072);
      box(sump, al, width + 0.027, 0.039, 1.354, 0, base + 0.033, 0, 0.012);
      for (let j = 0; j <= count * 2; j++)
        bolt(sump, span * (j / (2 * count) - 0.5), base - 0.079, 0.628, 0.039);
      if (closed) {
        box(
          sump,
          cast,
          width - 0.034,
          -base + 0.181,
          1.753,
          0,
          base * 0.45,
          0,
          0.122,
        );
        for (const h of [0.188, 0.289, 0.39])
          box(sump, iron, width, 0.042, 1.758, 0, base + h, 0, 0.019);
      }
    }
  }
  function crown(
    piston: Parent,
    b: number,
    material: Mat,
    diesel: boolean,
    stir = false,
  ) {
    const skirt = group(piston, "Piston skirt");
    lathe(skirt, material, [
      [b * 0.87, -0.221],
      [b * 0.945, -0.217],
      [b * 0.972, -0.195],
      [b * 0.972, 0.083],
      [b * 0.953, 0.101],
      [b * 0.975, 0.112],
      [b * 0.975, 0.298],
      [b * 0.946, 0.314],
      [b * 0.861, 0.314],
      [b * 0.86, 0.19],
      [0, 0.19],
      [0, 0.075],
      [b * 0.843, 0.042],
      [b * 0.87, -0.221],
    ]);
    // Anti-friction coating is interrupted around the wrist pin bosses.
    for (const dir of [0, Math.PI]) {
      for (const s of [-1, 1]) {
        const start = dir + (s > 0 ? 0.35 : -1.36);
        ring(
          skirt,
          oxide,
          b * 0.977,
          b * 0.97,
          0.237,
          0,
          -0.067,
          0,
          "y",
          1.01,
          start,
        );
        for (let j = 0; j < 4; j++)
          ring(
            skirt,
            dark,
            b * 0.981,
            b * 0.974,
            0.007,
            0,
            -0.129 + j * 0.038,
            0,
            "y",
            0.905,
            start + 0.051,
          );
      }
    }
    for (let j = 0; j < 3; j++) {
      const y = 0.153 + j * 0.063;
      ring(piston, black, b * 0.993, b * 0.953, 0.038, 0, y);
      ring(
        piston,
        j === 0 ? titanium : steel,
        b * 0.998,
        b * 0.963,
        0.018,
        0,
        y + 0.004,
        0,
        "y",
        tau - 0.035,
        j * 2.11,
      );
    }
    ring(piston, steel, b * 0.975, b * 0.87, 0.026, 0, -0.216);
    ring(piston, al, b * 0.975, b * 0.83, 0.023, 0, 0.319);
    // Opposed valve reliefs on spark ignition crowns, or a recessed
    // rotationally symmetric bowl with a raised central cone on diesel.
    if (stir) {
      cyl(piston, titanium, b * 0.85, 0.13, 0, 0.256);
      ring(piston, brass, b * 0.56, b * 0.487, 0.012, 0, 0.321);
    } else if (diesel) {
      lathe(piston, material, [
        [0, 0.184],
        [b * 0.881, 0.184],
        [b * 0.881, 0.318],
        [b * 0.67, 0.318],
        [b * 0.613, 0.326],
        [b * 0.554, 0.326],
        [b * 0.532, 0.307],
        [b * 0.552, 0.263],
        [b * 0.5, 0.227],
        [b * 0.43, 0.21],
        [b * 0.287, 0.209],
        [b * 0.213, 0.237],
        [b * 0.118, 0.272],
        [0, 0.278],
      ]);
      ring(piston, oxide, b * 0.552, b * 0.518, 0.017, 0, 0.306);
      ring(piston, iron, b * 0.467, b * 0.318, 0.009, 0, 0.211);
    } else {
      const profile = new T.Shape().absarc(0, 0, b * 0.856, 0, tau, false);
      for (const d of [-1, 1]) {
        const z = d * 0.508 * b;
        profile.holes.push(new T.Path().absarc(0, z, b * 0.284, 0, tau, true));
        cyl(piston, titanium, b * 0.286, 0.071, 0, 0.231, z);
        ring(piston, oxide, b * 0.276, b * 0.26, 0.014, 0, 0.266, z);
        cyl(piston, iron, b * 0.255, 0.013, 0, 0.262, z);
      }
      const crown = mesh(
        piston,
        new T.ExtrudeGeometry(profile, {
          depth: 0.112,
          bevelThickness: 0.006,
          bevelSize: 0.007,
          bevelSegments: 3,
          curveSegments: 32,
        }),
        material,
        0,
        0.197,
      );
      crown.rotation.x = -Math.PI / 2;
      ring(piston, titanium, b * 0.862, b * 0.824, 0.013, 0, 0.314);
    }
    for (const dir of [-1, 1]) {
      const g = group(piston, "Wrist pin");
      g.rotation.y = (dir * Math.PI) / 2;
      const z = b * 0.972;
      cyl(g, iron, 0.124, 0.091, 0, 0, z - 0.044, "z");
      cyl(g, black, 0.101, 0.02, 0, 0, z, "z");
      ring(g, steel, 0.091, 0.064, 0.016, 0, 0, z + 0.009, "z", tau - 0.4, 0.2);
      ring(g, titanium, 0.061, 0.047, 0.014, 0, 0, z + 0.004, "z");
    }
    repeat(16, (t) => {
      const port = group(piston, "Oil return");
      port.rotation.y = t;
      cyl(port, black, 0.012, 0.014, 0, 0.119, b * 0.975, "z", 8);
    });
  }
  function beam(rod: Parent, rw: number, l: number) {
    const side = [
      [0.17, 0.08],
      [0.123, 0.21],
      [0.088, 0.34],
      [0.068, l - 0.24],
      [0.108, l - 0.105],
      [0.11, l - 0.05],
    ];
    const shape = new T.Shape();
    [
      ...side,
      ...side
        .slice()
        .reverse()
        .map(([x, y]) => [-x, y]),
    ].forEach(([x, y], i) => (i ? shape.lineTo(x, y) : shape.moveTo(x, y)));
    shape.closePath();
    const geo = new T.ExtrudeGeometry(shape, {
      depth: rw * 0.64,
      bevelThickness: 0.014,
      bevelSize: 0.011,
      bevelSegments: 3,
    });
    const part = mesh(rod, geo, titanium, -rw * 0.32);
    part.rotation.y = Math.PI / 2;
    for (const dir of [-1, 1]) {
      const rib = box(
        rod,
        al,
        rw,
        l - 0.277,
        0.036,
        0,
        l * 0.51,
        0.085 * dir,
        0.014,
      );
      rib.rotation.x = -dir * 0.025;
      box(
        rod,
        iron,
        0.067,
        l - 0.45,
        0.014,
        0,
        l * 0.501,
        0.087 * dir,
        0.006,
      ).rotation.x = -dir * 0.025;
    }
  }
  function bearing(parent: Parent, x: number, scale = 1) {
    const journal = group(parent, "Ball bearing", x);
    journal.scale.setScalar(scale);
    ring(journal, steel, 0.475, 0.411, 0.218, 0, 0, 0, "x");
    ring(journal, oxide, 0.446, 0.422, 0.012, 0.109, 0, 0, "x");
    ring(journal, steel, 0.317, 0.241, 0.246, 0, 0, 0, "x");
    ring(journal, black, 0.414, 0.315, 0.089, -0.056, 0, 0, "x");
    ring(journal, titanium, 0.403, 0.327, 0.031, 0.024, 0, 0, "x");
    ring(journal, al, 0.301, 0.267, 0.01, 0.123, 0, 0, "x");
    const balls = new T.InstancedMesh(
      new T.SphereGeometry(0.055, 16, 12),
      steel,
      17,
    );
    repeat(17, (a, i) => {
      balls.setMatrixAt(
        i,
        new T.Matrix4().makeTranslation(
          0.062,
          0.363 * Math.cos(a),
          0.363 * Math.sin(a),
        ),
      );
      const b = a + Math.PI / 17;
      cyl(
        journal,
        brass,
        0.019,
        0.062,
        0.064,
        0.364 * Math.cos(b),
        0.364 * Math.sin(b),
        "x",
        12,
      );
    });
    journal.add(balls);
    return journal;
  }
  function circleBolts(
    parent: Parent,
    n: number,
    x: number,
    r: number,
    size: number,
    finish = steel,
  ) {
    repeat(n, (a) =>
      bolt(parent, x, r * Math.cos(a), r * Math.sin(a), size, "x", finish),
    );
  }
  return {
    bolt,
    lathe,
    blockSection,
    crown,
    cradle,
    beam,
    cut,
    cast,
    oxide,
    titanium,
    bearing,
    circleBolts,
  };
}
