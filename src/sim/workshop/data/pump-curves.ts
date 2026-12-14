// Public records in their published units. Only the measured Q, H, P columns
// from Xue et al. are used. Each record is sorted into increasing flow below.
// Full attribution, conversion and evaluation protocol in docs/CALIBRATION.md.
export const xueSource = {
  label: "Xue et al. · 7,500 rpm water pump, Table 3 (CC BY 4.0)",
  url: "https://www.mdpi.com/2076-3417/12/15/7435",
};
export const wiloSource = {
  label: "Berkeley Lab · Wilo Cronoline-IL 80/220-4/4 product curve",
  url: "https://simulationresearch.lbl.gov/modelica/releases/v11.1.2/help/Buildings_Fluid_Movers_Data_Pumps_Wilo.html#Buildings.Fluid.Movers.Data.Pumps.Wilo.CronolineIL80slash220dash4slash4",
};

// Xue, Lin, Zhang, Zhou, Lai & Hou (2022), doi:10.3390/app12157435,
// CC BY 4.0, https://creativecommons.org/licenses/by/4.0/.
// Flow (m³/h), head (m), reported pump power (W).
const measured = [
  [0.95, 31.51, 578],
  [1.42, 30.76, 596],
  [1.8, 30.28, 620],
  [2.14, 29.72, 645],
  [2.9, 28, 693],
  [3.1, 27.55, 696],
  [3.99, 24.78, 749],
  [4.54, 22.47, 774],
  [4.92, 20.57, 788],
  [5.37, 18.31, 801],
  [5.63, 16.6, 804],
];
// LBL Buildings v11.1.2, CronolineIL80slash220dash4slash4.mo.
// Flow (m³/s), pressure increase (Pa), total electrical input (W).
const product = [
  [0.00303454715219, 168215.17064, 1905.29339941],
  [0.00578898225957, 166653.242326, 2202.03582759],
  [0.00863678804855, 164291.843595, 2548.86483304],
  [0.0113912231559, 161128.282627, 2812.07908132],
  [0.0146125116713, 154367.77774, 3146.06691483],
  [0.0181605975724, 142807.085577, 3435.07911022],
  [0.0214285714286, 128439.498542, 3592.75276695],
  [0.0248366013072, 108468.216086, 3710.09774539],
  [0.0274042950514, 92889.3102384, 3774.78991597],
  [0.0282446311858, 86895.3009775, 3793.34692457],
];
export type PumpObservation = {
  flow_Ls: number;
  head_m: number;
  input_W: number;
};
export const waterHead_Pa = 1000 * 9.80665;
export const pumpRecords = [
  {
    title: "Xue · 7,500 rpm",
    origin: "Measured",
    power: "Pump power",
    source: xueSource,
    rows: measured.map(([q, head_m, input_W]) => ({
      flow_Ls: q / 3.6,
      head_m,
      input_W,
    })),
  },
  {
    title: "Wilo · Cronoline",
    origin: "Product curve",
    power: "Electrical input",
    source: wiloSource,
    rows: product.map(([q, pa, input_W]) => ({
      flow_Ls: q * 1000,
      head_m: pa / waterHead_Pa,
      input_W,
    })),
  },
];
