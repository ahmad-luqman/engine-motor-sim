import * as T from "three";
import type { Machine, Params } from "../sim/catalog";
import type { Frame } from "../sim/bench";
import { batchRigid } from "./batch";
import { shareUnits } from "./share";
import { fit } from "./framing";
import { type Lighting } from "./lighting";
import { overlay, type Overlay } from "./paths";
import { dispose, type Rig, type View } from "./parts";
import { pistonRig } from "./piston";

export function planes(rig: Rig, { section, cut }: Lighting) {
  if (section === "Off") return [];
  const axis = section === "X" ? "x" : section === "Y" ? "y" : "z";
  const { min, max } = new T.Box3().setFromObject(rig.root);
  const offset =
    (min[axis] + max[axis] + (cut / 100) * (max[axis] - min[axis])) / 2;
  const normal = new T.Vector3();
  normal[axis] = -1;
  return [new T.Plane(normal, offset)];
}

// The first pane is A even when B owns the controls. Use CSS coordinates
// here. Only the WebGL viewport needs conversion to bottom-left origin.
export function paneBox(
  w: number,
  h: number,
  stacked: boolean,
  second: boolean,
) {
  const width = stacked ? w : w / 2,
    height = stacked ? h / 2 : h;
  return {
    left: !stacked && second ? width : 0,
    top: stacked && second ? height : 0,
    width,
    height,
  };
}

export type PeerSetup = {
  machine: Machine;
  params: Params;
  view: View;
  mode: Overlay;
  activeB: boolean;
  select: () => void;
  frame: Frame;
};

export class Peer {
  readonly rig: Rig;
  readonly camera = new T.PerspectiveCamera(29, 1, 0.05, 150);
  readonly effect;
  clip: T.Plane[] = [];
  distance = 1;
  constructor(
    readonly config: PeerSetup,
    private scene: T.Scene,
  ) {
    const { machine, params, view, mode, frame } = config;
    this.rig = pistonRig(machine, params, view);
    batchRigid(this.rig);
    const sharing = shareUnits(this.rig);
    this.rig.update(frame);
    this.effect = overlay(mode, this.rig.root, machine, params, view);
    // An overlay recolours single cylinders, which shared draws cannot.
    if (this.effect) sharing?.set(false);
    this.rig.root.visible = false;
    scene.add(this.rig.root);
  }
  fit(
    canvas: HTMLCanvasElement,
    direction: T.Vector3,
    pane: { width: number; height: number },
  ) {
    this.rig.root.visible = true;
    this.camera.aspect = pane.width / pane.height;
    this.distance = fit(this.rig, this.camera, canvas, direction, pane);
    this.rig.root.visible = false;
  }
  render(
    renderer: T.WebGLRenderer,
    active: Rig,
    camera: T.PerspectiveCamera,
    distance: number,
    frame: Frame,
    stacked: boolean,
  ) {
    const { clientWidth: w, clientHeight: h } = renderer.domElement;
    if (!w || !h) return;
    this.rig.update(frame);
    this.effect?.update(frame, this.config.params);
    // Orbit around each model's own centre, preserving relative zoom.
    this.camera.position
      .copy(camera.position)
      .sub(active.focus)
      .multiplyScalar(this.distance / distance)
      .add(this.rig.focus);
    this.camera.quaternion.copy(camera.quaternion);
    const original = renderer.clippingPlanes;
    const draw = (second: boolean, cam: T.PerspectiveCamera) => {
      const { left, top, width, height } = paneBox(w, h, stacked, second);
      renderer.setViewport(left, h - top - height, width, height);
      renderer.setScissor(left, h - top - height, width, height);
      renderer.render(this.scene, cam);
    };
    // Both panes share one GL context, environment and lighting. Render
    // directly to the multisampled canvas without two HDR post passes.
    renderer.setScissorTest(true);
    try {
      draw(this.config.activeB, camera);
      active.root.visible = false;
      this.rig.root.visible = true;
      renderer.clippingPlanes = this.clip;
      draw(!this.config.activeB, this.camera);
    } finally {
      this.rig.root.visible = false;
      active.root.visible = true;
      renderer.clippingPlanes = original;
      renderer.setScissorTest(false);
      renderer.setViewport(0, 0, w, h);
      renderer.setScissor(0, 0, w, h);
    }
  }
  destroy() {
    this.effect?.dispose();
    this.scene.remove(this.rig.root);
    dispose(this.rig.root);
  }
}
