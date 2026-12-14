import {
  carbonDioxide,
  heliumGas,
  recuperate,
  type Isobar,
  type GasState,
} from "./realGas";
import type { Params } from "./types";

function compression(inlet: GasState, out: Isobar, eff: number) {
  const ideal = out.fromS(inlet.s);
  return out.fromH(inlet.h + (ideal.h - inlet.h) / eff);
}
function expansion(inlet: GasState, out: Isobar, eff: number) {
  const ideal = out.fromS(inlet.s);
  return out.fromH(inlet.h - (inlet.h - ideal.h) * eff);
}

// Closed recuperated sCO₂ cycle. Fixed low pressure of 8 MPa. The lowest
// cycle temperature is above the 304.128 K critical point.
export function co2Cycle(p: Params) {
  const low = carbonDioxide(8),
    high = carbonDioxide(p.high);
  const inlet = low.at(p.inlet);
  const compressed = compression(inlet, high, p.comp / 100);
  const heated = high.at(p.hot);
  const expanded = expansion(heated, low, p.turb / 100);
  const hx = recuperate(low, high, expanded, compressed, p.eff / 100);
  const compressor = compressed.h - inlet.h,
    turbine = heated.h - expanded.h;
  const heat = heated.h - hx.coldOut.h,
    rejected = hx.hotOut.h - inlet.h;
  const net = turbine - compressor;
  return {
    low,
    high,
    inlet,
    compressed,
    heated,
    expanded,
    hx,
    compressor,
    turbine,
    heat,
    rejected,
    net,
    efficiency: net / heat,
    carnot: 1 - inlet.T / heated.T,
    compressionIdealGas:
      (1.0 * inlet.T * ((p.high / 8) ** (0.188924 / 1.0) - 1)) / (p.comp / 100),
    loop: [inlet, compressed, hx.coldOut, heated, expanded, hx.hotOut],
  };
}

// Inverse cycle. Specify the load outlet temperature and solve how many
// watts of heat the circulating helium can lift there. Negative values
// identify loads that would need additional external refrigeration.
export function heliumCycle(p: Params) {
  const high = heliumGas(1),
    low = heliumGas(1 / p.ratio);
  const rejected = high.at(300);
  const load = low.at(p.cold);
  const hx = recuperate(high, low, rejected, load, p.eff / 100);
  const turbineIn = hx.hotOut,
    inlet = hx.coldOut;
  const expanded = expansion(turbineIn, low, p.turb / 100);
  const compressed = compression(inlet, high, p.comp / 100);
  // g/s times kJ/kg gives W.
  const compressor = p.flow * (compressed.h - inlet.h),
    turbine = p.flow * (turbineIn.h - expanded.h);
  const cooling = p.flow * (load.h - expanded.h),
    heat = p.flow * (compressed.h - rejected.h);
  const net = compressor - turbine;
  return {
    high,
    low,
    inlet,
    compressed,
    rejected,
    turbineIn,
    expanded,
    load,
    hx,
    compressor,
    turbine,
    cooling,
    heat,
    net,
    cop: cooling > 0 && net > 0 ? cooling / net : 0,
    carnot: load.T / (rejected.T - load.T),
    loop: [inlet, compressed, rejected, turbineIn, expanded, load],
  };
}
