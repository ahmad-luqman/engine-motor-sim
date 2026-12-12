# Equations, assumptions and checks

The code evaluates the current operating point with a small set of state variables. Geometry, fuel and operating conditions determine the loads and useful output. All equations below describe this implementation. Constants such as loss coefficients, filling curves, thermal masses and reference flows are engineering assumptions.

## Reproducible reference points

Run `npm run --silent bench -- point i4 rpm=3600` or substitute an ID and the override in the table. These are regression values for default parameters, rounded for comparison. They do not represent measured hardware.

| ID | Override | Torque or thrust | Output | Efficiency |
| --- | --- | ---: | ---: | ---: |
| i4 | rpm=3600 | 107.19 N·m | 40.41 kW | 29.98% |
| r2 | rpm=3600 | 123.45 N·m | 46.54 kW | 26.34% |
| alpha | rpm=1200 | 20.49 N·m | 2.575 kW | 45.29% |
| dc | rpm=3000 | 2.073 N·m | 0.651 kW | 83.65% |
| fan | mach=0.78 | 27.094 kN | 6.282 MW | 29.36% |
| ram | mach=2 | 40.636 kN | 23.981 MW | 23.03% |

The live brake changes speed until torque balances. The default i4 reaches about 3,800 rpm after five simulated seconds. A dyno point at 3,600 rpm holds that speed externally.

## Shaft, traces and time

Internal calculations use Pa, m³, kg, K, J, W and N·m. The interface supplies dimensions in millimetres and angles in degrees. Convert rpm to rad/s using ω = rpm π / 30.

    Pshaft = τshaft ω
    J dω/dt = τshaft − τbrake + τstarter
    τbrake = τreference (load/100) [0.16 + 4.7 (rpm/rated)²]

The adjustable brake is a test load. Reference torque is 90 N·m/L for piston presets, 150 N·m/L for rotaries, 25 N·m for the Stirling, and 7, 40 or 110 N·m for the electrical families. A starting assist tapers out at 500 rpm for a fueled combustion engine. Reverse rotation is excluded. A numerical bench ceiling of 120% of rated speed is reported explicitly.

The browser limits each elapsed increment to 0.1 s. Maximum substeps are 1/160 s on thermal machines and 1/2000 s on electrical machines. The usual explicit shaft step switches to a bracketed backward Euler solve when the specified thermal or induction torque crosses equilibrium in a step. Very slow rendering can make simulation time fall behind wall time. Pausing stops integration. Stepping or scrubbing a shaft inspects phase at the selected operating point.

The thermal shaft ODE uses cycle-average torque. The small cycle charts reconstruct within-cycle fluctuations from all chamber pressures and the centered volume derivative. The mean gas torque is shifted to the calculated brake torque. Integrating the zero-mean component over angle gives an energy perturbation around ½Jω². Kinetic energy is floored at zero. Large excursions near stall are qualitative. The ripple does not feed back into the mean-speed ODE. Use History for actual integrated transients.

Electric and flight traces show steady operating sweeps and a moving probe. Live electric readings include temperature and current state. The sweep fixes initial temperature at ambient. The sweep maximum is a sampled value and may miss a narrow peak.

## Reciprocating combustion

For bore B, stroke S, crank radius r = S/2, rod L, compression ratio C and cylinder count N,

    A = π B²/4
    Vd = AS
    Vc = Vd / (C − 1)
    s(θ) = r(1 − cos θ) + L − √(L² − r² sin² θ)
    V(θ) = Vc + A s(θ)

The four strokes occupy 0–180°, 180–360°, 360–540° and 540–720°. Every cylinder uses its assigned offset in the firing sequence. Intake and exhaust have prescribed pressures. The filling curve depends on normalized speed u and uses

    ηv = clamp(0.94 − 0.85(u − 0.47)² − 0.18u⁵, 0.32, 1)
    mair = pinlet Vd ηv / (287 Tinlet)

Spark ignition throttles manifold pressure. Diesel retains unthrottled air pressure while metering fuel by command. Boost is an external pressure source without a compressor map or drive penalty. A speed-dependent fuel cut begins above rated speed.

Compression and expansion use a closed, single-zone ideal gas. The heat-capacity ratio is 1.32 for spark ignition and 1.34 for diesel. Fractions of chemical energy retained by the gas are 0.73 for spark ignition, 0.76 for diesel and 0.65 for rotary. A lean stability penalty reduces heat release above λ = 1.1 on spark engines. No knock, flame propagation, injector spray, dissociation or detailed wall heat transfer is resolved.

A normalized Wiebe curve distributes heat. For elapsed burn fraction z clipped to [0,1],

    xb = (1 − exp(−5z³)) / (1 − exp(−5))
    ΔQ = Qgas Δxb
    Vm = (V0 + V1) / 2
    p1 = p0(V0/V1)^γ + (γ − 1) ΔQ/Vm (Vm/V1)^γ
    ΔW = ΔQ + (p0V0 − p1V1)/(γ − 1)

The one-degree loop splits adiabatic compression or expansion around an isochoric pulse at mid-volume. A direct integral of pressure versus volume checks the result. The volume estimate includes clearance gas while fuel mass uses fresh air. Exhaust temperature is an empirical decay from peak temperature. The friction mean effective pressure is 0.68 + 0.58u + 1.1u² bar. Average torque is N times net work per cycle divided by 4π. Disabled cylinders retain their motored loop and friction. The combustion engine power input is fuel mass flow times lower heating value.

See [NASA Glenn on Otto-cycle thermodynamics](https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/engine-thermodynamic-analysis/) for the ideal-cycle background. TorqueLab adds finite burn duration, pumping and empirical losses.

## Fuel chemistry

Dry air is approximated by O₂ + 3.76 N₂. For CₐHᵦO𝚌,

    νO₂ = a + b/4 − c/2
    AFRstoich = νO₂ (31.998 + 3.76 × 28.014) / Mfuel
    AFRtarget = λ AFRstoich
    mburned = min(mfuel, mair / AFRstoich)

The fuel surrogates are iso-octane, ethanol, methane, hydrogen and dodecane with assumed lower heating values of 44.3, 26.8, 50, 120 and 43 MJ/kg. The model holds fresh air capacity fixed across fuels. Actual AFR differs from its target under diesel metering or fuel cut. Each mole of completely consumed fuel forms a moles of CO₂ and b/2 of water. Unused O₂, unreacted fuel and inert N₂ complete the wet mass balance. Exhaust from disabled cylinders mixes downstream. These are ideal product estimates. Real rich combustion can also produce CO, soot and other species.

The air ratio λ is the reciprocal of equivalence ratio φ. See [Cantera’s stoichiometric mixture definitions](https://www.cantera.org/stable/cxx/dc/d38/classCantera_1_1ThermoPhase.html). Cantera is not a runtime dependency.

## Wankel rotary

The housing is an epitrochoid. For generating radius R and eccentricity e, the tips follow

    x = R cos t + e cos 3t
    y = R sin t + e sin 3t
    Vd = 3√3 e R b
    V(θ) = Vc + Vd (1 − cos(2θ/3))/2

Here b is housing depth. The volume coordinate starts at minimum chamber volume. The rendered shaft has a 90° phase offset relative to this convention. Each face completes its four phases in 1,080 shaft degrees. The three faces provide one work event per output revolution per rotor. Net work per face times rotor count divided by 2π gives mean torque. Displacement follows the one-face-per-rotor convention. The rotor flanks and apex seals are illustrative. Thermodynamic clearance is prescribed separately. Tests integrate the tip contour and compare volume changes with the independent analytical equation.

See [University of Bath, instantaneous Wankel chamber volume, p. 74](https://purehost.bath.ac.uk/ws/portalfiles/portal/312063864/300087732_Redacted.pdf#page=74) and [Technion comparison of rotary and piston engines](https://ticel.net.technion.ac.il/files/2012/12/4_Simulation-of-Wankel_2012.pdf#page=11).

## Alpha Stirling

Helium occupies hot, cold and regenerator volumes with a common instantaneous pressure. The two pistons are phased by 90°.

    Tr = (Th − Tc) / ln(Th/Tc)
    p = nR / (Vh/Th + Vc/Tc + Vr/Tr)
    W = ∮p d(Vh + Vc)
    Qin = ∮p dVh + 1.5 nR (Th − Tc) (1 − ηregen)

Charge is chosen to match mean pressure. Isothermal heat exchange is instantaneous. Regenerator loss increases heater demand while leaving this ideal pressure curve unchanged. With perfect regeneration the indicated efficiency approaches 1 − Tc/Th. A speed-dependent drag reduces brake output. See [Ohio University’s Schmidt analysis](https://people.ohio.edu/urieli/stirling/isothermal/Schmidt.html).

## Electric machines

The copper model uses R(T) = R₂₀ [1 + 0.00393(T − 20°C)]. A lumped thermal mass integrates copper heating minus linear cooling. Assumed heat capacities are 1,800 J/K for DC and BLDC and 15,000 J/K for induction and PMSM. Core loss, magnetic saturation, inverter switching and protection logic are omitted.

- **Brushed DC and BLDC** use the averaged law τ = ki and back EMF kω in SI. Target current is clipped between zero and the current limit. It relaxes exponentially with time constant L/R. The BLDC parameter k includes the effects of winding and pole configuration. Electronic commutation is averaged. See the [University of Michigan motor model](https://ctms.engin.umich.edu/CTMS/index.php?example=MotorSpeed&section=SystemModeling).
- **PMSM** assumes a surface magnet rotor, zero d-axis current and no field weakening. With pole-pair count p and flux linkage ψ, τ = 1.5pψiq. The controller limits iq using (Riq + pωψ)² + (pωLiq)² ≤ Vdc²/3. See [MathWorks on PMSM torque](https://www.mathworks.com/help/simscape-electrical/ref/pmsmtorqueestimator.html).
- **Induction** uses a balanced three-phase series equivalent circuit. Synchronous speed is ωs = 2πf/p and slip s = 1 − ω/ωs. Phase current magnitude is Vphase |s| / hypot(Rs s + Rr, 2πfLs), where L is the leakage inductance and the final s multiplies L. Air-gap power is 3I²Rr/s and torque is air-gap power divided by ωs. The zero-slip limit is explicit. Negative slip produces braking torque. Electrical export also requires overcoming losses. See [the simplified induction circuit](https://www.mathworks.com/help/simscape-electrical/ref/simplifiedinductionmotor.html).

The power display uses the instantaneous resistive and mechanical balance, excluding the derivative of stored magnetic energy. Viscous drag is proportional to shaft speed. Under electrical generation, efficiency uses exported electrical power divided by mechanical input.

## Aviation

Flight models are quasi-steady. The atmosphere uses a 6.5 K/km lapse rate through 11 km and an isothermal layer above. Mach and local sound speed give flight velocity V. Diffuser recovery multiplies inlet total pressure.

    T₂ = T (1 + 0.2 M²)
    p₂ = p (1 + 0.2 M²)^3.5 ηinlet
    Tcompressor,out / Tin = 1 + (PR^(2/7) − 1) / ηc
    f = (cp,g T₄ − cp,a T₃) / (ηburn LHV − cp,g T₄)

The compressor schedule scales design pressure rise with squared normalized spool speed. Corrected flow is referenced to 58 kg/s for the turbofan core, 32 for the turbojet and 5 for shaft machines. A ramjet instead captures ρVA with no driven compressor. Its zero-speed thrust is zero. Air heat capacity is 1,004.5 J/kg·K. The hot-gas value rises linearly with burner temperature rise to 1,150 J/kg·K over 900 K. The assumed burner pressure loss is 5%, combustion efficiency 99%, and fuel LHV 43 MJ/kg.

The core turbine drives the compressor and fan with 99% mechanical efficiency. A free turbine can extract additional work for a propeller or output shaft before the remaining gas expands in the nozzle. A fully expanded nozzle omits pressure thrust. With bypass ratio β,

    F = ṁcore [(1 + f) Ve − V + β (Vfan − V)] + Fprop

For propellers, bisection solves Pdisk = 2ρA vi(V + vi)². Thrust is Pdisk/(V + vi). Diameter affects disk area. The piston propeller assumes governed shaft speed. Turboshaft torque is reported at equivalent modeled spool speed. Propeller and fan reduction ratios in the drawing are visual approximations.

Flight efficiency is FV divided by fuel power, except on the turboshaft where it uses shaft output. The power card on propeller machines reports shaft output. Static thrust can be positive at zero useful flight power. If the gas path lacks expansion pressure or heat input the model reports an unavailable operating point and zeros output. There are no component maps, transient spool matching, nozzle choking, shock calculations, blade-element loads, or airframe drag.

Further reading includes NASA Glenn’s [compressor and turbine work balance](https://www.grc.nasa.gov/www/k-12/airplane/ctmatch.html), [turbofan momentum](https://www.grc.nasa.gov/WWW/k-12/VirtualAero/BottleRocket/airplane/turbfan.html), [nozzle relations](https://www.grc.nasa.gov/www/k-12/airplane/thsum.html), [ramjet thrust](https://www.grc.nasa.gov/www/BGH/ramth.html), and [propeller momentum theory](https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/propeller-thrust/).
