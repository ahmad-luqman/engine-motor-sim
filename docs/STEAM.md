# Steam, from a mine pump to a turbine

Run `npm run dev` and open one of the local links below. Choose **Physics → Explore steam** to inspect the cycle. The pressure, cut-off and supply controls directly above each plot update the live settings. Only the trial wheel is a temporary comparison. The **Steam flow** overlay marks supply in orange, receiver flow in amber, spent steam in pale blue and cold water in cyan. **Thermal** distinguishes the slowly warming metal from the working fluid.

| Machine | What to watch | Try this |
| --- | --- | --- |
| [Newcomen pump](http://localhost:5173/#newcomen) | Air pushes down on a piston after steam condenses below it. The other end of the beam lifts water. | Open **Pump stroke**, choose **Water injection**, then **View phase in 3D**. |
| [Watt beam engine](http://localhost:5173/#beam) | A separate condenser keeps the cooling process outside the power cylinder. The beam drives a flywheel. | Select **Flywheel** and double the trial inertia. |
| [Locomotive](http://localhost:5173/#steam) | A double-acting piston powers a driving wheel. Exhaust escapes to the atmosphere. | Adjust admission cut-off and compare steam flow at the same rpm. |
| [Triple expansion](http://localhost:5173/#marine) | The same mass of steam passes through three cylinders of increasing volume. | Select each pressure gauge and compare the three inlets. |
| [Steam turbine](http://localhost:5173/#steam-turbine) | Steam flows continuously through guide vanes and rotating blades. | Change condenser pressure and examine the final vapor fraction. |

The drawings combine representative parts. Historical references include the Science Museum Group’s [Newcomen engine](https://collection.sciencemuseumgroup.org.uk/objects/co50900/newcomen-atmospheric-engine), [Watt rotative engine](https://collection.sciencemuseumgroup.org.uk/objects/co50950), [marine expansion engine](https://collection.sciencemuseumgroup.org.uk/objects/co51790/triple-expansion-marine-steam-engine) and [Parsons turbine](https://collection.sciencemuseumgroup.org.uk/objects/co51109). No preset is calibrated to those exhibits.

## Why water injection produces a power stroke

![Atmospheric pump with a timber beam, two winding chains and separate lift and injection circuits](newcomen.jpg)

The [ASME account of the Newcomen engine](https://www.asme.org/wwwasmeorg/media/resourcefiles/aboutasme/who%20we%20are/engineering%20history/landmarks/70-newcomen-engine.pdf#page=3) describes a weighted pump rod, atmospheric pressure above the piston and condensation inside the working cylinder. The [simulator](../src/sim/newcomen.ts) uses four prescribed intervals. One cycle is 360° of elapsed time. There is no output shaft.

1. **Admission, 0–145°**. The weight of the pump rods raises the steam piston. Steam at approximately atmospheric pressure fills the space below it.
2. **Injection, 145–180°**. The inlet closes. Cool water condenses steam and lowers the pressure at full cylinder volume.
3. **Lift, 180–330°**. Atmospheric pressure on the top face drives the piston down. The arch heads wind the chains through equal and opposite distances. The right rod lifts water.
4. **Drain, 330–360°**. Warm water leaves. Pressure equalizes for the next stroke.

![Injection at full volume with pressure falling](pump-stroke.jpg)

Select **Saturation** to trace how the change in pressure shifts the boiling point. **View phase in 3D** then opens the thermal view at the selected instant. You can do the same on any rotating piston machine with **Cylinder ends → Temperature → View angle in 3D**.

Piston travel follows half-cosines, with dwell during the pressure changes. The local saturation temperature in the CSV is an equilibrium reference. With piston area A, fixed travel L = 1.5 m, rate n in cycles/min, lift H and combined linkage and pump efficiency η, the model gives

    V = A L
    F = (p_air − p_cold) A
    W_indicated = F L
    P_water = η W_indicated n / 60
    volume flow = P_water / (ρ_water g H)

At 101.3 kPa outside, 25 kPa in the cold cylinder and 800 mm bore, the pressure difference produces 38.35 kN. One stroke supplies 57.53 kJ before losses. At 10 cycles/min and 74% efficiency this gives 7.10 kW and a mean delivery of 18.12 L/s through 40 m. The geometry of the water pump is schematic. Its equivalent displacement adjusts to the selected lift. The steady rate assumes sufficient steam and water. Rod inertia, air ingress and valve restrictions are omitted.

### What the cold wall costs

A full cylinder takes V/v_g kg of saturated vapor. A thin effective layer of metal cycles between the hot and cold temperatures. Its mass is πDLδρ_m, for bore D and effective depth δ. Heating that layer requires Q_wall = m_wall c_m ΔT. Extra steam condenses during admission, supplying Q_wall divided by the enthalpy of vaporization. At the default 0.6 mm depth, each cycle needs 0.450 kg to fill the space and another 0.123 kg to reheat the wall.

Try **Cyclic wall depth** at zero. This isolates the reheating penalty at fixed work. It does not reproduce every effect of a separate condenser. The slow bulk thermometer and the 16-layer comparison in [Materials](MATERIALS.md) are independent thermal experiments.

The model takes boiler and injection water at room temperature. Steam and spray leave through a common drain as saturated liquid at the cold pressure. Over one cycle the first law gives

    m_spray = [m_steam (h_hot − h_drain) − W_indicated] / (h_drain − h_feed)

The water raised from the mine is a separate stream. The model omits energy used to fill the spray tank. Only heat delivered to the boiler water enters the efficiency calculation.

## Water properties and boiling

![Water heating curve showing the temperature plateau and two measures of vapor fraction](boiling.jpg)

The [water property implementation](../src/sim/water.ts) evaluates the dimensionless Gibbs functions in regions 1 and 2 and the saturation curve in region 4 of [IAPWS-IF97](https://iapws.org/technical-guidance/release/IF97-Rev). It uses SI units internally and absolute pressures throughout. The [coefficient tables](../src/sim/if97.ts) are limited to the regions needed by these presets. The [tests](../tests/water.test.ts) check published verification points in tables 5, 15 and 36 of the [release](https://iapws.org/public/documents/UWTF-/IF97-Rev.pdf).

For dimensionless pressure π, inverse temperature τ, Gibbs function γ and specific gas constant R, the solver uses

    v = π γπ R T / p
    h = τ γτ R T
    s = (τ γτ − γ) R
    cp = −τ² γττ R

At a given pressure the solver checks saturation first. In a two-phase mixture it uses the lever rule. Outside the dome it solves the liquid or vapor branch with safeguarded Newton iteration. Vapor quality x is a mass fraction between zero and one in the saturation region. Blank station values denote a single phase outside that region.

**Boiling** adds heat to 1 kg from the pump outlet, or fresh makeup water on the atmospheric pump. Temperature stays constant while liquid turns into vapor at fixed pressure. Vapor occupies a volume fraction x v_g / [(1 − x) v_f + x v_g]. A modest mass of vapor can fill almost the whole volume.

At the default locomotive pressure of 12 bar, water boils at 187.96°C. Heating to saturation needs 713.07 kJ/kg, vaporization 1,985.27 kJ/kg and the final 65 K of superheat 158.64 kJ/kg. The sum is 2,856.98 kJ/kg. This is a series of equilibrium states. It does not predict the time to raise steam.

## Reciprocating engines

![Watt-style rotative engine with separate condenser and flywheel](beam.jpg)

The [mechanism solver](../src/sim/steamMotion.ts) uses a slider-crank for the locomotive and marine engine. For the Watt-style beam it finds the intersection of the beam-tip and connecting-rod circles and solves for both dead centers. A guided crosshead simplifies the historical linkage. The [locomotive cutaway](locomotive.jpg) models one representative power cylinder. Its two exhaust pulses per turn belong to that cylinder.

![Three expansion stages with individual inlet pressure gauges](marine.jpg)

The [steam solver](../src/sim/steam.ts) assumes zero clearance and neglects the area of the rod. The two ends alternate admission and exhaust. With swept volume Vₛ, cut-off fraction c and inlet specific volume v₁,

    m_stroke = c Vₛ / v₁
    mass flow = 2 m_stroke rpm / 60

After cut-off the charge expands along an isentrope. The code samples the isentrope at logarithmic pressure intervals, with up to 112 steps, and interpolates by specific volume. Release occurs at v₁/c or when the exhaust pressure is reached. In the latter case the remaining displacement has zero net pressure work. The ideal specific work combines admission, expansion and exhaust.

    w_available = h₁ − h_release + (p_release − p_back) v_release
    w_indicated = η_expansion w_available
    h_out = h₁ − w_indicated

![Indicator diagram for the two ends of the high-pressure cylinder](indicator.jpg)

The indicator area ∮p dV is the ideal work per end. Both sides can trace the same loop at different times. The loss factor reduces the delivered work. In the marine engine, each successive inlet receives the actual exhaust enthalpy at its receiver pressure. The three pressure ratios are equal and the crank phases are 120° apart. Receivers have no transient storage. Swept volumes maintain the same mass flow at each stage.

| Default marine stage | Inlet kPa | Inlet °C | Swept L | Indicated kJ/kg |
| --- | ---: | ---: | ---: | ---: |
| High pressure | 1,400.00 | 220.05 | 22.00 | 202.72 |
| Intermediate | 286.51 | 131.96 | 88.84 | 170.68 |
| Low pressure | 58.64 | 85.34 | 375.16 | 147.79 |

The three dial scales end at 22, 6 and 1.6 bar absolute. The smallest illustrated cylinder has a minimum display radius for legibility. The values in the panel retain the calculated volumes.

![Marine thermal cutaway with individual temperatures for the two ends of each cylinder](steam-thermal.jpg)

Pause the marine engine, select **Thermal** and drag the shaft-angle slider. Each side of each piston uses its own fluid temperature from the indicator calculation. Click a cylinder to read both pressures and temperatures in head-end / rod-end order. The high-pressure wall has a separate metal temperature. The other two walls stay neutral because the model has one wall sensor. In **Studio** the cylinder fills show relative pressure. For the Newcomen pump, the thermal view shows the saturation temperature at the instantaneous cylinder pressure.

## The flywheel experiment

![Speed ripple for two trial inertias on the Watt engine](flywheel.jpg)

The mean shaft integrator sets the operating speed. For reciprocating steam engines, [the flywheel solver](../src/sim/flywheel.ts) reconstructs the motion within a turn. At 1° intervals it sums (p_head − p_rod) dV_head/dθ across all cylinders with their phase offsets. It scales this shape to the calculated mean shaft torque. A constant resisting torque equal to the mean isolates the periodic motion.

    ΔK = [½(τᵢ + τᵢ₊₁) − mean torque] Δθ
    ωᵢ² = 2 Kᵢ / J
    Δt = 2 Δθ / (ωᵢ + ωᵢ₊₁)

Here θ is in radians. Bisection finds the energy offset that gives a total period of 60/rpm seconds. The 3D linkage advances using the same sector times at the frame’s integrated mean speed. An inertia trial changes speed variation while keeping mean rpm and work fixed. The **Flywheel** comparison is temporary. The **Rotating inertia** parameter changes the live bench.

For the Watt beam, pause and restart. At the initial 17.68 rpm, the peak-to-peak variation is about 13.92 rpm with 2,100 kg·m², and 7.11 rpm with twice that inertia. A continuous rotation may be impossible at very low speeds in this discretization. In that case the work integral remains available and the cycle CSV flags `continuous_turn=0`, with an imposed constant speed. Integrate shaft work over angle or power over time. A plain average of power at equally spaced angles gives extra weight to faster parts of the cycle.

## Turbine and cycle balance

![Section through stationary guide vanes and rotating turbine rows](steam-turbine.jpg)

The turbine has one thermodynamic expansion and illustrative blade rows. Mass flow is prescribed. Isentropic exhaust enthalpy hₛ is evaluated at condenser pressure and inlet entropy. A parabolic speed factor represents departure from the nominal 3,240 rpm.

    u = rpm / 3240
    w_indicated = η_expansion (h_in − hₛ) u max(0, 2 − u)

The limiting torque at zero speed is finite even though delivered power vanishes. Mechanical efficiency is 0.97 for the turbine. For reciprocating shafts the assumed value is 0.94 − 0.14 (rpm / speed limit)². The locomotive uses fresh feedwater at room temperature and exhausts at 101.325 kPa. The other rotating steam machines return saturated liquid from a condenser.

![Marine working states and partial saturation curves on a temperature–entropy diagram](water.jpg)

The **Water path** plot samples constant-pressure heating and connects the other calculated stations for orientation. The dashed saturation guides stop at 16 MPa. For the rotating engines, the [Rankine cycle](https://ocw.mit.edu/courses/res-2-008-thermodynamics-and-climate-change-summer-2020/mitres-2-008su22_book_new.pdf#page=162) bookkeeping is

    w_pump = v_feed (p_boiler − p_return) / 0.78
    h_pump = h_feed + w_pump
    heat supplied = ṁ (h_in − h_pump)
    shaft power = η_mechanical ṁ (h_in − h_out)
    heat rejected = ṁ (h_out − h_feed)
    net thermal efficiency = (shaft power − ṁ w_pump) / heat supplied

The dynamometer in **Analysis** reports gross shaft power and divides it by boiler heat plus pump work for the common bench efficiency. **Steam cycle → Energy** separates the feed pump and reports net thermal efficiency. At zero input the display uses zero for the ratio. Boiler pressure is held externally. Boiler warm-up, flue losses, valve losses, condensate carryover and leaks are outside the model.

## Reproduce the numbers

The reference points use default controls except for the stated speed. The pump row gives useful hydraulic output. The other rows give shaft power after subtracting the feed pump.

| ID | Setting | Steam kg/s | Net useful kW | Net efficiency |
| --- | --- | ---: | ---: | ---: |
| newcomen | rate=10 | 0.0956 | 7.10 | 2.865% |
| beam | rpm=30 | 0.1280 | 19.12 | 6.095% |
| steam | rpm=200 | 0.3662 | 98.46 | 9.411% |
| marine | rpm=90 | 0.2264 | 106.38 | 17.752% |
| steam-turbine | rpm=3240 | 1.0000 | 822.63 | 27.052% |

```sh
npm run --silent bench -- point newcomen rate=10
npm run --silent bench -- cycle newcomen rate=12 > pump.csv
npm run --silent bench -- boiling steam > water.csv
npm run --silent bench -- cycle beam rpm=30 inertia=2100 > wheel.csv
npm run --silent bench -- flow marine rpm=90 > stations.csv
npm run --silent bench -- cycle marine stage=3 rpm=90 > low-pressure.csv
npm run --silent bench -- point steam-turbine rpm=3240
```

The pump CSV includes one cycle of phase, time, valve event, displacement, pressure, force, water delivery and power. Its `rate` is in cycles/min. Rotating engines use `rpm`. For the marine engine, `stage` selects pressure and volume readings, while torque and power include all three stages. The [numerical tests](../tests/steam.test.ts) check pressure–volume work, phase, mass and energy balances, pin distances and flywheel timing.
