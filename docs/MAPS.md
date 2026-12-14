# Operating maps and measurement checks

Choose **Experiments → Operating map** on a supported machine. From **Road load**, use **View map** to add the white drive trace. Fuel is summed over the original time steps in twelve equal rpm bands. Each step uses its mean rpm. Each band button selects a recorded sample near the center of that speed band.

**Select a cell** with the pointer or use the two sliders. **Open point on bench** restores its exact axes, including the fractional Mach samples between hundredths. Browser Back restores the previous selection and projection. **Share** captures the current selection and model inputs. **Map CSV** contains all 2,541 predictions, in rows of 121 speeds from the smallest to the largest value of the vertical axis. Cell indices start at zero. These two commands evaluate the same inline-four point.

```sh
npm run --silent bench -- point '#i4?v=1&d=1&lab=map&cell=1633'
npm run --silent bench -- point i4 rpm=3600 throttle=65
```

**Select the white trace** or use **Inspect drive samples**. Move **Drive time** to distinguish samples with the same rpm and throttle, such as several seconds of cruise. These readings use the actual engine inputs at that instant. **Open point on bench** holds the recorded rpm, keeps the exact throttle and cooling, and starts each piston at the run’s mean crown temperature. The bench takes over from the road model. Choose **Nearest grid cell** to return to the regular speed and throttle controls.

A shared drive sample uses `at` in seconds in place of `cell`. The cursor uses the last recorded point at or before that time, including the finish for a later request up to 60 s. This example restores the sample at 12 s on a 300 m climb starting with warm pistons.

```sh
npm run --silent bench -- point '#i4?v=1&d=1&lab=map&throttle=100&ratio=5&grade=4&trip=300&wall=175&at=12'
```

## What each map means

| Model | Horizontal axis | Vertical axis | Quantities available for comparison |
| --- | --- | --- | --- |
| Four-stroke bench engine | `rpm`, 0 to rated speed | `throttle_pct`, 0–100 | `bsfc_g_kWh`, `efficiency_pct`, `power_kW` |
| PM synchronous | `rpm`, 0–12,500 | `command_pct`, 0–100 | `efficiency_pct`, `power_kW` at a specified `winding_C` |
| High-bypass turbofan | `mach`, 0–0.95 | `altitude_m`, 0–16,000 | `thrust_N` at the selected throttle |
| Triple expansion | `rpm`, 0 to rated speed | `cutoff_pct`, 20–80 | `steam_kg_s`, `net_kW`, `power_kW`, `pump_kW` |

All points are model predictions with speed or flight conditions imposed. A cell has no operating history. Motor resistance uses the stated winding temperature. Marine net output subtracts feed-pump work from shaft power. At the stock 85% throttle, sea-level static thrust is 128.39 kN with zero flight power. Insufficient turbine work or bypass pressure leaves thrust blank.

- Brake specific fuel consumption is fuel mass flow in kg/s times 3.6 × 10⁹ divided by shaft power in watts. Specific consumption and motoring efficiency require positive shaft output and positive input. The default inline-four leaves 273 points empty. Signed power remains available. Specific consumption colors saturate at the 95th percentile to show the useful range. The values in the inspector and CSV retain the full magnitude.
- Contours interpolate only along edges of squares with four available corners. They show 20%, 40%, 60% and 80% of the displayed color range. **Torque axis** plots discrete samples where only one command on the sampled, piecewise-linear characteristic gives that torque. It omits plateaus and crossings.
- **Local sensitivity** changes one input at a time. Variations are ±0.05 bar of boost, ±10 °C winding temperature, ±5 throttle percentage points or ±0.5 bar boiler pressure, within the supported range. Other controls stay fixed. A local difference does not establish an optimum.

## Compare data from a test

Select the quantity, download **CSV template** and supply your own observations. No experimental dataset ships with the simulator. A fuel-consumption file uses this header.

```csv
machine,rpm,throttle_pct,bsfc_g_kWh,conditions,source,split
```

1. Use the exact preset or custom machine ID. Replace the speed, control and quantity columns with the matching keys in the table. Motor data also needs `winding_C` on every row, equal to the selected temperature. Use decimal points and the named units. One file represents one machine and quantity.
2. Record ambient and test conditions in `conditions`, and the original run, instrument or dataset reference in `source`. These are required text fields. Match the remaining bench settings yourself. The software cannot infer an instrument or recreate a test setup from free text.
3. Put every observation at a given speed in the same split, either `fit` or `test`. Reserve at least one other speed for testing before fitting. Average repeats at each speed and control first. Use one record per line and quote fields containing commas. Double a quote inside quoted text. Files are limited to 1 MiB and 5,000 rows.
4. **Import CSV** shows white fit points and pink test points over the original predictions in the command view. The solver evaluates each recorded pair of coordinates directly, including points between grid cells. Unavailable predictions carry a reason and contribute to neither the fit nor the errors.
5. **Comparison JSON** includes the original observations, sources, conditions, solver revision, controls and results. Imported data stays in the current view and is excluded from shared links. Changing the selected quantity or winding temperature clears it.

For each available fit row let `p` be the raw model prediction and `y` the observation. The comparison estimates a single nonnegative multiplier through the origin, `k = max(0, Σ(p y) / Σ(p²))`. It requires a nonzero fit prediction. Test rows alone determine both root mean square errors, using residuals `p − y` and `k p − y`. Each available test observation has equal weight. The multiplier never changes machine parameters or map colors. This checks a simple scale correction on the supplied data. It cannot establish general accuracy, and scaled results can exceed physical bounds.

The same calculation runs locally from a terminal. Substitute the path to your CSV.

```sh
npm run --silent bench -- validate i4 measurements=observations.csv metric=bsfc_g_kWh
npm run --silent bench -- validate pmsm winding=90 measurements=motor.csv metric=efficiency_pct
```
