import * as T from "three";
import { type Parent, type Mat, tau, vec } from "./parts";
import { workshop, type Tools } from "./machining";
import { blade } from "./propeller";
import { type Frame } from "../sim/bench";
import { clamp } from "../sim/common";

export function aero(k: Tools, closed: boolean) {
  const {
    steel,
    al,
    iron,
    black,
    metal,
    box,
    cyl,
    ring,
    tube,
    mesh,
    group,
    repeat,
    brass,
  } = k;
  const { cast, oxide, titanium, bolt, circleBolts } = workshop(k);
  const shellPaint = metal(0xdad9d3, 0.253, 0.377),
    navy = metal(0x1f344a, 0.367, 0.49),
    ceramic = metal(0x977a62, 0.382, 0.71),
    blued = metal(0x514d59, 0.3, 0.8),
    orange = metal(0xdc4e24, 0.31, 0.52);
  const start = closed ? 0 : 0.716,
    arc = closed ? tau : 3.906;
  function skin(g: Parent, mat: Mat, points: number[][], cut = true) {
    const geo = new T.LatheGeometry(
      points.map(([x, r]) => new T.Vector2(r, x)),
      96,
      cut ? start : 0,
      cut ? arc : tau,
    );
    const o = mesh(g, geo, mat);
    o.rotation.z = -Math.PI / 2;
    return o;
  }
  function band(
    g: Parent,
    mat: Mat,
    x: number,
    r: number,
    h: number,
    w = 0.022,
    cut = true,
  ) {
    return ring(
      g,
      mat,
      r,
      r - h,
      w,
      x,
      0,
      0,
      "x",
      cut ? arc : tau,
      cut ? start : 0,
    );
  }
  function array(
    g: Parent,
    mat: Mat,
    geometry: T.BufferGeometry,
    count: number,
    fn: (i: number, t: number) => T.Matrix4,
  ) {
    const parts = new T.InstancedMesh(geometry, mat, count);
    for (let i = 0; i < count; i++)
      parts.setMatrixAt(i, fn(i, (tau * i) / count));
    g.add(parts);
    return parts;
  }
  function studs(
    g: Parent,
    x: number,
    r: number,
    n: number,
    sz = 0.023,
    mat: Mat = steel,
    cut = true,
  ) {
    const count = cut ? Math.ceil((n * arc) / tau) : n;
    array(
      g,
      mat,
      new T.CylinderGeometry(sz, sz, sz * 0.87, 8),
      count,
      (i, t) => {
        const a = cut ? start + ((i + 0.5) * arc) / count : t;
        return new T.Matrix4()
          .makeRotationX(a + Math.PI / 2)
          .setPosition(x, -r * Math.sin(a), r * Math.cos(a));
      },
    );
  }
  function rail(
    g: Parent,
    from: number,
    to: number,
    r: number,
    h: number,
    visible = true,
  ) {
    if (closed) return;
    for (const d of [start, start + arc]) {
      const lip = group(g, "");
      lip.rotation.x = d + Math.PI / 2;
      const w = to - from,
        cx = (from + to) / 2;
      box(lip, titanium, w, h, 0.059, cx, r - h * 0.5, 0, 0.012);
      box(
        lip,
        visible ? orange : brass,
        w,
        0.019,
        0.062,
        cx,
        r - 0.024,
        0,
        0.004,
      );
      const n = Math.max(3, Math.round(w / 0.288));
      for (let i = 0; i < n; i++) {
        const b = bolt(
          lip,
          from + ((i + 0.5) * w) / n,
          r - h + 0.035,
          d === start ? -0.041 : 0.041,
          0.018,
        );
        if (d === start) b.rotation.y = Math.PI;
      }
    }
  }
  function flange(g: Parent, x: number, r: number, mat: Mat = titanium) {
    band(g, oxide, x, r + 0.039, 0.064, 0.093);
    band(g, mat, x + 0.027, r + 0.076, 0.108, 0.038);
    band(g, mat, x - 0.027, r + 0.076, 0.108, 0.038);
    studs(g, x, r + 0.044, 42, 0.019, al);
  }
  function nacelle(g: Parent, r: number, fan: boolean) {
    // Rounded inlet lip and a separate, darker acoustic liner.
    const end = fan ? -1.406 : -0.517;
    skin(
      g,
      steel,
      [
        [0.469, r],
        [0.47, r + 0.202],
        [0.585, r + 0.198],
        [0.678, r + 0.173],
        [0.735, r + 0.145],
        [0.779, r + 0.101],
        [0.768, r + 0.052],
        [0.719, r + 0.018],
        [0.636, r],
        [0.469, r],
      ],
      false,
    );
    skin(g, shellPaint, [
      [end, r + 0.054],
      [end + 0.12, r + 0.094],
      [(end + 0.45) * 0.5, r + 0.191],
      [0.266, r + 0.22],
      [0.474, r + 0.203],
      [0.474, r + 0.093],
      [end, r + 0.054],
    ]);
    skin(g, navy, [
      [end, r - 0.051],
      [end, r + 0.071],
      [0.464, r + 0.182],
      [0.478, r],
      [0.058, r - 0.004],
      [end + 0.134, r - 0.054],
      [end, r - 0.051],
    ]);
    studs(g, 0.55, r + 0.2, 82, 0.014, iron, false);
    band(g, orange, 0.39, r + 0.217, 0.026, 0.044);
    band(g, navy, 0.305, r + 0.229, 0.038, 0.083);
    band(g, steel, end + 0.034, r + 0.078, 0.128, 0.064);
    for (const x of [0.198, 0.012, end + 0.256]) {
      const t = (x - end) / (0.45 - end);
      band(g, iron, x, r + 0.104 + 0.133 * t, 0.046, 0.014);
      studs(g, x + 0.026, r + 0.102 + 0.132 * t, 80, 0.015);
    }
    for (let j = 0; j < 6; j++)
      band(g, iron, 0.146 + j * 0.043, r + 0.028, 0.031, 0.013);
    rail(g, end + 0.092, 0.463, r + 0.168, 0.183, false);
    if (fan) {
      const struts = group(g, "Bypass guide vanes", -0.592);
      const count = 36;
      const vanes = blade(0.954, r - 0.063, "vane");
      array(struts, cast, vanes, count, (_, a) =>
        new T.Matrix4().makeRotationX(a),
      );
      band(g, oxide, -0.597, r - 0.014, 0.065, 0.253);
      band(g, iron, -0.59, 1.01, 0.096, 0.24, false);
      for (const x of [-0.47, -0.714])
        band(g, steel, x, 1.025, 0.049, 0.033, false);
      for (const a of [1.83, 3.51, 4.3]) {
        const strut = group(g, "Engine mount");
        strut.rotation.x = a + Math.PI / 2;
        box(strut, iron, 0.403, 0.88, 0.076, -1, 0.5 + r / 2, 0, 0.021);
        box(strut, al, 0.336, 0.112, 0.154, -1, r - 0.075, 0, 0.027);
      }
    }
  }
  function spinner(rotor: Parent) {
    const tip = group(rotor, "Spinner");
    const profile = [
      [0.021, 0],
      [0.021, 0.359],
      [0.15, 0.367],
      [0.309, 0.342],
      [0.542, 0.278],
      [0.724, 0.202],
      [0.837, 0.122],
      [0.891, 0.043],
      [0.898, 0],
    ];
    skin(tip, oxide, profile, false);
    band(tip, al, 0.091, 0.37, 0.026, 0.039, false);
    band(tip, iron, 0.162, 0.368, 0.039, 0.021, false);
    studs(tip, 0.109, 0.367, 22, 0.017, steel, false);
    const spiral = Array.from({ length: 62 }, (_, i) => {
      const t = i / 61,
        r = 0.015 + t * 0.248,
        a = t * 7.71;
      const j = profile.findIndex((q, j) => j > 3 && q[1] < r);
      const [x0, y0] = profile[j - 1],
        [x1, y1] = profile[j];
      return vec(
        x0 + ((r - y0) * (x1 - x0)) / (y1 - y0) + 0.002,
        Math.cos(a) * r,
        Math.sin(a) * r,
      );
    });
    tube(tip, shellPaint, spiral, 0.017, 90);
  }
  function core(compressor: Parent, turbine: Parent, ram: boolean) {
    const cRadius = ram ? 1.034 : 0.957,
      tRadius = ram ? 1.056 : 0.965;
    band(compressor, cast, 0, cRadius, 0.049, ram ? 1.68 : 1.477);
    band(turbine, blued, 0, tRadius, 0.043, ram ? 1.08 : 0.948);
    for (let j = 0; j < 4; j++) {
      const x = 0.578 - j * 0.391;
      band(compressor, j % 2 ? iron : steel, x, cRadius + 0.029, 0.045, 0.048);
      studs(compressor, x, cRadius + 0.03, 44, 0.022, titanium);
    }
    for (const x of [-0.318, 0.111, 0.288]) {
      band(turbine, titanium, x, tRadius + 0.031, 0.047, 0.046);
      studs(turbine, x, tRadius + 0.029, 47, 0.023, steel);
    }
    for (const d of [-1, 1]) {
      flange(compressor, 0.699 * d, cRadius, iron);
      flange(turbine, 0.434 * d, tRadius);
    }
    rail(compressor, -0.718, 0.718, cRadius, 0.092);
    rail(turbine, -0.452, 0.445, tRadius, 0.106);
    // Flexible oil feed and sensing lines run outside the cases.
    for (const [section, r, w] of [
      [compressor, cRadius, 0.728],
      [turbine, tRadius, 0.451],
    ] as const) {
      for (let j = 0; j < 3; j++) {
        const pipe = group(section, "Oil feed");
        pipe.rotation.x =
          (j === 0 ? start + 0.08 : arc + start - 0.185 - j * 0.12) +
          Math.PI / 2;
        const y = r + 0.149 + j * 0.045;
        tube(
          pipe,
          j === 0 ? steel : j === 1 ? titanium : brass,
          [
            vec(-w * 0.871, r, 0),
            vec(-w * 0.827, y - 0.041, 0),
            vec(-w * 0.588, y, 0),
            vec(-0.16 * w, y, 0),
            vec(0.09 * w, y + 0.083, 0.033),
            vec(0.57 * w, y + 0.088, 0.034),
            vec(0.798 * w, y + 0.04, 0.034),
            vec(0.839 * w, r, 0.034),
          ],
          0.018 + j * 0.004,
        );
        for (const d of [-1, 1]) {
          const x = d * w * 0.851;
          cyl(
            pipe,
            iron,
            0.063,
            0.109,
            x,
            r + 0.057,
            d > 0 ? 0.031 : 0,
            "y",
            6,
          );
          cyl(
            pipe,
            brass,
            0.043,
            0.075,
            x,
            r + 0.118,
            d > 0 ? 0.031 : 0,
            "y",
            8,
          );
        }
      }
    }
  }
  function hotSection(burner: Parent, alloy: Mat, ram: boolean) {
    const r = ram ? 1.032 : 0.994;
    band(burner, cast, 0, r, 0.071, 1.048);
    rail(burner, -0.509, 0.509, r, 0.117);
    for (const d of [-1, 1]) flange(burner, 0.458 * d, r);
    band(burner, ceramic, 0.033, r + 0.016, 0.062, 0.063);
    studs(burner, 0.033, r + 0.026, 34, 0.031);
    const liner = group(burner, "Burner liner");
    // Concentric annular flame tube with film cooling lips.
    skin(
      liner,
      alloy,
      [
        [-0.561, 0.481],
        [-0.321, 0.397],
        [0.149, 0.364],
        [0.375, 0.418],
        [0.413, 0.452],
        [0.266, 0.481],
        [-0.163, 0.466],
        [-0.561, 0.507],
        [-0.561, 0.481],
      ],
      false,
    );
    for (let i = 0; i < 6; i++) {
      const x = 0.412 - i * 0.159;
      band(liner, i % 2 ? titanium : alloy, x, 0.846, 0.061, 0.145);
      band(liner, blued, x - 0.061, 0.854, 0.093, 0.043);
      studs(liner, x, 0.846, 52, 0.029, black);
      studs(liner, x, 0.784, 52, 0.025, black);
      band(liner, ceramic, x, i === 5 ? 0.517 : 0.488, 0.053, 0.04, false);
    }
    const fuel = group(burner, "Fuel injectors");
    repeat(16, (t, i) => {
      const g = group(fuel, "");
      g.rotation.x = t;
      const y = 0.61;
      cyl(g, oxide, 0.129, 0.184, 0.417, y, 0, "x");
      cyl(g, brass, 0.108, 0.174, 0.315, y, 0, "x", 8);
      ring(g, steel, 0.131, 0.09, 0.095, 0.258, y, 0, "x");
      ring(g, blued, 0.099, 0.049, 0.044, 0.208, y, 0, "x");
      if (i % 2 === 0 && (closed || Math.sin(t) < 0.62)) {
        tube(
          g,
          titanium,
          [
            vec(0.465, y, 0),
            vec(0.522, y + 0.115, 0),
            vec(0.387, 0.934, 0),
            vec(0.343, r + 0.082, 0),
            vec(0.232, r + 0.114, 0),
          ],
          0.031,
          18,
        );
        cyl(g, iron, 0.092, 0.124, 0.353, r + 0.013, 0, "y", 8);
        cyl(g, brass, 0.062, 0.092, 0.353, r + 0.089, 0, "y", 6);
      }
    });
    band(fuel, titanium, 0.234, r + 0.14, 0.052, 0.061);
    band(fuel, brass, 0.267, r + 0.14, 0.056, 0.019);
    const mat = new T.ShaderMaterial({
      uniforms: { phase: { value: 0 }, energy: { value: 0 } },
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      vertexShader: `varying vec3 coord;
      void main(){coord=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec3 coord;uniform float phase,energy;
      float hash(vec2 p){p=fract(p*vec2(.1031,.11369));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.y);}
      float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
      return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);}
      void main(){
       float a=atan(coord.z,coord.x);
       float x=coord.y+.5;
       vec2 q=vec2(a*6.,x*3.+phase);
       float n=.52*noise(q)+.31*noise(2.73*q)+.17*noise(6.1*q);
       float jet=.5+.5*cos(16.*a+4.25*n);
       float mask=smoothstep(0.,.32,x+.27*n-.17)*(1.-smoothstep(.81,1.06,x));
       vec3 flame=mix(vec3(1.09,.039,.003),vec3(2.7,.75,.136),smoothstep(.18,.93,n*jet+.35*x));
       flame=mix(flame,vec3(.24,.52,1.4),smoothstep(.83,1.,x));
       gl_FragColor=vec4(flame*(.32+1.47*energy),mask*energy*(.55+.51*n));
      }`,
    });
    const fire = mesh(
      burner,
      new T.CylinderGeometry(0.582, 0.638, 0.872, 96, 1, true),
      mat,
      -0.19,
    );
    fire.rotation.z = -Math.PI / 2;
    fire.userData.flame = true;
    const light = new T.PointLight(0xff5a09, 0, 1.9, 1.24);
    light.position.set(-0.17, 0.21, 0.548);
    burner.add(light);
    return (f: Frame) => {
      const temperature =
        f.r.stations?.find((s) => s.label === "Burner")?.temp ?? 0;
      const heat = f.r.fuel ? clamp((temperature - 480) / 960, 0, 1.3) : 0;
      mat.uniforms.phase.value = f.flow * 72;
      mat.uniforms.energy.value = heat;
      light.intensity = heat * 1.63;
      fire.visible = heat > 0;
    };
  }
  function exhaust(nozzle: Parent, ram: boolean) {
    const r = ram ? 1.031 : 0.968;
    flange(nozzle, 0.473, r);
    skin(nozzle, blued, [
      [-0.711, r - 0.294],
      [-0.631, r - 0.253],
      [-0.149, r - 0.141],
      [0.35, r],
      [0.512, r],
      [0.512, r - 0.092],
      [-0.667, r - 0.327],
      [-0.711, r - 0.294],
    ]);
    const n = closed ? 36 : 22;
    for (let i = 0; i < n; i++) {
      const a = start + (i * arc) / n;
      const part = mesh(
        nozzle,
        new T.LatheGeometry(
          [
            [r - 0.259, -0.637],
            [r - 0.129, -0.146],
            [r + 0.012, 0.351],
          ].map(([x, y]) => new T.Vector2(x, y)),
          5,
          a,
          (0.954 * arc) / n,
        ),
        i % 3 ? ceramic : titanium,
      );
      part.rotation.z = -Math.PI / 2;
    }
    band(nozzle, iron, 0.13, r - 0.023, 0.05, 0.064);
    band(nozzle, steel, 0.239, r + 0.002, 0.055, 0.048);
    studs(nozzle, 0.237, r + 0.008, 43, 0.021);
    band(nozzle, oxide, -0.324, r - 0.157, 0.058, 0.03);
    band(nozzle, titanium, -0.618, r - 0.225, 0.098, 0.064);
    studs(nozzle, -0.618, r - 0.219, 42, 0.019);
    if (!ram) {
      const cone = group(nozzle, "Tail cone");
      skin(
        cone,
        blued,
        [
          [-0.937, 0],
          [-0.87, 0.075],
          [-0.412, 0.256],
          [0.05, 0.379],
          [0.335, 0.399],
          [0.564, 0.399],
          [0.564, 0],
        ],
        false,
      );
      for (const [x, r] of [
        [0.41, 0.409],
        [0.29, 0.409],
        [0.002, 0.378],
        [-0.383, 0.272],
        [-0.712, 0.154],
      ])
        band(cone, titanium, x, r, 0.045, 0.025, false);
      repeat(7, (t) => {
        const g = group(nozzle, "Rear frame");
        g.rotation.x = t;
        box(g, iron, 0.188, 0.537, 0.053, 0.264, 0.651, 0, 0.024).rotation.x =
          0.12;
      });
    }
  }
  function drive(front: Parent) {
    const gear = group(front, "Reduction gearbox", 0.714);
    cyl(gear, cast, 0.448, 0.495, 0, 0, 0, "x");
    ring(gear, titanium, 0.482, 0.293, 0.1, 0.197, 0, 0, "x");
    circleBolts(gear, 12, 0.257, 0.388, 0.032);
    ring(gear, steel, 0.318, 0.115, 0.186, 0.271, 0, 0, "x");
    ring(gear, iron, 0.26, 0.17, 0.14, 0.332, 0, 0, "x");
    return gear;
  }
  return { nacelle, spinner, core, hotSection, exhaust, drive, skin, band };
}
