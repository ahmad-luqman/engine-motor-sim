# Should the Inline-4 economy line have an interior minimum?

## Recommendation

Keep the present curve as the reference. First compare it with a measured, steady-state petrol engine map that includes high-load fuel flow and air ratio. If the engine runs rich where the slow end of a constant-power line crosses that map, try a smooth enrichment schedule there. The existing mixture control lets us test the fuel cost without changing the pressure calculation. Keep the knock indicator advisory.

An interior minimum is credible only if the engine can deliver the same power on both sides and uses more fuel on both sides. Check this on power lines held back from fitting. If the measured minimum lies on a limit, keep that result.

## What the solver does today

All simulator figures below come from running the unmodified solver at [0af49e1](https://github.com/ahmad-luqman/torquelab/tree/0af49e1fbb7209af0256e5d9f843fe7efd4994cd). The public sources describe the mechanisms. The control changes below are sensitivity tests, not calibrations.

I ran [`economy`](../src/sim/workshop/benches/economy-line.ts) with the [regression test's](../tests/workshop-loads.test.ts) 20 kW demand, 800 rpm floor and zero reserve. For each speed, `throttleFor` solves for the torque that delivers the demand. I used the returned `at` function and `bsfc_g_kWh` for the table. The first row uses the unrounded lower speed limit. Brake specific fuel consumption (BSFC) is fuel mass per unit of shaft work.

| Speed (rpm) | Throttle (%) | Torque (N·m) | Fuel (g/s) | BSFC (g/kWh) |
| ---: | ---: | ---: | ---: | ---: |
| 1,205.05 | 100.00 | 158.49 | 1.306 | 234.99 |
| 1,300 | 91.67 | 146.91 | 1.325 | 238.43 |
| 1,500 | 77.72 | 127.32 | 1.366 | 245.85 |
| 2,000 | 55.76 | 95.49 | 1.475 | 265.49 |
| 3,000 | 36.14 | 63.66 | 1.725 | 310.44 |
| 4,000 | 29.52 | 47.75 | 2.026 | 364.73 |
| 6,000 | 36.76 | 31.83 | 2.810 | 505.87 |
| 7,200 | 64.12 | 26.53 | 3.337 | 600.62 |

At fixed power the required torque falls as speed rises. In [`singleZone`](../src/sim/thermal.ts), the engine pays a rising friction cost on each cycle and runs more cycles per second. Throttling lowers inlet pressure, and the intake and exhaust strokes already charge the pressure difference as pumping work. Adding a second manifold-pressure loss would count it twice. From the first row to 3,000 rpm, friction power rises from 1.62 to 5.56 kW and pumping loss from 0.08 to 2.84 kW. I multiplied each [loss pressure](PHYSICS.md#reciprocating-combustion) by engine displacement and cycle rate. Near rated speed the throttle opens again as filling falls, but friction alone reaches 28.29 kW.

The stock spark cycle retains 73% of the fuel energy at these points. Burn duration varies with speed, but slower cycles lose no extra heat to the walls and the knock reading never changes the spark. Nothing offsets the savings at low speed. At every whole-kW demand from 2 through 80 kW with the same limits, all 73 reachable curves rose across all 41 samples. With the bench defaults of 1,200 rpm minimum and 10% reserve, the 20 kW minimum moves to 1,328 rpm and 239.46 g/kWh. The reserve binds.

## What the map lesson measures

I ran [`operatingMap`](../src/sim/maps.ts) and [`mapLesson`](../src/sim/lessons.ts) on the default presets. The lesson compares cells within 3% of a target set at 30% of sampled peak power. For the Inline-4 it picks 22.08 kW at 1,320 rpm and full throttle against 22.69 kW at 3,120 rpm and 40% throttle. These give the [published](IMPLEMENTATION.md) 235 and 303 g/kWh. All nine petrol and both diesel maps favour the slow cell.

A minimum between those cells can leave the answer unchanged. The lesson calls a difference below 3% of the cheaper reading a tie. [The Inline-4 test](../tests/lessons.test.ts) is stricter and requires the fast cell to cost over 20% more. Rebuild the grid after any torque change because both the target and the selected cells can move.

## Options for spark-ignition pistons

### Enrich the mixture under sustained high load

[EPA's engine mapping study](https://www.epa.gov/sites/default/files/2018-10/documents/sae-paper-2018-01-1412.pdf#page=10) distinguishes initial from sustained high-load fuelling. At a given power the slow end needs high torque. If enrichment fades as torque falls, fuel use can fall before friction takes over. In the current oxygen-limited calculation extra rich fuel adds no work. At the 20 kW full-throttle edge, setting λ to 0.90 raised BSFC to 261.10 g/kWh, above the stock 245.85 at 1,500 rpm.

**Impact and lesson.** I recomputed only the full-throttle petrol rows with `mapPoint`, then reran `mapLesson`. At λ = 0.90 the slow petrol cell rose to 261.47 g/kWh and all 11 still chose slow. At 0.80 the petrol maps tied and at 0.75 they chose fast. Diesels stayed unchanged. The 0.90 case already breaks the Inline-4 test's margin. If applied immediately on the road, enrichment would also raise the [level pull totals](../tests/road.test.ts) of 21.92 and 23.62 g at ratios 5 and 8. The default part-load dyno point would stay unchanged.

**Effort and risk.** Small for a steady schedule, larger for a timed controller. Use measured transitions and account for unburned fuel. A step at full throttle could manufacture a minimum. Applying a sustained fuel rate to a short pull could overstate its cost.

### Retard spark where knock limits timing

[Yang, Dec and Sjöberg](https://www.osti.gov/servlets/purl/1123527#page=11) describe the extra time for autoignition at low speed and how later combustion lets expansion cool the end gas. Moving heat release later can reduce work per unit fuel. At the full-throttle edge above, changing advance from 16° to 12° before top dead centre lowered the [knock integral](PHYSICS.md#knock-indicator) from 1.25 to 0.97, but power fell to 19.64 kW. That removes the old edge. An interior minimum requires a fuel penalty at speeds that can still meet demand.

**Impact and lesson.** As a sensitivity check I reran petrol cells with an original integral of at least 1 at 12° advance. The slow Inline-4 cell rose to 239.68 g/kWh and all 11 still chose slow. At full throttle and 1,500 rpm the published integral of 1.04 became 0.92. The default 20 kW reserve point already reads 0.98, so this trigger would leave its timing alone. Recheck the full-throttle torque boundary and the [indicator tests](../tests/endGas.test.ts).

**Effort and risk.** High. Recompute pressure, torque and knock at each trial timing, then solve again for throttle. The [pressure replay](KNOCK.md) tests onset on supplied traces. It cannot establish a safe timing limit for a simulated engine.

### Account for time spent losing heat to the walls

Integrate heat transfer over crank angle using gas temperature, wall temperature, exposed area and elapsed time. Replace the wall contribution in the fixed loss allowance. At low speed each degree takes longer, but gas motion also slows. [MIT's heat-transfer scaling](https://ocw.mit.edu/courses/2-61-internal-combustion-engines-spring-2017/df96f507776900c0dde50a4b50f422ce_MIT2_61S17_lec18.pdf#page=10) gives a loss fraction proportional to (brake mean effective pressure × speed)⁻⁰·². That product is constant along a fixed-power line for this displacement. Only departures from that scaling, such as changes in gas temperature or motion with load, could bend the curve enough.

**Impact and lesson.** I would expect slow to keep winning under the simple scaling. A calibrated heat-transfer model needs a fresh map run. Unless anchored at 3,600 rpm, it would change the [reference](PHYSICS.md#reproducible-reference-points) 106.89 N·m, 40.30 kW and 29.96% efficiency. Recheck the [776.55°C exhaust reading](../tests/workshop-systems.test.ts), the [40.81 N·m cut-cylinder mean and 89.39 N·m half-order amplitude](../tests/experiment.test.ts), and the [273 masked map cells](../tests/maps.test.ts). The masked count changes only if points cross zero power.

**Effort and risk.** High for a cycle-resolved calculation. It needs wall conditions, a low-speed treatment that remains finite at rest, and a check on the energy balance. Feeding the live piston temperature back into a steady map would make the result depend on thermal history.

For any option, replace the [strictly rising curve assertion](../tests/workshop-loads.test.ts) only where the new data justify it. Compare the optimum and both feasible neighbours with an independent throttle search. Retain tests for binding limits and unreachable demands.
