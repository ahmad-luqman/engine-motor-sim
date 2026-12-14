# Knock onset in iso-octane

Open [cycle 1](http://localhost:5173/#lab/knock-onset?v=1&cycle=1) and compare [cycle 6](http://localhost:5173/#lab/knock-onset?v=1&cycle=6). The faster pressure rise in the first record compresses the unburned gas earlier. The predicted ignition angle moves from about 2° before top dead centre to 4.5° after it. The gold dot marks the parcel under study. Drag the cycle cursor to see its temperature, ignition delay and accumulated induction.

## What the experiment measures

Chun, Heywood and Keck published [six individual iso-octane cycles in Figure 3](https://james-keck-memorial-collection.unibs.it/JCKeck-papers/ChunHeywoodKeck-IntlSympCombustionInst-22-455-1989.pdf#page=5). Their single-cylinder engine ran at 1,500 rpm, wide open throttle, equivalence ratio 1.06 and spark 40° before top dead centre. The [data file](../src/sim/workshop/data/knock-traces.ts) contains approximate readings from the printed curves. The six onset arrows were read separately to the nearest half degree. Some traces overlap, particularly early in compression.

All six input traces stop 3° before top dead centre. The [solver](../src/sim/workshop/knock.ts) uses linear interpolation between pressure readings. It extends the slope between −7° and −3° through +8° to avoid using the pressure rise caused by knock itself. This simple extrapolation is most uncertain for the latest events. The temperature at spark, about 640 K, is an estimate from the authors’ [model in Figure 6](https://james-keck-memorial-collection.unibs.it/JCKeck-papers/ChunHeywoodKeck-IntlSympCombustionInst-22-455-1989.pdf#page=6).

## How the calculation works

For the unburned core use `T = T₀ (p/p₀)^((γ−1)/γ)` with γ = 1.30. At octane number 100 the [Douaud–Eyzat correlation](https://www.sciencedirect.com/science/article/pii/S0016236115009667) gives the ignition delay `τ = 17.68 p^−1.7 exp(3800/T)` in milliseconds for absolute pressure in atmospheres and temperature in kelvin. The [Livengood–Wu integral](https://ticel.net.technion.ac.il/files/2017/02/2_Amiel-and-Tartakovsky_2016-32-0006.pdf#page=3) accumulates `dt/τ` from spark, with `dt = 1000 dθ / (6 rpm)` in milliseconds for degrees of crank travel. Trapezoids of 0.1° and interpolation of the first crossing of one give the estimated autoignition angle. No coefficient is fitted to these six observed angles.

| Cycle | Observed ° after TDC | Estimated ° after TDC |
| --- | ---: | ---: |
| 1 | −2.0 | −2.0 |
| 2 | 0.0 | 0.3 |
| 3 | 1.5 | 1.2 |
| 4 | 3.5 | 3.4 |
| 5 | 4.5 | 4.1 |
| 6 | 6.0 | 4.5 |

Mean absolute error is 0.43° using unrounded predictions. The biggest miss is cycle 6, about 1.54° early. These summary statistics describe six digitized examples at one operating point. Figure resolution, the initial temperature estimate and projection uncertainty limit their precision. The [tests](../tests/knock.test.ts) also compare a constant-pressure analytic solution and a 20-fold refinement in crank angle.

## What changes with the controls

Higher replay speed gives the gas less time per degree. A higher starting temperature shortens the modeled ignition delay. Both controls leave the pressure record fixed. The [cooler, faster replay of cycle 6](http://localhost:5173/#lab/knock-onset?v=1&cycle=6&initial=600&rpm=2500) has no crossing by +8°. Later behaviour remains unknown. The last plot keeps the original conditions for comparison.

The model has no flame arrival, two-stage chemistry, pressure waves or post-ignition feedback. It tests autoignition timing on known knocking cycles. It cannot distinguish all knocking from non-knocking cycles, predict intensity or set a knock limit. The 3D engine presets, boost response, operating maps and road model retain their existing single-zone assumptions.

```sh
npm run --silent bench -- point knock-onset cycle=6
npm run --silent bench -- sweep knock-onset plot=3 > onset.csv
```
