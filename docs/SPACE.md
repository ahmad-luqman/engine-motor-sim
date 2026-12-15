# Spacecraft propulsion and gas properties

Start `npm run dev`, choose **Machines** and select the **Space** family. The models share a vacuum environment and an independent material sample in sunlight. **Analysis** opens **Gas lab** for a temperature sweep or **Solar lab** for a distance sweep. The **Learn** page explains how each spacecraft transfers momentum.

## Why a rocket works in vacuum

A jet engine takes in air. A chemical rocket carries its own oxidizer. Expelled gas carries momentum away, so the spacecraft can move even in the absence of surrounding air. See [NASA’s introduction to rocket propulsion](https://www.nasa.gov/aeronautics/aeronautics-stem/bga/rocket-propulsion/).

Choose **Compare rockets** and switch between **Storage**, **Reaction** and **Exhaust**. Orange represents fuel and blue represents oxidizer. The dots identify chemical roles. Their count has no quantitative meaning.

![Side-by-side storage diagrams in the comparison lesson](rockets.jpg)

| Exhibit | What to notice |
| --- | --- |
| [Solid](http://localhost:5173/#solid) | Fuel and oxidizer are carried together in solid material. Reaction at the exposed surface produces gas. A conventional solid generally continues reacting after ignition. |
| [Liquid](http://localhost:5173/#liquid) | Two liquids are stored separately. They meet and react. Separating the supplies allows many systems to vary the flow or stop it. Restart capability varies. |
| [Hybrid](http://localhost:5173/#hybrid) | A solid fuel and a fluid oxidizer are carried separately. Gas released by the heated solid reacts above the surface. |
| [Steam resistojet](http://localhost:5173/#resistojet) | An electrical heater transfers energy to water vapor, with no combustion. |

The chemical exhibits illustrate storage phases, bond energy and the movement of gas. They have no calculated propellant composition, reaction rates, chamber state, nozzle flow or chemical thrust. The steam resistojet also uses the observation cell below. It has no modeled heater or bulk flow performance.

![Liquid exhibit with a magnified observation sample](space.jpg)

## A separate gas experiment

Use **Gas lab** to compare three pure gases at the same temperature in their own rest frames. The **Particles** layer shows a small magnified sample with schematic size, position and time scales. A cloud of fast-moving molecules can have zero mean velocity. Their thermal speeds are independent of the directed motion depicted by the plume.

![Three speed distributions and the selected reference molecule](gas-lab.jpg)

The [gas model](../src/sim/molecules.ts) uses the gas-phase Shomate fits from the NIST Chemistry WebBook for [water vapor](https://webbook.nist.gov/cgi/cbook.cgi?ID=C7732185&Mask=1#Thermo-Gas), [carbon dioxide](https://webbook.nist.gov/cgi/cbook.cgi?ID=C124389&Mask=1#Thermo-Gas) and [nitrogen](https://webbook.nist.gov/cgi/cbook.cgi?ID=C7727379&Mask=1#Thermo-Gas). The common interval is 500–1,200 K. With t = T/1000 and the coefficients for the selected gas,

    Cp = A + B t + C t² + D t³ + E/t²
    H°(T) − H°(298.15 K) = A t + B t²/2 + C t³/3 + D t⁴/4 − E/t + F − H
    S° = A ln(t) + B t + C t²/2 + D t³/3 − E/(2t²) + G

Enthalpy rise is in kJ/mol. Heat capacities and standard entropy are in J/(mol·K). For an ideal gas, Cv = Cp − R and γ = Cp/Cv. At 850 K the calculated values are

| Gas | Cp | Enthalpy rise | Standard entropy | Mean speed (m/s) | RMS speed (m/s) |
| --- | ---: | ---: | ---: | ---: | ---: |
| H₂O | 39.365 | 19.955 | 226.192 | 999.48 | 1,084.84 |
| CO₂ | 52.256 | 25.400 | 260.640 | 639.47 | 694.09 |
| N₂ | 31.769 | 16.627 | 222.933 | 801.52 | 869.97 |

The Maxwell distribution describes the magnitude of thermal velocity. For molar mass M in kg/mol and most probable speed u = √(2RT/M), the density is

    f(v) = 4 (v/u)² exp[−(v/u)²] / (√π u)
    mean speed = √(8RT / πM)
    root mean square speed = √(3RT / M)

The graph shows speed in km/s and density per km/s. The shaded area is the probability of a speed at or below the probe. At 850 K and 0.80 km/s the fractions are 34.77% for water, 73.70% for carbon dioxide and 53.13% for nitrogen. **Cumulative** plots these percentages directly. The code evaluates the regularized lower incomplete gamma function P(3/2, (v/u)²) and checks it against independent numerical integration.

The CSV uses m/s for speed and density per m/s. The three additional columns ending in `_below_pct` give cumulative percentages. The 201 samples run from 0 to 4,000 m/s. The curves retain the probability in the unplotted upper tail. The [steam plant](STEAM.md) uses real water properties including condensation. This gas experiment treats hot vapor as an ideal gas.

## Solar electricity and ions

![Hall thruster, electron motion and ideal beam readings](hall.jpg)

A [gridded ion thruster](http://localhost:5173/#ion) uses electric fields between grids. In a [Hall thruster](http://localhost:5173/#hall), crossed electric and magnetic fields cause electrons to circulate. Both models accelerate positive xenon ions. A separate electron supply balances outgoing charge. The **Particles** display illustrates the paths. See NASA’s [overview of in-space propulsion](https://www.nasa.gov/smallsat-institute/sst-soa/in-space_propulsion/) for context.

The [solar model](../src/sim/space.ts) starts from [NASA’s reference irradiance](https://earth.gsfc.nasa.gov/climate/projects/solar-irradiance/science) of 1,361 W/m² at one astronomical unit. Irradiance at distance d in AU is 1,361/d². Electrical input is irradiance times lit array area, cell efficiency and power allocation. The ideal beam uses one positive charge e per xenon atom of mass m. Each ion carries energy eV.

    Beam power = electrical input × assumed conversion fraction
    Ion count per second = beam power / (eV)
    Beam current = e × ion count per second
    Ion speed = √(2eV/m)
    Force = xenon mass flow × ion speed

The following are assumptions and regression values for the two educational presets. Defaults give 1,143.24 W of electrical input at 1 AU.

| Model | Ion energy | Assumed conversion | Ion speed | Current | Force |
| --- | ---: | ---: | ---: | ---: | ---: |
| Gridded ion | 1,100 eV | 65% | 40.21 km/s | 0.676 A | 36.96 mN |
| Hall | 300 eV | 55% | 21.00 km/s | 2.096 A | 59.89 mN |

Double the solar distance and the available power, beam current and force fall to a quarter. The specified energy per ion stays fixed. There is no plasma transport solver, neutralizer consumption, device throttle map or orbit propagation.

## A sail that uses light

![Creased solar sail with incoming and reflected rays](sail.jpg)

The [solar sail](http://localhost:5173/#sail) receives momentum from sunlight without expelling mass. Let θ be the angle between the incident light and the sail normal. The absorbed share transfers momentum along the incoming direction. A specularly reflected photon reverses its normal component. For opaque area A and speed of light c,

    P_incident = irradiance × A cos θ
    F_normal = (P_absorbed + 2 P_reflected) cos θ / c
    F_tangent = P_absorbed sin θ / c
    Pressure = F_normal / A

At the default 80 m², 20° tilt and 90% reflectance the model gives 609.44 µN at 1 AU. Set tilt to 0° and compare 0% with 100% reflectance. The normal force doubles. The model neglects diffuse scattering, transmitted light and thermal recoil.

## Reproduce a run

```sh
npm run --silent bench -- point liquid gas=1 sampleTemp=850
npm run --silent bench -- molecules liquid sampleTemp=850 > distributions.csv
npm run --silent bench -- point ion distance=2
npm run --silent bench -- sweep hall > beam.csv
npm run --silent bench -- sweep sail tilt=20 > sunlight.csv
npm run --silent bench -- soak sail distance=1 seconds=300 > panel.csv
```

The [panel experiment](MATERIALS.md#sunlit-panel) uses its own optical properties and material. It does not alter the solar array power or the sail’s reflectance. The [space tests](../tests/space.test.ts) check conservation of charge and energy, the inverse-square law and photon momentum.
