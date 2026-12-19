import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import {
  defaults,
  getMachine,
  electric,
  turbine,
  space,
  steamEngine,
} from "../src/sim/catalog";
import { initial, scrub } from "../src/sim/bench";
import { motorRig } from "../src/scene/motor";
import { pistonRig } from "../src/scene/piston";
import { rotaryRig } from "../src/scene/rotary";
import { steamRig } from "../src/scene/steam";
import { spaceRig } from "../src/scene/space";
import { jetRig } from "../src/scene/jet";
import { overlay } from "../src/scene/paths";
import { temperatureColor, thermalRange } from "../src/scene/thermal";
import { pumpTrace } from "../src/sim/newcomen";
import { batchRigid } from "../src/scene/batch";
import { shareUnits } from "../src/scene/share";
import { dispose } from "../src/scene/parts";
import { castsShadow, type Lighting } from "../src/scene/lighting";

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
  "solid",
  "liquid",
  "hybrid",
  "resistojet",
  "hall",
  "ion",
  "sail",
  "beam",
  "newcomen",
  "steam",
  "marine",
  "steam-turbine",
]) {
  test(
    id +
      " batching preserves all part transforms and layer changes restore materials",
    () => {
      const m = getMachine(id),
        p = defaults(m),
        frame = initial(m, p);
      const build = steamEngine(m)
        ? steamRig
        : space(m)
          ? spaceRig
          : electric(m)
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
      const shapes: T.Mesh[] = [];
      const material = new Map<T.Mesh, T.Material>();
      rig.root.traverseVisible((o) => {
        if (o instanceof T.InstancedMesh && !initialChildren.has(o))
          batches.push(o);
        else if (o instanceof T.Mesh && !initialChildren.has(o)) shapes.push(o);
        if (o instanceof T.Mesh) material.set(o, o.material);
      });
      assert.ok(batches.length);
      // Visibility right after batching, to find parts that toggle later.
      const shown = new Map<T.Object3D, boolean>();
      rig.root.traverse((o) => shown.set(o, o.visible));
      const holder = new Map<T.Mesh, T.Object3D>();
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
            holder.set(missing[index], batch.parent!);
            missing.splice(index, 1);
          }
        // A merged shape is its sources' world vertices, in order.
        const world = (o: T.Mesh) => {
          const a = o.geometry.attributes.position;
          const v = new T.Vector3();
          return Array.from({ length: a.count }, (_, i) =>
            v.fromBufferAttribute(a, i).applyMatrix4(o.matrixWorld).toArray(),
          ).flat();
        };
        for (const merged of shapes) {
          const all = world(merged);
          let at = 0;
          while (at < all.length) {
            const index = missing.findIndex((o) => {
              if (o.material !== merged.material) return false;
              const part = world(o);
              return part.every((v, i) => Math.abs(v - all[at + i]) < 1e-5);
            });
            assert.ok(index >= 0, merged.name + " at " + angle);
            holder.set(missing[index], merged.parent!);
            at += missing[index].geometry.attributes.position.count * 3;
            missing.splice(index, 1);
          }
        }
        assert.equal(missing.length, 0);
        // A part that hides between a source and its batch would leave the
        // batch drawn. Such parts must set userData.toggles.
        for (const [o, visible] of shown) {
          if (o.visible === visible || o.userData.toggles) continue;
          for (const [mesh, parent] of holder) {
            let up: T.Object3D | null = mesh;
            while (up && up !== parent && up !== o) up = up.parent;
            assert.ok(
              up !== o || o === parent,
              `${o.name || o.type} toggles inside a batch of ${mesh.name}`,
            );
          }
        }
      }
      for (const mode of [
        "Thermal",
        steamEngine(m)
          ? "Steam flow"
          : space(m)
            ? "Particles"
            : electric(m)
              ? "Field"
              : id === "alpha"
                ? "Gas flow"
                : "Airflow",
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

test("fuel cut produces a separate thermal reading on the disabled exhaust runner after batching", () => {
  const m = getMachine("i4"),
    p = { ...defaults(m), cut: 1 },
    f = initial(m, p);
  const rig = pistonRig(m, p, "Assembled");
  batchRigid(rig);
  const layer = overlay("Thermal", rig.root, m, p, "Assembled")!;
  layer.update(f, p);
  const colors = new Map<number, number>();
  rig.root.traverseVisible((o) => {
    if (o.name !== "Exhaust header" || o.userData.cylinder === undefined)
      return;
    o.traverseVisible((t) => {
      if (t instanceof T.Mesh && t.material instanceof T.MeshStandardMaterial)
        colors.set(o.userData.cylinder, t.material.emissive.getHex());
    });
  });
  assert.equal(colors.size, 4);
  assert.notEqual(colors.get(0), colors.get(1));
  assert.equal(colors.get(1), colors.get(3));
  layer.dispose();
  dispose(rig.root);
});

test("steam heat maps follow both piston faces, pump saturation and pressurized return water", () => {
  for (const id of ["newcomen", "steam", "beam", "marine", "steam-turbine"]) {
    const m = getMachine(id),
      p = defaults(m);
    const rig = steamRig(m, p, "Cutaway");
    batchRigid(rig);
    const layer = overlay("Thermal", rig.root, m, p, "Cutaway")!;
    const initialFrame = initial(m, p);
    const s = initialFrame.r.steam!;
    const pump = s.mine && pumpTrace(s.mine);
    const [lo, hi] = thermalRange(m);
    const color = (deg: number) => temperatureColor((deg - lo) / (hi - lo));
    for (const angle of [0, 63, 153, 174, 225, 317, 350]) {
      const frame = scrub(m, initialFrame, angle);
      rig.update(frame);
      layer.update(frame, p);
      const cells: T.MeshStandardMaterial[] = [];
      rig.root.traverseVisible((o) => {
        if (o instanceof T.Mesh && o.userData.steamVolume !== undefined) {
          assert.ok(o.material.visible && o.material.transparent);
          cells.push(o.material);
        }
      });
      const expected = pump
        ? [pump[angle].saturation_C]
        : s.stages.flatMap((stage, i) => {
            const j = (angle + i * 120) % 360;
            return [stage.head[j].temp - 273.15, stage.rear[j].temp - 273.15];
          });
      assert.equal(new Set(cells).size, expected.length);
      assert.deepEqual(
        cells.map((v) => v.emissive),
        expected.map(color),
        id + " at " + angle,
      );
      if (s.closed) {
        const pipe = rig.root.getObjectByName("Feedwater")!;
        let checked = false;
        pipe.traverseVisible((o) => {
          if (
            o instanceof T.Mesh &&
            o.material instanceof T.MeshStandardMaterial
          ) {
            assert.deepEqual(o.material.emissive, color(s.pump.T - 273.15));
            checked = true;
          }
        });
        assert.ok(checked);
      }
    }
    layer.dispose();
    dispose(rig.root);
  }
});

test("each marine gauge reads the matching cylinder inlet after batching", () => {
  const m = getMachine("marine");
  for (const [boiler, backP] of [
    [6, 6],
    [14, 12],
    [22, 40],
  ]) {
    const p = { ...defaults(m), boiler, backP };
    const rig = steamRig(m, p, "Cutaway");
    batchRigid(rig);
    const frame = initial(m, p);
    rig.update(frame);
    ["HP", "IP", "LP"].forEach((name, i) => {
      const dial = rig.root.getObjectByName(name + " inlet gauge")!;
      const hand = dial.children.find((x) => x instanceof T.Group)!;
      const reading = (2.33 - hand.rotation.z) / 4.66;
      assert.ok(reading >= 0 && reading <= 1);
      const pascals = reading * [22, 6, 1.6][i] * 1e5;
      assert.ok(Math.abs(frame.r.steam!.stages[i].inlet.P - pascals) < 1e-6);
    });
    dispose(rig.root);
  }
});

test("the beam winds its two chains through equal and opposite distances", () => {
  const m = getMachine("newcomen"),
    p = defaults(m),
    f = initial(m, p);
  for (const view of ["Cutaway", "Exploded", "Assembled"] as const) {
    const rig = steamRig(m, p, view);
    batchRigid(rig);
    const beam = rig.root.getObjectByName("Arch beam")!;
    const piston = rig.root.getObjectByName("Atmospheric piston")!;
    const pump = rig.root.getObjectByName("Pump rod")!;
    let sum: number | undefined,
      origin = 0,
      beta = 0;
    for (let angle = 0; angle < 360; angle += 5) {
      rig.update(scrub(m, f, angle));
      sum ??= piston.position.y + pump.position.y;
      if (!angle) {
        origin = piston.position.y;
        beta = beam.rotation.z;
      }
      assert.ok(Math.abs(sum - piston.position.y - pump.position.y) < 1e-9);
      assert.ok(
        Math.abs(
          piston.position.y -
            origin +
            pump.position.x * (beam.rotation.z - beta),
        ) < 1e-9,
      );
      for (const name of ["Piston chain", "Pump chain"]) {
        const chain = rig.root.getObjectByName(name) as T.InstancedMesh;
        assert.ok(chain.instanceMatrix.array.every(Number.isFinite));
      }
    }
    dispose(rig.root);
  }
});

test("shadow casters thin out from Ultra to Fast and keep large parts", () => {
  const casters = (q: Lighting["quality"]) =>
    [0.001, 0.015, 0.025, 0.2].filter((size) => castsShadow(size, q));
  assert.deepEqual(casters("Ultra"), [0.001, 0.015, 0.025, 0.2]);
  assert.deepEqual(casters("High"), [0.025, 0.2]);
  assert.deepEqual(casters("Fast"), [0.2]);
});

test("repeated cylinder parts share one draw that follows the originals", () => {
  const drawn = (root: T.Object3D) => {
    let n = 0;
    root.traverseVisible((o) => {
      if (o instanceof T.Mesh) n++;
    });
    return n;
  };
  for (const id of ["v12", "i4", "flat"]) {
    const m = getMachine(id),
      p = defaults(m),
      rig = pistonRig(m, p, "Cutaway");
    batchRigid(rig);
    const before = drawn(rig.root);
    const sharing = shareUnits(rig)!;
    rig.update(scrub(m, initial(m, p), 137));
    const after = drawn(rig.root);
    // The more cylinders, the more there is to share.
    assert.ok(
      after < before * (m.n >= 12 ? 0.35 : 0.7),
      `${id}: ${before} → ${after}`,
    );
    // Every instance sits where its hidden original is.
    rig.root.updateMatrixWorld(true);
    const a = new T.Matrix4(),
      b = new T.Matrix4();
    let checked = 0;
    rig.root.traverse((o) => {
      if (!(o instanceof T.InstancedMesh) || !o.userData.sharedFrom) return;
      const from: T.Mesh = o.userData.sharedFrom;
      assert.equal(from.visible, false);
      if (from instanceof T.InstancedMesh) return;
      o.getMatrixAt(0, a);
      // The shared draw's own transform (a mirror for one bank) comes first.
      b.multiplyMatrices(o.matrixWorld, a);
      a.copy(from.matrixWorld);
      a.elements.forEach((v, i) =>
        assert.ok(Math.abs(v - b.elements[i]) < 1e-6, `${id} ${o.name}`),
      );
      checked++;
    });
    assert.ok(checked > 0, id);
    // Switching sharing off shows the originals again.
    sharing.set(false);
    assert.equal(drawn(rig.root) - before, 0, id);
    dispose(rig.root);
  }
});

test("a selected part leaves the other instances animated and pickable", () => {
  const root = new T.Group(),
    geometry = new T.BoxGeometry(),
    metal = new T.MeshStandardMaterial();
  // Two bolt circles, each already instanced by the rigid batcher.
  const [left, right] = [0, 1].map((cylinder) => {
    const parent = new T.Group();
    parent.userData.cylinder = cylinder;
    parent.position.x = cylinder * 3;
    const bolts = new T.InstancedMesh(geometry, metal, 2);
    bolts.setMatrixAt(1, new T.Matrix4().makeTranslation(0, 2, 0));
    parent.add(bolts);
    root.add(parent);
    return bolts;
  });
  const rig = {
    root,
    labels: new Map(),
    focus: new T.Vector3(),
    size: 5,
    update: () => {
      right.position.x += 1;
    },
  };
  const sharing = shareUnits(rig)!;
  const batch = root.children.find(
    (o) => o.userData.sharedFrom === left,
  ) as T.InstancedMesh;
  const matrix = new T.Matrix4();
  const instance = (i: number) => {
    batch.getMatrixAt(i, matrix);
    return matrix;
  };
  assert.equal(batch.count, 4);
  sharing.set(true, new Map([[left, metal]]));
  rig.update();
  assert.ok(left.visible && !left.userData.sharedOriginal);
  assert.ok(batch.visible && !right.visible && right.userData.sharedOriginal);
  assert.equal(instance(0).getMaxScaleOnAxis(), 0);
  assert.equal(instance(1).getMaxScaleOnAxis(), 0);
  assert.equal(instance(2).elements[12], 4);
  assert.equal(instance(3).elements[13], 2);
  const ray = new T.Raycaster(new T.Vector3(4, 2, 5), new T.Vector3(0, 0, -1));
  const hits = ray.intersectObject(root);
  assert.ok(hits.length && hits.every((hit) => hit.object === right));

  sharing.set(true, new Map([[right, metal]]));
  assert.ok(!left.visible && right.visible);
  assert.equal(instance(0).getMaxScaleOnAxis(), 1);
  assert.equal(instance(3).getMaxScaleOnAxis(), 0);
  sharing.set(true);
  assert.ok(!left.visible && !right.visible);
  assert.equal(instance(3).getMaxScaleOnAxis(), 1);
  right.parent!.visible = false;
  rig.update();
  assert.equal(instance(3).getMaxScaleOnAxis(), 0);
  assert.equal(instance(0).getMaxScaleOnAxis(), 1);
  dispose(root);
});

test("overlays share uniform finishes and keep each port's live temperature", () => {
  const m = getMachine("i4"),
    p = defaults(m),
    rig = pistonRig(m, p, "Cutaway");
  batchRigid(rig);
  const sharing = shareUnits(rig)!;
  const batches = rig.root.children.filter(
    (o): o is T.InstancedMesh =>
      o instanceof T.InstancedMesh && !!o.userData.sharedFrom,
  );
  const original = (o: T.InstancedMesh): T.Mesh => o.userData.sharedFrom;
  const named = (name: string) =>
    batches.find(
      (o) => (original(o).name || original(o).parent!.name) === name,
    )!;
  const intake = named("Intake runner"),
    exhaust = named("Exhaust header");
  const studio = batches.map((o) => o.material);

  const heat = overlay("Thermal", rig.root, m, p, "Cutaway")!;
  // Without support for the mixed group, only its originals come back.
  sharing.set(true);
  assert.ok(intake.visible && !original(intake).visible);
  assert.equal(intake.material, original(intake).material);
  assert.ok(!exhaust.visible && original(exhaust).visible);

  sharing.set(true, undefined, heat.tint);
  assert.ok(exhaust.visible && !original(exhaust).visible);
  const ports = (cut: number) => {
    const q = { ...p, cut },
      f = initial(m, q);
    rig.update(f);
    heat.update(f, q);
    return Array.from({ length: exhaust.count }, (_, i) => {
      const color = new T.Color();
      exhaust.getColorAt(i, color);
      return color.getHex();
    });
  };
  // The initially identical readings must be able to diverge without
  // rebuilding the rig or changing overlays.
  assert.equal(new Set(ports(0)).size, 1);
  const cut = ports(1);
  assert.equal(new Set(cut).size, 2);
  assert.equal(
    cut[0],
    (original(exhaust).material as T.MeshStandardMaterial).emissive.getHex(),
  );
  assert.equal(intake.instanceColor, null);
  const port = original(exhaust);
  const sensor = port.material as T.MeshStandardMaterial;
  port.material = sensor.clone();
  sharing.set(true, new Map([[port, sensor]]), heat.tint);
  assert.ok(port.visible && exhaust.visible && intake.visible);
  const next = ports(2);
  assert.equal(next[1], cut[0]);
  assert.equal(next[0], cut[1]);
  port.material.dispose();
  port.material = sensor;
  sharing.set(true, undefined, heat.tint);
  assert.ok(!port.visible && exhaust.visible);

  let disposed = false;
  exhaust.addEventListener("dispose", () => (disposed = true));
  heat.dispose();
  assert.ok(!disposed, "the next overlay still needs the instance matrices");
  assert.ok(exhaust.instanceColor!.array.every((v) => v === 1));

  const flow = overlay("Airflow", rig.root, m, p, "Cutaway")!;
  sharing.set(true);
  for (const [i, batch] of batches.entries()) {
    assert.ok(batch.visible && !original(batch).visible);
    assert.equal(batch.material, original(batch).material);
    assert.notEqual(batch.material, studio[i]);
  }
  const mesh = original(intake);
  const dimmed = mesh.material as T.MeshStandardMaterial;
  mesh.material = dimmed.clone();
  sharing.set(true, new Map([[mesh, dimmed]]));
  assert.ok(mesh.visible && intake.visible && exhaust.visible);
  assert.equal(intake.material, dimmed);
  mesh.material.dispose();
  mesh.material = dimmed;
  flow.dispose();
  sharing.set(true);
  for (const [i, batch] of batches.entries()) {
    assert.ok(batch.visible && !original(batch).visible);
    assert.equal(batch.material, studio[i]);
  }
  dispose(rig.root);
  assert.ok(disposed);
});
