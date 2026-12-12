import type { Frame } from "./sim/bench";
import { fmt, colors } from "./widgets";
export function Instrument({ f }: { f: Frame }) {
  const r = f.r,
    stations = r.stations;
  if (stations) {
    const maxP = Math.max(...stations.map((s) => s.pressure)),
      maxT = Math.max(...stations.map((s) => s.temp));
    return (
      <div className="instrument">
        <h3>Core gas path</h3>
        <div className="station">
          <span>Station</span>
          <span>Pressure · kPa</span>
          <span>Temperature · K</span>
        </div>
        {stations.map(({ label, temp, pressure }) => (
          <div className="station" key={label}>
            <span>{label}</span>
            <b>
              {fmt(pressure / 1000)}
              <i
                style={{
                  width: (100 * pressure) / maxP + "%",
                  background: colors[1],
                }}
              />
            </b>
            <b>
              {fmt(temp, 0)}
              <i
                style={{
                  width: (100 * temp) / maxT + "%",
                  background: colors[0],
                }}
              />
            </b>
          </div>
        ))}
        <p>
          Ambient and exit values are static. Internal stations use total
          pressure and temperature. Bars are scaled to the maximum in each
          column.
          {!r.fuel &&
            " Downstream flow is unavailable at this operating point."}
        </p>
      </div>
    );
  }
  const copper = r.heat,
    drag = r.details.find(([s]) => s === "Mechanical loss")?.[1] ?? 0;
  const generation = r.power < 0;
  const items = r.steam
    ? [
        {
          name: r.steam.mine ? "Hydraulic output" : "Shaft output",
          value: r.power,
        },
        {
          name: r.steam.mine
            ? "Warm drain"
            : r.steam.closed
              ? "Condenser"
              : "Exhaust",
          value: r.steam.rejected,
        },
        { name: "Mechanical loss", value: r.steam.loss },
      ]
    : [
        {
          name: generation ? "Electrical return" : "Shaft output",
          value: Math.max(0, generation ? -r.input : r.power),
        },
        { name: "Winding loss", value: copper },
        { name: "Mechanical loss", value: drag },
      ];
  const total = items.reduce((a, b) => a + b.value, 0);
  return (
    <div className="instrument">
      <h3>Power balance</h3>
      <div className="powerbar">
        {items.map(({ name, value }, i) => (
          <i
            key={name}
            style={{
              background: colors[i],
              width: (total ? (100 * value) / total : 0) + "%",
            }}
          />
        ))}
      </div>
      <div className="legend">
        {items.map(({ name, value }, i) => (
          <span key={name} style={{ color: colors[i] }}>
            {name} ·{" "}
            {r.steam ? fmt(value / 1000, 2) + " kW" : fmt(value) + " W"}
          </span>
        ))}
      </div>
      <p>
        {r.steam?.mine
          ? "The boiler supplies heat. Water carries away most of that energy in the warm drain. Pump and linkage losses reduce the usable lift."
          : r.steam
            ? "Total input includes heat delivered to the water and the external pump drive. This bar shows where that energy goes."
            : generation
              ? "The load drives the shaft. Electrical return requires net export at the terminals."
              : "The electrical drive supplies shaft output, winding heat and mechanical losses."}{" "}
        {!r.steam &&
          "These readings exclude changes in stored magnetic energy."}
      </p>
    </div>
  );
}
export function Composition({ f }: { f: Frame }) {
  const gas = f.r.exhaust;
  if (!gas) return null;
  const species = [
    ["N₂", gas.nitrogen, "#91a1b9"],
    ["O₂", gas.oxygen, colors[3]],
    ["CO₂", gas.co2, colors[2]],
    ["H₂O", gas.water, colors[1]],
    ["Fuel", gas.unburned, colors[0]],
  ] as const;
  const total = Object.values(gas).reduce((a, b) => a + b, 0);
  if (total <= 0) return <p>There is no exhaust flow at zero speed.</p>;
  return (
    <section className="instrument">
      <h3>Ideal exhaust · {fmt(total * 1000, 2)} g/s</h3>
      <div className="powerbar">
        {species.map(([label, v, color]) => (
          <i
            key={label}
            style={{ width: (100 * v) / total + "%", background: color }}
          />
        ))}
      </div>
      <div className="legend">
        {species.map(([label, v, color]) => (
          <span key={label} style={{ color }}>
            {label} {fmt((100 * v) / total, 2)}%
          </span>
        ))}
      </div>
      <p>
        Wet mass fractions include water and unreacted fuel. Rich mixtures leave
        fuel behind. Lean mixtures leave oxygen. Air from disabled cylinders is
        included downstream.
      </p>
    </section>
  );
}
