import * as T from "three";
import type { Rig } from "./parts";

// Keep dynamic assemblies independent. Pack only identical geometry, finish
// and part names under the same moving ancestor. Pick targets and temperature
// channels then keep their meaning, with one draw for a complete bolt circle.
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
      o.userData.cylinder !== undefined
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
}
