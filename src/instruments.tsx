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
  const items = [
    {
      name: generation ? "Electrical return" : "Shaft output",
      value: Math.max(0, generation ? -r.input : r.power),
    },
    { name: "Copper loss", value: copper },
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
            {name} · {fmt(value)} W
          </span>
        ))}
      </div>
      <p>
        {generation
          ? "The load drives the shaft. Electrical return requires net export at the terminals."
          : "The electrical drive supplies shaft output, winding heat and mechanical losses."}{" "}
        These readings exclude changes in stored magnetic energy.
      </p>
    </div>
  );
}
