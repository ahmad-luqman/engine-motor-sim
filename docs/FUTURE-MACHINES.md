# Future machines for TorqueLab

**December 2026** · [Current presets](../README.md#choose-a-machine) · [Roadmap](ROADMAP.md#what-to-add-later)

**For the same flow, how much power could you save by slowing a pump instead of partly closing a valve?** Start with a centrifugal pump as a [shaft load](../src/sim/load.ts) on the existing induction motor. The roadmap’s Pelton wheel could use the same flow and head readings to show energy moving in the other direction.

**Implementation update** — All 25 are built as [Workshop benches](IMPLEMENTATION.md#workshop-plan). Open [`#lab`](http://localhost:5173/#lab) and search by name. Each bench runs its first check live. Two rows differ from the text below. The Archimedes screw link leads to a 2024 Caltech report by J. F. Hall, which the bench reproduces. The peristaltic pump has no measured volume, so its check uses the geometric volume and says so.

These 25 experiments were written as proposals. Each machine name links to a technical reference. Choose a starting point based on what you want to show.

- **Follow energy through a system.** Compare [two ways to control pump flow](#same-flow-different-pump-power), then connect an [axial piston pump](#pumps) to a hydraulic motor to make a variable-speed transmission.
- **Explain an electrical puzzle.** A [universal motor](#motors) shows how current can reverse every half cycle while torque keeps the same sign.
- **Reveal motion inside a machine.** Trace two different piston strokes on [Honda’s EXlink](#heat-engines) or follow a shrinking pocket of air in a [scroll compressor](#compressors-and-turbines).
- **Test a prediction.** Before connecting a brushless motor to a [propeller](#propulsion), [predict an entire wind-tunnel run](#predict-a-wind-tunnel-run) and inspect the errors.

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
| [Wells air turbine · IEA Ocean Energy Systems](https://tethys-engineering.pnnl.gov/sites/default/files/publications/Sullivan-et-al-2010.pdf#page=22) | Let a rising and falling water column push air through the rotor in alternating directions. | In the normal generating range at fixed rpm, equal and opposite axial flows should give driving torque in the same direction. |

## Same flow, different pump power

**Throttling the valve dissipates an extra 443 W in this example.** Both settings deliver 6.45 L/s to a tank 4 m higher. The faster pump has to overcome another 7 m of head loss at the valve. Electrical savings would depend on pump, motor and drive losses.

![Illustrative pump and pipe curves at equal delivery. Throttling at 1,440 rpm requires 907 W of hydraulic power. Reducing speed to 1,080 rpm requires 464 W.](pump-curves.svg)

These are synthetic curves for a first test. Use [pump affinity laws](https://www.ksb.com/en-global/centrifugal-pump-lexicon/article/pump-affinity-laws-1117584) to move the pump curve, then intersect it with the [system curve](https://www.ksb.com/en-global/centrifugal-pump-lexicon/article/system-characteristic-curve-1116274) at each speed. Head is energy per unit weight of water, expressed in metres. The static lift stays fixed as speed changes.

- Let `s = rpm / 1440` and `q` be the numerical flow in L/s. Use `H_pump = 16s² − 0.04q²` and `H_system = 4 + kq²` in metres. Set `k = 0.08` with the valve open or `0.248` when throttled.
- With an ideal check valve, `q = √(max(0, 16s² − 4) / (0.04 + k))`. The open valve gives 10 L/s at 1,440 rpm, 6.45 L/s at 1,080 rpm and no delivery at or below 720 rpm.
- For water at 1,000 kg/m³, hydraulic power in watts is `1000 × 9.80665 × (q / 1000) × H_pump`. Use unrounded flow. Zero delivery can still cost shaft power.

**Try the motor side today.** At 1,440 rpm with the default 25 °C winding, `npm run --silent bench -- point induction rpm=1440` gives 33.44 N·m. The open-valve point needs 1,177 W in the water, or 11.15 N·m at an assumed 70% pump efficiency. The motor has torque to spare at that imposed speed. A free shaft would accelerate until torques balance or a limit intervenes. Model drag at shutoff and handle standstill before dividing shaft power by angular speed.

**For calibration**, Berkeley Lab publishes [Wilo pump records](https://simulationresearch.lbl.gov/modelica/releases/v11.1.2/help/Buildings_Fluid_Movers_Data_Pumps_Wilo.html#Buildings.Fluid.Movers.Data.Pumps.Wilo.CronolineIL80slash220dash4slash4) digitized from product curves. As a units check, the sixth Cronoline point gives 18.16 L/s at 142.81 kPa, about 2.59 kW in the water. The record labels its 3.44 kW input as total power. Treating it as shaft power and adding motor losses again would double-count losses.

## Predict a wind-tunnel run

**Can two measured speeds predict a third?** The [University of Illinois data](https://m-selig.ae.illinois.edu/props/volume-1/propDB-volume-1.html) for the APC Slow Flyer 9 × 3.8 let us test that idea before coupling a propeller to the brushless motor. This calculation uses the published tables directly. The current [operating maps](MAPS.md#what-each-map-means) would need new axes and units for this test.

1. Use the [4,017 rpm](https://m-selig.ae.illinois.edu/props/volume-1/data/apcsf_9x3.8_2269rd_4017.txt) and [6,018 rpm](https://m-selig.ae.illinois.edu/props/volume-1/data/apcsf_9x3.8_2271rd_6018.txt) runs as references. Reserve the whole [5,010 rpm run](https://m-selig.ae.illinois.edu/props/volume-1/data/apcsf_9x3.8_2270rd_5010.txt) for testing.
2. At each test advance ratio `J`, linearly interpolate thrust coefficient `CT` and power coefficient `CP` within each reference run. Interpolate those results in rpm. The common interval is `0.154 ≤ J ≤ 0.530`, covering 11 of 17 test rows. Leave the other six blank.
3. Compute efficiency as `J × CT / CP` and compare with the published `eta` column. Here `J = V / (nD)` for airspeed `V`, revolutions per second `n` and diameter `D`. See [MIT’s propeller coefficient definitions](https://web.mit.edu/16.unified/www/FALL/thermodynamics/notes/node86.html).

| Quantity | Predicted at J = 0.353 | Measured at J = 0.353 | Root mean square error across 11 rows |
| --- | ---: | ---: | ---: |
| Thrust coefficient | 0.04835 | 0.0489 | 0.001038 |
| Power coefficient | 0.03085 | 0.0306 | 0.000212 |
| Propeller efficiency | 55.32% | 56.6% | 1.73 percentage points |

The largest efficiency error is at the last covered point, `J = 0.517`, where the estimate is 23.46% against 27.5%. Keep that point visible. For zero airspeed, use the separate [static measurements](https://m-selig.ae.illinois.edu/props/volume-1/data/apcsf_9x3.8_static_2553rd.txt). This test evaluates interpolation for one propeller. The aircraft presets would need their own measurements.
