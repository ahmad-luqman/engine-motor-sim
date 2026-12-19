import * as T from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Rig } from "./parts";

// Keep dynamic assemblies independent. Pack only identical geometry, finish
// and part names under the same moving ancestor. Pick targets and temperature
// channels then keep their meaning, with one draw for a complete bolt circle.
// Then merge the remaining shapes of one named part that share a finish, so
// a piston's crown, rings and pin bosses draw once.
// An object whose visibility changes after the rig is built must set
// userData.toggles; it then bounds both kinds of batch.
export function batchRigid({ root, moving = [] }: Rig) {
  const motion = new Set<T.Object3D>([root, ...moving]);
  const batches = new Map<
    string,
    { scope: T.Object3D; owner: T.Object3D; items: T.Mesh[] }
  >();
  root.updateMatrixWorld(true);
  root.traverseVisible((o) => {
    // A reflection changes face winding. Keep such parts on the original
    // side of their mirror transform. Phase windings must colour separately.
    if (
      o.scale.x * o.scale.y * o.scale.z < 0 ||
      o.userData.phase !== undefined ||
      o.userData.cylinder !== undefined ||
      o.userData.toggles
    )
      motion.add(o);
    if (
      !(o instanceof T.Mesh) ||
      o instanceof T.InstancedMesh ||
      !(o.material instanceof T.MeshStandardMaterial) ||
      o.material.transparent ||
      o.userData.gasIndex !== undefined
    )
      return;
    let scope: T.Object3D = o;
    while (!motion.has(scope)) scope = scope.parent!;
    let owner: T.Object3D = o;
    while (!owner.name && owner !== scope) owner = owner.parent!;
    const key = [scope.id, owner.name, o.material.uuid, o.geometry.id].join(
      "|",
    );
    if (!batches.has(key)) batches.set(key, { scope, owner, items: [] });
    batches.get(key)!.items.push(o);
  });
  const matrix = new T.Matrix4();
  for (const { scope, owner, items } of batches.values()) {
    if (items.length < 2) continue;
    const batch = new T.InstancedMesh(
      items[0].geometry,
      items[0].material,
      items.length,
    );
    const inverse = scope.matrixWorld.clone().invert();
    batch.name = owner.name;
    items.forEach((o, i) => {
      batch.setMatrixAt(i, matrix.multiplyMatrices(inverse, o.matrixWorld));
      // Some label anchors refer to these transforms, so keep them in the tree.
      o.visible = false;
      o.raycast = () => {};
    });
    scope.add(batch);
  }
  mergeShapes(root, motion);
}

// Merge under the nearest named or moving ancestor, which is rigid with
// respect to the mesh, and keep the mesh's own name. Name lookups, cylinder
// indices and highlights then see the same ancestors as before. Meshes
// carrying their own data stay separate.
function mergeShapes(root: T.Object3D, motion: Set<T.Object3D>) {
  const groups = new Map<
    string,
    { owner: T.Object3D; name: string; items: T.Mesh[] }
  >();
  root.traverseVisible((o) => {
    if (
      !(o instanceof T.Mesh) ||
      o instanceof T.InstancedMesh ||
      motion.has(o) ||
      !(o.material instanceof T.MeshStandardMaterial) ||
      o.material.transparent ||
      Object.keys(o.userData).length ||
      Object.keys(o.geometry.morphAttributes).length ||
      o.geometry.groups.length
    )
      return;
    let owner: T.Object3D = o.parent!;
    while (!owner.name && !motion.has(owner)) owner = owner.parent!;
    // Field colours read a mesh's direct parent: do not lift a mesh to an
    // ancestor that carries data, such as a winding phase.
    if (owner !== o.parent && Object.keys(owner.userData).length) return;
    const layout = Object.keys(o.geometry.attributes).sort().join(",");
    const indexed = o.geometry.index ? "i" : "n";
    const name = o.name || owner.name;
    const key = [owner.id, name, o.material.uuid, layout, indexed].join("|");
    if (!groups.has(key)) groups.set(key, { owner, name, items: [] });
    groups.get(key)!.items.push(o);
  });
  // Cylinders repeat the same parts at the same offsets from their owner,
  // so build each merged shape once and reuse it. That also lets
  // shareUnits recognise the copies without comparing their contents.
  const built = new Map<string, T.BufferGeometry | undefined>();
  for (const { owner, name, items } of groups.values()) {
    if (items.length < 2) continue;
    const inverse = owner.matrixWorld.clone().invert();
    const placed = items.map((o) =>
      new T.Matrix4().multiplyMatrices(inverse, o.matrixWorld),
    );
    const recipe = items
      .map(
        (o, i) =>
          o.geometry.id +
          ":" +
          placed[i].elements.map((v) => Math.round(v * 1e5)).join(","),
      )
      .join(";");
    if (!built.has(recipe)) {
      const shapes = items.map((o, i) =>
        o.geometry.clone().applyMatrix4(placed[i]),
      );
      built.set(recipe, mergeGeometries(shapes) ?? undefined);
      shapes.forEach((g) => g.dispose());
    }
    const geometry = built.get(recipe);
    if (!geometry) continue;
    const merged = new T.Mesh(geometry, items[0].material);
    merged.name = name;
    items.forEach((o) => {
      o.visible = false;
      o.raycast = () => {};
    });
    owner.add(merged);
  }
}
