# Pump calibration

Open [Pump calibration](http://localhost:5173/#lab/pump-calibration) or follow the link from **Centrifugal pump**. Select a record, change the fit and move **Held-out point**. The open circles in the first two plots are the source rows. The lines connect the predictions at those flows. The final plot shows the three signed test errors as a percentage of the reference. Its CSV contains only test rows.

## Two different records

- **Xue** uses eleven measured flow, head and power triples from Table 3 of [Xue, Lin, Zhang, Zhou, Lai and Hou (2022)](https://www.mdpi.com/2076-3417/12/15/7435), published under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). This is their 7,500 rpm water test. The [data module](../src/sim/workshop/data/pump-curves.ts) reverses the published order and converts m³/h to L/s by dividing by 3.6. At 3.10 m³/h they report 27.55 m head and 696 W. We recompute water power with 1,000 kg/m³ and 9.80665 m/s². Rounded data and the selected density can make efficiency differ slightly from the published percentages.
- **Wilo** uses the ten points in the [Berkeley Lab Buildings v11.1.2 Cronoline-IL 80/220-4/4 record](https://github.com/lbl-srg/modelica-buildings/blob/v11.1.2/Buildings/Fluid/Movers/Data/Pumps/Wilo/CronolineIL80slash220dash4slash4.mo), digitized from manufacturer curves. Multiply m³/s by 1,000 for L/s. Divide pressure rise in Pa by 9,806.65 Pa/m for head. At the sixth point, 18.1606 L/s × 142.807 kPa gives 2,593.46 W in the water. The 3,435.08 W input already includes the motor. The [Buildings documentation](https://simulationresearch.lbl.gov/modelica/releases/v11.1.2/help/Buildings_Fluid_Movers_Data_Pumps_Wilo.html) describes the product records.

## Evaluate unseen flows

Order each record by increasing flow and reserve rows 2, 6 and 9. The [fit](../src/sim/workshop/pumpFit.ts) centers and scales the training flow interval to −1 through +1 and orthonormalizes polynomial columns on the training rows. Head and input power have separate least-squares coefficients. The displayed root mean square error is the square root of the mean of the three squared test residuals. Residuals use prediction minus source.

| Record | Fit | Training rows | Head RMSE (m) | Power RMSE (W) |
| --- | --- | ---: | ---: | ---: |
| Xue | Linear | 8 | 0.911 | 8.02 |
| Xue | Quadratic | 8 | 0.099 | 6.16 |
| Xue | Cubic | 8 | 0.095 | 4.76 |
| Wilo | Linear | 7 | 0.888 | 157.24 |
| Wilo | Quadratic | 7 | 0.093 | 37.54 |
| Wilo | Cubic | 7 | 0.059 | 28.03 |

The three rows test interpolation on each record. Choosing a degree after looking at those rows makes them part of model selection. An independent test series would be needed to estimate performance at a new speed. The original **Centrifugal pump** experiment keeps its illustrative pipe and pump laws. Its savings calculations have no measured validation.

```sh
npm run --silent bench -- point pump-calibration record=0 model=1 point=2
npm run --silent bench -- point pump-calibration record=1 model=1 point=2
npm run --silent bench -- sweep pump-calibration record=1 model=2 plot=3
```

[Regression tests](../tests/pumpCalibration.test.ts) compare all six fits against independent least-squares values and perturb every held-out output to check that predictions stay fixed.
