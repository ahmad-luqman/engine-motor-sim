# TorqueLab

Build and compare engines and motors in the browser. Turn a shaft one degree at a time, cut fuel to a cylinder, probe an induction motor above synchronous speed, or see how a turbofan splits its thrust between the core and bypass streams.

![Inline-4 cutaway with cycle traces and adjustable operating point](docs/bench.jpg)

## Start

Use Node.js 22.13+ and npm. Run these commands from the repository root.

```sh
npm ci
npm run dev
```

Open the URL printed by Vite, usually [localhost:5173](http://localhost:5173). WebGL 2 renders the assemblies. The calculations also run headlessly. All models, fonts, and sounds are local. No service, account or API key is required.

## Choose a machine

Click the machine name in the upper left. A preset can also be opened directly with its ID, for example [#fan](http://localhost:5173/#fan) or [#r2](http://localhost:5173/#r2).

| Family | Preset IDs | Representative controls |
| --- | --- | --- |
| Spark ignition | `single`, `twin`, `i3`, `i4`, `i6`, `flat`, `v6`, `v8`, `v12` | Fuel, λ, spark, boost, burn duration, compression, stroke and rod geometry |
| Compression ignition | `d4`, `d6` | Injection timing, fuel command, boost and cylinder cutout |
| Wankel | `r1`, `r2` | Generating radius, eccentricity, rotor width, combustion |
| Alpha Stirling | `alpha` | Hot and cold temperatures, regenerator, helium charge, dead volume |
| Electric | `dc`, `bldc`, `pmsm`, `induction` | Supply, current limit, resistance, inductance, pole pairs, cooling, frequency where applicable |
| Aviation | `fan`, `jet`, `prop`, `tp`, `ts`, `ram` | High-bypass turbofan, turbojet, piston propeller, turboprop, turboshaft and ramjet |

**Build engine** in the machine picker creates a custom inline, flat or V engine. Choose ignition, cylinder count, firing order and dimensions. The V layout allows a variable bank angle. Odd and even numbers identify alternating banks. Set each cylinder number once. Independent crank throws permit even firing with arbitrary orders. The builder does not check mechanical interference, balance or manufacturability.

**Save setup** stores parameters and architecture in this browser. Use **My setups** to reload or move a configuration using JSON. A bare URL hash restores the architecture with default controls. Use JSON to preserve tuning. Changes to an unsaved setup are discarded when switching machines.

## Run an experiment

1. **See the work per cycle.** Open Inline-4 and pause. Scrub the shaft to 360°, then step through expansion. Open **Details** and switch between pressure, temperature, torque and the pressure–volume loop. The enclosed area measures indicated work per chamber.
2. **Simulate a misfire.** Resume, enable sound, expand **Firing order** and disable one cylinder. Its compression and pumping work remain. Use **History** to inspect the resulting speed and fuel flow. Restart clears the 60-second history.
3. **Compare builds.** Save a baseline. Change compression or bore and open **Dyno**. Select the baseline, probe the two curves and export CSV. Each sweep uses 121 imposed speeds or Mach numbers. The brake sets the live equilibrium and is removed during a speed sweep.
4. **Find synchronous speed.** Select AC induction. Set 50 Hz and two pole pairs. On the dyno the electromagnetic torque changes sign at 1,500 rpm. Mechanical drag shifts the zero of net torque slightly.
5. **Inspect the gas path.** Choose the turbofan. Open **Details** to compare station pressures and temperatures. Increase the bypass ratio, then observe the remaining core expansion. Try the ramjet at Mach zero and Mach two.
6. **Compare fuel chemistry.** Switch the Inline-4 between gasoline, ethanol and hydrogen. Move λ across one. The ideal exhaust table reports wet mass fractions, including excess oxygen or residual fuel.

![High-bypass turbofan cutaway and flight envelope readouts](docs/turbofan.jpg)

Drag to orbit, scroll or pinch to zoom, and click a part to highlight it. The camera button downloads a transparent PNG on desktop. The speed selector scales visual motion. The power model, history and synthesized audio use the underlying operating speed. On phones, scroll below the gauges for controls.

| Key | Action |
| --- | --- |
| Space | Pause or resume while the bench has focus |
| `.` | Pause and step 5°, or advance ramjet flow |
| R | Restart at the current settings |
| L | Toggle part labels |
| Esc | Close dialog or leave focus mode |
| ? | Keyboard help |

## Reproducible runs

The UI and CLI import the same TypeScript solver. Use `--silent` for machine-readable output.

```sh
npm run --silent bench -- list
npm run --silent bench -- controls i4
npm run --silent bench -- point i4 rpm=3600
npm run --silent bench -- point fan mach=0.78 alt=10500
npm run --silent bench -- sweep pmsm voltage=350 > motor.csv
npm run --silent bench -- cycle r2 rpm=4000 > faces.csv
npm run --silent bench -- run i4 throttle=80 load=60 > startup.csv
```

Replace an ID with an exported setup file path ending in `.json`. The optional `rpm` override applies to shaft `point` and `cycle` commands. For aviation, use `mach` and the available governor settings. The `run` command records five seconds starting with a spinning shaft. A piston `cut` mask uses bit zero for cylinder 1. For example, `cut=5` disables cylinders 1 and 3.

- Point JSON uses watts, N·m, newtons, kg/s, rpm and fractional efficiency. Individual detail rows carry their units.
- Sweep CSV uses rpm or Mach for x, N·m, kW, percent, kg/h, newtons and rpm. Setup 0 in browser comparison exports is the current configuration.
- Cycle CSV uses shaft degrees for x, rpm, N·m, kW, bar, K and cm³. The closing duplicate of the first angle is omitted.
- History CSV headers include units. A snapshot contains up to one minute sampled at up to 20 Hz of simulated time.

## Verify and build

```sh
npm test
npm run typecheck
npm run build
npm run preview
npm run test:browser
```

The browser suite starts its own Vite server. It uses installed Google Chrome by default. To use Playwright Chromium, run `npx playwright install chromium` followed by `CHROME_CHANNEL=chromium npm run test:browser`. Run `npm run check` for all checks. Serve `dist/` over HTTP for a static installation.

See [the physics notes](docs/PHYSICS.md) for equations, units, reference values and limits. These are educational reduced-order simulations. Parameters and illustrations are generic and have not been calibrated against a particular production machine.

## Project map

- `src/sim/` contains the model catalog, equations, bench, traces, recorder and setup validation.
- `src/scene/` contains generated Three.js parts, mechanisms, lighting and interaction.
- `src/main.tsx`, `widgets.tsx`, `builder.tsx`, `instruments.tsx` and `pages.tsx` implement the interface.
- `src/audio.ts` synthesizes exhaust harmonics, airflow noise and motor tones.
- `scripts/bench.ts` and `tests/` exercise the models independently of the renderer.

The starting references were [Calculus into combustion](https://github.com/ahmad-luqman/combustion-engine-sim) and [GRAVITY](https://github.com/ahmad-luqman/3d-phyx-engine). TorqueLab carries forward the live equation displays, angle-based mechanisms, separate numerical tests and switchable 3D experiments.
