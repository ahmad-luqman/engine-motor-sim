import { type PumpObservation, waterHead_Pa } from "./data/pump-curves";

// Reserve the same three interior positions in each record before fitting.
// All polynomial coefficients and the x scaling use training points only.
export const withheld = [1, 5, 8] as const;
export function fitPump(rows: PumpObservation[], degree: number) {
  if (!Number.isInteger(degree) || degree < 1 || degree > 3)
    throw Error("Select a linear, quadratic or cubic pump fit.");
  if (
    rows.length < 10 ||
    rows.some(
      (r, i) =>
        !Number.isFinite(r.flow_Ls) ||
        (i && r.flow_Ls <= rows[i - 1].flow_Ls) ||
        !Number.isFinite(r.head_m) ||
        !Number.isFinite(r.input_W) ||
        r.input_W <= 0,
    )
  )
    throw Error("Use distinct increasing flows and finite head and power.");
  const isTest = (i: number) => withheld.some((j) => j === i);
  const train = rows.filter((_, i) => !isTest(i));
  const start = train[0].flow_Ls,
    span = train.at(-1)!.flow_Ls - start;
  const x = (q: number) => (2 * (q - start)) / span - 1;
  // Least squares in a discrete orthonormal basis. Each column carries
  // the same transform into the evaluation grid as into the training grid.
  const basis: number[][] = [];
  const predictions = rows.map(({ flow_Ls }) => ({
    flow_Ls,
    head_m: 0,
    input_W: 0,
  }));
  for (let k = 0; k <= degree; ++k) {
    const column = rows.map((row) => x(row.flow_Ls) ** k);
    const dot = (value: (r: PumpObservation, i: number) => number) =>
      rows.reduce(
        (s, row, i) => (isTest(i) ? s : s + column[i] * value(row, i)),
        0,
      );
    for (const prev of basis) {
      const projection = dot((_, i) => prev[i]);
      column.forEach((_, i) => {
        column[i] -= projection * prev[i];
      });
    }
    const norm = Math.sqrt(dot((_, i) => column[i]));
    if (norm < 1e-10) throw Error("Pump fit needs more distinct flow rates.");
    column.forEach((_, i) => {
      column[i] /= norm;
    });
    basis.push(column);
    for (const key of ["head_m", "input_W"] as const) {
      const coefficient = dot((r) => r[key]);
      predictions.forEach((v, i) => {
        v[key] += coefficient * column[i];
      });
    }
  }
  const all = rows.map((source, i) => {
    const fit = predictions[i];
    return {
      source,
      fit,
      test: isTest(i),
      headError: fit.head_m - source.head_m,
      inputError: fit.input_W - source.input_W,
    };
  });
  const test = all.filter((r) => r.test);
  const rms = (key: "headError" | "inputError") =>
    Math.sqrt(test.reduce((s, r) => s + r[key] ** 2, 0) / test.length);
  return {
    all,
    test,
    trainingCount: train.length,
    headRMSE: rms("headError"),
    inputRMSE: rms("inputError"),
  };
}
export function waterPower(r: PumpObservation) {
  return (r.flow_Ls / 1000) * r.head_m * waterHead_Pa;
}
