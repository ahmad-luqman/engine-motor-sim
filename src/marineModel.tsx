import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { RotateCcw, ZoomIn } from "lucide-react";
import * as T from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { studio, dispose, vec } from "./scene/parts";
import { baseLight, LightingRig } from "./scene/lighting";
import { vessel, vesselMotion } from "./scene/vessels";
import type { Bench, Params } from "./sim/workshop/types";

function mount(canvas: HTMLCanvasElement, id: string) {
  const renderer = new T.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
  });
  const scene = new T.Scene();
  const env = studio();
  scene.environment = env;
  const rig = vessel(id);
  scene.add(rig.root);
  const camera = new T.PerspectiveCamera(28, 1, 0.05, 100);
  const lighting = new LightingRig(scene);
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  lighting.apply({ ...baseLight, quality: "Fast", ev: 0.35 }, renderer);
  lighting.key.shadow.camera.left = -6;
  lighting.key.shadow.camera.right = 6;
  lighting.key.shadow.camera.updateProjectionMatrix();
  const orbit = new OrbitControls(camera, canvas);
  const isSub = id === "research-submersible";
  orbit.enablePan = false;
  orbit.minDistance = 2;
  orbit.maxDistance = 42;
  let homeDistance = 1,
    ready = false,
    inside = true;
  const render = () => {
    if (ready && inside) renderer.render(scene, camera);
  };
  function frame(close: boolean) {
    const centre = close ? vec(isSub ? -1.15 : -0.48, 0, 0.3) : rig.focus;
    orbit.target.copy(centre);
    const direction = close
      ? vec(-0.13, 0.1, 1)
      : vec(isSub ? 0.58 : -0.48, 0.265, 1);
    camera.position
      .copy(centre)
      .addScaledVector(
        direction.normalize(),
        homeDistance * (close ? 0.535 : 1),
      );
    orbit.update();
    render();
  }
  function resize() {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    const prev = homeDistance;
    camera.aspect = w / h;
    homeDistance =
      // Wide workspaces need headroom for the submersible's mast.
      Math.max(rig.width / camera.aspect, isSub ? 5.35 : 4.9) /
      (2 * Math.tan((camera.fov * Math.PI) / 360));
    renderer.setPixelRatio(Math.min(2, Math.max(1.25, devicePixelRatio)));
    renderer.setSize(w, h, false);
    camera.updateProjectionMatrix();
    if (!ready) {
      frame(false);
      ready = true;
    } else
      camera.position
        .sub(orbit.target)
        .multiplyScalar(homeDistance / prev)
        .add(orbit.target);
    render();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  const visible = new IntersectionObserver((entries) => {
    inside = entries[0].isIntersecting;
    render();
  });
  visible.observe(canvas);
  resize();
  orbit.addEventListener("change", render);
  return {
    draw(
      phase: number,
      motion: ReturnType<typeof vesselMotion>,
      covered: boolean,
    ) {
      rig.update(phase, motion, covered);
      render();
    },
    frame,
    dispose() {
      ready = false;
      visible.disconnect();
      observer.disconnect();
      orbit.removeEventListener("change", render);
      orbit.dispose();
      dispose(rig.root);
      lighting.dispose();
      env.dispose();
      renderer.dispose();
    },
  };
}

export default function MarineModel({
  bench,
  p,
  phase,
}: {
  bench: Bench;
  p: Params;
  phase: number;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const viewer = useRef<ReturnType<typeof mount> | null>(null);
  const [covered, cover] = useState(false);
  const [unavailable, report] = useState(false);
  const motion = useMemo(() => vesselMotion(bench.id, p), [bench, p]);
  useLayoutEffect(() => {
    if (
      !canvas.current?.getContext("webgl2", { alpha: true, antialias: true })
    ) {
      report(true);
      return;
    }
    const stage = mount(canvas.current, bench.id);
    viewer.current = stage;
    return () => {
      viewer.current = null;
      stage.dispose();
    };
  }, [bench]);
  useLayoutEffect(
    () => viewer.current?.draw(phase, motion, covered),
    [phase, motion, covered],
  );
  return unavailable ? (
    <p role="status" className="benchWarning">
      WebGL 2 is unavailable. Select Diagram to keep exploring.
    </p>
  ) : (
    <div className="vesselView">
      <canvas
        ref={canvas}
        aria-label={bench.name + " 3D model"}
        role="img"
        onDoubleClick={() => viewer.current?.frame(false)}
      />
      <div className="vesselTools">
        <button onClick={() => cover(!covered)} aria-pressed={covered}>
          {covered ? "Show cutaway" : "Close hull"}
        </button>
        <button
          title="Inspect machinery"
          aria-label="Inspect machinery"
          onClick={() => {
            cover(false);
            viewer.current?.frame(true);
          }}
        >
          <ZoomIn />
        </button>
        <button
          title="Reset camera"
          aria-label="Reset camera"
          onClick={() => viewer.current?.frame(false)}
        >
          <RotateCcw />
        </button>
      </div>
      <div className="vesselHint">Drag to orbit · Pinch or scroll to zoom</div>
    </div>
  );
}
