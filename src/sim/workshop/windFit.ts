import { actuatorDisk } from "./benches/wind-turbine";
import { type swiftBins } from "./data/swift-power";
import { rmsError, throughOrigin } from "./regression";

type Bin = (typeof swiftBins)[number];
const rotorArea = Math.PI * (2.1 / 2) ** 2,
  density = 1.225;
const incident = (b: Bin) =>
  actuatorDisk(b.wind, 0, density, rotorArea).windPower_W;
const reserved = (i: number) => i > 0 && i % 3 === 0;

// The first and last bins are in the training set. Each withheld bin is
// bracketed by two training speeds. No extrapolation or clipping of the
// measured low-wind grid draw or high-wind reduction in output.
export function fitWind(bins: Bin[]) {
  const train = bins.filter((_, i) => !reserved(i));
  const idle = train.filter((b) => b.wind < 4);
  const standby_W = idle.reduce((sum, b) => sum + b.power_W, 0) / idle.length;
  const growing = train.filter((b) => b.wind >= 5 && b.wind <= 11);
  const capture = throughOrigin(
    growing,
    incident,
    (b) => b.power_W - standby_W,
  );
  const all = bins.map((b, i) => {
    const wind_W = incident(b);
    const capped_W = Math.min(1000, wind_W * capture + standby_W);
    const held = reserved(i);
    const a = bins[i - 1],
      c = bins[i + 1];
    const local_W = held
      ? a.power_W +
        ((c.power_W - a.power_W) * (b.wind - a.wind)) / (c.wind - a.wind)
      : b.power_W;
    return { ...b, bin: i + 1, held, wind_W, local_W, capped_W };
  });
  const test = all.filter((b) => b.held);
  return {
    all,
    test,
    capture,
    standby_W,
    trainingCount: train.length,
    localRMSE: rmsError(test, (b) => b.local_W - b.power_W),
    cappedRMSE: rmsError(test, (b) => b.capped_W - b.power_W),
  };
}
