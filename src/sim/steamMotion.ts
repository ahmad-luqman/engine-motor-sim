import { mod, rad } from "./common";
import type { Machine } from "./catalog";

// Geometry is normalized to the scene. Both the indicator calculation
// and the mesh linkage use the same dimensionless piston travel.
export function crosshead(angle: number, r: number, rod: number) {
  const a = angle * rad,
    side = r * Math.sin(a),
    along = r * Math.cos(a);
  const pin = along + Math.sqrt(rod * rod - side * side);
  return { along, side, pin, travel: (r + rod - pin) / (2 * r) };
}
export const beamSize = {
  span: 1.84,
  pivot: 1.28,
  axle: -0.71,
  r: 0.49,
  link: 0.373,
  rod: 1.99,
};
function rocker(angle: number) {
  const { span, pivot, axle, r, link, rod } = beamSize;
  const a = angle * rad;
  const x = span + r * Math.sin(a),
    y = axle + r * Math.cos(a);
  const d = Math.hypot(x, y - pivot);
  // Intersection of the beam-tip circle and the crank-pin rod circle.
  const beta =
    Math.atan2(y - pivot, x) +
    Math.acos((d * d + span * span - rod * rod) / (2 * d * span));
  const dx = span * Math.cos(beta),
    dy = span * Math.sin(beta);
  const slide = pivot - dy - Math.sqrt(link * link - (span - dx) ** 2);
  return { x, y, beta, dx, dy, slide };
}
// The rocker is slightly asymmetric. Locate both dead centres instead
// of switching the admission valves at assumed crank quadrants.
function extremum(centre: number, sign: number) {
  let a = centre - 25,
    b = centre + 25;
  for (let i = 0; i < 52; i++) {
    const u = (2 * a + b) / 3,
      v = (a + 2 * b) / 3;
    if (sign * rocker(u).slide < sign * rocker(v).slide) b = v;
    else a = u;
  }
  const angle = (a + b) / 2;
  return { angle, height: rocker(angle).slide };
}
const bottom = extremum(0, 1),
  top = extremum(180, -1);
export const beamStroke = top.height - bottom.height,
  beamMiddle = (bottom.height + top.height) / 2;
export function beamMotion(angle: number) {
  const v = rocker(angle + bottom.angle);
  return {
    ...v,
    travel: (v.slide - bottom.height) / (top.height - bottom.height),
    opening: mod(angle, 360) < top.angle - bottom.angle,
  };
}
export function steamTravel(m: Machine, angle: number) {
  if (m.kind === "beam") return beamMotion(angle);
  const v =
    m.kind === "marine"
      ? crosshead(angle, 0.367, 1.134)
      : crosshead(angle, 0.5, 1.95);
  return { travel: v.travel, opening: mod(angle, 360) < 180 };
}
