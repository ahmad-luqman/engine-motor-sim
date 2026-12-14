# Vehicle and engine dynamics

## Wheelspin and load transfer

[Standing start](http://localhost:5173/#lab/standing-start) uses a fixed grip limit so that clutch and shift costs can be isolated. Its companion [Wheelspin and load transfer](http://localhost:5173/#lab/wheelspin) gives the driven wheels their own inertia and distinguishes road speed from tread speed. Both share the inline-four torque and fuel tables, gearing, 1,400 kg car and 0.31 m rolling radius.

| Test | Run | Time to 100 km/h |
| --- | --- | ---: |
| From rest | Full torque | 14.69 s |
| From rest | Traction control | 13.54 s |
| From 50 km/h | Stay in fourth | 13.93 s |
| From 50 km/h | Shift down to second | 8.81 s |

Set the static front share to 50% and compare front and rear drive. At zero centre-of-mass height the times match. Raise the centre and the rear axle gains normal load under acceleration. With traction control the tread follows road speed. A longer clutch slip can cost heat even when it saves time.

### Model and tests

The [solver](../src/sim/workshop/traction.ts) balances longitudinal momentum and pitch under quasi-static load transfer. With road resistance at the centre of mass, the load transferred rearward is ΔN = m a h / L. At each step it solves −μ N ≤ F ≤ μ N using the actual driven axle load, including this transfer. The [vehicle body equations](https://www.mathworks.com/help/sdl/ref/vehiclebody.html) and [longitudinal wheel model](https://www.mathworks.com/help/vdynblks/ref/longitudinalwheel.html) give the physical background.

The driven wheel pair has equivalent translating mass I/r² at its tread. First solve for sticking at both contacts. If tyre force saturates, solve clutch lock again with that force. Limit clutch torque and solve tyre contact with the resulting drive torque. The gearbox uses 93% efficiency with power direction accounted for. A 4 ms step is split at contact reversals, the end of a shift and the target speed. Work uses midpoint speeds, which account for the change in kinetic energy at each impulse.

Sliding friction is assumed to be 80% of static grip. The ideal controller targets 98.5% of available grip through fuel and clutch torque. The engine is governed during launch. Fuel tapers off from 6,800 to 7,100 rpm. An upshift is requested at a road speed equivalent to 6,000 rpm in the current gear. The passing test picks the shortest ratio leaving at least 1,000 rpm before that threshold. The input speed changes with the selected ratio while the engine and wheels coast independently during the shift. The drawings slow both wheel rotations by a factor of ten.

[Tests](../tests/traction.test.ts) independently check the reflected inertias, forward and braking grip limits, zero-height symmetry, contact heating and work balance. At the default launch, reducing the step to 2 ms changes elapsed time by under 0.002 s. These are predictions with an assumed contact law. The model has no measured tyre curve, suspension travel or combined cornering forces.

```sh
npm run --silent bench -- point wheelspin control=1
npm run --silent bench -- point wheelspin start=2
npm run --silent bench -- sweep wheelspin start=2 plot=3
```

## Rotating masses

In **Engine balance → Tune crank**, set an added rotating pin mass at the crank radius and an opposing counterweight at a selected eccentricity. Both inputs are totals per throw, in grams. The eccentricity is in millimetres. The defaults add zero mass, preserving the original calculations. These are user-supplied point masses. The illustrated crank webs have no inferred mass.

For crank angle θ, bank tilt β and firing phase φ, a throw points in the Y–Z direction (cos α, sin α), where α = θ + β − φ. In SI units the [rotating reaction](../src/sim/balance.ts) is this unit vector times (mₚ r − m꜀ e) ω². Each throw also contributes a transverse moment (−x Fz, x Fy) and adds mₚ r² + m꜀ e² to [shaft inertia](../src/sim/counterweight.ts). Matching the two mass moments cancels their force. Both still contribute inertia. Shaft torque and the second-order piston forces are unchanged.

[Try the single cylinder](http://localhost:5173/#single?v=1&d=1&lab=balance&rpm=3600&angle=0&cwMass=173&cwRadius=40). Without a counterweight the primary peak is 1,963.64 N. With 173 g at 40 mm, the vertical component peaks at 980.15 N and the lateral component at 983.49 N. The symmetric inline-four cancels the equal rotating contributions. Switch its firing order to 1 → 2 → 3 → 4 and inspect the rocking couple.

The CSV includes the rotating components separately. The primary columns already include them. See the [balance tests](../tests/balance.test.ts) for the speed-squared law and mass moment checks.

```sh
npm run --silent bench -- balance single rpm=3600 cwMass=173 cwRadius=40
npm run --silent bench -- link single lab=balance rpm=3600 cwMass=173 cwRadius=40
```
