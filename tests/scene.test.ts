import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import { defaults, getMachine, electric, turbine } from "../src/sim/catalog";
import { initial, scrub } from "../src/sim/bench";
import { motorRig } from "../src/scene/motor";
import { pistonRig } from "../src/scene/piston";
import { rotaryRig } from "../src/scene/rotary";
import { jetRig } from "../src/scene/jet";
import { overlay } from "../src/scene/paths";
import { batchRigid } from "../src/scene/batch";
import { dispose } from "../src/scene/parts";

for (const id of [
  "i4",
  "v8",
  "alpha",
  "r2",
  "pmsm",
  "induction",
  "fan",
  "tp",
  "ram",
]) {
  test(
    id +
      " batching preserves all part transforms and layer changes restore materials",
    () => {
      const m = getMachine(id),
        p = defaults(m),
        frame = initial(m, p);
      const build = electric(m)
        ? motorRig
        : turbine(m)
          ? jetRig
          : id === "r2"
            ? rotaryRig
            : pistonRig;
      const rig = build(m, p, "Cutaway");
      const source = new Set<T.Mesh>();
      rig.root.traverseVisible((o) => {
        if (o instanceof T.Mesh && !(o instanceof T.InstancedMesh))
          source.add(o);
      });
      const initialChildren = new Set<T.Object3D>();
      rig.root.traverse((o) => initialChildren.add(o));
      batchRigid(rig);
      const batches: T.InstancedMesh[] = [];
      const material = new Map<T.Mesh, T.Material>();
      rig.root.traverseVisible((o) => {
        if (o instanceof T.InstancedMesh && !initialChildren.has(o))
          batches.push(o);
        if (o instanceof T.Mesh) material.set(o, o.material);
      });
      assert.ok(batches.length);
      for (const angle of [0, 76, 437, 698]) {
        rig.update(scrub(m, frame, angle));
        rig.root.updateMatrixWorld(true);
        const missing = [...source].filter((o) => !o.visible);
        for (const batch of batches)
          for (let i = 0; i < batch.count; i++) {
            const world = new T.Matrix4();
            batch.getMatrixAt(i, world);
            world.premultiply(batch.matrixWorld);
            const index = missing.findIndex(
              (o) =>
                o.geometry === batch.geometry &&
                o.material === batch.material &&
                o.matrixWorld.elements.every(
                  (v, i) => Math.abs(v - world.elements[i]) < 1e-5,
                ),
            );
            assert.ok(index >= 0, batch.name + " at " + angle);
            missing.splice(index, 1);
          }
        assert.equal(missing.length, 0);
      }
      for (const mode of [
        "Thermal",
        electric(m) ? "Field" : id === "alpha" ? "Gas flow" : "Airflow",
      ] as const) {
        const layer = overlay(mode, rig.root, m, p, "Cutaway")!;
        layer.update(frame, p);
        rig.root.traverseVisible((o) => {
          if (
            o instanceof T.Mesh &&
            o.material instanceof T.MeshStandardMaterial
          ) {
            assert.ok(o.material.emissive.toArray().every(Number.isFinite));
          }
        });
        layer.dispose();
        for (const [o, mat] of material) assert.equal(o.material, mat);
      }
      dispose(rig.root);
    },
  );
}
