import { useEffect, useRef, useState } from "react";
import {
  Activity,
  Box,
  Droplets,
  Fan,
  Flame,
  LayoutGrid,
  RotateCcw,
  Search,
  Ship,
  Spline,
  Unplug,
  Wind,
  Zap,
  type LucideIcon,
} from "lucide-react";
import benches from "virtual:workshop-catalog";
import type { Machine } from "./sim/catalog";
import {
  simulationLibrary,
  type LibraryView,
  type BenchEntry,
} from "./sim/library";
import type { Family } from "./sim/workshop/types";
import { MachineIcon } from "./widgets";
import "./library.css";

const catalog = simulationLibrary(benches);
const icons: Record<Family, LucideIcon> = {
  Pumps: Droplets,
  "Turbines and compressors": Fan,
  "Motors and drives": Zap,
  "Heat engines and cycles": Flame,
  Propulsion: Wind,
  "Power systems": Unplug,
  Marine: Ship,
  Diagnosis: Activity,
};
function BenchIcon({ item }: { item: BenchEntry }) {
  const Icon = icons[item.family];
  return <Icon />;
}

const views = [
  ["All", LayoutGrid],
  ["3D", Box],
  ["Diagram", Spline],
] as const;

export default function Library({
  current,
  choose,
  openBench,
  build,
}: {
  current?: string;
  choose: (machine: Machine) => void;
  openBench: (bench: BenchEntry, view: LibraryView) => void;
  build: () => void;
}) {
  const [family, setFamily] = useState("");
  const [view, setView] = useState<LibraryView>("All");
  const [query, setQuery] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const results = useRef<HTMLDivElement>(null);
  const matches = catalog.search(query, view);
  const filtered = family
    ? matches.filter((e) => e.family === family)
    : matches;
  const groups = ["", ...catalog.families].map((name) => ({
    name,
    count: name
      ? matches.filter((e) => e.family === name).length
      : matches.length,
  }));
  useEffect(() => {
    if (matchMedia("(pointer: fine)").matches) input.current?.focus();
  }, []);
  useEffect(() => {
    if (view === "All" && !family && !query && current)
      results.current
        ?.querySelector("[aria-current]")
        ?.scrollIntoView({ block: "center" });
    else results.current?.scrollTo(0, 0);
  }, [view, family, query, current]);
  function select(item: Machine | BenchEntry) {
    if ("family" in item) openBench(item, view);
    else choose(item);
  }
  function reset() {
    setView("All");
    setFamily("");
    setQuery("");
    input.current?.focus();
  }
  return (
    <div className="library">
      <div className="libraryTools">
        <div className="machineSearch">
          <Search />
          <input
            ref={input}
            type="search"
            placeholder="Name, family or ID"
            aria-label="Search machines"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === "Enter" && filtered.length === 1) {
                // Closing restores focus to the opener. Don't activate it again.
                e.preventDefault();
                select(filtered[0].item);
              }
              if (e.key === "ArrowDown") {
                e.preventDefault();
                results.current?.querySelector("button")?.focus();
              }
            }}
          />
          <output>
            {filtered.length} of {catalog.entries.length}
          </output>
        </div>
        <div className="libraryViews" role="group" aria-label="View type">
          {views.map(([name, Icon]) => (
            <button
              key={name}
              aria-pressed={view === name}
              onClick={() => setView(name)}
            >
              <Icon />
              {name}
            </button>
          ))}
        </div>
        <button className="primary build" onClick={build}>
          Build engine
        </button>
        <select
          aria-label="Machine family"
          value={family}
          onChange={(e) => setFamily(e.target.value)}
        >
          {groups.map(({ name, count }) => (
            <option key={name} value={name} disabled={!!name && count === 0}>
              {name || "All families"} ({count})
            </option>
          ))}
        </select>
      </div>
      <div className="libraryBody">
        <div
          className="libraryFamilies"
          role="group"
          aria-label="Machine family"
        >
          {groups.map(({ name, count }) => (
            <button
              key={name}
              aria-pressed={family === name}
              disabled={!!name && count === 0}
              onClick={() => setFamily(name)}
            >
              {name || "All families"}
              <span aria-hidden="true">{count}</span>
            </button>
          ))}
        </div>
        <div className="choices" ref={results}>
          {!filtered.length && (
            <div className="noMachines">
              No matching machines.
              <button className="text" onClick={reset}>
                <RotateCcw />
                Reset search
              </button>
            </div>
          )}
          {filtered.map(({ item, model, diagram, family: label }) => (
            <button
              key={item.id}
              data-machine={item.id}
              className={item.id === current ? "selected" : ""}
              aria-current={item.id === current || undefined}
              onClick={() => select(item)}
            >
              {"kind" in item ? (
                <MachineIcon m={item} />
              ) : (
                <BenchIcon item={item} />
              )}
              <span>
                {item.name}
                <small>
                  {label}{" "}
                  <b>{model ? (diagram ? "3D + diagram" : "3D") : "Diagram"}</b>
                </small>
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
