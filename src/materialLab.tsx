import { type CSSProperties, useMemo, useState } from "react";
import { Check, Download } from "lucide-react";
import type { Frame } from "./sim/bench";
import {
  type Machine,
  type Params,
  electric,
  piston,
  space,
} from "./sim/catalog";
import { compareAtPoint, materialTable } from "./sim/soak";
import { fmt, colors, csv } from "./widgets";
import { Plot } from "./pages";
import { temperatureColor } from "./scene/thermal";

type Props = { m: Machine; p: Params; f: Frame; apply: (i: number) => void };
type Field =
  "temp" | "face" | "growth" | "clearance" | "heatIn" | "torque" | "resistance";
const series: Record<Field, [string, string]> = {
  temp: ["Bulk temperature", "°C"],
  face: ["Hot face", "°C"],
  growth: ["Expansion", "µm"],
  clearance: ["Clearance", "µm"],
  heatIn: ["Heat input", "W"],
  torque: ["Torque", "N·m"],
  resistance: ["Resistance", "Ω"],
};
export function Materials({ m, p, f, apply }: Props) {
  const [snapshot] = useState(f),
    [duration, setDuration] = useState(180);
  const [index, seek] = useState(60),
    [metric, setMetric] = useState<Field>("temp");
  const coil = electric(m),
    data = useMemo(
      () => compareAtPoint(m, p, snapshot, duration),
      [m, p, snapshot, duration],
    );
  const metrics: Field[] = space(m)
    ? ["temp", "growth", "heatIn"]
    : coil
      ? ["temp", "heatIn", "torque", "resistance", "growth"]
      : [
          "temp",
          "face",
          "growth",
          ...(piston(m) ? ["clearance" as const] : []),
          "heatIn",
        ];
  const [label, unit] = series[metric];
  const current = data.map((s) => s.rows[index]);
  const values = current.flatMap((row) => [row.face, row.back]);
  const high = Math.max(...values),
    low = Math.min(...values);
  const exportAll = () => csv(materialTable(data), m.id + "-materials");
  return (
    <div className="testLab">
      <div className="labHeader">
        <strong>
          {snapshot.body.name} · {m.name}
        </strong>
        <button className="text" onClick={exportAll}>
          <Download />
          CSV
        </button>
      </div>
      <p>
        Held at{" "}
        {space(m)
          ? fmt(p.distance, 2) + " AU"
          : m.kind === "ramjet"
            ? "Mach " + p.mach.toFixed(2)
            : fmt(snapshot.r.rpm, 0) + " rpm"}
        . All samples start at {fmt(snapshot.body.temp)}°C with the same
        geometry and cooling.
      </p>
      <div className="pills">
        {metrics.map((field) => (
          <button
            key={field}
            className={field === metric ? "selected" : ""}
            onClick={() => setMetric(field)}
          >
            {series[field][0]}
          </button>
        ))}
      </div>
      <Plot
        series={data.map((s) =>
          s.rows.map((v) => ({ x: v.time, y: v[metric]! })),
        )}
        xLabel="Time (s)"
        yLabel={label + " (" + unit + ")"}
        index={index}
        select={seek}
      />
      <div className="labSeek">
        <label>{fmt(current[0].time)} s</label>
        <input
          aria-label="Comparison time"
          style={{ "--progress": (index * 100) / 180 + "%" } as CSSProperties}
          type="range"
          min={0}
          max={180}
          value={index}
          onChange={(e) => seek(+e.target.value)}
        />
        <select
          aria-label="Test duration"
          value={duration}
          onChange={(e) => setDuration(+e.target.value)}
        >
          {[30, 60, 180, 600].map((d) => (
            <option key={d} value={d}>
              {d} s
            </option>
          ))}
        </select>
      </div>
      <div className="samples">
        {data.map(({ metal }, i) => {
          const row = current[i];
          return (
            <div key={metal.name} className={i === p.material ? "chosen" : ""}>
              <h4 style={{ color: colors[i] }}>
                <i />
                {metal.name}
              </h4>
              <strong>
                {fmt(row[metric]!, metric === "resistance" ? 4 : 2)}{" "}
                <small>{unit}</small>
              </strong>
              {!coil && !space(m) && (
                <>
                  <div className="gradient">
                    {row.layers.map((v, i) => (
                      <span
                        key={i}
                        style={{
                          background:
                            "#" +
                            temperatureColor(
                              (v - low) / Math.max(0.01, high - low),
                            ).getHexString(),
                        }}
                        title={fmt(v, 3) + "°C"}
                      />
                    ))}
                  </div>
                  <div>
                    <small>{fmt(row.face, 2)}°</small>
                    <small>{fmt(row.back, 2)}°</small>
                  </div>
                </>
              )}
              <div>
                {metric !== "temp" ? (
                  <>
                    <span>Bulk</span>
                    <b>{fmt(row.temp)}°C</b>
                  </>
                ) : space(m) ? (
                  <>
                    <span>Radiated</span>
                    <b>{fmt(row.heatOut)} W</b>
                  </>
                ) : coil ? (
                  <>
                    <span>Resistance</span>
                    <b>{fmt(row.resistance!, 4)} Ω</b>
                  </>
                ) : (
                  <>
                    <span>Face ΔT</span>
                    <b>{fmt(row.face - row.back, 2)} K</b>
                  </>
                )}
              </div>
              <div>
                <span>{coil ? "Loss" : "Growth"}</span>
                <b>{coil ? fmt(row.heatIn) + " W" : fmt(row.growth) + " µm"}</b>
              </div>
              {row.clearance !== undefined && (
                <div>
                  <span>Clearance</span>
                  <b
                    style={{
                      color: row.clearance <= 0 ? "#ff804f" : undefined,
                    }}
                  >
                    {fmt(row.clearance)} µm
                  </b>
                </div>
              )}
              <button disabled={i === p.material} onClick={() => apply(i)}>
                {i === p.material ? (
                  <>
                    <Check />
                    In use
                  </>
                ) : (
                  "Apply"
                )}
              </button>
            </div>
          );
        })}
      </div>
      <p>
        {space(m)
          ? "The panels share a coating and receive the same sunlight. Each loses heat by radiation. Their different thermal masses change the response time."
          : coil
            ? "Winding loss is recalculated at each thermal step with the current drive settings. The shaft speed stays fixed."
            : "Each bar spans 16 cells from the gas face to the cooled face. Colors use the minimum and maximum across all samples at the selected time. Fluid temperatures and film coefficients stay fixed."}{" "}
        Material properties are approximate. These estimates exclude distortion,
        phase changes and failure.
      </p>
    </div>
  );
}
