# TorqueLab roadmap

**Original proposal · December 2026** · [Current features](../README.md) · [Reproduce the feasibility checks](ROADMAP-CHECKS.md)

**Implementation update** — The [machine picker](../README.md#choose-a-machine) now includes all 36 presets and 68 Workshop benches. The first four experiments and PM field weakening are available from **Experiments**. [Open the examples and reproduce the checks](IMPLEMENTATION.md#try-the-experiments). The original proposal below records the priorities at the start of the project.

Recent additions include the [marine collection](MARINE.md), [paired 3D firing comparisons](IMPLEMENTATION.md#paired-firing-comparisons), [vehicle and engine dynamics](DYNAMICS.md), [calibration with measured records](CALIBRATION.md), [real-gas cycles](REAL-GAS.md) and [iso-octane ignition timing](KNOCK.md). The [local solver API](SOLVER.md) supports points and sweeps. See [what stays open](IMPLEMENTATION.md#what-stays-open) for the remaining model and release decisions.

**If two engines make exactly the same average torque, can you tell which one fires unevenly?** The first release would let someone share that experiment, predict the answer, listen and use the cutaway to find the cause.

TorqueLab already has 36 presets in six picker groups. Start with the traces those machines produce today. Next, add the forces those traces cannot reveal. Then put a machine under a real load and trace its operating points on an efficiency map. These are proposed releases without committed dates.

| Priority | What the user can do | What it unlocks |
| --- | --- | --- |
| 1 · [Firing patterns](#1-firing-patterns) | Open two matched runs from one link and diagnose the difference | Reproducible experiments, guided comparisons and reports |
| 2 · [Engine balance](#2-engine-balance) | Change the crank layout and see which forces cancel | A useful test for the custom builder and future reciprocating engines |
| 3 · [A real load](#3-a-real-load) | Choose a gear and predict a 40–80 km/h pull | A common way to test road, marine and generator loads |
| 4 · [Operating maps](#4-operating-maps) | Follow a run across an efficiency map and compare it with data | Calibration, drive cycles and eventually constrained optimization |

## 1. Firing patterns

Hold the default inline-four at 3,600 rpm. Disable cylinders 1 and 2 in A, then 1 and 4 in B. Both return **40.81 N·m and 15.38 kW**. Their entire 121-point dyno sweeps match. A has a long pause between firing events. B fires once per revolution.

![Existing simulator results. The irregular cut adds an 89.39 N·m half-order torque component. Both cuts average 40.81 N·m.](roadmap-torque.svg)

The [current solver already produces these traces](ROADMAP-CHECKS.md#two-cuts-on-one-engine). The proposed lesson would reveal the torque pulses first, then let the learner inspect the cold exhaust ports to identify the cylinders. Several cut patterns can have the same order amplitudes, so reward an explanation backed by a second observation.

**Suggested merge order**

1. **Save an experiment.** Extend [setup validation](../src/sim/setup.ts) with versioned links for the architecture, changed controls, cut mask, operating condition and selected view. Keep bare preset links working. Pin the defaults version so a future tuning change cannot silently alter an old lesson. Validate each key, unit and range. For boost in bar, accept `boost=1.2` and explain why `boost=120` is invalid.
2. **Hold a speed.** Show a clear distinction between an imposed dyno point and a freely accelerating shaft. The live bench starts the inline-four at 1,872 rpm. A shared 3,600 rpm experiment must open at the requested point. Give the CLI and browser the same inputs and units.
3. **Compare and explain.** Put two traces on one angle cursor with one 3D viewer, a sound toggle and a text summary. Give torque orders and synthesized audio separate scales. Export the inputs, solver revision, chart and CSV. Save full transient replay for the load experiment.
4. **Publish a tested example.** Run `npm run check` in CI with a provisioned browser. Run `npm run test:framing -- --dist` on the built app for visual changes. Test direct links under a repository subpath before enabling a Pages demo.

**Verify both curves in a clean browser and the CLI.** Check that the lesson works muted, on a phone and by keyboard. Test all preset IDs, at least one custom build, legacy JSON and the browser back button.

## 2. Engine balance

**Can an engine rock even when its primary forces cancel?** Compare [two inline-fours](ROADMAP-CHECKS.md#two-crank-layouts) firing 1 → 3 → 4 → 2 and 1 → 2 → 3 → 4. With all cylinders enabled, even the torque traces agree. Only the second layout has a primary rocking moment from the reciprocating masses.

Show the primary and secondary forces as arrows, the rocking moment about the crank midpoint, and a polar trace of the resultant force. Change rpm, rod length, bank angle and firing order. Keep shaft torque in its own plot.

Use [bank angles and crank offsets](../src/sim/catalog.ts) with the [slider-crank position](../src/sim/thermal.ts). Declare the moving masses, cylinder spacing and bank stagger in physical units. The [drawing](../src/scene/piston.ts) includes illustrative counterweights. Derive their effects only once mass and eccentricity are specified. The builder assigns independent throws from the firing sequence, so changing the order can also change the modeled crank.

**Check the forces against known cases.** With equal masses, a symmetric inline-six cancels first- and second-order forces and couples. The inline-four retains a second-order force. Doubling speed quadruples the inertia forces. At fixed speed, a fuel cut changes torque pulses while leaving prescribed piston motion intact. Check force and moment separately on opposed banks. Predicting block displacement would also require mounts, stiffness and damping. See [NPTEL on reciprocating machinery](https://archive.nptel.ac.in/content/storage2/courses/105108069/mod09/lec09.pdf#page=39).

For speed ripple, generalize the [steam flywheel solver](../src/sim/flywheel.ts) to accept the angular period. A four-stroke trace spans 720° and must take 120/rpm seconds. Verify cycle work, period and the low-speed fallback before driving the animation from it. Keep physical time independent of playback speed.

## 3. A real load

**Which gear uses less fuel uphill?** Start at 40 km/h, hold the inline-four at full throttle in one gear and stop the test at 80 km/h. Plot speed, wheel force, road resistance, fuel used and distance. The [feasibility calculation](ROADMAP-CHECKS.md#a-rolling-start) assumes a 1,400 kg car.

| Overall ratio | Level road | 4% uphill |
| --- | ---: | ---: |
| 5 | 7.33 s · 21.92 g fuel | 9.76 s · 29.22 g |
| 8 | 5.05 s · 23.62 g fuel | 6.04 s · 28.32 g |

Ratio 8 wins on time in both cases. The fuel ranking flips on the hill. Part of the difference comes from the shorter distance and smaller elevation gain of the faster pull. Add a fixed-distance trip before drawing fuel-economy conclusions. A standing start and automatic shifts can follow when clutch slip, traction and shift interruptions have models.

Only 22 current presets expose the [bench brake](../src/sim/bench.ts). Retain it as the default. Start a load interface with shaft speed, opposing torque, reflected inertia and energy transferred. The atmospheric pump already lifts water. Aviation uses flight conditions, and space exhibits have their own independent variables.

**Check time and fuel against the table.** Aim for agreement within 1% under the same assumptions. Account for changes in vehicle and shaft kinetic energy, road work and transmission loss. Report unreachable targets and speed limits. Replay identical timestamped inputs at different display rates and check that results stay within tolerance.

## 4. Operating maps

**Where did the run spend its fuel?** Begin with a command-line grid, a cancelable browser worker and one shared set of results. Plot speed against throttle first, then project onto torque where the relation is unambiguous. The [grid check](ROADMAP-CHECKS.md#which-controls-belong-on-a-map) found 273 of 2,541 inline-four points had no positive shaft output. Leave specific fuel consumption blank there. Give unavailable points an explanation.

Overlay the drive trace and let a click restore the exact operating point. Extend the same tool to motor efficiency at a stated winding temperature, turbofan thrust against altitude and Mach, and marine steam use against cut-off. Label these as model predictions within the tested range.

**Check selected cells against individual CLI points.** Preserve empty regions when drawing contours. Import a measured CSV with units, test conditions and provenance, then compare predictions with measurements at speeds excluded from the fit. [EPA’s ALPHA maps](https://www.epa.gov/vehicle-and-fuel-emissions-testing/combining-data-complete-engine-alpha-maps) show how to combine data from different sources. Keep interpolated cells distinct from measurements. Add sensitivity analysis before offering optimal settings.

## How to support the four releases

- **Grow the registry as features land.** Start with typed descriptions of the operating axis, supported experiments, quantities and units. Have the UI and CLI use the same definitions. A governed piston propeller has cylinders but takes Mach as its sweep axis. Make that a test case. Migrate one family at a time and keep Three.js outside the headless solver.
- **Let a reading explain itself.** Select a number to see its units, inputs, assumptions and whether it was prescribed, calculated, measured or illustrated. Link a plotted sample to the same phase in 3D. Start with torque, port temperature and power.
- **Branch from a warm machine.** For time-based experiments, record initial state, timed edits and solver version. Try two cooling settings from identical wall temperatures. A setup link alone cannot recover stored heat. Keep a frozen reference trace when a second live 3D viewport would cost too much.

## Deeper physics, in priority order

Choose one of these after the first four experiments. **Field weakening is the strongest next physics project** because the current motor has explicit voltage, current and temperature limits that learners can already change.

| Direction | First experiment | What determines credibility |
| --- | --- | --- |
| 1. Electric drive | Drag the speed through the limit of the PM synchronous motor. Watch current move into the negative d-axis and see what torque remains. | The [current motor](../src/sim/electric.ts) has a single inductance. Its voltage boundary is a [circle for equal axis inductances](https://www.mathworks.com/help/mcb/ug/pmsm-characteristics-constraint-curves.html). A salient motor introduces the ellipse. Check voltage, current, heating and continuity through the transition. |
| 2. Combustion | Compare unboosted operation, crank-driven compression and exhaust-driven boost after the same throttle step. Then vary intake closing and exhaust opening. | Account for compressor power, extra exhaust pressure, rotor energy and cooling. Update trapped mass, port flow, valve motion and pumping work together. A [knock model](https://ocw.mit.edu/courses/2-61-internal-combustion-engines-spring-2017/35c1c5bbf304c0f41e1de0cec0b0ee85_MIT2_61S17_lec10.pdf#page=8) needs unburned gas conditions and fuel-specific validation. The current single-zone temperature cannot establish a knock limit. |
| 3. Steam and marine | Apply a sudden mill load to the Watt engine. Compare a heavy flywheel with a governor controlling admission. On the marine engine, add a propeller load. | Separate speed variation within one turn from governor response over many turns. Add cylinder clearance volume and boiler storage separately. A cubic propeller power curve at fixed coefficient alone cannot predict ship speed. |
| 4. Aviation | Compare static and cruise conditions on the turbofan, then explore acceleration after a throttle step. | Check mass flow, pressure forces and station energy before adding transient spool dynamics. Extend inlet and high-speed effects only where data support them. A thrust map alone cannot establish an aircraft flight envelope. |
| 5. Coupled systems | Drive a generator from the steam turbine, then compare electric assist with battery regeneration. Recover exhaust heat in a separate combined-cycle lesson. | The [induction model](../src/sim/electric.ts) already permits negative slip. Track actual terminal export, battery charge, losses and grid synchronization separately. Limit recovered heat by exhaust enthalpy and the heat exchanger temperature approach. Let efficiency emerge from the balance. |

Two attractive visualizations need additional physics.

- **Magnetic torque.** The present [field probe](../src/sim/field.ts) has one excitation harmonic. Add winding geometry, active length and current loading before integrating [air-gap shear](https://ocw.mit.edu/courses/6-685-electric-machines-fall-2013/06deccf046b565a8295e5ada36b252df_MIT6_685F13_chapter1.pdf#page=2). Compare against electromagnetic torque before mechanical drag. Test zero current and reversed current.
- **Energy and exergy.** Start a flow diagram with the closed steam power balance. Define each machine’s inputs, outputs, losses and storage explicitly. The common `heat` field has different meanings across families. Show unexplained residuals. [Exergy needs a reference environment](https://pmc.ncbi.nlm.nih.gov/articles/PMC12468809/) and Carnot comparisons need defined thermal reservoirs. A single efficiency ranking would mix different kinds of useful work.

## What to add later

The [future machine survey](FUTURE-MACHINES.md) adds 25 experiments to consider alongside these priorities. A centrifugal pump could share the Pelton wheel’s head and flow calculations. A propeller test stand could use wind-tunnel data to check predictions at an unseen speed.

| When ready | Candidate |
| --- | --- |
| After shared experiments | Add a mystery fault using existing cut, intake restriction, cooling or condenser controls. Require two pieces of evidence. A warning about clearance or temperature is insufficient evidence of seizure or permanent damage. |
| After the load interface | **First new machine pick — a Pelton wheel.** Trace water head through a moving bucket to shaft work. Pair it with the Newcomen pump to compare raising water and recovering energy. Then consider wind, Francis and Kaplan turbines. See [DOE’s turbine overview](https://www.energy.gov/cmei/water/types-hydropower-turbines). |
| After the crank and valve work | Start with a five-cylinder radial and its articulated rods. Treat two-stroke scavenging, opposed pistons, alternative Stirling linkages and free pistons as distinct mechanisms. |
| After the drive and heat models | Explore reluctance, stepper, axial-flux and linear motors. For refrigeration, introduce a suitable fluid-property model and coefficient of performance. Cryogenics and supercritical cycles need additional property coverage. |
| For the space collection | Keep [chemical propulsion exhibits](SPACE.md) conceptual and the gas samples independent. Add a satellite moving into shadow and compare panel cooling with stored electrical energy. The existing exhibits cannot support a common mission ranking. |
| After profiling and user feedback | Try a movable section plane, synchronized dual views, offline use and embedding. Give a stable solver API, model exports and external integrations separate proposals. Choose a distribution license with the maintainer before packaging. |

**Start the first pull request with a round-trip test.** Save and reopen a versioned inline-four experiment with `cut=3` and a `cut=9` comparison at 3,600 rpm. Verify both setups and the selected angle. Every later lesson can reuse that test for its own starting conditions.
