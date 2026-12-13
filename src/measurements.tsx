import { useMemo, useRef, useState, type ReactNode } from "react";
import { Download, Upload, X } from "lucide-react";
import type { Machine, Params } from "./sim/catalog";
import type { Metric } from "./sim/mapSpec";
import {
  maxMeasurementBytes,
  measurementColumns,
  type MeasurementReport,
} from "./sim/measurements";
import { numberText } from "./mapPlot";
import { download } from "./tracePlot";
import { useBatch } from "./useBatch";
import { fmt } from "./widgets";

function Comparison({
  report,
  torque,
}: {
  report: MeasurementReport;
  torque: boolean;
}) {
  const [page, show] = useState(0);
  const n = 10,
    total = Math.ceil(report.rows.length / n);
  const value = (v: number | null) => (v === null ? "—" : numberText(v));
  return (
    <div className="validation">
      <h3>Held-out error · {report.unit}</h3>
      <div className="fitSummary">
        <div>
          Raw RMSE<b>{value(report.rmse)}</b>
        </div>
        <div>
          Scaled RMSE<b>{value(report.scaledRMSE)}</b>
        </div>
        <div>
          Fit multiplier<b>× {fmt(report.gain, 4)}</b>
        </div>
      </div>
      <p>
        <b className="fitKey">●</b> {report.fit} fit ·{" "}
        <b className="testKey">●</b> {report.test} test · {report.skipped}{" "}
        unavailable.{" "}
        {torque
          ? "Switch to the command axis to see observations."
          : "Dots mark observations. The color map stays unchanged."}{" "}
        The multiplier minimizes squared error on fit speeds. Root mean square
        errors use only test speeds. Residual is scaled prediction minus
        measurement.
      </p>
      <div
        className="sampleTable"
        tabIndex={0}
        role="region"
        aria-label="Measured and predicted values"
      >
        <table>
          <thead>
            <tr>
              {[
                "Split",
                report.x,
                report.y,
                "Measured",
                "Raw",
                "Scaled",
                "Residual",
                "Source · conditions",
              ].map((k) => (
                <th scope="col" key={k}>
                  {k}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {report.rows.slice(page * n, (page + 1) * n).map((r, i) => (
              <tr key={i}>
                <td className={r.heldOut ? "testKey" : "fitKey"}>
                  {r.heldOut ? "Test" : "Fit"}
                </td>
                <td>{r.x}</td>
                <td>{r.y}</td>
                <td>{value(r.measured)}</td>
                <td>{value(r.prediction)}</td>
                <td>{value(r.scaled)}</td>
                <td>{value(r.residual)}</td>
                <td>
                  {r.source} · {r.conditions}
                  {r.reason && <div>{r.reason}</div>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="studyActions">
        {total > 1 && (
          <>
            <button
              className="text"
              disabled={!page}
              onClick={() => show(page - 1)}
            >
              Previous
            </button>
            {page + 1} / {total}
            <button
              className="text"
              disabled={page + 1 === total}
              onClick={() => show(page + 1)}
            >
              Next
            </button>
          </>
        )}
        <button
          className="text"
          onClick={() =>
            download(
              report.machine + "-measurements.json",
              JSON.stringify(report, null, 2),
              "application/json",
            )
          }
        >
          <Download />
          Comparison JSON
        </button>
      </div>
    </div>
  );
}

export function Measurements({
  m,
  p,
  metric,
  winding,
  torque,
  children,
}: {
  m: Machine;
  p: Params;
  metric: Metric;
  winding?: number;
  torque: boolean;
  children: (observations?: MeasurementReport["rows"]) => ReactNode;
}) {
  const [file, load] = useState<{ name: string; csv: string }>();
  const [error, warn] = useState("");
  const pending = useRef(0);
  const job = useMemo(
    () =>
      file && {
        kind: "measure" as const,
        id: m.id,
        p,
        metric,
        winding,
        csv: file.csv,
      },
    [m.id, p, file, metric, winding],
  );
  const { result, status } = useBatch(job);
  const columns = measurementColumns(m, metric).join(",");
  function clear() {
    pending.current++;
    load(undefined);
    warn("");
  }
  async function read(input: File) {
    clear();
    const request = pending.current;
    if (input.size > maxMeasurementBytes) return warn("Use a CSV up to 1 MiB.");
    try {
      const csv = await input.text();
      if (request === pending.current) load({ name: input.name, csv });
    } catch {
      if (request === pending.current) warn("Could not read the selected CSV.");
    }
  }
  return (
    <>
      {children(result?.report.rows)}
      <section className="measurementStudy">
        <h3>Compare measurements</h3>
        <p>
          Import {m.id} observations to test predictions at speeds excluded from
          the fit. Use <b>fit</b> or <b>test</b> for every row. Keep each speed
          in one set. Include test conditions and the original source.
        </p>
        <code>{columns}</code>
        <div className="studyActions">
          <label className="import">
            <Upload />
            Import CSV
            <input
              type="file"
              aria-label="Import measurements"
              accept=".csv,text/csv"
              onChange={(ev) => {
                const selected = ev.currentTarget.files?.[0];
                if (selected) void read(selected);
                ev.currentTarget.value = "";
              }}
            />
          </label>
          <button
            className="text"
            onClick={() =>
              download(m.id + "-template.csv", columns + "\n", "text/csv")
            }
          >
            <Download />
            CSV template
          </button>
          {file && (
            <button className="text" onClick={clear}>
              <X />
              Clear data
            </button>
          )}
        </div>
        <p>
          {file && file.name + " · "}Local to this view. Sharing a link omits
          the file. Changing the quantity or winding temperature clears the
          comparison.
        </p>
        {error && <p role="alert">{error}</p>}
        {status}
        {result && <Comparison report={result.report} torque={torque} />}
      </section>
    </>
  );
}
