import { pumpRecords, xueSource, waterHead_Pa } from "../data/pump-curves";
import { fitPump, waterPower } from "../pumpFit";
import { circle, line, polar, rect, text, tracers } from "../shapes";
import {
  check,
  choice,
  control,
  near,
  type Bench,
  type Params,
  type Plot,
  type Shape,
  type Vec,
} from "../types";

const models = ["Linear", "Quadratic", "Cubic"];
// Fit the six immutable combinations once. Drawing a frame only selects a row.
const records = pumpRecords.map((record) => ({
  ...record,
  fits: models.map((_, i) => fitPump(record.rows, i + 1)),
}));
function sample(p: Params) {
  const record = records[p.record],
    curve = record.fits[p.model];
  return { record, curve, at: curve.test[p.point - 1] };
}

export const pumpCalibration: Bench = {
  id: "pump-calibration",
  name: "Pump calibration",
  family: "Pumps",
  question: "Can a fitted pump curve predict three unseen flow rates?",
  summary:
    "Compare the open circles with the fitted line. Change the polynomial degree and inspect each held-out point. The errors use only the three flows excluded from the fit.",
  source: xueSource,
  sourceFor: (p) => records[p.record].source,
  companion: "centrifugal-pump",
  controls: [
    {
      title: "Calibration",
      items: [
        choice(
          "record",
          "Pump record",
          records.map((r) => r.title),
        ),
        choice("model", "Fit", models, 1),
        control("point", "Held-out point", 2, 1, 3),
      ],
    },
  ],
  limits: [
    "Xue et al. report eleven water measurements at 7,500 rpm. The ten Wilo points are digitized product data. Wilo already includes the motor in electrical input.",
    "The fit excludes rows 2, 6 and 9 in increasing flow order. This checks interpolation within one record. It cannot establish accuracy at a different speed or on another pump.",
    "Water density is 1,000 kg/m³. The closed loop illustrates the test. Its geometry does not set the readings.",
  ],
  solve(p) {
    const { record, curve, at } = sample(p);
    const { source, fit } = at;
    return {
      readings: [
        { label: "Test flow", value: source.flow_Ls, unit: "L/s", digits: 3 },
        {
          label: record.origin + " head",
          value: source.head_m,
          unit: "m",
          digits: 3,
        },
        { label: "Fitted head", value: fit.head_m, unit: "m", digits: 3 },
        { label: record.power, value: source.input_W, unit: "W", digits: 1 },
        { label: "Fitted power", value: fit.input_W, unit: "W", digits: 1 },
        {
          label: "Water power at source point",
          value: waterPower(source),
          unit: "W",
          digits: 1,
        },
        {
          label: "Source efficiency",
          value: (100 * waterPower(source)) / source.input_W,
          unit: "%",
          digits: 2,
        },
        {
          label: "Head error at point",
          value: at.headError,
          unit: "m",
          digits: 3,
        },
        {
          label: "Power error at point",
          value: at.inputError,
          unit: "W",
          digits: 2,
        },
        {
          label: "Test head RMSE",
          value: curve.headRMSE,
          unit: "m",
          digits: 3,
        },
        {
          label: "Test power RMSE",
          value: curve.inputRMSE,
          unit: "W",
          digits: 2,
        },
      ],
    };
  },
  plots(p) {
    const { record, curve, at } = sample(p);
    const base = {
      axis: "Flow (L/s)",
      marker: { x: at.source.flow_Ls, label: "Test " + p.point },
    };
    const plot = (
      key: "head_m" | "input_W",
      title: string,
      unit: string,
    ): Plot => ({
      ...base,
      title,
      unit,
      lines: (["fit", "source"] as const).map((kind) => ({
        label: kind === "fit" ? models[p.model] : record.origin,
        dots: kind === "source",
        points: curve.all.map((r) => ({
          x: r.source.flow_Ls,
          y: r[kind][key],
        })),
      })),
    });
    return [
      plot("head_m", "Head against flow", "m"),
      plot("input_W", record.power + " against flow", "W"),
      {
        ...base,
        title: "Held-out error relative to source",
        unit: "%",
        lines: [
          {
            label: "Head",
            dots: true,
            points: curve.test.map((r) => ({
              x: r.source.flow_Ls,
              y: (100 * r.headError) / r.source.head_m,
            })),
          },
          {
            label: "Power",
            dots: true,
            points: curve.test.map((r) => ({
              x: r.source.flow_Ls,
              y: (100 * r.inputError) / r.source.input_W,
            })),
          },
        ],
      },
    ];
  },
  draw(p, phase) {
    const { record, curve, at } = sample(p);
    const { source, fit } = at;
    const hub: Vec = [-60, 6];
    const loop: Vec[] = [
      [-60, 6],
      [-60, 24],
      [-19, 24],
      [-19, -18],
      [-88, -18],
      [-88, 6],
      [-60, 6],
    ];
    const shapes: Shape[] = [
      text([-53, 43], record.title, "metal", 5.8),
      line(loop, { stroke: "dark", width: 6 }),
      line(loop, { stroke: "fluid", width: 2.4 }),
      ...tracers(loop, 13, phase * 2, "cool"),
      circle(hub, 17, { fill: "dark", stroke: "metal" }),
      circle(hub, 14, { stroke: "fluid", width: 0.5 }),
      ...Array.from({ length: 7 }, (_, i) => {
        const a = 2 * Math.PI * (i / 7 - phase * 2);
        return line(
          [polar(3, a, hub), polar(8, a - 0.25, hub), polar(13, a - 0.75, hub)],
          { stroke: "accent", width: 1.8 },
        );
      }),
      circle(hub, 3.5, { fill: "metal" }),
      rect(-24, -1, 10, 13, { fill: "dark", stroke: "metal" }),
      line(
        [
          [-24, -1],
          [-14, 12],
          [-24, 12],
          [-14, -1],
        ],
        { stroke: "cool" },
      ),
      text([-53, -30], source.flow_Ls.toFixed(3) + " L/s", "fluid", 6),
      text([46, 43], "Held-out point " + p.point + " / 3", "metal", 5.8),
      text([6, 26], record.origin, "cool", 5, "start"),
      text([6, 15], source.head_m.toFixed(2) + " m", "metal", 6, "start"),
      text([88, 15], source.input_W.toFixed(1) + " W", "metal", 6, "end"),
      line(
        [
          [6, 6],
          [88, 6],
        ],
        { stroke: "muted", width: 0.5 },
      ),
      text([6, -6], models[p.model] + " fit", "accent", 5, "start"),
      text([6, -17], fit.head_m.toFixed(2) + " m", "metal", 6, "start"),
      text([88, -17], fit.input_W.toFixed(1) + " W", "metal", 6, "end"),
      text([46, -30], curve.trainingCount + " fit  ·  3 test", "muted", 5),
      line(
        [
          [-85, -46],
          [85, -46],
        ],
        { stroke: "muted", width: 0.6 },
      ),
    ];
    curve.all.forEach((r, i) => {
      const x = -85 + (170 * i) / (curve.all.length - 1);
      shapes.push(
        circle([x, -46], r === at ? 4.5 : 2.7, {
          fill: r.test ? "cool" : "dark",
          stroke: r === at ? "metal" : r.test ? "cool" : "muted",
          width: 0.9,
        }),
      );
    });
    return shapes;
  },
  checks(p) {
    const { record, curve, at } = sample(p);
    const { source } = at;
    const flow = source.flow_Ls / 1000,
      pressure = waterHead_Pa * source.head_m;
    return [
      check(
        "Three test flows are separate from the fit",
        curve.trainingCount + curve.test.length === record.rows.length &&
          curve.test.length === 3 &&
          at.test,
        curve.trainingCount +
          " fit points. Test flows are " +
          curve.test.map((r) => r.source.flow_Ls.toFixed(3)).join(", ") +
          " L/s.",
      ),
      check(
        "Water power stays within the input at every sample",
        curve.all.every((r) =>
          [r.fit, r.source].every(
            (v) => waterPower(v) >= 0 && waterPower(v) <= v.input_W,
          ),
        ),
        (flow * pressure).toFixed(1) +
          " W in the water from " +
          source.input_W.toFixed(1) +
          " W at the selected source point.",
      ),
      check(
        "The least-squares fit has zero mean training residual",
        (["headError", "inputError"] as const).every((key) =>
          near(
            curve.all.filter((r) => !r.test).reduce((s, r) => s + r[key], 0),
            0,
            0,
            1e-7,
          ),
        ),
        "Signed errors cancel on the fit points. The test points can still have a bias.",
      ),
    ];
  },
};
