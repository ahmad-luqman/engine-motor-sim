import benches from "virtual:workshop-catalog";
import { parseLab, resolveLab, type LabLink } from "./sim/workshop/codec";
import type { Bench } from "./sim/workshop/types";

const slices = import.meta.glob<Record<string, Bench[]>>(
  "./sim/workshop/slices/*.ts",
);
export type BenchPageData = {
  link: LabLink;
  marine?: typeof import("./marineCollection");
  error?: string;
};

export async function readBenchLink(hash: string): Promise<BenchPageData> {
  try {
    const target = parseLab(hash);
    const entry = benches.find((b) => b.id === target.id);
    if (!entry) return { link: resolveLab(target) };
    const [group, marine] = await Promise.all([
      slices[`./sim/workshop/slices/${entry.slice}.ts`](),
      entry.family === "Marine" ? import("./marineCollection") : undefined,
    ]);
    const bench = group[entry.slice].find((b) => b.id === target.id);
    return { link: resolveLab(target, bench, group[entry.slice]), marine };
  } catch (e) {
    return {
      link: { p: {}, embed: false },
      error: e instanceof Error ? e.message : String(e),
    };
  }
}
