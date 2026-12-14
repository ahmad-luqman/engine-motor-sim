import { numeric } from "../setup";
import { isLabLink, labPrefix } from "./link";
import { validateBench } from "./report";
import { benchDefaults, type Bench, type Params } from "./types";

export type LabLink = { bench?: Bench; p: Params; embed: boolean };

export function parseLab(fragment: string) {
  if (fragment.length > 4096) throw Error("Workshop link is too long.");
  if (!isLabLink(fragment)) throw Error("Not a workshop link.");
  const rest = fragment.slice(labPrefix.length + 1);
  const at = rest.indexOf("?");
  const id = at < 0 ? rest : rest.slice(0, at);
  if (rest && !id) throw Error("Unknown workshop bench.");
  return { id, search: at < 0 ? undefined : rest.slice(at + 1) };
}

export function resolveLab(
  { id, search }: ReturnType<typeof parseLab>,
  bench?: Bench,
): LabLink {
  if (!id) return { p: {}, embed: false };
  if (!bench || bench.id !== id) throw Error("Unknown workshop bench: " + id);
  const p = benchDefaults(bench);
  let embed = false;
  if (search !== undefined) {
    const query = new URLSearchParams(search);
    const keys = new Set<string>();
    if (query.get("v") !== "1")
      throw Error("Unsupported or missing workshop link version.");
    for (const [key, value] of query) {
      if (keys.has(key)) throw Error("Duplicate key " + key);
      keys.add(key);
      if (key === "v") continue;
      if (key === "embed") {
        if (value !== "1") throw Error("Use embed=1.");
        embed = true;
      } else if (Object.hasOwn(p, key)) p[key] = numeric(key, value);
      else throw Error("Unknown parameter " + key);
    }
  }
  return { bench, p: validateBench(bench, p), embed };
}

export function encodeLab(b: Bench, p: Params, embed = false) {
  const query = new URLSearchParams({ v: "1" });
  for (const [key, value] of Object.entries(validateBench(b, p)))
    query.set(key, String(value));
  if (embed) query.set("embed", "1");
  return `${labPrefix}/${b.id}?${query}`;
}
