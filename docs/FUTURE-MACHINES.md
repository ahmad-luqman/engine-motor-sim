# Future machines for TorqueLab

**December 2026** · [Current presets](../README.md#choose-a-machine) · [Roadmap](ROADMAP.md#what-to-add-later)

**To deliver the same flow, how much energy could you save by slowing a pump instead of closing a valve?** Start with a centrifugal pump as a [shaft load](../src/sim/load.ts) on the existing induction motor. The roadmap’s Pelton wheel could use the same flow and head readings to show energy moving in the other direction.

These 25 ideas are proposals. The linked sources describe the mechanisms or supply data. The experiments and checks are suggestions for TorqueLab. For a first cutaway, try the **external gear pump**. For a new engine, **Honda’s EXlink** gives the piston two different strokes to trace. For a first comparison against measurements, try the **electric propeller test stand**.

[Pumps](#pumps) · [Motors](#motors) · [Heat engines](#heat-engines) · [Propulsion](#propulsion) · [Compressors and turbines](#compressors-and-turbines)

## Pumps

| Machine and source | Try on the bench | First check |
| --- | --- | --- |
| [Centrifugal pump · KSB](https://www.ksb.com/en-global/centrifugal-pump-lexicon/article/system-characteristic-curve-1116274) | Raise a tank, close a valve or slow the impeller. Watch the intersection of the pump and pipe curves move. | With a check valve, delivery stops when the pump’s maximum head falls below the static lift. |
| [External gear pump · Viking Pump](https://www.vikingpump.com/faq/how-do-external-gear-pumps-work) | Color one pocket of liquid. Follow it around the housing while the teeth mesh in the center. | With complete filling and no leakage, doubling rpm doubles flow. Increasing back pressure at fixed rpm raises shaft torque. |
| [Axial piston pump · Danfoss](https://assets.danfoss.com/documents/latest/149120/AX152886481696en-000501.pdf#page=9) | Tilt the swashplate through neutral at constant shaft speed. Watch piston stroke and port flow change together. | Ideal displacement vanishes at neutral. Tilting the other way reverses flow with the shaft still turning forward. |
| [Peristaltic pump · Watson-Marlow](https://www.wmfts.com/en-us/support/pump-principles/peristaltic-pumps-how-they-work/) | Change roller count and trace the pulses as each roller squeezes and releases the tube. | Integrate outlet flow over one turn. Compare with the measured volume per revolution for that head and tube. |
| [Archimedes screw · Caltech](https://authors.library.caltech.edu/records/y9skc-3z683) | Tip the trough and watch the trapped water level between successive flights. | At fixed fill, check the ideal work per turn against the weight of water delivered per turn times the lift. |
| [Hydraulic ram · NC State](https://content.ces.ncsu.edu/hydraulic-ram-pumps) | Follow the waste valve, pressure pulse and delivery valve. How can a stream lift some of its water above the intake? | At 60% efficiency and a lift ten times the supply fall, 6% of inlet flow reaches the tank. Account for the rest at the waste outlet. |

## Motors

| Machine and source | Try on the bench | First check |
| --- | --- | --- |
| [Universal motor · MathWorks](https://www.mathworks.com/help/simscape-electrical/ref/universalmotor.html) | Run a series motor on AC. Scrub through a current reversal and compare the field and torque arrows with the brushed DC preset. | In the unsaturated model, torque follows current squared. A 50 Hz sinusoidal current gives a 100 Hz torque ripple without reversing torque. |
| [Capacitor-start induction motor · MathWorks](https://www.mathworks.com/help/simscape-electrical/ref/inductionmachinesinglephase.html) | Show main and auxiliary winding currents while the start switch opens. Try starting with the auxiliary branch disconnected. | A symmetric single-phase motor at rest has zero mean starting torque with only the main winding energized. |
| [Wound-field synchronous motor · MathWorks](https://www.mathworks.com/help/simscape-electrical/ref/synchronousmachinemodel1.0.html) | Compare changing rotor excitation with the existing permanent-magnet motor’s field weakening at the same speed and load. | Include rotor supply power. At fixed field resistance, doubling field current quadruples rotor copper loss. |
| [Traveling-wave ultrasonic motor · Frontiers of Mechanical Engineering](https://journal.hep.com.cn/fme/EN/10.1007/s11465-019-0577-3) | Slow down a piezoelectric ring’s traveling wave and trace a surface point driving the rotor by friction. | Reverse the phase sequence to reverse wave travel. With contact removed the rotor receives no driving torque. |
| [Fixed-displacement hydraulic motor · MathWorks](https://www.mathworks.com/help/hydro/ref/fixeddisplacementmotoril.html) | Connect it to the swashplate pump. Change pump displacement while holding input rpm. | For an ideal motor, pressure drop times volume per revolution equals shaft work per turn. Subtract leakage and friction separately. |
| [Sliding-vane air motor · Atlas Copco](https://www.atlascopco.com/en-us/itba/industry-solutions/Airmotors/technicalguide/design-working-principle) | Follow air trapped between two vanes as the off-center rotor turns. Compare pressure on both vanes. | With the same pressure everywhere, the chamber torques sum to zero over a turn. |

## Heat engines

| Machine and source | Try on the bench | First check |
| --- | --- | --- |
| [Extended-expansion linkage · Honda EXlink](https://www.jstage.jst.go.jp/article/hondatechnicalreview/23/2/23_2011_23_2_5/_supplement/_download/23_2011_23_2_5_1.pdf#page=3) | Overlay two consecutive crank revolutions. The eccentric turns at half crank speed, so the piston travels farther during expansion than during intake. | Honda’s GFV110 has 110 cm³ intake and 163 cm³ expansion swept volumes. Reproduce the 1.48 ratio and the full 720° repeat before estimating cycle work. |
| [Variable-compression linkage · Nissan](https://www2.nissan-global.com/EN/INNOVATION/TECHNOLOGY/ARCHIVE/VC_TURBO_ENGINE/) | Move the linkage actuator and track both dead centers on the cutaway. | Compute compression ratio from maximum and minimum cylinder volumes at each setting. Geometry alone cannot predict knock. |
| [Recuperated microturbine · US EPA](https://www.epa.gov/sites/default/files/2015-07/documents/catalog_of_chp_technologies_section_5._characterization_-_microturbines.pdf#page=7) | Bypass the exhaust heat exchanger at fixed turbine inlet temperature. Compare fuel demand and available heating output. | Subtract compressor work and generator losses. Credit only the exhaust heat remaining after preheating the incoming air. |
| [Thermoacoustic engine · NASA Glenn](https://ntrs.nasa.gov/api/citations/20230006407/downloads/E-20119P.pdf#page=15) | Watch a heated gas column drive a sound wave. Shift the phase between pressure and volume flow. | For pure sinusoids 90° apart, the cycle average of pressure fluctuation times volume flow is zero. Show acoustic power separately from alternator output. |

## Propulsion

| Machine and source | Try on the bench | First check |
| --- | --- | --- |
| [Electric propeller test stand · University of Illinois](https://m-selig.ae.illinois.edu/props/volume-1/propDB-volume-1.html) | Hold propeller rpm and vary airspeed. Compare a measured thrust and power map with the [existing disk model](PHYSICS.md#aviation). | Static thrust can be positive while useful flight power is zero. Reserve a complete speed run for testing. |
| [Marine waterjet · HamiltonJet](https://www.hamiltonjet.com/waterjets/hj-series) | Swing the steering nozzle, then lower the reverse deflector while the impeller keeps spinning. | Account for momentum at the inlet and all outlets. At neutral, net axial thrust can vanish while the pump still draws power. |
| [Cycloidal propeller · Voith](https://www.voith.com/corp-en/ernst-schneider.html) | Rotate a tug’s thrust arrow by shifting when each orbiting vertical blade changes pitch. | In still water with symmetric inflow, shifting the pitch schedule by half a turn reverses mean thrust. |
| [Flettner rotor sail · Norsepower](https://www.norsepower.com/product/) | Sweep apparent wind direction past a powered spinning cylinder. Resolve the Magnus force along and across the ship. | Reverse spin at fixed wind. The lift component changes sign. Charge the rotor motor’s input against any useful assistance. |
| [Flapping-wing aircraft · ICAS SmartBird paper](https://www.icas.org/icas_archive/ICAS2012/PAPERS/053.PDF#page=3) | Change the timing of wing twist relative to the upstroke and downstroke. | Mirror left and right motions in symmetric air. Lateral forces should cancel. Quantitative thrust needs unsteady aerodynamic data. |
| [Electrodynamic tether · NASA](https://ntrs.nasa.gov/api/citations/19880003119/downloads/19880003119.pdf#page=8) | On a satellite, switch between generating electricity from orbital motion and supplying current for a boost. | At fixed orientation and magnetic field, zero current gives zero magnetic force. Reverse current and the force reverses. |

## Compressors and turbines

| Machine and source | Try on the bench | First check |
| --- | --- | --- |
| [Scroll air compressor · Atlas Copco](https://www.atlascopco.com/content/dam/atlas-copco/compressor-technique/industrial-air/documents/leaflets/air-and-gas-compressors/oil-free-scroll-compressors/sf-1-6/SF-range-EN.pdf#page=5) | Follow a sealed pocket from the rim to the central outlet as one spiral orbits the other. | Conserve air mass between port openings. Under an isothermal ideal-gas assumption, halving pocket volume doubles absolute pressure. |
| [Cross-flow water turbine · US DOE](https://www.energy.gov/cmei/water/types-hydropower-turbines) | Track one stream through the runner blades twice. Compare with a Pelton bucket at the same flow and head. | Count inlet flow once. The sum of work from both passes cannot exceed the water’s available energy. |
| [Wells air turbine · IEA Ocean Energy Systems](https://tethys-engineering.pnnl.gov/sites/default/files/publications/Sullivan-et-al-2010.pdf#page=22) | Let a rising and falling water column push air through the rotor in alternating directions. | With the rotor running below stall, equal and opposite axial flows should give driving torque in the same direction. |
