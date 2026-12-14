// Chun, Heywood & Keck, Prediction of knock occurrence in a spark-ignition
// engine, Fig. 3. Approximate manual readings of the plotted traces, not
// transducer samples. Pressure in atm absolute, angle relative to TDC.
// All traces end at −3°, before the first onset. See docs/KNOCK.md.
export const pressureAngles = [
  -40, -36, -32, -28, -24, -22, -20, -18, -16, -14, -12, -10, -8, -7, -6, -4,
  -3,
];
export const pressureTraces = [
  [
    6, 7, 8, 9.1, 10.8, 12, 13.8, 16.1, 19.5, 23.9, 29.5, 34.8, 40.2, 43, 45.4,
    49.2, 51,
  ],
  [
    6, 7, 8, 9.1, 10.7, 11.8, 13.3, 15, 17.7, 21, 25.1, 29.4, 34.5, 36.7, 39.2,
    43.6, 45.4,
  ],
  [
    6, 7, 8, 9.1, 10.7, 11.7, 13, 14.5, 16.8, 19.9, 23.7, 28.1, 32.8, 35.2,
    37.2, 41.3, 43.1,
  ],
  [
    6, 7, 8, 9.1, 10.6, 11.6, 12.7, 14.2, 16.6, 19.5, 22.9, 25.7, 29.3, 30.9,
    32.2, 35.9, 38.1,
  ],
  [
    6, 7, 8, 9.1, 10.6, 11.5, 12.6, 14, 16, 18.3, 21.1, 24.3, 28.3, 30, 31.8,
    35.5, 36.9,
  ],
  [
    6, 7, 8, 9.1, 10.5, 11.4, 12.4, 13.6, 15.3, 17.6, 20.3, 23.3, 27.1, 28.7,
    30.6, 34.5, 36.1,
  ],
];
// Separate observations, read to the nearest half degree. The prediction
// takes only a pressure array. No measured timing enters its calculation.
export const observedOnsets = [-2, 0, 1.5, 3.5, 4.5, 6];
