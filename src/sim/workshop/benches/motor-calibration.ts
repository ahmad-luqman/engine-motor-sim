import { motorEMF } from "../data/prius-emf";
import { fitMotor } from "../motorFit";
import { circle, line, polar, rect, sector, text } from "../shapes";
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

const fit = fitMotor(motorEMF);
const tau = Math.PI * 2;
const selected = (p: Params) => fit.test[p.point - 1];

export const motorCalibration: Bench = {
  id: "motor-calibration",
  name: "PM motor calibration",
  family: "Motors and drives",
  question: "Can a motor’s RMS voltage tell us how high its peaks reach?",
  summary:
    "Compare two peak estimates at four motor speeds left out of the fit. A sine wave peaks at √2 times its root mean square (RMS) voltage. The measured motor has a higher crest factor.",
  source: {
    label: "Oak Ridge National Laboratory · Motor back EMF, Table 3.4",
    url: "https://www.osti.gov/servlets/purl/921783#page=30",
  },
  companion: "salient-pm-drive",
  related: "pmsm",
  cyclePeriod: (p) => 12000 / selected(p).rpm,
  limits: [
    "These are the scaled terminal readings from a 2004 Prius motor driven by a dynamometer with oil near 25 °C. The fitted constants describe those measurement channels. No conversion to a phase flux linkage is assumed.",
    "The model fits back EMF at zero current. Load torque, losses, saliency under load, inverter limits and magnet temperature changes lie outside this test.",
    "The animated sine is a reference wave. The data contain RMS, peak and frequency, so the actual waveform cannot be reconstructed. The rotor is schematic and slowed by a factor of 200.",
  ],
  controls: [
    {
      title: "Back EMF",
      items: [
        choice("model", "Peak estimate", ["Sine wave", "Fitted crest factor"]),
        control("point", "Held-out point", 4, 1, fit.test.length),
      ],
    },
  ],
  solve(p) {
    const r = selected(p),
      predicted = p.model ? r.peak : r.sine;
    return {
      readings: [
        { label: "Shaft speed", value: r.rpm, unit: "rpm", digits: 0 },
        { label: "Measured peak", value: r.peak_V, unit: "V" },
        { label: "Predicted peak", value: predicted, unit: "V" },
        { label: "Peak error", value: predicted - r.peak_V, unit: "V" },
        {
          label: "Test peak RMSE",
          value: p.model ? fit.peakRMSE : fit.sineRMSE,
          unit: "V",
          digits: 2,
        },
        { label: "Measured RMS", value: r.rms_V, unit: "V" },
        { label: "Predicted RMS", value: r.rms, unit: "V" },
        {
          label: "RMS voltage RMSE",
          value: fit.rmsRMSE,
          unit: "V",
          digits: 2,
        },
        { label: "Fitted crest factor", value: fit.crest, unit: "", digits: 3 },
        {
          label: "RMS voltage constant",
          value: fit.rmsK,
          unit: "V·s/rad",
          digits: 4,
        },
        { label: "Inferred pole pairs", value: fit.pairs, unit: "", digits: 0 },
        { label: "Predicted frequency", value: r.frequency, unit: "Hz" },
        { label: "Measured frequency", value: r.Hz, unit: "Hz" },
      ],
    };
  },
  plots(p) {
    const series = (
      label: string,
      key: "rms" | "rms_V" | "peak" | "sine" | "peak_V" | "frequency" | "Hz",
      dots = false,
    ) => ({
      label,
      dots,
      points: fit.all.map((r) => ({ x: r.rpm, y: r[key] })),
    });
    const common = {
      axis: "Shaft speed (rpm)",
      marker: { x: selected(p).rpm, label: "Test " + p.point },
    };
    return [
      {
        ...common,
        title: "Peak back EMF",
        unit: "V",
        lines: [
          series(
            p.model ? "Fitted peak" : "Sine peak",
            p.model ? "peak" : "sine",
          ),
          series("Measured", "peak_V", true),
        ],
      },
      {
        ...common,
        title: "RMS back EMF",
        unit: "V",
        lines: [series("Fitted", "rms"), series("Measured", "rms_V", true)],
      },
      {
        ...common,
        title: "Electrical frequency",
        unit: "Hz",
        lines: [
          series("Four pairs", "frequency"),
          series("Measured", "Hz", true),
        ],
      },
    ];
  },
  draw(p, phase) {
    const r = selected(p),
      rotor: Vec = [-49, 1];
    const parts: Shape[] = [
      text([-49, 51], r.rpm + " rpm", "metal", 5.5),
      circle(rotor, 40, { stroke: "metal", fill: "dark", width: 2 }),
      circle(rotor, 30.5, { stroke: "muted", fill: "dark", width: 1 }),
      circle(rotor, 7, { fill: "muted", stroke: "metal", width: 1 }),
    ];
    for (let i = 0; i < 24; i++) {
      const theta = (i * tau) / 24;
      parts.push(
        sector(rotor, 33, 39, theta - 0.09, theta + 0.09, {
          fill: i === 6 ? "force" : "muted",
        }),
      );
    }
    for (let i = 0; i < fit.pairs * 2; i++) {
      const a = (phase + i / (2 * fit.pairs)) * tau;
      const tone = i % 2 ? "cool" : "hot";
      parts.push(
        line(
          [
            polar(28, a - 0.28, rotor),
            polar(20, a, rotor),
            polar(28, a + 0.28, rotor),
          ],
          { stroke: tone, width: 3.5 },
        ),
        text(polar(14, a, rotor), i % 2 ? "S" : "N", tone, 4.7),
      );
    }
    parts.push(
      line([rotor, polar(6, tau * phase, rotor)], { stroke: "dark", width: 2 }),
      text([-49, -49], r.frequency.toFixed(1) + " Hz", "metal", 5.2),
      text([45, 48], "Sine reference", "metal", 5.1),
      rect(3, 0, 84, 39, { fill: "dark", stroke: "muted", width: 0.5 }),
      line(
        [
          [3, 19.5],
          [87, 19.5],
        ],
        { stroke: "muted", width: 0.45 },
      ),
    );
    const wave = (u: number): Vec => [
      3 + 84 * u,
      19.5 + 15 * Math.sin(tau * u),
    ];
    const u = (fit.pairs * phase) % 1;
    parts.push(
      line(
        Array.from({ length: 101 }, (_, i) => wave(i / 100)),
        { stroke: "accent", width: 1 },
      ),
      circle(wave(u), 1.9, { fill: "force" }),
      text([45, -9], "Peak voltage", "metal", 5.1),
    );
    for (const [i, v] of [r.peak_V, p.model ? r.peak : r.sine].entries()) {
      const tone = i ? "accent" : "cool",
        y = -30 - 20 * i;
      parts.push(
        text(
          [3, y + 9],
          (i ? "Predicted" : "Measured") + "  " + v.toFixed(1) + " V",
          tone,
          4.9,
          "start",
        ),
        rect(3, y - 3, 84, 6, { fill: "dark", stroke: "muted", width: 0.5 }),
        rect(3, y - 3, (84 * v) / 850, 6, { fill: tone }),
      );
    }
    return parts;
  },
  checks(p) {
    const r = selected(p);
    return [
      check(
        "The selected speed was excluded from the fit",
        r.held && fit.trainingCount === 8 && fit.test.length === 4,
        "Eight speeds set the coefficients. Four others test them, including " +
          r.rpm +
          " rpm.",
      ),
      check(
        "Electrical frequency follows pole pairs times shaft frequency",
        fit.pairs === 4 && near(r.frequency, (r.rpm / 60) * fit.pairs),
        "The fit gives " +
          fit.pairsEstimate.toFixed(3) +
          " pairs before rounding. The report describes eight poles. Test frequency RMSE is " +
          fit.frequencyRMSE.toFixed(2) +
          " Hz.",
      ),
      check(
        "Crest factor converts fitted RMS to peak voltage",
        near(r.peak, r.rms * fit.crest) &&
          near(r.sine, Math.SQRT2 * r.rms) &&
          fit.crest >= 1,
        "The fitted ratio is " +
          fit.crest.toFixed(3) +
          " against " +
          Math.SQRT2.toFixed(3) +
          " for a sine wave.",
      ),
    ];
  },
};
