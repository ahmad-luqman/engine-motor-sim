import { overlay, type Effect, type Overlay } from "./paths";
import { LightingRig, baseLight, castsShadow, type Lighting } from "./lighting";
import { placeLabels } from "./labels";
import { fit } from "./framing";
import { Peer, planes, paneBox, type PeerSetup } from "./paired";
import { batchRigid } from "./batch";
import { shareUnits, type Sharing } from "./share";
import { Finish } from "./finish";
import * as T from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import {
  type Machine,
  type Params,
  electric,
  turbine,
  space,
  steamEngine,
} from "../sim/catalog";
import type { Frame } from "../sim/bench";
import { studio, dispose, unitIndex, vec, type Rig, type View } from "./parts";
import { motorRig } from "./motor";
import { rotaryRig } from "./rotary";
import { steamRig } from "./steam";
import { spaceRig } from "./space";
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
  peer?: Peer;
  distance = 1;
  stacked = false;
  clip: T.Plane[] = [];
  sharing?: Sharing;
  private clearHighlight() {
    for (const [obj, base] of this.selected) {
      if (obj.material instanceof T.Material) obj.material.dispose();
      obj.material = base;
    }
    this.selected.clear();
  }
  highlight(name: string, index?: number) {
    if (!this.rig || (!name && !this.selected.size)) return;
    this.clearHighlight();
    this.dirty = true;
    if (name)
      this.rig.root.traverse((obj) => {
        if (
          !(obj instanceof T.Mesh) ||
          obj.userData.sharedFrom ||
          !(obj.material instanceof T.MeshStandardMaterial)
        )
          return;
        let owner: T.Object3D | null = obj;
        while (owner && owner.name !== name) owner = owner.parent;
        if (!owner || (index !== undefined && unitIndex(obj) !== index)) return;
        this.selected.set(obj, obj.material);
        obj.material = obj.material.clone();
        obj.material.emissive.set(0xd94c14);
        obj.material.emissiveIntensity = 0.55;
      });
    this.sharing?.set(true, this.selected, this.effect?.tint);
  }
  constructor(
    public canvas: HTMLCanvasElement,
    public layer: HTMLDivElement,
    public pick: (s: string, index?: number) => void,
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
      const pane = this.peer
        ? paneBox(
            rect.width,
            rect.height,
            this.stacked,
            this.peer.config.activeB,
          )
        : { left: 0, top: 0, width: rect.width, height: rect.height };
      const x = (e.clientX - rect.left - pane.left) / pane.width;
      const y = (e.clientY - rect.top - pane.top) / pane.height;
      if (x < 0 || x > 1 || y < 0 || y > 1) {
        this.peer?.config.select();
        return;
      }
      this.ray.setFromCamera(new T.Vector2(2 * x - 1, 1 - 2 * y), this.camera);
      let o: T.Object3D | null =
        this.ray.intersectObject(this.rig.root).find((hit) => {
          if (hit.object instanceof T.Points) return false;
          // A part hidden by the section plane cannot be picked.
          if (this.clip.length && this.clip[0].distanceToPoint(hit.point) < 0)
            return false;
          let obj: T.Object3D | null = hit.object;
          while (obj) {
            if (!obj.visible && !obj.userData.sharedOriginal) return false;
            obj = obj.parent;
          }
          return true;
        })?.object ?? null;
      const index = unitIndex(o);
      while (o && !o.name) o = o.parent;
      pick(o?.name ?? "", index);
    };
  }
  // Each opaque part's bounding radius over the machine's diagonal.
  private parts = new Map<T.Mesh, number>();
  private measureParts(rig: Rig) {
    this.parts.clear();
    rig.root.updateMatrixWorld(true);
    const box = new T.Box3().setFromObject(rig.root);
    const diagonal = box.getSize(new T.Vector3()).length() || 1;
    rig.root.traverse((o) => {
      if (!(o instanceof T.Mesh) || o.material.transparent) return;
      if (o instanceof T.InstancedMesh) o.computeBoundingSphere();
      else o.geometry.computeBoundingSphere();
      const sphere =
        o instanceof T.InstancedMesh
          ? o.boundingSphere
          : o.geometry.boundingSphere;
      const radius = sphere!.radius * o.matrixWorld.getMaxScaleOnAxis();
      this.parts.set(o, radius / diagonal);
    });
    for (const o of this.parts.keys())
      if (o.userData.sharedFrom)
        this.parts.set(o, this.parts.get(o.userData.sharedFrom) ?? 0);
  }
  private shadows() {
    for (const [o, size] of this.parts) {
      o.castShadow = castsShadow(size, this.lighting.quality);
      o.receiveShadow = true;
    }
  }
  configure(config: Lighting) {
    const quality = this.lighting?.quality;
    this.lighting = config;
    if (quality !== config.quality) this.shadows();
    this.lights.apply(config, this.renderer);
    this.finish.quality(config.quality !== "Fast");
    const ratio = this.lights.resolution(
      config,
      this.canvas.clientWidth,
      this.canvas.clientHeight,
    );
    if (this.renderer.getPixelRatio() !== ratio)
      this.renderer.setPixelRatio(ratio);
    this.section();
    this.dirty = true;
  }
  // The plane keeps the half-space below its position on the chosen axis.
  // Cut faces stay open: this is a look inside, not a capped solid.
  section() {
    this.clip = this.rig ? planes(this.rig, this.lighting) : [];
    if (this.peer) this.peer.clip = planes(this.peer.rig, this.lighting);
  }
  compare(config?: PeerSetup) {
    const before = this.peer;
    if (!config && !before) return;
    before?.destroy();
    this.peer = config ? new Peer(config, this.scene) : undefined;
    this.renderer.shadowMap.enabled = !this.peer;
    this.section();
    if (!!this.peer !== !!before) this.resize();
    else if (this.peer) {
      // A control hand-off keeps the same orbit direction.
      const direction = this.camera.position.clone().sub(this.orbit.target);
      const zoom = direction.length() / this.distance;
      this.home(direction);
      this.camera.position
        .sub(this.orbit.target)
        .multiplyScalar(zoom)
        .add(this.orbit.target);
      this.orbit.update();
    }
    this.dirty = true;
  }
  resize() {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    if (!w || !h) return;
    this.renderer.setPixelRatio(this.lights.resolution(this.lighting, w, h));
    this.renderer.setSize(w, h, false);
    this.stacked = window.matchMedia("(max-width:640px)").matches;
    const pane = this.peer
      ? paneBox(w, h, this.stacked, false)
      : { width: w, height: h };
    this.camera.aspect = pane.width / pane.height;
    this.camera.updateProjectionMatrix();
    this.home();
  }
  axial(m: Machine) {
    this.home(
      ["rotary", "locomotive", "beam", "newcomen"].includes(m.kind)
        ? vec(0, 0, 1)
        : vec(1, 0, 0),
    );
  }
  home(direction = this.orientation) {
    if (!this.rig) return;
    const pane = this.peer
      ? paneBox(
          this.canvas.clientWidth,
          this.canvas.clientHeight,
          this.stacked,
          false,
        )
      : undefined;
    if (this.peer && pane) this.peer.fit(this.canvas, direction, pane);
    const dist = fit(this.rig, this.camera, this.canvas, direction, pane);
    this.distance = dist;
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
    this.clearHighlight();
    this.effect?.dispose();
    this.params = p;
    if (this.rig) this.effect = overlay(mode, this.rig.root, m, p, v);
    this.sharing?.set(true, this.selected, this.effect?.tint);
    this.dirty = true;
  }
  build(m: Machine, p: Params, v: View, reset: boolean, frame: Frame) {
    this.clearHighlight();
    this.effect?.dispose();
    this.effect = undefined;
    if (this.rig) {
      this.scene.remove(this.rig.root);
      dispose(this.rig.root);
    }
    this.rig = (
      steamEngine(m)
        ? steamRig
        : space(m)
          ? spaceRig
          : m.kind === "rotary"
            ? rotaryRig
            : electric(m)
              ? motorRig
              : turbine(m)
                ? jetRig
                : pistonRig
    )(m, p, v);
    batchRigid(this.rig);
    this.sharing = shareUnits(this.rig);
    this.scene.add(this.rig.root);
    this.orientation = steamEngine(m)
      ? m.kind === "steamTurbine"
        ? vec(-0.504, 0.366, 1)
        : m.kind === "locomotive"
          ? vec(-0.571, 0.273, 1)
          : vec(0.359, 0.218, 1)
      : space(m)
        ? m.kind === "sail"
          ? vec(1, 0.35, 0.84)
          : vec(m.kind === "ion" || m.kind === "hall" ? 0.88 : 0.61, 0.35, 1)
        : m.kind === "rotary"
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
    // Measure after the first update: animated instances such as the timing
    // belt are only placed by update, and the bounds computed here are kept.
    this.measureParts(this.rig);
    this.shadows();
    this.section();
    if (reset) this.home();
    this.layer.replaceChildren(
      ...[...this.rig.labels.entries()].map(([name, anchor]) => {
        const button = document.createElement("button");
        button.textContent = name;
        button.onclick = () => this.pick(name, unitIndex(anchor));
        return button;
      }),
    );
    this.dirty = true;
  }
  draw(f: Frame, animate: boolean, other?: Frame) {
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
    this.renderer.clippingPlanes = this.clip;
    if (this.peer && other)
      this.peer.render(
        this.renderer,
        this.rig,
        this.camera,
        this.distance,
        other,
        this.stacked,
      );
    else this.finish.draw(this.renderer, this.scene, this.camera);
    if (this.labels) placeLabels(this.rig, this.camera, this.layer);
  }
  destroy() {
    this.peer?.destroy();
    this.clearHighlight();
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
