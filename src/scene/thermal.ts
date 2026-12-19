import * as T from "three";
import {
  type Machine,
  type Params,
  electric,
  piston,
  offset,
  turbine,
  space,
  steamEngine,
} from "../sim/catalog";
import type { Frame } from "../sim/bench";
import { portTemperature } from "../sim/thermal";
import { boiling } from "../sim/water";
import { pumpMotion } from "../sim/newcomen";
import { cylinderEnds } from "../steamData";
import { clamp, mod } from "../sim/common";
import { unitIndex, type Parent } from "./parts";
import type { Tint } from "./share";

const diffuse = 0.32,
  glow = 0.65;

// All opaque sensors use the same finish. Three multiplies the diffuse
// colour by instanceColor, but the emissive term needs the same tint.
function instancedHeat(base: T.MeshStandardMaterial) {
  const paint = base.clone();
  paint.color.setScalar(diffuse);
  paint.emissive.setScalar(1);
  paint.emissiveIntensity = glow;
  paint.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <emissivemap_fragment>",
      "#include <emissivemap_fragment>\ntotalEmissiveRadiance *= vColor.rgb;",
    );
  };
  return paint;
}

export const thermalRange = (m: Machine) =>
  steamEngine(m)
    ? [
        0,
        m.kind === "newcomen"
          ? 120
          : m.kind === "steamTurbine"
            ? 600
            : m.kind === "beam"
              ? 180
              : 400,
      ]
    : space(m)
      ? [-180, 420]
      : electric(m)
        ? [-20, 180]
        : turbine(m)
          ? [-60, 1540]
          : [-40, 960];
export const stops = [
  "#324cac",
  "#1388ef",
  "#00bfdf",
  "#34ce9a",
  "#efc23b",
  "#f26b19",
  "#f13c19",
  "#ff993b",
  "#ffe9a2",
];
const palette = stops.map((s) => new T.Color(s));
export function temperatureColor(x: number, target = new T.Color()) {
  const v = clamp(x) * (palette.length - 1),
    lo = Math.floor(v);
  return target
    .copy(palette[lo])
    .lerp(palette[Math.min(palette.length - 1, lo + 1)], v - lo);
}

type Sensor = (f: Frame, p: Params) => number;
const station =
  (key: string): Sensor =>
  (f) =>
    (f.r.fuel
      ? (f.r.stations?.find((s) => s.label === key)?.temp ??
        f.r.stream!.intakeT)
      : f.r.stream!.ambient) - 273.15;
const intake: Sensor = (f) => f.r.stream!.intakeT - 273.15;
const exhaust: Sensor = (f) => f.r.stream!.outletT - 273.15;
const metal: Sensor = (f) => f.body.temp;
const surface: Sensor = (f) => f.body.temp + f.body.gradient;
const coolant: Sensor = (f) => f.body.reference;
type SteamVolume = "atmospheric" | { stage: number; end: "head" | "rear" };
function steamSensor(volume: SteamVolume): Sensor {
  if (volume === "atmospheric")
    return (f) =>
      boiling(pumpMotion(f.r.steam!.mine!, f.angle).pressure) - 273.15;
  return (f) =>
    cylinderEnds(f.r.steam!, f.angle, volume.stage)[volume.end].temp - 273.15;
}
function sensors(m: Machine): Record<string, Sensor> {
  if (steamEngine(m)) {
    const inlet: Sensor = (f) => f.r.steam!.inlet.T - 273.15;
    const out: Sensor = (f) => f.r.steam!.outlet.T - 273.15;
    const feed: Sensor = (f) => f.r.steam!.feed.T - 273.15;
    const receiver =
      (i: number): Sensor =>
      (f) =>
        f.r.steam!.stages[i].outlet.T - 273.15;
    return {
      Boiler: (f) => f.r.steam!.boiling - 273.15,
      "Steam supply": inlet,
      "Steam exhaust": out,
      Feedwater: (f) => f.r.steam!.pump.T - 273.15,
      Condenser: feed,
      "Open cylinder": surface,
      "Injection tank": feed,
      "Cold spray": feed,
      "Warm drain": out,
      "Power cylinder": surface,
      "HP cylinder": surface,
      Casing: surface,
      "HP receiver": receiver(0),
      "IP receiver": receiver(1),
    };
  }
  if (space(m)) return { "Sun panel": metal };
  if (electric(m))
    return {
      "Copper windings": metal,
      Windings: metal,
      "Permanent magnets": (_, p) => p.magTemp,
    };
  if (turbine(m))
    return {
      Inlet: intake,
      Nacelle: intake,
      Fan: station("Fan"),
      Compressor: m.kind === "ramjet" ? intake : station("Compressor"),
      Combustor: station("Burner"),
      Turbine:
        m.kind === "ramjet" ? station("Burner") : station("Core turbine"),
      Nozzle: exhaust,
      "Turbine vane": surface,
      "Burner liner": m.kind === "ramjet" ? surface : station("Burner"),
    };
  if (m.kind === "stirling")
    return {
      "Cold cylinder": (_, p) => p.cold - 273.15,
      "Hot cylinder": surface,
      Regenerator: (_, p) =>
        (p.hot - p.cold) / Math.log(p.hot / p.cold) - 273.15,
    };
  return {
    Piston: surface,
    "Piston skirt": metal,
    "Cylinder liner": coolant,
    "Water jacket": coolant,
    "Rotor housing": coolant,
    "Triangular rotor": metal,
    "Intake runner": intake,
    "Intake valve": intake,
    "Exhaust valve": exhaust,
    "Exhaust header": exhaust,
    "Exhaust collector": exhaust,
  };
}
// Each coloured part carries one model value. Unmeasured surfaces stay
// neutral. The shader keeps enough specular light to resolve machined edges.
export function thermal(root: Parent, m: Machine) {
  const zones = sensors(m),
    [lo, hi] = thermalRange(m);
  const original = new Map<T.Mesh, T.Material>();
  const shades = new Map<Sensor | undefined, T.MeshStandardMaterial>();
  const lights: T.Light[] = [];
  const flames: T.Material[] = [];
  const shaded = (sensor?: Sensor) => {
    if (!shades.has(sensor))
      shades.set(
        sensor,
        new T.MeshStandardMaterial({
          roughness: sensor ? 0.52 : 0.47,
          metalness: sensor ? 0.13 : 0.65,
          color: 0x393f4c,
        }),
      );
    return shades.get(sensor)!;
  };
  const gas = new Map<number, Sensor>();
  const local = piston(m)
    ? Array.from({ length: m.n }, (_, i) => {
        const crown: Sensor = (f) =>
          f.pistons![i].temp + f.pistons![i].gradient;
        const skirt: Sensor = (f) => f.pistons![i].temp;
        const runner: Sensor = (f) => portTemperature(f.r, i) - 273.15;
        return { crown, skirt, runner };
      })
    : null;
  root.traverse((o) => {
    if (o instanceof T.PointLight && o.visible) {
      lights.push(o);
      o.visible = false;
    }
    if (!(o instanceof T.Mesh)) return;
    if (o.userData.flame) {
      flames.push(o.material);
      o.material.visible = false;
      return;
    }
    const idx = o.userData.gasIndex;
    const volume: SteamVolume | undefined = o.userData.steamVolume;
    if (
      idx === undefined &&
      volume === undefined &&
      (o.material.transparent ||
        !(o.material instanceof T.MeshStandardMaterial))
    )
      return;
    let owner: Parent | null = o;
    let sensor: Sensor | undefined =
      volume === undefined ? undefined : steamSensor(volume);
    while (owner && !sensor) {
      sensor = zones[owner.name];
      owner = owner.parent;
    }
    if (
      local &&
      (sensor === surface || sensor === metal || sensor === exhaust)
    ) {
      const index = unitIndex(o);
      if (index !== undefined) {
        const channel = local[index];
        sensor =
          sensor === surface
            ? channel.crown
            : sensor === metal
              ? channel.skirt
              : channel.runner;
      }
    }
    if (idx !== undefined) {
      if (!gas.has(idx))
        gas.set(idx, (f, p) => {
          if (m.kind === "stirling") return (idx ? p.cold : p.hot) - 273.15;
          const samples = f.r.cylinders?.[idx] ?? f.r.cycle;
          const phase =
            m.kind === "rotary"
              ? f.angle + Math.floor(idx / 3) * 180 + (idx % 3) * 360
              : f.angle - offset(m, idx);
          return (
            samples[Math.floor(mod(phase, samples.length - 1))].temp - 273.15
          );
        });
      sensor = gas.get(idx);
    }
    original.set(o, o.material);
    const paint = shaded(sensor);
    if (idx !== undefined || volume !== undefined) {
      paint.transparent = true;
      paint.opacity = 0.62;
      paint.depthWrite = false;
      paint.side = T.DoubleSide;
    }
    o.material = paint;
  });
  const tinted = new Map<T.InstancedMesh, T.Color[]>();
  let heat: T.MeshStandardMaterial | undefined;
  const tint: Tint = (batch, materials) => {
    if (tinted.has(batch)) return heat;
    const colors: T.Color[] = [];
    for (const mat of materials) {
      // Neutral metal and transparent gas have different surface properties.
      if (
        !(mat instanceof T.MeshStandardMaterial) ||
        mat === shades.get(undefined) ||
        mat.transparent
      )
        return;
      heat ??= instancedHeat(mat);
      // Keep the live colour even when a highlight replaces the mesh's material.
      colors.push(mat.emissive);
    }
    tinted.set(batch, colors);
    return heat;
  };
  return {
    tint,
    update(f: Frame, p: Params) {
      for (const [read, mat] of shades) {
        if (!read) continue;
        temperatureColor((read(f, p) - lo) / (hi - lo), mat.emissive);
        mat.color.copy(mat.emissive).multiplyScalar(diffuse);
        mat.emissiveIntensity = glow;
      }
      for (const [batch, colors] of tinted) {
        colors.forEach((color, index) => batch.setColorAt(index, color));
        batch.instanceColor!.needsUpdate = true;
      }
    },
    dispose() {
      flames.forEach((mat) => (mat.visible = true));
      lights.forEach((light) => (light.visible = true));
      original.forEach((v, o) => (o.material = v));
      shades.forEach((mat) => mat.dispose());
      for (const [batch] of tinted) {
        // White is neutral in Studio and Airflow. Keep the buffers on the
        // mesh until the rig is disposed: disposing it here would also
        // invalidate the matrix buffer used by the other shader programs.
        if (batch.instanceColor) {
          batch.instanceColor.array.fill(1);
          batch.instanceColor.needsUpdate = true;
        }
      }
      heat?.dispose();
    },
  };
}
