import { useState } from "react";
import { ChevronRight, Download, ScanLine, Waves } from "lucide-react";
import { pumpMotion, pumpTrace, type MinePump } from "./sim/newcomen";
import type { Frame } from "./sim/bench";
import { colors, fmt, csv } from "./widgets";
import { Plot } from "./pages";
import { Range } from "./range";
import { mod } from "./sim/common";
import type { SteamInspect } from "./steamData";

export function PumpPanel({ f, open }: { f: Frame; open: () => void }) {
  const s = f.r.steam!;
  const a = s.mine!;
  const stroke = pumpMotion(a, f.angle);
  return (
    <section className="steamPanel">
      <h3>
        <Waves />
        Pump cycle<span>{a.rate} cycles/min</span>
      </h3>
      <button className="compareMaterials" onClick={open}>
        Explore steam <ChevronRight />
      </button>
      <div className="steamPair">
        {["Admission", "After spray"].map((label, i) => {
          const w = i ? s.outlet : s.inlet;
          return (
            <div key={i}>
              {label}
              <strong style={{ color: colors[i] }}>
                {fmt(w.T - 273.15)}°C
              </strong>
              <span>{fmt(w.P / 1000)} kPa</span>
            </div>
          );
        })}
      </div>
      <div className="strokeRead">
        <div>
          <strong>{stroke.phase}</strong>
          <b>{fmt(stroke.pressure / 1000)} kPa</b>
        </div>
        <div className="strokeLine">
          <i
            style={{ width: stroke.height * 100 + "%", background: colors[0] }}
          />
          <i style={{ background: colors[1] }} />
        </div>
        <div>
          <span>Piston · {fmt(stroke.height * 100, 0)}%</span>
          <span>Pump · {fmt((1 - stroke.height) * 100, 0)}%</span>
        </div>
      </div>
      <p>
        When the steam condenses, air pushes the piston down. The other end of
        the beam lifts the pump rod.
      </p>
      <dl className="scienceRows">
        {(
          [
            ["Water per cycle", a.delivery * 1000, "L"],
            ["Mean delivery", (a.delivery * 1000 * a.rate) / 60, "L/s"],
            ["Mean lift power", s.net / 1000, "kW"],
            ["Steam use", s.mass * 3600, "kg/h"],
            ["Injection water", a.injection, "kg/cycle"],
            ["Wall reheating", a.reheating / 1000, "kJ/cycle"],
            ["Heat delivered", s.boiler / 1000, "kW"],
            ["Efficiency", f.r.efficiency * 100, "%"],
          ] as const
        ).map(([label, v, unit]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>
              {fmt(v, 2)} <small>{unit}</small>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

const events = [
  [
    72,
    "Gravity lowers the heavy pump rod. Steam enters below the rising piston at approximately atmospheric pressure.",
  ],
  [
    162,
    "Cool water condenses steam inside the cylinder. The piston waits at the top as the pressure below it falls.",
  ],
  [
    255,
    "Outside air pushes down on the piston. The beam lifts the pump rod and the raised water leaves the spout.",
  ],
  [
    346,
    "Warm condensate and injection water drain away. Admitting steam equalizes the pressure for the next stroke.",
  ],
] as const;
export function PumpStroke({
  a,
  angle,
  inspect,
}: {
  a: MinePump;
  angle: number;
  inspect: SteamInspect;
}) {
  const [index, seek] = useState(Math.floor(mod(angle, 360)));
  const [metric, set] = useState("Pressure");
  const rows = pumpTrace(a);
  const row = rows[index];
  const event = events.find(([x]) => rows[x].event === row.event)!;
  const pv = metric === "Indicator",
    thermal = metric === "Saturation",
    motion = metric === "Travel",
    flow = metric === "Delivery";
  const series = motion
    ? [
        rows.map((v, i) => ({ x: i, y: v.piston_m })),
        rows.map((v, i) => ({ x: i, y: v.pump_m })),
      ]
    : [
        rows.map((v, i) => ({
          x: pv ? v.volume_L : i,
          y: flow ? v.delivery_L_s : thermal ? v.saturation_C : v.pressure_kPa,
        })),
      ];
  if (pv) series[0].push(series[0][0]);
  return (
    <div className="pumpStroke">
      <div className="pumpEvents">
        {events.map(([x], i) => (
          <button
            key={i}
            className={rows[x].event === row.event ? "selected" : ""}
            onClick={() => seek(x)}
          >
            <span aria-hidden="true">0{i + 1}</span>
            {rows[x].event}
          </button>
        ))}
      </div>
      <p>{event[1]}</p>
      <div className="chartControls">
        <div className="pills">
          {["Pressure", "Indicator", "Saturation", "Travel", "Delivery"].map(
            (x) => (
              <button
                key={x}
                className={metric === x ? "selected" : ""}
                onClick={() => set(x)}
              >
                {x}
              </button>
            ),
          )}
        </div>
      </div>
      <div className="legend">
        <b>
          {index}° · {fmt(row.time_s, 2)} s
        </b>
        <span style={{ color: colors[0] }}>
          {motion
            ? "Piston · " + fmt(row.piston_m, 2) + " m"
            : flow
              ? fmt(row.delivery_L_s, 2) + " L/s"
              : thermal
                ? fmt(row.saturation_C, 2) + "°C"
                : fmt(row.pressure_kPa, 2) + " kPa"}
        </span>
        {motion ? (
          <span style={{ color: colors[1] }}>Rod · {fmt(row.pump_m, 2)} m</span>
        ) : thermal ? (
          <span>{fmt(row.pressure_kPa, 2)} kPa</span>
        ) : (
          <span>{fmt(row.force_kN, 2)} kN</span>
        )}
      </div>
      <Plot
        series={series}
        xLabel={pv ? "Under-piston volume (L)" : "Cycle phase (°)"}
        yLabel={
          motion
            ? "Height above bottom (m)"
            : flow
              ? "Delivery (L/s)"
              : thermal
                ? "Saturation temperature (°C)"
                : "Absolute pressure (kPa)"
        }
        index={index}
        select={pv ? undefined : seek}
      />
      <Range
        aria-label="Inspect pump phase"
        min={0}
        max={359}
        value={index}
        onChange={(e) => seek(+e.target.value)}
      />
      <div className="readings">
        <div>
          Work per cycle<b>{fmt(a.work / 1000, 2)} kJ</b>
        </div>
        <div>
          Water per lift<b>{fmt(a.delivery * 1000, 2)} L</b>
        </div>
        <div>
          Lift height<b>{a.lift} m</b>
        </div>
        <div>
          Cycle duration<b>{fmt(60 / a.rate, 2)} s</b>
        </div>
      </div>
      <p>
        {thermal
          ? "This curve gives the temperature at which liquid water and steam can coexist at the current pressure. It is an equilibrium reference. Spray droplets and the cylinder wall can have different temperatures."
          : "One cycle spans 360° of elapsed time. The indicator area is work on the beam, before pump and linkage losses. Valve timing and travel are prescribed."}
      </p>
      <div className="labHeader">
        <button className="text" onClick={() => csv(rows, "newcomen-cycle")}>
          <Download />
          Stroke CSV
        </button>
        <button
          className="primary"
          onClick={() => inspect(index, thermal ? "Thermal" : "Steam flow")}
        >
          <ScanLine />
          View phase in 3D
        </button>
      </div>
    </div>
  );
}
