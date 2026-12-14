import { swiftBins } from "../data/swift-power";
import { fitWind } from "../windFit";
import { betz } from "./wind-turbine";
import { circle, line, polar, polygon, rect, text } from "../shapes";
import {
  check,
  choice,
  control,
  near,
  type Bench,
  type Params,
  type Shape,
  type Vec,
} from "../types";

const fit = fitWind(swiftBins);
const models = ["Local interpolation", "Fixed capture and cap"];
function sample(p: Params) {
  const b = fit.test[p.point - 1];
  const predicted = p.model ? b.capped_W : b.local_W;
  const error = predicted - b.power_W;
  return { b, predicted, error };
}

export const windCalibration: Bench = {
  id: "wind-calibration",
  name: "Wind turbine calibration",
  family: "Turbines and compressors",
  question:
    "How well does a 1 kW rating predict the power delivered in a strong wind?",
  summary:
    "Select a held-out wind speed. Compare the 1 kW cap with interpolation between nearby measurements. At 14 m/s the measured output exceeds the rating. At higher speeds it falls again.",
  source: {
    label: "NREL · SWIFT wind turbine test, Table 6",
    url: "https://docs.nlr.gov/docs/fy13osti/56499.pdf#page=18",
  },
  companion: "wind-turbine",
  limits: [
    "The 48 points are rounded bin means for one five-blade SWIFT turbine, normalized to 1.225 kg/m³. Negative values represent net power drawn from the grid. The rotor turns at an illustrative speed.",
    "The simple model estimates standby draw below 4 m/s and fits one effective electrical capture factor from 5 to 11 m/s. It caps output at the nameplate rating. The local fit joins the 33 training points with straight lines.",
    "Every third bin from bin 4 through bin 46 is withheld. Random wind fluctuations, turbine control and uncertainty in the fitted curves are omitted. The uncertainty shown is the report’s combined standard uncertainty of the measured bin.",
  ],
  controls: [
    {
      title: "Test data",
      items: [
        choice("model", "Prediction", models),
        control("point", "Held-out point", 9, 1, fit.test.length),
      ],
    },
  ],
  solve(p) {
    const { b, predicted, error } = sample(p);
    return {
      readings: [
        { label: "Wind speed", value: b.wind, unit: "m/s", digits: 2 },
        { label: "Measured output", value: b.power_W, unit: "W", digits: 0 },
        {
          label: "Standard uncertainty",
          value: b.uncertainty_W,
          unit: "W",
          digits: 0,
        },
        { label: "Predicted output", value: predicted, unit: "W" },
        { label: "Prediction error", value: error, unit: "W" },
        {
          label: "Test RMSE",
          value: p.model ? fit.cappedRMSE : fit.localRMSE,
          unit: "W",
          digits: 2,
        },
        { label: "Power in wind", value: b.wind_W, unit: "W" },
        {
          label: "Fitted capture factor",
          value: 100 * fit.capture,
          unit: "%",
          digits: 2,
        },
        { label: "Standby draw", value: -fit.standby_W, unit: "W", digits: 0 },
      ],
    };
  },
  plots(p) {
    const { b } = sample(p);
    const common = {
      axis: "Wind speed (m/s)",
      marker: { x: b.wind, label: "Test " + p.point },
      unit: "W",
    };
    const key = p.model ? "capped_W" : "local_W";
    return [
      {
        ...common,
        title: "Net electrical output",
        lines: [
          {
            label: p.model ? "Capped" : "Local",
            points: fit.all.map((r) => ({ x: r.wind, y: r[key] })),
          },
          {
            label: "Measured",
            dots: true,
            points: fit.all.map((r) => ({ x: r.wind, y: r.power_W })),
          },
        ],
      },
      {
        ...common,
        title: "Errors at excluded wind speeds",
        lines: [
          {
            label: "Error",
            dots: true,
            points: fit.test.map((r) => ({ x: r.wind, y: r[key] - r.power_W })),
          },
          {
            label: "+1 u",
            points: fit.test.map((r) => ({ x: r.wind, y: r.uncertainty_W })),
          },
          {
            label: "−1 u",
            points: fit.test.map((r) => ({ x: r.wind, y: -r.uncertainty_W })),
          },
        ],
      },
    ];
  },
  draw(p, phase) {
    const { b, predicted, error } = sample(p);
    const hub: Vec = [-49, 5];
    const parts: Shape[] = [
      polygon(
        [
          [-53, -51],
          [-51, 5],
          [-47, 5],
          [-45, -51],
        ],
        { fill: "muted" },
      ),
      line(
        [
          [-76, -51],
          [-21, -51],
        ],
        { stroke: "metal", width: 1 },
      ),
      circle(hub, 37.7, { stroke: "metal", width: 2.5 }),
      circle(hub, 36, { stroke: "muted", width: 0.6 }),
      text([-49, 51], b.wind.toFixed(2) + " m/s", "metal", 5.5),
    ];
    for (let i = 0; i < 5; i++) {
      const theta = (i / 5 - phase) * 2 * Math.PI;
      const at = (r: number, a: number) => polar(r, theta + a, hub);
      parts.push(
        polygon(
          [
            at(4, -0.4),
            at(16, -0.14),
            at(35, 0.01),
            at(37, 0.12),
            at(25, 0.1),
            at(13, 0.32),
            at(4, 0.45),
          ],
          { fill: i === 0 ? "accent" : "metal", stroke: "dark", width: 0.4 },
        ),
        line([at(6, 0), at(34, 0.06)], { stroke: "dark", width: 0.5 }),
      );
    }
    parts.push(
      circle(hub, 6, { fill: "dark", stroke: "metal", width: 1.7 }),
      circle(hub, 2.6, { fill: "accent" }),
    );
    // The meter spans −100 to 1500 W with a common zero and rating.
    const x = (power: number) => 12 + power / 20;
    parts.push(text([46, 46], "Electrical output", "metal", 5.1));
    for (const [i, value] of [b.power_W, predicted].entries()) {
      const y = 22 - 25 * i;
      const tone = i ? "accent" : "cool";
      parts.push(
        text(
          [7, y + 8],
          (i ? "Predicted" : "Measured") + "   " + value.toFixed(0) + " W",
          tone,
          4.9,
          "start",
        ),
        rect(7, y - 4, 80, 8, { fill: "dark", stroke: "muted", width: 0.5 }),
        rect(Math.min(x(value), x(0)), y - 4, Math.abs(value) / 20, 8, {
          fill: tone,
        }),
        line(
          [
            [12, y - 5],
            [12, y + 5],
          ],
          { stroke: "metal", width: 0.6 },
        ),
        line(
          [
            [x(1000), y - 5],
            [x(1000), y + 5],
          ],
          { stroke: "force", width: 1.1 },
        ),
      );
    }
    parts.push(
      text([x(1000), -16], "1 kW rated", "force", 4.6),
      text([45, -32], "Error " + error.toFixed(1) + " W", "metal", 5.4),
      text([45, -43], "Bin " + b.bin + " of 48", "muted", 4.6),
    );
    return parts;
  },
  checks(p) {
    const { b, error, predicted } = sample(p);
    const a = fit.all[b.bin - 2],
      c = fit.all[b.bin];
    return [
      check(
        "Both neighbours are training bins",
        b.held && !a.held && !c.held && a.wind < b.wind && c.wind > b.wind,
        "The fit skips " +
          b.wind.toFixed(2) +
          " m/s between " +
          a.wind.toFixed(2) +
          " and " +
          c.wind.toFixed(2) +
          " m/s.",
      ),
      check(
        "Positive output stays below the actuator-disk ceiling",
        fit.capture > 0 &&
          fit.capture < betz &&
          fit.all.every(
            (r) =>
              Math.max(r.capped_W, r.local_W, r.power_W) <=
              betz * r.wind_W + 1e-7,
          ),
        "At this wind the ideal disk ceiling is " +
          (b.wind_W * betz).toFixed(1) +
          " W for the 2.1 m rotor.",
      ),
      check(
        "Prediction equals the measured output plus signed error",
        near(predicted, b.power_W + error),
        "The absolute error is " +
          (Math.abs(error) / b.uncertainty_W).toFixed(2) +
          " times the reported standard uncertainty u.",
      ),
    ];
  },
};
