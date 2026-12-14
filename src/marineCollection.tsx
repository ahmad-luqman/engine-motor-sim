import { useMemo } from "react";
import { ArrowRight, Ship, Waves, Zap } from "lucide-react";
import { encodeVessel, vesselSettings } from "./sim/workshop/codec";
import { marine } from "./sim/workshop/slices/marine";
import type { Bench, Params } from "./sim/workshop/types";
import { shipDieselPoint } from "./sim/workshop/marine/diesel";
import { shipPower } from "./sim/workshop/marine/electricShip";
import { researchDive } from "./sim/workshop/marine/submersible";
import { fmt } from "./widgets";

const vessels = [
  { name: "Ship diesel", Icon: Ship },
  { name: "Research sub", Icon: Waves },
  { name: "Nuclear-electric", Icon: Zap },
];

export function vesselLink(
  id: string,
  settings: Params,
  model: boolean,
  embed = false,
) {
  return encodeVessel(marine, id, settings, model, embed);
}

type Cruise = { bench: Bench; href: (id: string) => string };

export function MarineNav({ bench, href }: Cruise) {
  return (
    <nav className="vesselTabs" aria-label="Marine collection">
      {marine.map((b, i) => {
        const { name, Icon } = vessels[i];
        return (
          <a
            key={b.id}
            aria-current={bench === b ? "page" : undefined}
            href={href(b.id)}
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
  href,
  trim,
}: Cruise & { p: Params; trim: (value: number) => void }) {
  const study = useMemo(() => {
    if (bench.id === "research-submersible") {
      const now = researchDive(p);
      const neutral = researchDive({ ...p, ballast: now.neutral });
      return { kind: "trim" as const, now, neutral };
    }
    const dieselSettings = vesselSettings(marine[0], p);
    const electricSettings = vesselSettings(marine[2], p);
    const diesel = shipDieselPoint(dieselSettings);
    const electric = shipPower(electricSettings);
    return {
      kind: "ships" as const,
      diesel,
      electric,
      dieselSettings,
      electricSettings,
    };
  }, [bench, p]);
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
                    <a href={href(other.id)}>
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
