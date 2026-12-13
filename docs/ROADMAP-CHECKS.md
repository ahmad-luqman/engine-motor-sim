# Roadmap feasibility checks

For the working experiments, see the [implementation plan and regression checks](IMPLEMENTATION.md). The original calculations below provide the comparison values.

These checks support the [proposed roadmap](ROADMAP.md). They use [TorqueLab at b774135](https://github.com/ahmad-luqman/engine-motor-sim/tree/b7741357c78dd71242222dd68f49740df9adb629) with Node 22.19. The figures are simulation results. The road-load calculation is a separate feasibility study. Run the examples from the repository root after `npm ci`.

## Two cuts on one engine

The inline-four fires in the order 1 → 3 → 4 → 2. With cylinders 1 and 2 disabled, cylinders 3 and 4 fire next to each other in the sequence. With 1 and 4 disabled, cylinders 3 and 2 fire half a cycle apart. The [combustion solver](../src/sim/thermal.ts) averages the same two firing and two motored cylinders in both cases. The [cycle trace](../src/sim/traces.ts) keeps their individual phases.

```sh
npm run --silent bench -- sweep i4 cut=3 > adjacent.csv
npm run --silent bench -- sweep i4 cut=9 > spaced.csv
cmp adjacent.csv spaced.csv
npm run --silent bench -- cycle i4 rpm=3600 cut=3 > adjacent-cycle.csv
npm run --silent bench -- cycle i4 rpm=3600 cut=9 > spaced-cycle.csv
```

The sweep files match byte for byte across 121 speeds. Each cycle file contains 720 samples, one per crank degree. These four cases make useful regression tests for the proposed order display.

| Fuel cut | Mean torque (N·m) | Shaft power (kW) | 0.5× (N·m) | 1× (N·m) | 2× (N·m) |
| --- | ---: | ---: | ---: | ---: | ---: |
| None | 106.89 | 40.30 | 0.00 | 0.00 | 225.51 |
| Cylinder 2 (`cut=2`) | 73.85 | 27.84 | 63.21 | 55.42 | 190.28 |
| Cylinders 1 and 2 (`cut=3`) | 40.81 | 15.38 | 89.39 | 0.00 | 155.06 |
| Cylinders 1 and 4 (`cut=9`) | 40.81 | 15.38 | 0.00 | 110.85 | 155.06 |

An order counts oscillations per crank revolution. The 0.5× component repeats once in 720°. At 3,600 rpm, its nominal frequency is 30 Hz. The chart uses **peak amplitude**. For each nonzero order q shown, take the magnitude of the complex sum of torque times exp(−i q θ), with θ in radians, and multiply by 2/720. The amplitudes describe torque about the shaft. A microphone and a block accelerometer would each measure a different signal.

The [recorder](../src/sim/recorder.ts) saves at most 20 readings per simulated second. A transform of History would alias even this 30 Hz example. Use crank-angle samples for shaft orders. Use [the audio model](../src/audio.ts) for a separate display of synthesized firing pulses. With every identical cylinder enabled and evenly spaced events, permuting their labels leaves the summed ideal pulse train unchanged.

<details>
<summary>Reproduce the order table directly from the solver</summary>

```sh
node --import tsx --input-type=module <<'JS'
import { defaults, getMachine } from './src/sim/catalog.ts'
import { evaluate } from './src/sim/bench.ts'
import { cycleTrace } from './src/sim/traces.ts'

const m = getMachine('i4')
for (const cut of [0, 2, 3, 9]) {
  const p = { ...defaults(m), cut }
  const r = evaluate(m, p, 3600)
  const rows = cycleTrace(m, p, r)
  function peak(q) {
    let re = 0, im = 0
    for (const { x, torque } of rows) {
      const phase = q * x * Math.PI / 180
      re += torque * Math.cos(phase)
      im -= torque * Math.sin(phase)
    }
    return 2 * Math.hypot(re, im) / rows.length
  }
  console.log(cut, [r.torque, r.power / 1000, peak(0.5), peak(1), peak(2)].map(v => v.toFixed(2)))
}
JS
```

</details>

## Two crank layouts

Use **Build engine** to compare the stock inline-four with an inline petrol four firing 1 → 2 → 3 → 4. Leave all four cylinders enabled. With default dimensions the 121-point sweeps match, and the reconstructed torque traces at 3,600 rpm agree within 10⁻¹⁰ N·m. The [builder's crank convention](../src/sim/catalog.ts) gives them different rocking moments.

Assume equal reciprocating masses m, crank radius r, pitch d and angular speed ω. For these inline layouts the primary inertia force of each piston is proportional to ±cos θ. Take the four positions along the crankshaft as −1.5, −0.5, +0.5 and +1.5 in units of d. At θ = 0, sum the signs for net force and multiply each sign by its position before summing for the moment.

| Firing order | Crank phases by cylinder, modulo 360° | Force signs | Net primary force | Primary moment amplitude |
| --- | --- | --- | ---: | ---: |
| 1 → 3 → 4 → 2 | 0°, 180°, 180°, 0° | + − − + | 0 | 0 |
| 1 → 2 → 3 → 4 | 0°, 180°, 0°, 180° | + − + − | 0 | 2 m r ω² d |

At twice crank speed the phase differences double too, so all four secondary forces add in each layout. This analytical check excludes rotating masses and counterweights. It illustrates why the proposed balance display needs both a force and a moment. See [NPTEL's treatment of primary and secondary inertia](https://archive.nptel.ac.in/content/storage2/courses/105108069/mod09/lec09.pdf#page=39).

## A rolling start

**Can a shorter gear save fuel on a hill?** For the modeled inline-four at full throttle, the answer depends on the test. Both runs begin at 40 km/h and end at 80 km/h. With a ratio of 8 the car reaches the target in less distance, so it gains less elevation on the hill.

| Grade | Overall ratio | Engine speed (rpm) | Time (s) | Distance (m) | Fuel (g) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Level | 5 | 1,711–3,423 | 7.33 | 122.6 | 21.92 |
| Level | 8 | 2,738–5,476 | 5.05 | 85.6 | 23.62 |
| 4% uphill | 5 | 1,711–3,423 | 9.76 | 163.4 | 29.22 |
| 4% uphill | 8 | 2,738–5,476 | 6.04 | 102.8 | 28.32 |

Fuel for an acceleration event answers a different question from fuel for a fixed trip. Give a later route test identical start and finish positions and speeds. Report distance and elevation alongside elapsed time in the first mission.

The calculation assumes a 1,400 kg vehicle, 0.31 m rolling radius, 93% transmission efficiency, drag area 0.65 m², air density 1.18 kg/m³ and rolling coefficient 0.012. It uses a locked gear, steady full-throttle engine points and the bench's shaft inertia including [the piston contribution](../src/sim/materials.ts). It omits clutch slip, wheel inertia, traction limits and engine transients. See [longitudinal vehicle forces](https://www.mathworks.com/help/autoblks/ref/vehiclebody3doflongitudinal.html) for background.

At speed v, let k be gear ratio divided by wheel radius. The shaft spins at kv. Accelerating it requires torque Jk dv/dt before the transmission, so the effective mass is m + ηJk² in this positive-drive calculation. The road resistance includes rolling, grade and air drag. The test integrates time and fuel over equal speed intervals. Doubling the interval count from 240 to 480 changed all four times by less than 0.001 s.

<details>
<summary>Reproduce the gear comparison without changing the application</summary>

```sh
node --import tsx --input-type=module <<'JS'
import { defaults, getMachine } from './src/sim/catalog.ts'
import { evaluate } from './src/sim/bench.ts'
import { materialInertia } from './src/sim/materials.ts'

const m = getMachine('i4'), p = { ...defaults(m), throttle: 100 }
const J = p.inertia + materialInertia(m, p)
const mass = 1400, eta = 0.93, v0 = 40 / 3.6, v1 = 80 / 3.6
function pull(ratio, grade, steps) {
  const k = ratio / 0.31, angle = Math.atan(grade), dv = (v1 - v0) / steps
  const slope = 0.012 * Math.cos(angle) + Math.sin(angle)
  if (k * v1 * 30 / Math.PI > m.limit) return 'Over speed limit'
  let time = 0, distance = 0, fuel = 0, shaftWork = 0, roadWork = 0
  for (let i = 0; i < steps; i++) {
    const v = v0 + (i + 0.5) * dv
    const r = evaluate(m, p, k * v * 30 / Math.PI)
    const road = mass * 9.80665 * slope + 0.5 * 1.18 * 0.65 * v ** 2
    const force = eta * k * r.torque - road
    if (force <= 0) return 'Target unreachable'
    const dt = (mass + eta * J * k ** 2) * dv / force
    time += dt
    distance += v * dt
    fuel += r.fuel * dt
    shaftWork += r.power * dt
    roadWork += road * v * dt
  }
  const delta = (v1 ** 2 - v0 ** 2) / 2
  const residual = eta * (shaftWork - J * k ** 2 * delta) - mass * delta - roadWork
  return { time, distance, fuel_g: 1000 * fuel, residual_J: residual }
}
for (const steps of [240, 480])
  for (const grade of [0, 0.04])
    for (const ratio of [5, 8]) console.log(steps, grade, ratio, pull(ratio, grade, steps))
JS
```

</details>

As a cross-check, a separate midpoint integration in time with steps up to 0.02 s reproduced all four durations within 0.001 s. Both calculations use the same assumed forces. Only independent measurements can establish agreement with a particular vehicle.

## Which controls belong on a map?

The [bench](../src/sim/bench.ts) distinguishes an imposed operating point from a time integration. On the default inline-four, `load=0` and `load=100` both give **106.89 N·m at 3,600 rpm**. In a five-second run they reach about 7,298 and 2,239 rpm respectively. Brake load belongs in the second experiment.

| Candidate grid | Vary over the existing 121-point sweep | Plot first | Caveat |
| --- | --- | --- | --- |
| Inline-four | Throttle, 0–100% in steps of 5% | Fuel mass per unit shaft work (BSFC) | Mask nonpositive power. Compare different fuels by efficiency as well. |
| PM synchronous motor | Drive command, 0–100% in steps of 5% | Efficiency at fixed winding temperature | Command can saturate. Several commands may produce the same torque. |
| Turbofan | Altitude, 0–16,000 m in steps of 800 m | Net thrust against Mach and altitude | Static thrust can be positive at zero flight power. Mark unavailable points separately. |
| Marine steam | Cut-off, 20–80% in steps of 3% | Steam flow and net power | Separate gross shaft output from feed pump consumption. |

The inline-four grid has 2,541 points. **273 have zero or negative shaft power**. Repeated runs after warm-up took roughly 0.1 s each on the development machine, excluding rendering. Profile browser interaction before choosing a grid size. Keep a cancelable batch calculation separate from live animation.

<details>
<summary>Check the grid and the two brake settings</summary>

```sh
node --import tsx --input-type=module <<'JS'
import { defaults, getMachine } from './src/sim/catalog.ts'
import { evaluate, initial, advance, sweep } from './src/sim/bench.ts'

const m = getMachine('i4')
for (const load of [0, 100]) {
  const p = { ...defaults(m), load }
  let f = initial(m, p)
  for (let i = 0; i < 100; i++) f = advance(m, p, f, 0.05, 1)
  console.log(load, evaluate(m, p, 3600).torque, f.r.rpm)
}
const base = defaults(m)
for (let i = 0; i < 6; i++) {
  let total = 0, masked = 0
  const start = performance.now()
  for (let throttle = 0; throttle <= 100; throttle += 5) {
    for (const point of sweep(m, { ...base, throttle })) {
      total++
      if (point.power <= 0) masked++
    }
  }
  console.log({ total, masked, ms: performance.now() - start })
}
JS
```

</details>
