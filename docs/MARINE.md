# Marine collection

Choose **Marine** in the [machine picker](../README.md#choose-a-machine) to open a vessel in 3D. Select **Diagram** first to start with the animated cross-section. **Experiments → Marine collection** still opens the diesel diagram. Each vessel has a moving diagram and a **3D model**. Pause, scrub **Cycle phase**, orbit with a drag, inspect the machinery and close the hull to see its position. The cutaways are illustrations and the animation is slowed down for inspection.

Water density follows you between all three vessels. The surface ships also share requested rpm, blade pitch and extra skin friction. A visit to the submersible keeps the last ship settings. **Copy link** records every vessel’s controls and the selected Diagram or 3D view. Switch vessels with **Select machine**, the tabs, the comparison table or the Workshop sidebar to keep the entire collection together. When moving between vessels, **All** keeps the current view. **3D** and **Diagram** switch it explicitly. A fresh tab or Back restores the same comparison. The camera and animation restart at their home positions. Embeds include only the selected vessel.

Try [a shared 3D comparison](http://localhost:5173/#lab/ship-diesel?v=1&view=3d&rpm=115&pitch=120&rack=60&fleet.heat=8&fleet.ballast=600). The diesel starts with a 60% fuel rack limit, the electric ship has an 8 MW thermal budget and the research vehicle starts 100 kg light. Unspecified inputs take their defaults. The `fleet.` prefix carries values belonging to the other vessels. Shared water and propeller controls appear only once.

## One propeller, two drives

![Two-stroke ship diesel with the hull open and the governor at its torque limit](ship-diesel.jpg)

At 90 rpm, 90% pitch, 1,025 kg/m³ water density and 10% added skin friction, both ships make **11.60 kn** and require **2.684 MW** at the shaft. Compare their sources in the readings. The diesel burns 535.49 kg/h. The electric ship takes 13.12 MW of heat while also delivering 600 kW to ship services.

The [shared hull solver](../src/sim/workshop/marine/hull.ts) assumes a 110 m displacement ship, 2,350 m² wetted area, a 5.2 m screw and steady forward motion. The [ITTC open-water procedure](https://www.ittc.info/media/11808/75-02-03-021.pdf#page=3) defines the dimensionless coefficients. The curves and hull dimensions here are illustrative.

- At ship speed V and n shaft revolutions per second, the advance speed is 0.82 V and advance ratio J is 0.82 V / (n D). Pitch p is the slider percentage divided by 100.
- With s = max(0, p − J / 1.18), use Kₜ = 0.36 s and Kᵩ = 0.006 + 0.019 p² + 0.031 p s. Thrust is ρ n² D⁴ Kₜ and torque is ρ n² D⁵ Kᵩ. A stopped propeller gives zero thrust and torque. Zero pitch still costs power while turning.
- Resistance is ½ ρ V² S [0.0035 (1 + f) + 0.48 Fr⁴], with added skin friction f as a fraction and Fr = V / √(g L). Solve for V where 84% of thrust balances resistance.
- The shaft supplies 2π n times propeller torque divided by 0.975 transmission efficiency. If demand exceeds the available power, solve again for the highest sustainable rpm up to the request.

The [diesel](../src/sim/workshop/marine/diesel.ts) has six cylinders of 550 mm bore and 2.1 m stroke with one power stroke per revolution. The rack limits brake mean effective pressure. Assumed friction mean pressure is 0.9 + 0.6 (rpm / 120)² bar. Dividing indicated power by 51% efficiency and a 42.7 MJ/kg heating value gives fuel flow. [MAN’s propulsion guide](https://www.man-es.com/docs/default-source/document-sync-archive/basic-principles-of-ship-propulsion-eng.pdf) explains the underlying engine and propeller relationships.

Try [115 rpm at 120% pitch](http://localhost:5173/#lab/ship-diesel?v=1&rpm=115&pitch=120). The default rack caps speed at 110.02 rpm. Reduce pitch to recover the requested speed and watch the fuel use change.

![Nuclear-electric ship with a limited heat budget, showing a steam turbine, generator and motor](nuclear-electric-ship.jpg)

The [nuclear-electric ship](../src/sim/workshop/marine/electricShip.ts) starts with an external thermal budget. The [steam cycle](STEAM.md) supplies net turbine power after feed-pump work at the selected condenser pressure. A 96.5% efficient generator supplies services first. The 95% efficient drive can use the remaining power. Steam flow follows the demand up to the budget. At rest, services can still consume power. A warning identifies unmet service demand.

Set the [heat budget to 10 MW](http://localhost:5173/#lab/nuclear-electric-ship?v=1&heat=10). Speed drops to 80.50 rpm and 10.50 kn. Raise the service load or condenser pressure and compare the new operating point. Only the secondary steam and electric conversion chain is modelled. The heat source itself is outside the simulation. See the [DOE electricity overview](https://www.energy.gov/ne/articles/nuclear-101-how-does-nuclear-reactor-work).

## Survey range and trim

![Research submersible with battery cells, ballast tank and the trim comparison](research-submersible.jpg)

Start [100 kg light](http://localhost:5173/#lab/research-submersible?v=1&ballast=600). Holding depth takes 1.29 kW and the survey lasts 16.47 hours. Choose **Trim to neutral**. At 700 kg of ballast in seawater the vertical thrusters can stop, extending the same 2 kn survey to 22.43 hours. Change density to 1,000 kg/m³ and neutral ballast becomes 200 kg.

The [research vehicle](../src/sim/workshop/marine/submersible.ts) displaces a fixed 20 m³, with 19,800 kg of mass before trim ballast. For background see [Woods Hole Oceanographic Institution on submersible buoyancy](https://www2.whoi.edu/site/seafloortospacestation/submersible-alvin-and-research-vessel-atlantis/).

- Free drift starts at rest. The solver integrates m du/dt = F − k u |u| analytically, with upward force F = (ρ × 20 m³ − m) g and k = ½ ρ × 8 m². Negative displacement means sinking.
- During powered hover, the assumed vertical thrusters supply the balancing force. Their electrical demand is |F| √(|F| / (2 ρ A)) / 0.62 with 0.72 m² total disk area.
- Survey drag uses 1.6 m² effective drag area and 57% propulsion efficiency. Endurance divides the usable battery energy by the sum of survey, hover and instrument power. Range is speed times endurance.

These are experiments in still water. There are no measured vessel performance maps, manoeuvres, hull stress limits, battery ageing or life-support calculations. The ranges and times are unsuitable for voyage or dive planning.

## Reproduce the examples

```sh
npm run --silent bench -- point ship-diesel rpm=115 pitch=120
npm run --silent bench -- point nuclear-electric-ship heat=10
npm run --silent bench -- point research-submersible ballast=600
npm run --silent bench -- point research-submersible ballast=700
npm run build
npm run test:marine -- --dist --subpath
```

[Solver tests](../tests/marine.test.ts) exercise power limits, water density, neutral trim, drift and energy balances. The [browser test](../tests/marine.ts) checks switching, restoring settings, trim, animation, camera framing and narrow screens.
