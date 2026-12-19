import { phaseCurrents } from "../sim/electric";
import * as T from "three";
import { enabled } from "../sim/thermal";
import { pumpMotion } from "../sim/newcomen";
import { helium, port } from "../sim/transport";
import {
  steamEngine,
  defaultRate,
  turbine,
  type Machine,
  type Params,
} from "../sim/catalog";
import type { Frame } from "../sim/bench";
import { clamp, mod, rad } from "../sim/common";
import { vec, dispose, tau, type Parent, type View } from "./parts";
import { particles } from "./spaceParticles";
import { thermal } from "./thermal";
import type { Tint } from "./share";

import type { Overlay } from "../sim/registry";
export type { Overlay };
export type Effect = {
  update: (f: Frame, p: Params) => void;
  dispose: () => void;
  tint?: Tint;
};
const blue = 0x00a3ff,
  amber = 0xff520e;
function trace(
  root: Parent,
  points: T.Vector3[],
  width: number,
  start: number,
  end: number,
  copies: number,
  transition = 0.5,
) {
  const path = new T.CatmullRomCurve3(points);
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: false,
    uniforms: {
      times: { value: new T.Vector3(0, 1, copies) },
      from: { value: new T.Color(start) },
      to: { value: new T.Color(end) },
      change: { value: transition },
    },
    vertexShader: `varying vec2 data;
  void main(){
   vec4 p=modelViewMatrix*vec4(position,1.);
   data=vec2(uv.x,max(0.,dot(normalize(normalMatrix*normal),-normalize(p.xyz))));
   gl_Position=projectionMatrix*p;
  }`,
    fragmentShader: `varying vec2 data;
  uniform vec3 times,from,to;
  uniform float change;
  void main(){
   float f=fract(data.x*times.z-times.x);
   float pulse=smoothstep(.17,.86,f)*(1.-smoothstep(.86,.99,f));
   float fade=smoothstep(0.,.055,data.x)*(1.-smoothstep(.92,1.,data.x));
   float q=pow(data.y,2.);
   vec3 rgb=mix(from,to,smoothstep(change-.09,change+.09,data.x));
   rgb=rgb*(1.46+.75*pulse)+vec3(.18)*q*pulse;
   gl_FragColor=vec4(rgb,(.39+.57*pulse)*(.46+.54*q)*times.y*fade);
  }`,
  });
  const tube = new T.Mesh(
    new T.TubeGeometry(path, Math.max(48, 16 * copies), width, 10),
    material,
  );
  tube.raycast = () => {};
  tube.renderOrder = 9;
  root.add(tube);
  const arrow = new T.Mesh(
    new T.ConeGeometry(width * 2.13, width * 5.2, 16),
    new T.MeshBasicMaterial({
      color: start,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    }),
  );
  arrow.renderOrder = 10;
  arrow.raycast = () => {};
  root.add(arrow);
  const axis = vec(0, 1, 0),
    tangent = vec();
  return (phase: number, intensity: number, direction = 1, color?: number) => {
    if (color !== undefined) {
      material.uniforms.from.value.setHex(color);
      material.uniforms.to.value.setHex(color);
    }
    material.uniforms.times.value.set(phase, intensity, copies);
    arrow.visible = intensity > 0.31;
    if (arrow.visible) {
      const t = 0.11 + 0.76 * mod(phase / copies, 1);
      arrow.material.color
        .copy(material.uniforms.from.value)
        .lerp(material.uniforms.to.value, clamp((t - transition + 0.08) / 0.16))
        .multiplyScalar(2.8);
      arrow.material.opacity = 0.94 * intensity;
      path.getPointAt(t, arrow.position);
      path.getTangentAt(t, tangent).multiplyScalar(direction);
      arrow.quaternion.setFromUnitVectors(axis, tangent);
    }
  };
}
function flow(root: Parent, m: Machine, v: View): Effect {
  const elements: T.Group[] = [],
    update: Effect["update"][] = [];
  function mount(parent: Parent) {
    const node = new T.Group();
    elements.push(node);
    parent.add(node);
    return node;
  }
  if (steamEngine(m)) {
    const all: Parent[] = [];
    root.traverse((o) => {
      if (o.userData.steamPath) all.push(o);
    });
    for (const path of all) {
      const { pts, r, kind } = path.userData.steamPath;
      const start =
        kind === "feed"
          ? 0x31cadf
          : kind === "spent"
            ? 0x9dc8ff
            : kind === "receiver"
              ? 0xffb05a
              : 0xff7423;
      const draw = trace(
        mount(path),
        pts,
        Math.max(0.022, r * 0.5),
        start,
        kind === "turbine" ? 0x79cfff : start,
        kind === "turbine" ? 9 : 5,
      );
      update.push((f) => {
        const s = f.r.steam!;
        let visible = s.mass > 0;
        if (s.mine) {
          const stroke = pumpMotion(s.mine, f.angle);
          visible =
            path.name === "Delivery spout"
              ? stroke.lift
              : kind === "feed"
                ? stroke.spray
                : kind === "spent"
                  ? stroke.phase === "Drain"
                  : stroke.rise;
        }
        draw((f.flow / defaultRate(m)) * 2.82, visible ? 0.95 : 0);
      });
    }
  }
  const hosts: Parent[] = [];
  root.traverse((o) => {
    if (o.userData.route) hosts.push(o);
  });
  hosts.forEach((o) => {
    const index = o.userData.cylinder;
    const points: T.Vector3[] = o.userData.route;
    const host = mount(o);
    if (m.kind === "stirling") {
      const draw = trace(host, points, 0.052, amber, blue, 5);
      update.push((f, p) => {
        const q = helium(m, p, f.r, f.angle);
        draw(
          5 * q.progress,
          0.2 + 0.8 * Math.sqrt(q.relative),
          Math.sign(q.transfer) || 1,
        );
      });
      return;
    }
    const intake = o.name === "Intake runner",
      color = intake ? blue : amber;
    const rotary = m.kind === "rotary";
    const draw = trace(
      host,
      points,
      0.047,
      color,
      color,
      intake || rotary ? 3 : 5,
    );
    update.push((f, p) => {
      const q = port(m, p, f.r, f.angle, index, intake);
      draw(
        q.progress * (intake || rotary ? 3 : 5),
        f.r.stream?.air ? 0.22 + 0.78 * Math.sqrt(q.relative) : 0.08,
        1,
        intake || !f.r.fuel || !enabled(p, index) ? blue : amber,
      );
    });
  });
  if (turbine(m)) {
    const g = mount(root);
    const gap = v === "Exploded" ? 1.26 : 0;
    for (let i = 0; i < 12; i++) {
      const a = (tau * i) / 12;
      const coord = (x: number, r: number, swirl = 0) =>
        vec(x, Math.cos(a + swirl) * r, Math.sin(a + swirl) * r);
      const draw = trace(
        g,
        [
          coord(4.05 + gap, 0.81),
          coord(2.84 + gap, 0.724),
          coord(1.79 + gap, 0.639),
          coord(0.64 + gap * 0.5, 0.668, 0.16),
          coord(0.01, 0.628, 0.32),
          coord(-0.54, 0.61, 0.51),
          coord(-1.47 - gap * 0.5, 0.615, 0.68),
          coord(-2.85 - gap, 0.514, 0.64),
          coord(-4.23 - gap, 0.579, 0.63),
        ],
        0.027,
        blue,
        amber,
        7,
        0.53,
      );
      update.push((f) =>
        draw(
          f.flow * 100 + i * 0.27,
          f.r.stream?.out
            ? 0.47 + 0.47 * clamp((f.r.stream.velocity ?? 0) / 650)
            : 0,
        ),
      );
      if (m.kind === "turbofan") {
        const bypass = trace(
          g,
          [
            coord(4.05 + gap, 1.52),
            coord(2.84 + gap, 1.38),
            coord(2.09 + gap, 1.289),
            coord(0.94 + gap, 1.331, 0.168),
            coord(-0.62, 1.132, 0.25),
            coord(-2.71 - gap, 1.152, 0.25),
            coord(-3.64 - gap, 1.24, 0.25),
          ],
          0.026,
          0x0ebcff,
          0x26dacd,
          6,
        );
        update.push((f) =>
          bypass(f.flow * 78 + i * 0.25, f.r.stream?.bypass ? 0.74 : 0),
        );
      }
    }
  }
  return {
    update: (f, p) => update.forEach((u) => u(f, p)),
    dispose() {
      elements.forEach((node) => {
        node.removeFromParent();
        dispose(node);
      });
    },
  };
}
// A family of return arcs links adjacent opposite poles in an axial
// section. These are illustrative field lines, not particle trajectories.
function magnetic(root: Parent, m: Machine, p: Params, v: View): Effect {
  const group = new T.Group(),
    arcs: ReturnType<typeof trace>[] = [];
  const pairs = p.pairs ?? 1,
    outer = m.kind === "dc" || m.kind === "induction";
  group.position.x = v === "Exploded" ? (outer ? -1.7 : 1.5) : 0;
  root.add(group);
  const poleRadius = outer ? 1.134 : 0.735;
  for (let i = 0; i < pairs; i++) {
    for (const side of [-1, 1]) {
      for (let j = 0; j < 4; j++) {
        const points: T.Vector3[] = [];
        for (let k = 0; k <= 32; k++) {
          const u = k / 32,
            mid = 0.5 - 0.5 * Math.cos(u * Math.PI);
          const a =
            (i * tau) / pairs +
            (side * (mid + (1 - 2 * mid) * (0.032 + j * 0.071)) * Math.PI) /
              pairs;
          const r =
            poleRadius +
            (outer ? -1 : 1) * (0.83 - j * 0.16) * Math.sin(u * Math.PI);
          points.push(
            vec(
              1.065 + 0.092 * j + 0.059 * Math.sin(u * Math.PI),
              r * Math.cos(a),
              r * Math.sin(a),
            ),
          );
        }
        arcs.push(
          trace(
            group,
            points,
            j === 1 ? 0.022 : 0.014,
            0xff3b16,
            0x09baff,
            1,
            0.5,
          ),
        );
      }
    }
  }
  return {
    update(f) {
      const B = f.r.field?.flux ?? 0;
      group.rotation.x = f.fieldAngle * rad;
      arcs.forEach((set, i) =>
        set(
          i % 4 === 1 ? 0.5 : 0.02 + (i % 4) * 0.087,
          clamp(B * 1.62) * (i % 4 === 1 ? 1 : 0.62),
        ),
      );
    },
    dispose() {
      group.removeFromParent();
      dispose(group);
    },
  };
}
export function overlay(
  mode: Overlay,
  root: Parent,
  m: Machine,
  p: Params,
  v: View,
): Effect | undefined {
  if (mode === "Particles") return particles(root, m);
  if (mode === "Thermal") return thermal(root, m);
  if (mode === "Studio") return;
  const effect = mode === "Field" ? magnetic(root, m, p, v) : flow(root, m, v);
  const previous = new Map<T.Mesh, T.Material>();
  const sectors = new Map<number, T.MeshStandardMaterial>();
  const dim = new Map<T.MeshStandardMaterial, T.MeshStandardMaterial>();
  root.traverse((o) => {
    if (
      !(o instanceof T.Mesh) ||
      !(o.material instanceof T.MeshStandardMaterial) ||
      o.material.transparent
    )
      return;
    const mat = o.material;
    const sector = o.parent?.userData.phase;
    if (mode === "Field" && sector !== undefined) {
      if (!sectors.has(sector)) sectors.set(sector, mat.clone());
      previous.set(o, mat);
      o.material = sectors.get(sector)!;
      return;
    }
    if (!dim.has(mat)) {
      const newMat = mat.clone();
      newMat.color.lerp(new T.Color(0x4b5868), 0.63);
      newMat.envMapIntensity = 0.64;
      newMat.metalness *= 0.9;
      newMat.roughness += 0.085;
      dim.set(mat, newMat);
    }
    previous.set(o, mat);
    o.material = dim.get(mat)!;
  });
  return {
    update(f, p) {
      effect.update(f, p);
      const field = f.r.field;
      if (!field) return;
      const currents = phaseCurrents(
        m,
        p,
        f.fieldAngle,
        f.r.current,
        field.slip,
        field.resistance,
        field.drive,
      );
      // Opposite coil sides reverse the polarity. In a brushed armature
      // the neutral plane stays fixed as the commutator turns.
      sectors.forEach((mat, j) => {
        const val =
          m.kind === "dc"
            ? currents[0] * Math.sign(Math.sin(f.angle * rad + (j * tau) / 12))
            : currents[[0, 2, 1][j % 3]] * (j % 2 ? -1 : 1);
        mat.emissive.set(val >= 0 ? 0xff3e09 : 0x008aff);
        mat.emissiveIntensity =
          clamp(Math.abs(val) / (p.amps ?? 45), 0, 1.4) * 1.25;
      });
    },
    dispose() {
      previous.forEach((v, o) => (o.material = v));
      dim.forEach((d) => d.dispose());
      sectors.forEach((mat) => mat.dispose());
      effect.dispose();
    },
  };
}
