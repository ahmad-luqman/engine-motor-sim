import { overlay, type Effect, type Overlay } from "./paths";
import { LightingRig, baseLight, type Lighting } from "./lighting";
import { fit } from "./framing";
import { batchRigid } from "./batch";
import { Finish } from "./finish";
import * as T from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { type Machine, type Params, electric, turbine } from "../sim/catalog";
import type { Frame } from "../sim/bench";
import { studio, dispose, vec, type Rig, type View } from "./parts";
import { motorRig } from "./motor";
import { rotaryRig } from "./rotary";
import { jetRig } from "./jet";
import { pistonRig } from "./piston";
export class Stage {
  renderer: T.WebGLRenderer;
  finish: Finish;
  lights: LightingRig;
  lighting = baseLight;
  scene = new T.Scene();
  camera = new T.PerspectiveCamera(29, 1, 0.05, 150);
  orbit: OrbitControls;
  rig?: Rig;
  params?: Params;
  effect?: Effect;
  env = studio();
  observer: ResizeObserver;
  down = [0, 0];
  orientation = vec();
  labels = false;
  ray = new T.Raycaster();
  dirty = true;
  selected = new Map<T.Mesh, T.Material>();
  highlight(name: string) {
    for (const [obj, base] of this.selected) {
      if (obj.material instanceof T.Material) obj.material.dispose();
      obj.material = base;
    }
    this.selected.clear();
    this.dirty = true;
    if (!name || !this.rig) return;
    const target = name;
    this.rig.root.traverse((obj) => {
      if (
        !(obj instanceof T.Mesh) ||
        !(obj.material instanceof T.MeshStandardMaterial)
      )
        return;
      let owner: T.Object3D | null = obj;
      while (owner && owner.name !== target) owner = owner.parent;
      if (!owner) return;
      this.selected.set(obj, obj.material);
      obj.material = obj.material.clone();
      obj.material.emissive.set(0xd94c14);
      obj.material.emissiveIntensity = 0.55;
    });
  }
  constructor(
    public canvas: HTMLCanvasElement,
    public layer: HTMLDivElement,
    public pick: (s: string) => void,
  ) {
    this.renderer = new T.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      powerPreference: "high-performance",
    });
    this.finish = new Finish(this.renderer);
    this.renderer.toneMapping = T.ACESFilmicToneMapping;
    this.scene.environment = this.env;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = T.PCFSoftShadowMap;
    this.lights = new LightingRig(this.scene);
    this.configure(baseLight);
    this.orbit = new OrbitControls(this.camera, canvas);
    this.orbit.enableDamping = true;
    this.orbit.dampingFactor = 0.11;
    this.orbit.enablePan = false;
    this.orbit.addEventListener("change", () => (this.dirty = true));
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(canvas);
    canvas.onpointerdown = (e) => (this.down = [e.clientX, e.clientY]);
    canvas.onclick = (e) => {
      if (
        !this.rig ||
        Math.hypot(e.clientX - this.down[0], e.clientY - this.down[1]) > 5
      )
        return;
      const rect = canvas.getBoundingClientRect();
      this.ray.setFromCamera(
        new T.Vector2(
          ((e.clientX - rect.left) / rect.width) * 2 - 1,
          1 - ((e.clientY - rect.top) / rect.height) * 2,
        ),
        this.camera,
      );
      let o: T.Object3D | null =
        this.ray.intersectObject(this.rig.root).find((hit) => {
          if (hit.object instanceof T.Points) return false;
          let obj: T.Object3D | null = hit.object;
          while (obj) {
            if (!obj.visible) return false;
            obj = obj.parent;
          }
          return true;
        })?.object ?? null;
      while (o && !o.name) o = o.parent;
      pick(o?.name ?? "");
    };
  }
  configure(config: Lighting) {
    this.lighting = config;
    this.lights.apply(config, this.renderer);
    this.finish.quality(config.quality !== "Fast");
    const ratio = this.lights.resolution(
      config,
      this.canvas.clientWidth,
      this.canvas.clientHeight,
    );
    if (this.renderer.getPixelRatio() !== ratio)
      this.renderer.setPixelRatio(ratio);
    this.dirty = true;
  }
  resize() {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    if (!w || !h) return;
    this.renderer.setPixelRatio(this.lights.resolution(this.lighting, w, h));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.home();
  }
  axial(m: Machine) {
    this.home(m.kind === "rotary" ? vec(0, 0, 1) : vec(1, 0, 0));
  }
  home(direction = this.orientation) {
    if (!this.rig) return;
    const dist = fit(this.rig, this.camera, this.canvas, direction);
    this.orbit.target.copy(this.rig.focus);
    this.camera.position
      .copy(direction)
      .normalize()
      .multiplyScalar(dist)
      .add(this.rig.focus);
    this.orbit.minDistance = dist * 0.245;
    this.orbit.maxDistance = dist * 2.5;
    this.orbit.update();
    this.dirty = true;
  }
  inspect(mode: Overlay, m: Machine, p: Params, v: View) {
    this.highlight("");
    this.effect?.dispose();
    this.params = p;
    if (this.rig) this.effect = overlay(mode, this.rig.root, m, p, v);
    this.dirty = true;
  }
  build(m: Machine, p: Params, v: View, reset: boolean, frame: Frame) {
    this.highlight("");
    this.effect?.dispose();
    this.effect = undefined;
    if (this.rig) {
      this.scene.remove(this.rig.root);
      dispose(this.rig.root);
    }
    this.rig = (
      m.kind === "rotary"
        ? rotaryRig
        : electric(m)
          ? motorRig
          : turbine(m)
            ? jetRig
            : pistonRig
    )(m, p, v);
    batchRigid(this.rig);
    this.rig.root.traverse((o) => {
      if (o instanceof T.Mesh && !o.material.transparent) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    this.scene.add(this.rig.root);
    this.orientation =
      m.kind === "rotary"
        ? vec(m.n === 1 ? 0.49 : 0.85, 0.27, 1)
        : electric(m)
          ? vec(0.92, 0.4, 1)
          : turbine(m)
            ? vec(0.53, 0.32, 1)
            : m.kind === "prop"
              ? vec(0.89, 0.861, 0.929)
              : m.layout === "boxer"
                ? vec(0.52, 1, 0.82)
                : m.layout === "V"
                  ? vec(1.24, 0.33, 0.55)
                  : vec(0.55, 0.35, 1);
    this.rig.update(frame);
    if (reset) this.home();
    this.layer.replaceChildren(
      ...[...this.rig.labels.keys()].map((name) => {
        const button = document.createElement("button");
        button.textContent = name;
        button.onclick = () => this.pick(name);
        return button;
      }),
    );
    this.dirty = true;
  }
  draw(f: Frame, animate: boolean) {
    if (!this.rig) return;
    this.orbit.update();
    if (!animate && !this.dirty) return;
    this.dirty = false;
    this.rig.update(f);
    if (this.params) this.effect?.update(f, this.params);
    for (const [o, base] of this.selected) {
      if (
        base instanceof T.MeshStandardMaterial &&
        o.material instanceof T.MeshStandardMaterial
      ) {
        o.material.color.copy(base.color);
        o.material.emissive
          .copy(base.emissive)
          .multiplyScalar(base.emissiveIntensity)
          .addScalar(0.22);
        o.material.emissive.r += 0.58;
        o.material.emissiveIntensity = 1;
      }
    }
    this.finish.draw(this.renderer, this.scene, this.camera);
    if (this.labels) {
      const items = [...this.rig.labels.values()]
        .map((item, i) => {
          const pos = item.getWorldPosition(vec()).project(this.camera);
          return {
            el: this.layer.children[i] as HTMLElement,
            x: ((pos.x + 1) * this.canvas.clientWidth) / 2,
            y: ((1 - pos.y) * this.canvas.clientHeight) / 2,
          };
        })
        .sort((a, b) => a.y - b.y);
      let left = 64,
        right = 64;
      for (const item of items) {
        const onRight = item.x > this.canvas.clientWidth / 2;
        const y = Math.min(
          this.canvas.clientHeight - 72,
          Math.max(item.y, onRight ? right : left),
        );
        if (onRight) right = y + 35;
        else left = y + 35;
        const el = item.el;
        el.style.top = y + "px";
        el.className = onRight ? "right" : "";
        el.style.setProperty(
          "--dx",
          Math.max(
            14,
            (onRight ? this.canvas.clientWidth - item.x : item.x) -
              el.offsetWidth -
              (onRight && this.canvas.clientWidth > 780 ? 74 : 22),
          ) + "px",
        );
        el.style.setProperty("--dy", item.y - y + "px");
      }
    }
  }
  destroy() {
    this.highlight("");
    this.effect?.dispose();
    this.observer.disconnect();
    this.orbit.dispose();
    if (this.rig) dispose(this.rig.root);
    this.lights.dispose();
    this.finish.dispose();
    this.env.dispose();
    this.renderer.dispose();
  }
}
