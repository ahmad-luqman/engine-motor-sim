import { getMachine, controls, piston, type Params } from "./catalog";
export type Setup = { name: string; id: string; p: Params };
export function parseSetup(value: unknown): Setup | undefined {
  if (!value || typeof value !== "object") return;
  const { name, id, p } = value as Setup;
  if (
    typeof name !== "string" ||
    !name.trim() ||
    name.length > 50 ||
    typeof id !== "string" ||
    !p
  )
    return;
  const m = getMachine(id);
  if (id !== m.id) return;
  const valid: Params = {};
  for (const s of controls(m))
    for (const c of s.items) {
      const legacy = s.title === "Materials" || s.title === "Gas exchange";
      const v = legacy && p[c.key] === undefined ? c.value : p[c.key],
        step = (v - c.min) / c.step;
      if (
        !Number.isFinite(v) ||
        v < c.min ||
        v > c.max ||
        Math.abs(step - Math.round(step)) > 1e-7
      )
        return;
      valid[c.key] = v;
    }
  if (piston(m) && p.cut !== undefined) {
    if (!Number.isInteger(p.cut) || p.cut < 0 || p.cut >= 1 << m.n) return;
    valid.cut = p.cut;
  }
  return { name: name.trim(), id, p: valid };
}
