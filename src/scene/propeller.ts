import * as T from "three";
import { kit, type Parent } from "./parts";
export function propeller(parent: Parent, x: number, r: number, n: number) {
  const { group, cyl, box, black, al, brass, red, repeat, mesh } = kit();
  const hub = group(parent, "Propeller", x);
  cyl(hub, al, 0.29, 0.63, 0, 0, 0, "x");
  mesh(hub, new T.ConeGeometry(0.29, 0.51, 48), al, 0.558).rotation.z =
    -Math.PI / 2;
  repeat(n, (t) => {
    const g = group(hub, "");
    g.rotation.x = t;
    cyl(g, brass, 0.116, 0.35, 0, 0.31);
    box(g, black, 0.1, r - 0.4, 0.32, 0, (r + 0.4) / 2, 0, 0.048).rotation.y =
      0.47;
    box(g, red, 0.105, 0.122, 0.325, 0, r - 0.122, 0, 0.02).rotation.y = 0.47;
  });
  return hub;
}
