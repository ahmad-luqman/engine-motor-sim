import * as T from "three";

export const lights = ["Studio", "Daylight", "Rim light"] as const;
export const qualities = ["Fast", "High", "Ultra"] as const;
// A section plane hides everything beyond it along one world axis. The
// position is a percentage of the machine's half-extent from its centre.
export const sections = ["Off", "X", "Y", "Z"] as const;
export type Lighting = {
  preset: (typeof lights)[number];
  quality: (typeof qualities)[number];
  ev: number;
  rotation: number;
  section: (typeof sections)[number];
  cut: number;
};
export const baseLight: Lighting = {
  preset: "Studio",
  quality: "High",
  ev: 0,
  rotation: 0,
  section: "Off",
  cut: 0,
};

// Whether one opaque part casts a shadow. `size` is the part's bounding
// radius as a fraction of the whole machine's diagonal. Every caster is drawn
// a second time in the shadow pass, which is half of all draws: in the V12,
// skipping parts under 0.01 saves 66 of 1,649 draws, under 0.02 saves 168,
// under 0.03 saves 379 and under 0.05 saves 566.
export function castsShadow(size: number, quality: Lighting["quality"]) {
  return size >= shadowFloor[quality];
}
// Measured on the V12 at High: a floor of 0.02 changes 0.24% of pixels,
// mostly belt and pulley contact shading, and saves about 0.8 ms of script
// per frame with the CPU slowed fourfold. Ultra keeps every shadow.
const shadowFloor = { Fast: 0.03, High: 0.02, Ultra: 0 };

export class LightingRig {
  key = new T.DirectionalLight();
  rim = new T.DirectionalLight();
  sky = new T.HemisphereLight(0xf5f7ff, 0xaab4ca, 0.23);
  constructor(private scene: T.Scene) {
    this.key.castShadow = true;
    Object.assign(this.key.shadow.camera, {
      left: -5,
      right: 5,
      top: 5,
      bottom: -5,
      near: 0.2,
      far: 20,
    });
    this.key.shadow.normalBias = 0.012;
    this.key.shadow.bias = -0.0002;
    scene.add(this.key, this.rim, this.sky);
  }
  apply(config: Lighting, renderer: T.WebGLRenderer) {
    const { scene, key, rim, sky } = this;
    const day = config.preset === "Daylight",
      rimmed = config.preset === "Rim light";
    const yaw = (config.rotation * Math.PI) / 180;
    const up = new T.Vector3(0, 1, 0);
    key.position.set(3, day ? 5 : 7, day ? 6 : 2.5).applyAxisAngle(up, yaw);
    key.intensity = day ? 2.04 : rimmed ? 1.05 : 2.32;
    key.color.setHex(day ? 0xf4f9ff : rimmed ? 0xffae6e : 0xffebcd);
    rim.position.set(-4, 4, -5).applyAxisAngle(up, yaw);
    rim.color.setHex(day ? 0xe8f4ff : rimmed ? 0x588bff : 0xb1d6ff);
    rim.intensity = day ? 2.6 : rimmed ? 7.8 : 4.2;
    sky.intensity = day ? 0.78 : rimmed ? 0.08 : 0.23;
    scene.environmentIntensity = day ? 0.94 : rimmed ? 0.51 : 0.83;
    scene.environmentRotation.y = yaw;
    renderer.toneMappingExposure = 1.02 * 2 ** config.ev;
    const mapSize =
      config.quality === "Fast" ? 768 : config.quality === "High" ? 1536 : 2048;
    if (key.shadow.mapSize.width !== mapSize) {
      key.shadow.map?.dispose();
      key.shadow.map = null;
      key.shadow.mapSize.setScalar(mapSize);
    }
  }
  resolution(config: Lighting, w: number, h: number) {
    const target =
      config.quality === "Fast"
        ? 1
        : config.quality === "Ultra"
          ? 2.25
          : Math.min(1.8, Math.max(1.4, devicePixelRatio));
    // Bound multi-sample HDR memory on large displays.
    const max =
      config.quality === "Ultra"
        ? 6e6
        : config.quality === "Fast"
          ? 1.5e6
          : 3.5e6;
    return Math.min(target, Math.sqrt(max / Math.max(1, w * h)));
  }
  dispose() {
    this.key.shadow.dispose();
  }
}
