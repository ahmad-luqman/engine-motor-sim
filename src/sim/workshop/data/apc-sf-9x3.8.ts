// APC Slow Flyer 9 × 3.8 propeller, measured at the University of Illinois
// at Urbana-Champaign (UIUC Propeller Data Site, volume 1).
// Index: https://m-selig.ae.illinois.edu/props/volume-1/propDB-volume-1.html
//
// The four tables below are the published text files, stored verbatim.
// Retrieved 2026-12-13 with a plain GET. Do not edit a digit by hand;
// fetch the file again instead.
//
// Columns: J is the advance ratio V / (n·D), CT the thrust coefficient
// T / (ρ·n²·D⁴), CP the power coefficient P / (ρ·n³·D⁵) and eta the
// published efficiency. n is in revolutions per second.

// Wind-tunnel run at 4,017 rpm (reference).
// https://m-selig.ae.illinois.edu/props/volume-1/data/apcsf_9x3.8_2269rd_4017.txt
export const run4017_txt = `J       CT       CP       eta
0.154   0.0769   0.0352   0.336
0.199   0.0704   0.0342   0.409
0.236   0.0651   0.0335   0.458
0.270   0.0579   0.0319   0.490
0.311   0.0521   0.0312   0.520
0.359   0.0437   0.0298   0.526
0.402   0.0346   0.0280   0.498
0.445   0.0247   0.0259   0.425
0.480   0.0166   0.0239   0.333
0.520   0.0052   0.0209   0.128
0.568   -0.0051   0.0188   -0.153
0.608   -0.0158   0.0162   -0.593
0.656   -0.0287   0.0129   -1.459
0.680   -0.0353   0.0112   -2.133
0.731   -0.0505   0.0075   -4.952
`;

// Wind-tunnel run at 5,010 rpm (reserved for testing).
// https://m-selig.ae.illinois.edu/props/volume-1/data/apcsf_9x3.8_2270rd_5010.txt
export const run5010_txt = `J       CT       CP       eta
0.119   0.0851   0.0369   0.274
0.150   0.0802   0.0359   0.336
0.186   0.0764   0.0356   0.400
0.219   0.0717   0.0349   0.449
0.253   0.0663   0.0340   0.494
0.286   0.0610   0.0331   0.527
0.318   0.0556   0.0320   0.552
0.353   0.0489   0.0306   0.566
0.387   0.0422   0.0292   0.560
0.415   0.0365   0.0281   0.539
0.452   0.0272   0.0262   0.470
0.479   0.0208   0.0247   0.403
0.517   0.0120   0.0226   0.275
0.553   0.0028   0.0201   0.076
0.586   -0.0067   0.0178   -0.219
0.607   -0.0125   0.0163   -0.466
0.650   -0.0237   0.0133   -1.154
`;

// Wind-tunnel run at 6,018 rpm (reference).
// https://m-selig.ae.illinois.edu/props/volume-1/data/apcsf_9x3.8_2271rd_6018.txt
export const run6018_txt = `J       CT       CP       eta
0.098   0.0915   0.0389   0.229
0.128   0.0877   0.0385   0.291
0.153   0.0844   0.0380   0.340
0.180   0.0807   0.0374   0.388
0.206   0.0770   0.0368   0.431
0.235   0.0724   0.0360   0.472
0.264   0.0680   0.0353   0.509
0.289   0.0638   0.0345   0.535
0.320   0.0580   0.0331   0.561
0.347   0.0532   0.0320   0.575
0.368   0.0490   0.0311   0.580
0.403   0.0408   0.0294   0.560
0.428   0.0354   0.0282   0.538
0.457   0.0289   0.0267   0.493
0.481   0.0231   0.0253   0.439
0.507   0.0168   0.0237   0.358
0.530   0.0105   0.0223   0.250
`;

// Static run: zero airspeed, swept rpm.
// https://m-selig.ae.illinois.edu/props/volume-1/data/apcsf_9x3.8_static_2553rd.txt
export const static_txt = `RPM    CT       CP
2504   0.0886   0.0372
2800   0.0872   0.0348
3047   0.0907   0.0359
3332   0.0909   0.0363
3611   0.0927   0.0363
3914   0.0928   0.0358
4165   0.0968   0.0375
4480   0.0977   0.0380
4746   0.0984   0.0382
5041   0.1005   0.0390
5299   0.1014   0.0394
5597   0.1025   0.0401
5877   0.1035   0.0403
6160   0.1054   0.0413
6417   0.1056   0.0413
6713   0.1083   0.0423
`;

export type TunnelRow = { J: number; CT: number; CP: number; eta: number };
export type StaticRow = { rpm: number; CT: number; CP: number };

// Whitespace-separated numbers under one header line.
function rows(table: string, columns: string[]) {
  const [header, ...lines] = table.trim().split("\n");
  if (header.trim().split(/\s+/).join(" ") !== columns.join(" "))
    throw Error("Unexpected columns: " + header);
  return lines.map((l) => {
    const values = l.trim().split(/\s+/).map(Number);
    if (values.length !== columns.length || !values.every(Number.isFinite))
      throw Error("Unreadable row: " + l);
    return values;
  });
}

const tunnel = (table: string): TunnelRow[] =>
  rows(table, ["J", "CT", "CP", "eta"]).map(([J, CT, CP, eta]) => ({
    J,
    CT,
    CP,
    eta,
  }));

export const apcSlowFlyer9x38 = {
  name: "APC Slow Flyer 9 × 3.8",
  diameter_m: 9 * 0.0254, // 9 in, from the propeller's designation
  // Nominal speeds, from the file names.
  low: { rpm: 4017, rows: tunnel(run4017_txt) },
  test: { rpm: 5010, rows: tunnel(run5010_txt) },
  high: { rpm: 6018, rows: tunnel(run6018_txt) },
  static: rows(static_txt, ["RPM", "CT", "CP"]).map(
    ([rpm, CT, CP]): StaticRow => ({ rpm, CT, CP }),
  ),
};
