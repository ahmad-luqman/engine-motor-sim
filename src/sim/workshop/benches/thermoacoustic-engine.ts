import { rad } from "../../common";
import { arc, arrow, circle, line, polygon, rect, text } from "../shapes";
import {
  check,
  control,
  near,
  type Bench,
  type Params,
  type Shape,
  type Vec,
} from "../types";

// Helium as an ideal monatomic gas: R = 8.314462618 J/(mol K) over
// 4.002602 g/mol, and γ = 5/3. The ambient exchanger is assumed at 27 °C.
export const heliumR = 8.314462618 / 0.004002602,
  heliumGamma = 5 / 3,
  ambient_K = 300.15;

export type AcousticSetup = {
  mean_Pa: number; // mean pressure
  drive: number; // pressure amplitude as a fraction of the mean
  flow: number; // volume-flow amplitude at the ambient end, m³/s
  phase_deg: number; // flow lags pressure by this angle
  freq_Hz: number;
  hot_K: number; // hot end of the regenerator
  bore_m: number; // duct diameter at the regenerator
  alternator: number; // acoustic to electrical efficiency
};

// Exact zeros at ±90° keep the pure standing wave free of rounding.
export function cosDegrees(deg: number) {
  const d = ((deg % 360) + 360) % 360;
  return d === 90 || d === 270 ? 0 : Math.cos(d * rad);
}

// p′(t) = |p| cos ωt and U(t) = |U| cos(ωt − φ), sampled uniformly over
// one period. The rectangle rule is exact for sinusoids up to rounding.
export function cycleAverage(
  pressure_Pa: number,
  flow: number,
  phase_deg: number,
  samples = 360,
) {
  let sum = 0;
  for (let i = 0; i < samples; i++) {
    const angle = (2 * Math.PI * i) / samples;
    sum +=
      pressure_Pa * Math.cos(angle) * flow * Math.cos(angle - phase_deg * rad);
  }
  return sum / samples;
}

// Signed area of the pressure–volume loop traced by the gas that crosses
// one section, by the shoelace rule. Positive when the gas does work on
// whatever lies downstream.
export function loopWork(
  pressure_Pa: number,
  flow: number,
  phase_deg: number,
  freq_Hz: number,
  samples = 720,
) {
  const swept = freq_Hz > 0 ? flow / (2 * Math.PI * freq_Hz) : 0;
  const point = (i: number) => {
    const angle = (2 * Math.PI * i) / samples;
    return [
      swept * Math.sin(angle - phase_deg * rad),
      pressure_Pa * Math.cos(angle),
    ];
  };
  let twice = 0;
  for (let i = 0; i < samples; i++) {
    const [v0, p0] = point(i),
      [v1, p1] = point(i + 1);
    twice += (p0 + p1) * (v1 - v0);
  }
  return twice / 2;
}

export function thermoacoustic(s: AcousticSetup) {
  const pressure_Pa = s.drive * s.mean_Pa;
  const omega = 2 * Math.PI * s.freq_Hz;
  const area = (Math.PI * s.bore_m ** 2) / 4;
  const ratio = s.hot_K / ambient_K;
  const cosine = cosDegrees(s.phase_deg);
  const apparent_W = 0.5 * pressure_Pa * s.flow; // ½|p||U| at the ambient end
  const cold_W = apparent_W * cosine; // acoustic power entering the regenerator
  // An ideal regenerator holds the gas at the local solid temperature,
  // stores no gas and offers no resistance. Pressure is then the same at
  // both ends, and the same mass flow ρU with ρ ∝ 1/T gives U_hot = U·Th/Tc.
  const hot_W = ratio * cold_W;
  const gain_W = hot_W - cold_W;
  // As a driver in heat-pump mode the alternator draws more than it delivers.
  const electric_W =
    gain_W >= 0 ? gain_W * s.alternator : gain_W / s.alternator;
  const velocity = area > 0 ? s.flow / area : 0;
  const stroke_m = omega > 0 ? velocity / omega : 0; // displacement amplitude
  const density = s.mean_Pa / (heliumR * ambient_K);
  const sound = Math.sqrt(heliumGamma * heliumR * ambient_K);
  return {
    pressure_Pa,
    ratio,
    apparent_W,
    cold_W,
    hot_W,
    gain_W,
    electric_W,
    alternatorLoss_W: gain_W - electric_W,
    heatIn_W: hot_W, // supplied at the hot exchanger
    heatOut_W: cold_W, // rejected at the ambient exchanger
    reactive_W: apparent_W * cosDegrees(s.phase_deg - 90),
    carnot: 1 - ambient_K / s.hot_K,
    velocity,
    stroke_m,
    work_J: s.freq_Hz > 0 ? cold_W / s.freq_Hz : 0,
    density,
    sound,
    // Impedance relative to a free travelling wave in the same duct, ρc/A.
    impedance:
      s.flow > 0 ? pressure_Pa / s.flow / ((density * sound) / area) : 0,
  };
}

const setupOf = (p: Params): AcousticSetup => ({
  mean_Pa: p.mean * 1e5,
  drive: p.drive / 100,
  flow: p.flow / 1000,
  phase_deg: p.phase,
  freq_Hz: p.freq,
  hot_K: p.hot + 273.15,
  bore_m: p.bore / 1000,
  alternator: p.alt / 100,
});

const watts = (w: number) => (Math.abs(w) < 0.05 ? "0" : w.toFixed(0)) + " W";

export const thermoacousticEngine: Bench = {
  id: "thermoacoustic-engine",
  name: "Thermoacoustic engine",
  family: "Heat engines and cycles",
  question:
    "Why does a sound wave carry power only when its pressure and flow are less than 90° apart?",
  summary:
    "Shift the phase between pressure and volume flow and watch the gas parcel's loop open, close and reverse. Heat the regenerator to multiply the acoustic power passing through it.",
  source: {
    label: "NASA Glenn · Dyson, acoustic Stirling fundamentals",
    url: "https://ntrs.nasa.gov/api/citations/20230006407/downloads/E-20119P.pdf#page=15",
  },
  related: "alpha",
  period_s: 3,
  limits: [
    "This is a lumped phasor picture at one section. Amplitudes and phase are set by hand. A real resonator fixes them through its geometry, and both vary along the duct.",
    "The regenerator is ideal: perfect thermal contact, no stored gas and no flow resistance. Its gain of Th/Tc and the Carnot efficiency that follows are upper bounds. Real engines lose a large share to viscous and heat-transfer losses.",
    "A standing-wave stack engine works near 90° and relies on imperfect thermal contact in its stack. That mechanism is not modelled, so the bench shows zero power at 90°.",
    "Linear acoustics only: pure sinusoids, small amplitude, helium as an ideal gas. Streaming, turbulence, harmonics and resonator losses are left out, and the alternator is a fixed efficiency.",
  ],
  controls: [
    {
      title: "Sound wave",
      items: [
        control("phase", "Flow lags pressure by", 30, -180, 180, "°", 5),
        control("drive", "Pressure amplitude", 5, 1, 10, "% of mean", 0.5),
        control("flow", "Volume-flow amplitude", 2, 0, 10, "L/s", 0.1),
        control("freq", "Frequency", 80, 20, 200, "Hz", 5),
      ],
    },
    {
      title: "Gas and regenerator",
      items: [
        control("mean", "Mean pressure", 30, 5, 60, "bar"),
        control("hot", "Hot-end temperature", 600, 30, 900, "°C", 10),
        control("bore", "Duct diameter", 60, 20, 150, "mm", 5),
      ],
    },
    {
      title: "Alternator",
      items: [control("alt", "Alternator efficiency", 80, 50, 100, "%")],
    },
  ],
  solve(p) {
    const s = setupOf(p),
      r = thermoacoustic(s);
    const engine = r.gain_W > 0;
    return {
      readings: [
        {
          label: "Acoustic power into the regenerator",
          value: r.cold_W,
          unit: "W",
        },
        {
          label: "Acoustic power out of the hot end",
          value: r.hot_W,
          unit: "W",
        },
        { label: "Acoustic power gained", value: r.gain_W, unit: "W" },
        {
          label: "Alternator electrical output",
          value: r.electric_W,
          unit: "W",
        },
        { label: "Alternator loss", value: r.alternatorLoss_W, unit: "W" },
        { label: "Heat in at the hot end", value: r.heatIn_W, unit: "W" },
        { label: "Heat rejected at ambient", value: r.heatOut_W, unit: "W" },
        {
          label: "Heat to sound, ideal regenerator",
          value: 100 * r.carnot,
          unit: "%",
        },
        {
          label: "Heat to electricity, ideal regenerator",
          value: engine ? (100 * r.electric_W) / r.heatIn_W : 0,
          unit: "%",
        },
        {
          label: "Sloshing power, ½|p||U|·sin φ",
          value: r.reactive_W,
          unit: "W",
        },
        {
          label: "Work per cycle at the ambient end",
          value: r.work_J,
          unit: "J",
          digits: 3,
        },
        {
          label: "Pressure amplitude",
          value: r.pressure_Pa / 1000,
          unit: "kPa",
        },
        {
          label: "Gas displacement, peak to peak",
          value: 2000 * r.stroke_m,
          unit: "mm",
          digits: 2,
        },
        {
          label: "Impedance against a free wave",
          value: r.impedance,
          unit: "× ρc/A",
        },
      ],
      warning:
        r.apparent_W === 0
          ? "No oscillating flow, so no sound power"
          : r.cold_W === 0
            ? "Pressure and flow are 90° apart. A pure standing wave stores energy and carries none."
            : r.cold_W < 0
              ? "Sound power runs from hot to cold. The regenerator absorbs it and pumps heat, so the alternator must drive the wave."
              : undefined,
    };
  },
  plots(p) {
    const s = setupOf(p),
      r = thermoacoustic(s);
    const phi = s.phase_deg * rad;
    // The loop as two branches over one displacement grid.
    const half_mm = r.stroke_m > 0 ? 1000 * r.stroke_m : 1;
    const loop = Array.from({ length: 81 }, (_, i) => {
      const u = -1 + i / 40;
      const lead = Math.asin(Math.max(-1, Math.min(1, u)));
      const live = r.stroke_m > 0 ? r.pressure_Pa / 1000 : 0;
      return {
        x: u * half_mm,
        out: live * Math.cos(phi + lead),
        back: -live * Math.cos(phi - lead),
      };
    });
    const cycle = Array.from({ length: 73 }, (_, i) => {
      const angle = i * 5 * rad;
      const pressure = Math.cos(angle),
        flow = s.flow > 0 ? Math.cos(angle - phi) : 0;
      return { x: i * 5, pressure, flow, power: 2 * pressure * flow };
    });
    const phases = Array.from({ length: 73 }, (_, i) => -180 + i * 5);
    const sweep = phases.map((x) => ({
      x,
      ...thermoacoustic({ ...s, phase_deg: x }),
    }));
    return [
      {
        title: "Pressure against gas displacement at the ambient end",
        axis: "Displacement (mm)",
        unit: "kPa",
        lines: [
          {
            label: "Moving toward the hot end",
            points: loop.map((v) => ({ x: v.x, y: v.out })),
          },
          {
            label: "Moving back",
            points: loop.map((v) => ({ x: v.x, y: v.back })),
          },
        ],
      },
      {
        title: "Pressure, flow and power over one cycle",
        axis: "Cycle angle (°)",
        unit: "ratio",
        lines: [
          {
            label: "Pressure",
            points: cycle.map((v) => ({ x: v.x, y: v.pressure })),
          },
          {
            label: "Flow",
            points: cycle.map((v) => ({ x: v.x, y: v.flow })),
          },
          {
            label: "Power",
            points: cycle.map((v) => ({ x: v.x, y: v.power })),
          },
        ],
      },
      {
        title: "Acoustic power and alternator output against phase",
        axis: "Phase (°)",
        unit: "W",
        lines: [
          {
            label: "Cold end",
            points: sweep.map((v) => ({ x: v.x, y: v.cold_W })),
          },
          {
            label: "Hot end",
            points: sweep.map((v) => ({ x: v.x, y: v.hot_W })),
          },
          {
            label: "Electric",
            points: sweep.map((v) => ({ x: v.x, y: v.electric_W })),
          },
        ],
        marker: { x: p.phase, label: "Now" },
      },
    ];
  },
  draw(p, phase) {
    const s = setupOf(p),
      r = thermoacoustic(s);
    const phi = s.phase_deg * rad;
    const angle = 2 * Math.PI * phase;
    const cosine = cosDegrees(s.phase_deg);
    // Drawn displacement saturates so large strokes stay inside the duct.
    const coldSwing = (5 * r.stroke_m) / (r.stroke_m + 0.002);
    const hotSwing = Math.min(9, r.ratio * coldSwing);
    const swing = Math.sin(angle - phi);
    const squeeze = s.flow > 0 || s.drive > 0 ? Math.cos(angle) : 0;
    const floor = 8,
      roof = 36;
    const piston = 62 + hotSwing * swing;
    const parcels = (xs: number[], amplitude: number, tone: "cool" | "hot") =>
      xs.flatMap((x) =>
        [15, 22, 29].map((y) =>
          circle([x + amplitude * swing, y], 1.5, { fill: tone }),
        ),
      );
    // Power arrows scale with cos φ. The hot one is Th/Tc times the other.
    const reach = 26 * cosine;
    const coldReach = r.ratio > 0 ? reach / r.ratio : 0;
    // Phasors rotate once per cycle. Flow trails pressure by φ.
    const hub: Vec = [-66, -34];
    const tip = (length: number, a: number): Vec => [
      hub[0] + length * Math.cos(a),
      hub[1] + length * Math.sin(a),
    ];
    const flowLength = s.flow > 0 ? 13 : 0;
    // The loop: displacement across, pressure up.
    const centre: Vec = [44, -34];
    const wide = s.flow > 0 ? 26 : 0,
      tall = 15;
    const loopAt = (a: number): Vec => [
      centre[0] + wide * Math.sin(a - phi),
      centre[1] + tall * Math.cos(a),
    ];
    const loop = Array.from({ length: 73 }, (_, i) => loopAt(i * 5 * rad));
    const working = r.cold_W > 0 ? "good" : r.cold_W < 0 ? "cool" : "muted";
    const shapes: Shape[] = [
      // Duct and the gas inside it. Opacity follows the pressure swing.
      rect(-96, floor, 172, roof - floor, {
        fill: "gas",
        opacity: 0.2 + 0.012 * p.drive * squeeze,
      }),
      line(
        [
          [-96, roof],
          [92, roof],
          [92, floor],
          [-96, floor],
        ],
        { stroke: "metal", width: 1.4 },
      ),
      // Ambient exchanger, regenerator and hot exchanger.
      rect(-30, floor, 5, roof - floor, { fill: "cool", opacity: 0.9 }),
      rect(-25, floor, 26, roof - floor, { fill: "dark", opacity: 0.9 }),
      ...Array.from({ length: 12 }, (_, i) =>
        line(
          [
            [-23.5 + i * 2.1, floor + 1],
            [-23.5 + i * 2.1, roof - 1],
          ],
          { stroke: i < 4 ? "cool" : i < 8 ? "gas" : "hot", opacity: 0.7 },
        ),
      ),
      rect(1, floor, 5, roof - floor, { fill: "hot", opacity: 0.9 }),
      ...parcels([-84, -70, -56, -42], coldSwing, "cool"),
      ...parcels([18, 32, 46], hotSwing, "hot"),
      // Alternator piston, rod and coil.
      rect(piston, floor + 1, 5, roof - floor - 2, { fill: "accent" }),
      line(
        [
          [piston + 5, 22],
          [piston + 22, 22],
        ],
        { stroke: "metal", width: 2 },
      ),
      rect(80, 12, 9, 6, { fill: "field" }),
      rect(80, 26, 9, 6, { fill: "field" }),
      text(
        [-12, 40],
        "regenerator, " +
          (ambient_K - 273.15).toFixed(0) +
          " °C to " +
          p.hot.toFixed(0) +
          " °C",
        "muted",
        4.5,
      ),
      text([-62, -6], watts(r.cold_W) + " of sound", "force", 4.5),
      text([38, -6], watts(r.hot_W), "force", 4.5),
      text(
        [-98, 50],
        r.gain_W >= 0
          ? watts(r.gain_W) + " gained, " + watts(r.electric_W) + " electric"
          : watts(-r.gain_W) +
              " absorbed, " +
              watts(-r.electric_W) +
              " electric in",
        "accent",
        6,
        "start",
      ),
      // Phasor diagram.
      circle(hub, 18, { stroke: "muted", opacity: 0.5 }),
      line([hub, tip(18, angle)], { stroke: "gas", width: 1.6 }),
      circle(tip(18, angle), 1.6, { fill: "gas" }),
      text(tip(23, angle), "p", "gas", 5),
      text([-66, -58], "φ = " + p.phase + "°", "muted", 4.5),
      // The loop, shaded when it encloses work.
      line(
        [
          [centre[0] - 30, centre[1]],
          [centre[0] + 30, centre[1]],
        ],
        { stroke: "muted", opacity: 0.5 },
      ),
      line(
        [
          [centre[0], centre[1] - 19],
          [centre[0], centre[1] + 19],
        ],
        { stroke: "muted", opacity: 0.5 },
      ),
      polygon(loop, {
        fill: working,
        stroke: working,
        width: 1.2,
        opacity: 0.35,
      }),
      line(loop, { stroke: working, width: 1.4 }),
      circle(loopAt(angle), 2, { fill: "accent" }),
      text(
        [44, -58],
        "p–x loop " +
          (r.work_J > 0 ? "+" : "") +
          r.work_J.toFixed(2) +
          " J each cycle",
        working,
        4.5,
      ),
    ];
    if (flowLength > 0)
      shapes.push(
        line([hub, tip(flowLength, angle - phi)], {
          stroke: "accent",
          width: 1.6,
        }),
        circle(tip(flowLength, angle - phi), 1.6, { fill: "accent" }),
        text(tip(flowLength + 5, angle - phi), "U", "accent", 5),
        arc(hub, 6, angle - phi, angle, { stroke: "muted" }),
      );
    // Direction of travel around the loop, which reverses with the work.
    if (wide > 0 && cosine !== 0)
      shapes.push(arrow(loopAt(-0.25), loopAt(0.25), working));
    if (Math.abs(reach) > 0.5)
      shapes.push(
        arrow([38 - reach / 2, 2], [38 + reach / 2, 2], "force"),
        arrow([-62 - coldReach / 2, 2], [-62 + coldReach / 2, 2], "force"),
      );
    return shapes;
  },
  checks(p) {
    const s = setupOf(p),
      r = thermoacoustic(s);
    const scale = r.apparent_W;
    const quadrature = cycleAverage(r.pressure_Pa, s.flow, 90);
    const numeric = cycleAverage(r.pressure_Pa, s.flow, s.phase_deg);
    const area_J = loopWork(r.pressure_Pa, s.flow, s.phase_deg, s.freq_Hz);
    const cycle_J = s.freq_Hz > 0 ? scale / s.freq_Hz : 0;
    // Peak and trough of the instantaneous product p′U on a 0.5° grid.
    let peak = -Infinity,
      trough = Infinity;
    for (let i = 0; i < 720; i++) {
      const angle = (Math.PI * i) / 360;
      const product =
        r.pressure_Pa *
        Math.cos(angle) *
        s.flow *
        Math.cos(angle - s.phase_deg * rad);
      peak = Math.max(peak, product);
      trough = Math.min(trough, product);
    }
    const mirror = thermoacoustic({ ...s, phase_deg: s.phase_deg + 180 });
    // Time-domain route through the regenerator: the same mass flow leaves
    // the hot end at the lower hot density.
    const hotDensity = s.mean_Pa / (heliumR * s.hot_K);
    const continuity = cycleAverage(
      r.pressure_Pa,
      (r.density * s.flow) / hotDensity,
      s.phase_deg,
    );
    const entropyIn = r.heatIn_W / s.hot_K,
      entropyOut = r.heatOut_W / ambient_K;
    const product =
      r.gain_W !== 0
        ? (r.gain_W / r.heatIn_W) * (mirror.heatIn_W / mirror.gain_W)
        : 1;
    return [
      check(
        "For pure sinusoids 90° apart, the cycle average of pressure fluctuation times volume flow is zero. Show acoustic power separately from alternator output.",
        Math.abs(quadrature) <= 1e-12 * scale &&
          cosDegrees(90) === 0 &&
          Math.abs(numeric - r.cold_W) <= 1e-12 * scale,
        `At 90° the numerical average is ${quadrature.toExponential(1)} W against ½|p||U| = ${scale.toFixed(1)} W. At ${s.phase_deg}° it is ${numeric.toFixed(2)} W against ${r.cold_W.toFixed(2)} W from ½|p||U|·cos φ. Acoustic gain ${r.gain_W.toFixed(1)} W, alternator ${r.electric_W.toFixed(1)} W.`,
      ),
      check(
        "The pressure–volume loop encloses the work done each cycle",
        Math.abs(area_J - r.work_J) <= 1e-4 * cycle_J,
        `Loop area ${area_J.toFixed(4)} J by the shoelace rule over 720 points against ${r.work_J.toFixed(4)} J from power ÷ frequency.`,
      ),
      check(
        "Instantaneous power swings between the mean plus and minus ½|p||U|",
        Math.abs(peak - (r.cold_W + scale)) <= 1e-9 * scale &&
          Math.abs(trough - (r.cold_W - scale)) <= 1e-9 * scale,
        `Sampled ${trough.toFixed(1)} to ${peak.toFixed(1)} W against ${(r.cold_W - scale).toFixed(1)} to ${(r.cold_W + scale).toFixed(1)} W.`,
      ),
      check(
        "Shifting the flow by 180° reverses the power, and the engine's efficiency times the heat pump's coefficient of performance is one",
        near(mirror.cold_W, -r.cold_W, 1e-9, 1e-12 * scale) &&
          near(mirror.gain_W, -r.gain_W, 1e-9, 1e-12 * scale) &&
          near(product, 1, 1e-9),
        `${r.cold_W.toFixed(2)} W becomes ${mirror.cold_W.toFixed(2)} W. Efficiency × coefficient of performance = ${product.toFixed(6)}.`,
      ),
      check(
        "The same mass flow at both ends of an ideal regenerator multiplies acoustic power by Th/Tc and generates no entropy",
        Math.abs(continuity - r.hot_W) <= 1e-9 * scale * r.ratio &&
          near(entropyIn, entropyOut, 1e-9, 1e-12 * scale),
        `Hot-end power ${continuity.toFixed(2)} W from mass continuity in time against ${r.hot_W.toFixed(2)} W from Th/Tc = ${r.ratio.toFixed(3)}. Entropy in ${entropyIn.toFixed(4)} W/K, out ${entropyOut.toFixed(4)} W/K.`,
      ),
      check(
        "Electrical output never exceeds the acoustic gain, and the gain never exceeds the Carnot share of the heat supplied",
        r.electric_W <= r.gain_W &&
          r.gain_W <=
            r.carnot * Math.max(0, r.heatIn_W) + 1e-9 * scale * r.ratio,
        `Electric ${r.electric_W.toFixed(1)} W ≤ gain ${r.gain_W.toFixed(1)} W ≤ ${(100 * r.carnot).toFixed(1)} % of ${r.heatIn_W.toFixed(1)} W.`,
      ),
    ];
  },
};
