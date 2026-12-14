import { useEffect, useMemo } from "react";
import { ArrowRight, Ship, Waves, Zap } from "lucide-react";
import { encodeLab } from "./sim/workshop/codec";
import { marine } from "./sim/workshop/slices/marine";
import { benchDefaults, type Bench, type Params } from "./sim/workshop/types";
import { shipDieselPoint } from "./sim/workshop/marine/diesel";
import { shipPower } from "./sim/workshop/marine/electricShip";
import { researchDive } from "./sim/workshop/marine/submersible";
import { fmt } from "./widgets";

const vessels = [
  { name: "Ship diesel", Icon: Ship },
  { name: "Research sub", Icon: Waves },
  { name: "Nuclear-electric", Icon: Zap },
];

// Preserve vessel-specific edits during a tour. Every destination is a
// complete, independently shareable link including the common settings.
export type MarineMemory = Record<string, Params>;
export function transfer(to: Bench, p: Params, memory: MarineMemory) {
  const next = { ...benchDefaults(to), ...memory[to.id] };
  for (const key of ["density", "pitch", "fouling", "rpm"])
    if (key in p && key in next) next[key] = p[key];
  return next;
}

export function vesselLink(
  id: string,
  bench: Bench,
  p: Params,
  memory: MarineMemory,
) {
  const to = marine.find((b) => b.id === id)!;
  return encodeLab(to, to === bench ? p : transfer(to, p, memory));
}

type Cruise = {
  bench: Bench;
  p: Params;
  memory: MarineMemory;
};

export function MarineNav({ bench, p, memory }: Cruise) {
  useEffect(() => {
    memory[bench.id] = p;
    // A visit to the submersible preserves the last surface conditions.
    if ("rpm" in p) {
      const other = marine.find(
        (b) => b !== bench && b.id !== "research-submersible",
      )!;
      memory[other.id] = transfer(other, p, memory);
    }
  }, [bench, p, memory]);
  return (
    <nav className="vesselTabs" aria-label="Marine collection">
      {marine.map((b, i) => {
        const { name, Icon } = vessels[i];
        return (
          <a
            key={b.id}
            aria-current={bench === b ? "page" : undefined}
            href={vesselLink(b.id, bench, p, memory)}
          >
            <Icon />
            {name}
          </a>
        );
      })}
    </nav>
  );
}

export function MarineComparison({
  bench,
  p,
  memory,
  trim,
}: Cruise & { trim: (value: number) => void }) {
  const study = useMemo(() => {
    if (bench.id === "research-submersible") {
      const now = researchDive(p);
      const neutral = researchDive({ ...p, ballast: now.neutral });
      return { kind: "trim" as const, now, neutral };
    }
    const dieselSettings =
      bench === marine[0] ? p : transfer(marine[0], p, memory);
    const electricSettings =
      bench === marine[2] ? p : transfer(marine[2], p, memory);
    const diesel = shipDieselPoint(dieselSettings);
    const electric = shipPower(electricSettings);
    return {
      kind: "ships" as const,
      diesel,
      electric,
      dieselSettings,
      electricSettings,
    };
  }, [bench, p, memory]);
  if (study.kind === "trim") {
    const { now, neutral } = study;
    return (
      <section className="shipStudy trimStudy">
        <div>
          <h3>Neutral trim at {now.neutral} kg</h3>
          <p>
            {now.hover_W > 0
              ? `Trim to save ${fmt(now.hover_W / 1000, 2)} kW and gain ${fmt(neutral.hours - now.hours, 2)} h on station.`
              : "The vertical thrusters are idle. Try fresh water or change the ballast to see the cost of holding depth."}
          </p>
        </div>
        <button disabled={!now.hover_W} onClick={() => trim(now.neutral)}>
          {now.hover_W ? "Trim to neutral" : "Balanced"}
        </button>
      </section>
    );
  }
  return (
    <section className="shipStudy">
      <h3>Same hull and propeller</h3>
      <p>
        {study.dieselSettings.rack}% rack limit · {study.electricSettings.heat}{" "}
        MW heat budget · {study.electricSettings.hotel} kW services
      </p>
      <table>
        <thead>
          <tr>
            <th>Drive</th>
            <th>Actual rpm</th>
            <th>Shaft MW</th>
            <th>Speed</th>
          </tr>
        </thead>
        <tbody>
          {[study.diesel, study.electric].map((r, i) => {
            const other = marine[i * 2];
            return (
              <tr key={other.id} className={bench === other ? "selected" : ""}>
                <th scope="row">
                  {bench === other ? (
                    vessels[i * 2].name
                  ) : (
                    <a href={encodeLab(other, transfer(other, p, memory))}>
                      {vessels[i * 2].name}
                      <ArrowRight />
                    </a>
                  )}
                </th>
                <td>{fmt(r.rpm, 1)}</td>
                <td>{fmt(r.shaft_W / 1e6, 2)}</td>
                <td>{fmt(r.knots, 2)} kn</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p>
        {study.diesel.limited || study.electric.limited
          ? "A drive has reached its power limit. Try a lower pitch to recover shaft speed."
          : "Both drives meet the requested speed. Raise rpm or pitch to see which drive reaches its limit first."}
      </p>
    </section>
  );
}
