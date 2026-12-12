import * as T from "three";
import type { Foundry } from "./foundry";
import { tau } from "./parts";
import { steamTravel } from "../sim/steamMotion";
import { mod, clamp } from "../sim/common";

export const cylinderNames = ["HP cylinder", "IP cylinder", "LP cylinder"];
// Each cylinder local +Y runs from the head cover toward the crosshead.
// The two variable-height volumes track the same phase as the indicator.
export function barrel(
  w: Foundry,
  name: string,
  centre: T.Vector3,
  r: number,
  stroke: number,
  rod: number,
  rotation: number,
  index = 0,
) {
  const {
    k,
    root,
    wall,
    jade,
    green,
    closed,
    gap,
    anchor,
    animate,
    moving,
    bolt,
    gold,
    oxide,
  } = w;
  const { box, group, cyl, ring, steel, black, brass, repeat } = k;
  const g = group(root, "");
  g.position.copy(centre);
  g.rotation.z = rotation;
  const shell = group(g, name, 0, 0, -0.57 * gap);
  const h = stroke + 0.227,
    arc = closed ? tau : Math.PI;
  const tube = (
    radius: number,
    thickness: number,
    len: number,
    y: number,
    mat: T.Material,
  ) => {
    ring(
      shell,
      mat,
      radius,
      radius - thickness,
      len,
      0,
      y,
      0,
      "y",
      arc,
      Math.PI / 2,
    );
  };
  tube(r + 0.111, 0.069, h, 0, green);
  tube(r + 0.051, 0.064, h, 0, wall);
  for (let i = -3; i <= 3; i++) {
    tube(r + 0.122, 0.044, 0.016, (i * h) / 9, jade);
  }
  for (const d of [-1, 1]) {
    tube(r + 0.146, 0.129, 0.047, d * (h / 2 - 0.074), gold);
    const end = group(shell, "", 0, d * (h / 2 + 0.7 * gap));
    cyl(end, oxide, r + 0.155, 0.052, 0, 0, 0, "y", 48);
    cyl(end, green, r + 0.145, 0.062, 0, d * 0.046);
    cyl(end, wall, r * 0.953, 0.075, 0, d * 0.093);
    ring(end, brass, r * 0.81, r * 0.615, 0.018, 0, d * 0.134);
    ring(end, black, r * 0.46, r * 0.25, 0.149, 0, d * 0.115);
    cyl(end, gold, 0.115, 0.095, 0, d * 0.176, 0, "y", 10);
    repeat(14, (a) => {
      const x = (r + 0.058) * Math.cos(a),
        z = (r + 0.058) * Math.sin(a);
      cyl(end, steel, 0.03, 0.075, x, d * 0.102, z, "y", 6);
      cyl(end, black, 0.015, 0.083, x, d * 0.107, z, "y", 6);
    });
    if (!closed) {
      box(shell, brass, 0.121, h, 0.025, d * (r + 0.056), 0, 0.012);
      for (let j = -3; j <= 3; j++)
        bolt(shell, d * (r + 0.054), (j * h) / 7.5, 0.025, 0.017);
    }
  }
  anchor(shell, r + 0.083, 0, 0.02);
  const piston = group(g, "Steam piston", 0, 0, gap * 0.61);
  moving.push(piston);
  cyl(piston, wall, r - 0.009, 0.151);
  for (const d of [-1, 1]) {
    ring(piston, black, r - 0.004, r - 0.031, 0.017, 0, d * 0.048);
    ring(piston, brass, r - 0.003, r - 0.039, 0.01, 0, d * 0.023);
    cyl(piston, steel, r * 0.689, 0.019, 0, d * 0.077);
  }
  cyl(piston, steel, 0.057, rod, 0, rod / 2);
  cyl(piston, gold, 0.087, 0.087, 0, 0.136, 0, "y", 8);
  const slide = group(piston, "Crosshead", 0, rod);
  box(slide, oxide, 0.299, 0.292, 0.253, 0, 0, 0, 0.037);
  for (const d of [-1, 1]) {
    box(slide, brass, 0.044, 0.294, 0.182, d * 0.16, 0, 0, 0.016);
    bolt(slide, 0, d * 0.082, 0.13, 0.027);
  }
  cyl(slide, steel, 0.068, 0.392, 0, 0, 0, "z");
  if (!index) anchor(piston, 0, 0, r);
  // The colored fill only marks which side of the piston contains the
  // higher-pressure fluid. The rest of the shell is visible through it.
  const chambers = [0, 1].map((i) => {
    const mat = new T.MeshStandardMaterial({
      color: 0x5bbcff,
      transparent: true,
      opacity: 0.38,
      roughness: 0.5,
      metalness: 0.15,
      depthWrite: false,
    });
    const gas = cyl(g, mat, r - 0.021, 1, 0, 0, 0, "y", 36, 0);
    gas.userData.flame = true;
    gas.raycast = () => {};
    gas.name = "Steam space";
    const head = group(
      g,
      "Valve chest",
      -r - 0.132,
      (i ? -1 : 1) * (h / 2 - 0.116),
    );
    box(head, green, 0.204, 0.244, 0.346, 0, 0, 0, 0.032);
    cyl(head, brass, 0.091, 0.244, 0, 0, 0, "x", 12);
    bolt(head, 0, 0, 0.187, 0.047);
    return gas;
  });
  const valve = group(g, "Valve chest", -r - 0.155, 0, 0);
  box(valve, oxide, 0.151, h * 0.77, 0.185, 0, 0, -0.075, 0.019);
  cyl(valve, steel, 0.03, h * 0.871, 0, 0, 0.026);
  const shuttle = group(valve, "", 0, 0, 0.078);
  moving.push(shuttle);
  box(shuttle, brass, 0.165, 0.31, 0.16, 0, 0, 0, 0.014);
  box(shuttle, jade, 0.15, 0.181, 0.022, 0, 0, 0.081, 0.009);
  if (!index) anchor(valve, 0, 0, 0.165);
  animate.push((f) => {
    const stage = f.r.steam!.stages[index];
    const a = Math.floor(mod(f.angle + 120 * index, 360));
    const sample = stage.head[a],
      u = clamp(steamTravel(w.m, f.angle + 120 * index).travel);
    piston.position.y = stroke * (u - 0.5);
    shuttle.position.y =
      Math.sin(((f.angle + 120 * index) * Math.PI) / 180) * h * 0.158;
    chambers.forEach((gas, i) => {
      const length = (i ? 1 - u : u) * stroke + 0.007;
      gas.scale.y = length;
      gas.position.y = (i ? 1 : -1) * (stroke / 2 + 0.085 - length / 2);
      const q = i ? stage.rear[a] : sample;
      const z = clamp(
        (q.pressure - stage.outlet.P) / (stage.inlet.P - stage.outlet.P),
      );
      const mat = gas.material as T.MeshStandardMaterial;
      mat.emissive.setRGB(0.039 + 1.18 * z, 0.286, 0.59 * (1 - z) + 0.055);
      mat.color.setRGB(0.22 + 0.71 * z, 0.485, 1 - 0.92 * z);
      mat.opacity = 0.198 + 0.334 * z;
    });
  });
  return { piston, g, slide };
}
