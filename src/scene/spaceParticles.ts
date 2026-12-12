import * as T from "three";
import type { Effect } from "./paths";
import { vec, tau, dispose, type Parent } from "./parts";
import { gasLab, type Machine } from "../sim/catalog";
import { mod } from "../sim/common";

const seed = (i: number) => mod(Math.sin(47.7 * i + 6.08) * 13543.51, 1);
const gaussian = (i: number) =>
  Math.sqrt(-2 * Math.log(1 - seed(2 * i))) * Math.cos(tau * seed(2 * i + 1));

export function particles(root: Parent, m: Machine): Effect {
  const group = new T.Group();
  root.add(group);
  const updates: Effect["update"][] = [];
  const sphere = new T.SphereGeometry(1, 20, 14);
  function bead(g: Parent, mat: T.Material, r: number, x = 0, y = 0, z = 0) {
    const b = new T.Mesh(sphere, mat);
    b.position.set(x, y, z);
    b.scale.setScalar(r);
    g.add(b);
    b.raycast = () => {};
    return b;
  }
  const tint = (color: number) =>
    new T.MeshStandardMaterial({
      color,
      transparent: true,
      emissive: color,
      emissiveIntensity: 0.27,
      metalness: 0.26,
      roughness: 0.28,
    });
  const hot = tint(0xff432d),
    cold = tint(0x379aff),
    white = tint(0xf5f8ff),
    black = tint(0x30313a);
  const rays = (color: number) =>
    new T.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.84,
      depthWrite: false,
    });
  if (gasLab(m)) {
    const exhaust = root.getObjectByName("Exhaust")!;
    // Local, magnified sample. Reflections keep each molecule in view
    // while preserving the speed distribution in the gas rest frame.
    group.position.set(
      exhaust.position.x + (m.kind === "resistojet" ? 1.52 : 1.88),
      0,
      0.37,
    );
    const bounce = (x: number) => 1 - Math.abs(2 - mod(x, 4));
    for (let i = 0; i < 18; i++) {
      const g = new T.Group();
      group.add(g);
      const a = bead(g, hot, 0.094),
        b = bead(g, white, 0.062),
        c = bead(g, white, 0.062);
      const vx = gaussian(i * 3),
        vy = gaussian(i * 3 + 1),
        vz = gaussian(i * 3 + 2);
      updates.push((f) => {
        const s = f.r.space!;
        if (s.type !== "gas") return;
        const t = (f.flow * 64 * s.rms) / 1900;
        g.position.set(
          0.75 * bounce(4 * seed(i + 31) + (t * vx) / 0.75),
          1.13 * bounce(4 * seed(i + 103) + (t * vy) / 1.13),
          0.84 * bounce(4 * seed(i + 207) + (t * vz) / 0.84),
        );
        g.rotation.set(i + t * vx * 1.5, i * 4.3 + t * vz, t * vy);
        const water = s.gas === 0,
          nitrogen = s.gas === 2;
        a.material = water ? hot : nitrogen ? cold : black;
        b.material = c.material = water ? white : nitrogen ? cold : hot;
        b.scale.setScalar(water ? 0.065 : 0.091);
        c.scale.copy(b.scale);
        a.position.x = nitrogen ? -0.071 : 0;
        b.position.set(
          water ? 0.097 : nitrogen ? 0.071 : 0.149,
          water ? 0.075 : 0,
          0,
        );
        c.visible = !nitrogen;
        c.position.set(-b.position.x, b.position.y, 0);
      });
    }
  } else if (m.kind === "sail") {
    const photons = rays(0xffbd52),
      reflected = rays(0x8edbff),
      line = new T.CylinderGeometry(0.009, 0.009, 1, 6);
    const up = vec(0, 1, 0);
    for (let j = 0; j < 7; j++) {
      const at = vec(0.056, 0.527 * (j - 3), j % 2 ? 0.633 : -0.537);
      for (const direction of [-1, 1]) {
        const mat = direction < 0 ? photons : reflected;
        const ray = new T.Mesh(line, mat);
        ray.raycast = () => {};
        group.add(ray);
        const packet = bead(group, mat, 0.052);
        const dir = vec();
        updates.push((f) => {
          const s = f.r.space!;
          if (s.type !== "sail") return;
          const len = 2.03;
          dir.set(Math.cos(s.tilt), -direction * Math.sin(s.tilt), 0);
          ray.scale.y = len;
          ray.quaternion.setFromUnitVectors(up, dir);
          ray.position.copy(at).addScaledVector(dir, len / 2);
          const t = mod(f.flow * 64 * 0.67 + j / 7, 2);
          packet.position.copy(at).addScaledVector(dir, Math.abs(1 - t) * len);
          packet.visible = direction < 0 ? t < 1 : t >= 1;
          reflected.opacity = Math.sqrt(s.reflected / s.incident);
        });
      }
    }
  } else {
    const hall = m.kind === "hall";
    const head = root.getObjectByName(hall ? "Plasma annulus" : "Ion grids")!;
    group.position.x = head.position.x + 0.19;
    const ions = rays(0x77ffff),
      electrons = rays(0xff8b33);
    for (let i = 0; i < 116; i++) {
      const electron = i % 4 === 0;
      const dot = bead(
        group,
        electron ? electrons : ions,
        electron ? 0.033 : 0.032,
      );
      const theta = seed(i) * tau;
      const radius = hall
        ? 0.617 + seed(i + 5) * 0.134
        : 0.922 * Math.sqrt(seed(i + 5));
      updates.push((f) => {
        const s = f.r.space!;
        if (s.type !== "beam") return;
        const t = mod(
          seed(i + 11) + f.flow * 64 * (electron ? 1.68 : s.ionSpeed / 28600),
          1,
        );
        let r = radius * (1 + 0.258 * t),
          a = theta;
        dot.visible = s.output > 0;
        if (electron && hall) {
          a += tau * t;
          r = 0.664;
          dot.position.set(0.15, Math.cos(a) * r, Math.sin(a) * r);
        } else if (electron) {
          dot.position.set(
            0.216 + 1.865 * t,
            0.947 * (1 - t) + Math.cos(a) * r * t,
            0.686 * (1 - t) + Math.sin(a) * r * t,
          );
        } else dot.position.set(2.23 * t, Math.cos(a) * r, Math.sin(a) * r);
      });
    }
  }
  group.traverse((o) => {
    if (o instanceof T.Mesh) {
      o.renderOrder = 8;
      o.material.transparent = true;
      o.material.depthWrite = true;
    }
  });
  return {
    update(f, p) {
      for (const fn of updates) fn(f, p);
    },
    dispose() {
      root.remove(group);
      dispose(group);
      // Some molecule colours are temporarily detached when switching species.
      for (const mat of [hot, white, cold, black]) mat.dispose();
    },
  };
}
