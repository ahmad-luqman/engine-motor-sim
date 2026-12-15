import {
  guideTarget,
  guides,
  toolTargets,
  type GuideId,
  type MachineTool,
} from "./activities";
import type { Machine } from "./catalog";
import {
  libraryFamily,
  matchesQuery,
  simulationLibrary,
  type BenchEntry,
  type LibraryView,
} from "./library";

export type LibraryMode = "Machines" | "Experiments";
export type LibraryFilter = LibraryView | "Guided" | "Workshop" | "Tools";
type Action =
  | { kind: "guide"; id: GuideId }
  | { kind: "tool"; id: MachineTool; machine: Machine }
  | { kind: "collection"; bench: BenchEntry };
export type Activity = {
  name: string;
  question: string;
  family: string;
  target: string;
  here: boolean;
  action: Action;
};

export type Choice = ReturnType<typeof simulationLibrary>["entries"][number];
export type Section = { title: string } & (
  | { kind: "machines"; items: Choice[] }
  | { kind: "activities"; items: Activity[] }
  | { kind: "questions"; items: BenchEntry[] }
);

function activities(benches: readonly BenchEntry[], machine?: Machine) {
  const items: Activity[] = (Object.keys(guides) as GuideId[]).map((id) => {
    const { machine: target, here } = guideTarget(id, machine);
    return {
      ...guides[id],
      family: libraryFamily(target),
      target: target.name,
      here,
      action: { kind: "guide", id },
    };
  });
  const ship = benches.find((b) => b.id === "ship-diesel");
  if (ship)
    items.push({
      name: "Marine collection",
      question:
        "Compare two drives on the same hull or trim a research submersible.",
      target: ship.name,
      family: ship.family,
      here: false,
      action: { kind: "collection", bench: ship },
    });
  for (const { name, question, machine: target, here } of toolTargets(machine))
    items.push({
      name,
      question,
      family: libraryFamily(target),
      target: target.name,
      here,
      action: { kind: "tool", id: name, machine: target },
    });
  return items;
}

// Promote title and ID matches over incidental mentions in a question.
// Matching a lesson's example machine alone is not a request for that lesson.
function rank(query: string, entry: Activity | Choice | BenchEntry) {
  const item = "item" in entry ? entry.item : entry;
  const fields = "id" in item ? [item.name, item.id] : [item.name];
  if (fields.some((t) => t.toLowerCase() === query.toLowerCase())) return 0;
  return matchesQuery(query, ...fields) ? 1 : 2;
}

function orderResults(sections: Section[], query: string) {
  const results = sections.filter(({ items }) => items.length);
  if (query) {
    for (const group of results)
      group.items.sort((a, b) => rank(query, a) - rank(query, b));
    results.sort((a, b) => rank(query, a.items[0]) - rank(query, b.items[0]));
  }
  return results;
}

// The entrances change the starting list. A typed query searches both
// machines and activities until a narrower filter is chosen.
export function discovery(benches: readonly BenchEntry[]) {
  const catalog = simulationLibrary(benches);
  return function browse(
    mode: LibraryMode,
    query: string,
    filter: LibraryFilter,
    family: string,
    current?: Machine | BenchEntry,
  ) {
    const q = query.trim();
    const machines = mode === "Machines";
    const machine = current && "kind" in current ? current : undefined;
    const bench = current && "family" in current ? current : undefined;
    const activitiesOnly = filter === "Guided" || filter === "Tools";
    const lessons =
      activitiesOnly || (filter === "All" && (!machines || q))
        ? activities(benches, machine).filter((item) => {
            if (
              activitiesOnly &&
              (item.action.kind === "tool") !== (filter === "Tools")
            )
              return false;
            return matchesQuery(q, item.name, item.question, item.family);
          })
        : [];
    const entries = activitiesOnly
      ? []
      : catalog
          .search(q, filter === "Workshop" ? "Diagram" : filter)
          .filter((entry) => machines || entry.diagram || q);
    const counts = new Map<string, number>();
    for (const item of [...lessons, ...entries])
      counts.set(item.family, (counts.get(item.family) ?? 0) + 1);
    const groups = [
      { name: "", count: entries.length + lessons.length },
      ...catalog.families
        .filter((name) => counts.has(name) || name === family)
        .map((name) => ({
          name,
          count: counts.get(name) ?? 0,
        })),
    ];
    const selected = (item: { family: string }) =>
      !family || item.family === family;
    const matching = entries.filter(selected);
    const matchedLessons = lessons.filter(selected);
    const choices = matching.filter((entry) => machines || !entry.diagram);
    const questions = machines
      ? []
      : matching.flatMap(({ item }) => ("family" in item ? [item] : []));
    const related = (item: BenchEntry) =>
      machine
        ? item.related === machine.id
        : bench && (item.id === bench.companion || item.companion === bench.id);
    const nearby = questions.filter(related);
    const rest = questions.filter((item) => !related(item));
    const families = Array.from(new Set(rest.map((b) => b.family)));
    const examples = matchedLessons.filter((item) => !item.here);

    const sections = orderResults(
      [
        {
          kind: "machines",
          title: machines && !matchedLessons.length ? "" : "Machines",
          items: choices,
        },
        {
          kind: "activities",
          title: "On your " + machine?.name,
          items: matchedLessons.filter((item) => item.here),
        },
        {
          kind: "questions",
          title: "Related to " + current?.name,
          items: nearby,
        },
        // A bench's own family should be in reach before unrelated examples.
        {
          kind: "questions",
          title: bench?.family ?? "",
          items: rest.filter((item) => item.family === bench?.family),
        },
        {
          kind: "activities",
          title: "Guided examples",
          items: examples.filter(({ action }) => action.kind !== "tool"),
        },
        {
          kind: "activities",
          title: "Tools on other machines",
          items: examples.filter(({ action }) => action.kind === "tool"),
        },
        ...families
          .filter((title) => title !== bench?.family)
          .map((title) => ({
            kind: "questions" as const,
            title,
            items: rest.filter((b) => b.family === title),
          })),
      ],
      q,
    );
    return { groups, count: matchedLessons.length + matching.length, sections };
  };
}
