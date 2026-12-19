import * as T from "three";
import { unitIndex, type Rig } from "./parts";

// One draw per repeated part across all cylinders or rotors.
//
// batchRigid packs identical shapes within one rigid scope, so every
// cylinder still draws its own piston, rod, valves and runners: about 55
// draws per cylinder on the piston rigs. Here meshes that differ only by
// which unit they belong to share one InstancedMesh under the root. The
// originals stay in the tree, hidden, and keep animating; after every
// rig.update each instance copies its original's world transform.
//
// Highlights and overlays (thermal, airflow, field, particles) recolour
// single meshes, so while any of them is active the originals are shown
// instead and the shared draws are hidden. Picks always land on the
// original mesh, so part names and unit indices keep their meaning.
type Unit = { mesh: T.Mesh; index?: number };

// Merged shapes are rebuilt per cylinder, so identical parts arrive as
// separate geometries. Compare their contents instead of their identity.
const shapes = new WeakMap<T.BufferGeometry, string>();
function shape(geometry: T.BufferGeometry) {
  let key = shapes.get(geometry);
  if (key) return key;
  let h = 2166136261;
  const mix = (array: ArrayLike<number>) => {
    for (let i = 0; i < array.length; i++)
      h = Math.imul(h ^ Math.round(array[i] * 1e5), 16777619);
    h = Math.imul(h ^ array.length, 16777619);
  };
  for (const name of Object.keys(geometry.attributes).sort()) {
    const attribute = geometry.attributes[name] as T.BufferAttribute;
    for (let i = 0; i < name.length; i++)
      h = Math.imul(h ^ name.charCodeAt(i), 16777619);
    h = Math.imul(h ^ attribute.itemSize, 16777619);
    mix(attribute.array);
  }
  if (geometry.index) mix(geometry.index.array);
  for (const g of geometry.groups)
    mix([g.start, g.count, g.materialIndex ?? 0]);
  key = (h >>> 0).toString(36);
  shapes.set(geometry, key);
  return key;
}
type Shared = { batch: T.InstancedMesh; units: Unit[] };

export type Sharing = { set: (on: boolean) => void };

export function shareUnits(rig: Rig): Sharing | undefined {
  const { root } = rig;
  root.updateMatrixWorld(true);
  const groups = new Map<string, Unit[]>();
  root.traverseVisible((o) => {
    if (
      !(o instanceof T.Mesh) ||
      !(o.material instanceof T.MeshStandardMaterial) ||
      o.material.transparent ||
      o.userData.gasIndex !== undefined ||
      unitIndex(o) === undefined
    )
      return;
    // Instances cannot flip face winding one by one, so mirrored parts
    // share a draw of their own.
    const mirrored = o.matrixWorld.determinant() < 0;
    const key = [
      shape(o.geometry),
      o.material.uuid,
      o.castShadow,
      mirrored,
    ].join("|");
    const units = groups.get(key) ?? [];
    if (o instanceof T.InstancedMesh)
      for (let index = 0; index < o.count; index++)
        units.push({ mesh: o, index });
    else units.push({ mesh: o });
    groups.set(key, units);
  });
  const shared: Shared[] = [];
  for (const units of groups.values()) {
    // Only shapes that repeat across units are worth a shared draw.
    if (new Set(units.map((u) => unitIndex(u.mesh))).size < 2) continue;
    const first = units[0].mesh;
    const batch = new T.InstancedMesh(
      first.geometry,
      first.material,
      units.length,
    );
    batch.name = first.name;
    // The shadow rule sizes a shared draw by one of its parts.
    batch.userData.sharedFrom = first;
    batch.castShadow = first.castShadow;
    // A mirrored draw whose instances undo the mirror: winding then follows
    // the draw's own transform, as three expects.
    if (first.matrixWorld.determinant() < 0) batch.scale.set(-1, 1, 1);
    batch.receiveShadow = first.receiveShadow;
    root.add(batch);
    shared.push({ batch, units });
  }
  if (!shared.length) return;
  const meshes = new Set(shared.flatMap((s) => s.units.map((u) => u.mesh)));
  // The raycaster also tests hidden meshes, and Stage accepts hidden
  // originals marked sharedOriginal, so picks land on the original mesh.
  for (const { batch } of shared) batch.raycast = () => {};

  const inverse = new T.Matrix4(),
    local = new T.Matrix4(),
    matrix = new T.Matrix4(),
    hidden = new T.Matrix4().makeScale(0, 0, 0);
  // An original counts as shown when its parents are. Its own flag is the
  // sharing switch, so it is skipped.
  const shown = (o: T.Object3D) => {
    for (let a = o.parent; a && a !== root; a = a.parent)
      if (!a.visible) return false;
    return true;
  };
  let on = false;
  const refresh = () => {
    if (!on) return;
    root.updateMatrixWorld();
    for (const { batch, units } of shared) {
      inverse.multiplyMatrices(root.matrixWorld, batch.matrix).invert();
      units.forEach(({ mesh, index }, i) => {
        if (!shown(mesh)) return batch.setMatrixAt(i, hidden);
        matrix.multiplyMatrices(inverse, mesh.matrixWorld);
        if (index !== undefined && mesh instanceof T.InstancedMesh) {
          mesh.getMatrixAt(index, local);
          matrix.multiply(local);
        }
        batch.setMatrixAt(i, matrix);
      });
      batch.instanceMatrix.needsUpdate = true;
      // Moving instances would leave a cached sphere behind, which culling
      // and picking both rely on.
      batch.computeBoundingSphere();
      // Box3.setFromObject caches the box on first use, so drop it too.
      batch.boundingBox = null;
    }
  };
  const update = rig.update;
  rig.update = (frame) => {
    update(frame);
    refresh();
  };
  const set = (next: boolean) => {
    if (next === on) return;
    on = next;
    for (const { batch } of shared) batch.visible = on;
    for (const mesh of meshes) {
      mesh.visible = !on;
      mesh.userData.sharedOriginal = on;
    }
    refresh();
  };
  set(true);
  return { set };
}
