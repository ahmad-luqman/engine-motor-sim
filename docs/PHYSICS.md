# Equations, assumptions and checks

The code evaluates the current operating point with a small set of state variables. Geometry, fuel and operating conditions determine the loads and useful output. All equations below describe this implementation. Constants such as loss coefficients, filling curves, thermal masses and reference flows are engineering assumptions.

The [steam guide](STEAM.md) covers atmospheric pumping, double-acting cylinders, compound expansion, flywheel dynamics, turbine power and IAPWS-IF97. The [space guide](SPACE.md) separates the chemical exhibits from ideal gas properties, solar-electric beams and radiation pressure. The [materials guide](MATERIALS.md) includes the sunlit panel experiment.

## Reproducible reference points

Run `npm run --silent bench -- point i4 rpm=3600` or substitute an ID and the override in the table. These are regression values for default parameters, rounded for comparison. They do not represent measured hardware.

| ID | Override | Torque or thrust | Output | Efficiency |
| --- | --- | ---: | ---: | ---: |
| i4 | rpm=3600 | 106.89 N·m | 40.30 kW | 29.96% |
| r2 | rpm=3600 | 123.23 N·m | 46.46 kW | 26.32% |
| alpha | rpm=1200 | 20.49 N·m | 2.575 kW | 45.29% |
| dc | rpm=3000 | 2.073 N·m | 0.651 kW | 83.65% |
| fan | mach=0.78 | 27.098 kN | 6.283 MW | 29.37% |
| ram | mach=2 | 40.641 kN | 23.984 MW | 23.04% |

The live brake changes speed until torque balances. The default i4 reaches about 3,794 rpm after five simulated seconds. A dyno point at 3,600 rpm holds that speed externally.

## Shaft, traces and time

Internal calculations use Pa, m³, kg, K, J, W and N·m. The interface supplies dimensions in millimetres and angles in degrees. Convert rpm to rad/s using ω = rpm π / 30.

    Pshaft = τshaft ω
    J dω/dt = τshaft − τbrake + τstarter
    τbrake = τreference (load/100) [0.16 + 4.7 (rpm/rated)²]

The [material model](MATERIALS.md) adds an estimate of the piston or rotor inertia to the base shaft inertia. The adjustable brake is a test load. Reference torque is 90 N·m/L for piston presets, 150 N·m/L for rotaries, 25 N·m for the Stirling, and 7, 40 or 110 N·m for the electrical families. The locomotive, beam, marine and steam turbine shafts use 7,200, 6,500, 8,600 and 2,250 N·m respectively. The atmospheric pump uses prescribed cycles per minute and has no shaft brake. A starting assist tapers out at 500 rpm for a fueled combustion engine. Reverse rotation is excluded. A numerical bench ceiling of 120% of rated speed is reported explicitly.

The browser limits each elapsed increment to 0.1 s. Maximum substeps are 1/160 s on thermal machines and 1/2000 s on electrical machines. The usual explicit shaft step switches to a bracketed backward Euler solve when the specified thermal or induction torque crosses equilibrium in a step. Very slow rendering can make simulation time fall behind wall time. Pausing stops integration. Stepping or scrubbing a shaft inspects phase at the selected operating point.

The thermal shaft ODE uses cycle-average torque. On combustion and Stirling engines the small cycle charts reconstruct within-cycle fluctuations from all chamber pressures and the centered volume derivative. The mean gas torque is shifted to the calculated brake torque. Integrate the difference from mean torque over each one-degree sector with the trapezoid rule. Solve for the energy offset that makes the sum of sector times 2Δθ/(ω₁+ω₂) equal to the angular period in degrees divided by six times mean rpm. A four-stroke cycle spans 720° and takes 120/rpm seconds. Piston animation uses this timing at the integrated mean speed of each displayed step. If there is no continuous passive solution, retain a uniform imposed trace. The ripple does not feed back into the mean-speed ODE. Use History for integrated transients.

The firing comparison projects 720 crank samples onto integer and half-integer orders q, with peak amplitude 2|Στ exp(−iqθ)|/720. One order corresponds to rpm/60 Hz. The separate oscillator bars show the magnitude of the synthesized pulse coefficients divided by cylinder count, before audio normalization, filtering and gain. The 20 Hz History recorder cannot resolve the 30 Hz half-order component at 3,600 rpm.

For reciprocating steam machines the work and period solver in [the flywheel experiment](STEAM.md#the-flywheel-experiment) sets within-cycle speed and rendered position. The atmospheric pump shows pressure, force, delivery and hydraulic power over prescribed cycle phase.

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

Compression and expansion use a closed, single-zone ideal gas. The heat-capacity ratio is 1.32 for spark ignition and 1.34 for diesel. Fractions of chemical energy retained by the gas are 0.73 for spark ignition, 0.76 for diesel and 0.65 for rotary. A lean stability penalty reduces heat release above λ = 1.1 on spark engines. No knock, flame propagation, injector spray, dissociation or detailed wall heat transfer is resolved in these presets. The separate [knock onset experiment](KNOCK.md) follows an unburned parcel using measured pressure histories.

A normalized Wiebe curve distributes heat. For elapsed burn fraction z clipped to [0,1],

    xb = (1 − exp(−5z³)) / (1 − exp(−5))
    ΔQ = Qgas Δxb
    Vm = (V0 + V1) / 2
    p1 = p0(V0/V1)^γ + (γ − 1) ΔQ/Vm (Vm/V1)^γ
    ΔW = ΔQ + (p0V0 − p1V1)/(γ − 1)

The one-degree loop splits adiabatic compression or expansion around an isochoric pulse at mid-volume. A direct integral of pressure versus volume checks the result. The volume estimate includes clearance gas while fuel mass uses fresh air. The friction mean effective pressure is 0.68 + 0.58u + 1.1u² bar. Average torque is N times net work per cycle divided by 4π. Disabled cylinders retain their motored loop and friction. The combustion engine power input is fuel mass flow times lower heating value.

See [NASA Glenn on Otto-cycle thermodynamics](https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/engine-thermodynamic-analysis/) for the ideal-cycle background. TorqueLab adds finite burn duration, pumping and empirical losses.

### Knock indicator

Spark-ignition cycles report an uncalibrated knock integral, shown as **Knock** on the stage and as a reading on Analysis. The end gas, the charge the flame has not yet reached, is compressed adiabatically from the intake state with γ = 1.3. From 60° before top dead centre, before which the gas is too cool to contribute, until 98% of the charge has burned, the model adds up the Livengood–Wu integral with the Douaud–Eyzat ignition delay that the [iso-octane knock bench](KNOCK.md) checks against six published cycles. The integrator is new, but on those six pressure records it gives the bench's onsets exactly:

    Tu = Tintake (p / pintake)^((γ − 1)/γ)
    τ  = 17.68 (ON/100)^3.402 (p/atm)^−1.7 exp(3800/Tu)   ms
    I  = Σ Δt / τ

At I = 1 the model's end gas would autoignite before the flame arrives, and the stage turns the reading hot. Iso-octane uses ON = 100, ethanol 108 and methane 120. The correlation was fitted to reference fuels, so the last two are assumptions. Hydrogen and diesel cycles show no indicator.

The indicator shows which way spark advance, compression ratio, boost, intake temperature, speed and fuel move the margin. It does not set a knock limit or stop any setting. The end gas starts at the intake temperature without residual gas or wall heating, and how far that and the adiabatic core shift absolute values is unquantified. The single-zone pressure trace has no cycle-to-cycle variation. On the Inline-4 at full throttle and 1,500 rpm the integral is about 1.04; at 6,000 rpm it is 0.16.

### Reciprocating balance

For a constant mean angular velocity, take the first two cosine coefficients of the slider displacement above using 360 samples per revolution. Multiply the kth coefficient by −k²ω² and the equal reciprocating mass per cylinder to get its reaction amplitude. This retains the actual rod ratio in the second harmonic. Each force acts along the bank axis (0, cos β, sin β) with the firing offset for that cylinder. Sum the forces and the transverse moments (0, −xFz, xFy) about the crank midpoint separately. See [NPTEL on unbalanced inertial forces, section 9.13.2](https://archive.nptel.ac.in/content/storage2/courses/105108069/mod09/lec09.pdf#page=39).

Use the piston mass estimate from shaft inertia, cylinder pitch of bore + 17.63 mm and bank stagger of 0.37 pitch in split layouts. X runs along the crankshaft. The plot samples vector magnitudes and components every degree. The base case excludes higher harmonics, angular acceleration and mount compliance. Optional [rotating point masses](DYNAMICS.md#rotating-masses) contribute to first-order shaking and shaft inertia. The rocking components do not contribute to torque about X. At 3,600 rpm both default inline-four layouts give 2,382.72 N of peak secondary force. The 1 → 2 → 3 → 4 order also produces a primary moment of 2mrω² times pitch.

### Intake, blowdown and port flow

For normalized command c and speed u, let B equal commanded boost in Pa times c. Loss coefficients L and E are the intake and exhaust settings converted from kPa to Pa. The fraction cooled by the intercooler is ε. The assumed compressor efficiency is 0.74.

    intake loss = L u² c²                  (diesel uses L u²)
    pinlet = max(0.04 pa, pa + B − loss) × (0.2 + 0.8c)
    ΔTcompressor = Ta [(1 + B/pa)^(2/7) − 1] / 0.74
    Tinlet = Ta + ΔTsoak + (1 − ε) ΔTcompressor
    pexhaust = 1.035 pa + E u²

Diesel omits the final throttle multiplier in pinlet. Temperature and absolute pressure set the trapped air mass. Intake pressure losses and exhaust backpressure change the work of the pumping loop. At the end of expansion, gas at Td and pd can cool during blowdown into the exhaust.

    Texpanded = Td min(1, pexhaust/pd)^((γ−1)/γ)
    Tport = Tinlet + 0.9 (0.4 Td + 0.6 Texpanded − Tinlet)

The 40/60 split and the 10% port heat rejection are empirical. Disabled cylinders contribute air at their own port temperature. The collector takes the mass-weighted mean assuming common specific heat. The default inline-4 at 3,600 rpm admits 45.63 g/s at 37.00°C and exhausts 48.66 g/s at 776.55°C. The difference is fuel mass.

**Explore flow** reconstructs an instantaneous port-rate estimate from the ideal swept-volume derivative. Let q be swept volume divided by displacement. For each cylinder, multiply the mean mass flow through that port by 4π |dq/dθ| during the relevant stroke and zero it when closed. θ is in radians. Each Wankel rotor uses 2π instead of 4π because a port event occurs once per output revolution. The [transport model](../src/sim/transport.ts) allocates air uniformly and fuel only to active cylinders. Integrating over a cycle recovers the original air and exhaust masses. This reconstruction excludes pressure waves, overlap, reverse flow, instantaneous blowdown rates and valve discharge coefficients.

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

The instantaneous mass of each space is pV/(RHe T) with RHe = 8.314/0.004 J/kg·K. The flow arrows and **Explore flow** use analytical derivatives of these masses with shaft angle. Flow leaving the hot side is −ω dmh/dθ and flow entering the cold side is ω dmc/dθ. Their difference charges or drains the regenerator. The illustrated midpoint assumes equal volumes on each side and uses the mean of the two rates. The integrated transfer over a complete revolution is zero.

## Electric machines

The winding has the same conductor area and length for both metals. The reference resistance is always the copper value at 20°C. The aluminium model scales it by 2.65/1.68. The temperature coefficient α is 0.00393 K⁻¹ for copper and 0.00429 K⁻¹ for aluminium. See [Georgia State’s resistivity table](https://hyperphysics.phy-astr.gsu.edu/hbase/Tables/rstiv.html).

    R(T) = R₂₀,Cu kmetal [1 + α(T − 20°C)]
    C dT/dt = Presistive − Gcooling (T − Tambient)

Reference copper capacities are 1,800 J/K for DC and BLDC and 15,000 J/K for induction and PMSM. Changing metal scales capacity by the ratio of volumetric heat capacities ρc. The [material comparison](MATERIALS.md) includes the effect of winding temperature on resistance and loss.

For permanent magnets, the model uses a 4 mm magnet, equal magnet and gap areas, relative recoil permeability 1.05, negligible iron reluctance and an assumed leakage factor of 0.84. The magnet temperature is a separate control. Generic NdFeB uses 1.27 T remanence and a reversible slope of −0.0012/K. Ferrite uses 0.41 T and −0.002/K. These coefficients are estimates. For an example of grade-specific values, see [Arnold’s N50 data](https://www.arnoldmagnetics.com/wp-content/uploads/2017/11/N50-151021.pdf#page=1).

    Bgap = 0.84 Br,20 clamp(1 + slope (Tmag − 20°C), 0, 1.12) / (1 + 1.05 gap_mm/4)
    k = kref Bgap / Bref

The same factor scales PMSM flux linkage ψ. The reference field is the NdFeB value at 20°C with a 0.8 mm gap. The model excludes irreversible demagnetization, core loss, saturation, inverter switching and protection logic.

- **Brushed DC and BLDC** use the averaged law τ = ki and back EMF kω in SI. Target current is clipped between zero and the current limit. It relaxes exponentially with time constant L/R. The BLDC parameter k includes the effects of winding and pole configuration. Electronic commutation is averaged. See the [University of Michigan motor model](https://ctms.engin.umich.edu/CTMS/index.php?example=MotorSpeed&section=SystemModeling).
- **PMSM** assumes a surface magnet rotor with equal axis inductances. With pole-pair count p and flux linkage ψ, τ = 1.5pψiq. The default controller uses zero d-axis current. The optional [field weakening controller](#pm-field-weakening) trades some of the phase current budget for additional voltage margin. See [MathWorks on PMSM torque](https://www.mathworks.com/help/simscape-electrical/ref/pmsmtorqueestimator.html).
- **Induction** uses a balanced three-phase series equivalent circuit. Synchronous speed is ωs = 2πf/p and slip s = 1 − ω/ωs. Phase current magnitude is Vphase |s| / hypot(Rs s + Rr, 2πfLs), where L is the leakage inductance and the final s multiplies L. Air-gap power is 3I²Rr/s and torque is air-gap power divided by ωs. The zero-slip limit is explicit. Negative slip produces braking torque. Electrical export also requires overcoming losses. See [the simplified induction circuit](https://www.mathworks.com/help/simscape-electrical/ref/simplifiedinductionmotor.html).

The power display uses the instantaneous resistive and mechanical balance, excluding the derivative of stored magnetic energy. Viscous drag is proportional to shaft speed. Under electrical generation, efficiency uses exported electrical power divided by mechanical input.

### PM field weakening

The rotating d-axis follows magnet flux. Positive q-axis current produces torque. With mechanical angular speed ω, electrical reactance X = pωL and magnet EMF E = pωψ, the steady equations for peak phase quantities are

    vd = R id − X iq                    vq = R iq + X id + E
    id² + iq² ≤ Imax²                   vd² + vq² ≤ Vdc²/3
    winding loss = 1.5 R (id² + iq²)    stored energy = 0.75 L (id² + iq²)

Completing the voltage square with A = R² + X² gives a circle in the current plane. Its center is (−XE/A, −RE/A) and its radius is Vdc/√(3A). The current circle has radius Imax and is centered at zero. See [MathWorks on PMSM constraint curves](https://www.mathworks.com/help/mcb/ug/pmsm-characteristics-constraint-curves.html). The single inductance precludes saliency and reluctance torque.

Base speed is where the requested q current at zero d current first reaches the voltage limit. It is zero if the resistive drop alone reaches that limit. The controller accepts signed q current. With zero d current it uses the positive voltage root for motoring and the negative root for braking. With `weakening=1`, it selects the least-negative feasible d current at each candidate q. The intersection of two disks is convex, so whenever zero q is available, bisection from zero toward the command finds the last feasible q in either direction. If even zero q cannot be regulated, the model opens the drive, reports the open-circuit EMF and leaves only viscous shaft drag. A zero steady command also opens the drive.

At the stock 65% command and 25 °C windings the transition is near 5,944 rpm. At 8,000 rpm the solution is about −113.4 A on d and 182 A on q, with 68.57 N·m after drag. `bench drive pmsm` compares both controllers over the same sweep. The two `controlled` flags distinguish powered operation from open circuit. Signed shaft readings include drag even when unpowered.

The Workshop’s electric assist and regeneration experiment requests negative q current. At 6,000 rpm and 25 °C, a −280 A request on the stock q-only controller becomes −203.41 A at the 230.94 V peak phase limit. Electrical power returns to the battery only when recovered power exceeds the losses.

The live bench relaxes q current with time constant L/R and clips it to the feasible range. The d-axis allocation is instantaneous. The plotted voltage is a steady requirement. It omits inductive slew voltage, switching, regulator dynamics and any uncontrolled rectification beyond the voltage boundary. Heating uses both axes. The separate magnet excitation probe omits armature reaction.

### Excitation and the field probe

The phase display uses 120° block commutation on a BLDC and balanced sinusoidal currents on a PMSM. For electrical angle θ the first phase is id cos θ − iq sin θ. The other phases are displaced by 120° and 240°. The induction current follows the series-circuit impedance angle. Its phase waveform uses peak current √2 times RMS. Induction excitation advances independently at 60f/p rpm. The induction field estimate uses B = Vphase/(4.44 f K) for an assumed sinusoidal effective winding area K = 1.1 m²·turn. Rotor EMF is |s| Vphase referred to the stator. This field estimate is separate from the torque calculation. See [Faraday’s law](https://hyperphysics.phy-astr.gsu.edu/hbase/electric/farlaw.html).

**Explore field** solves one source-free cylindrical harmonic of the excitation field in a smooth annular gap. The rotor radius is 50 mm and the induction gap is fixed at 0.8 mm. Let rm be the mean radius, rp the passive iron radius, φ the field angle and p the number of pole pairs. B₀ is the signed radial fundamental at mid-gap, positive for a rotor source and negative for a stator source. The outer source applies to brushed DC and induction. The inner source applies to BLDC and PMSM. For an axial vector potential,

    Az = (B₀ rm / p) cosh[p ln(r/rp)] sin[p(θ−φ)] / cosh[p ln(rm/rp)]
    Br = (1/r) ∂Az/∂θ
    Bθ = −∂Az/∂r
    energy density = (Br² + Bθ²) / (2μ₀)
    normal stress = (Br² − Bθ²) / (2μ₀)
    shear stress = Br Bθ / μ₀

The approximation uses μ₀ = 4π × 10⁻⁷ H/m. Tangential field vanishes at the assumed infinite-permeability passive boundary. Tests check both divergence and curl in the source-free gap. The probe excludes armature reaction, winding harmonics, actual slots and end effects. Its Maxwell stresses are local excitation values. Shaft torque comes from the motor equations above. The [solver](../src/sim/field.ts) uses this analytical potential. See [MIT electrical machines notes on cylindrical fields](https://ocw.mit.edu/courses/6-685-electric-machines-fall-2013/2aec052d0c82b73a7b6c72d78f3a796d_MIT6_685F13_chapter6.pdf#page=12) for background.

## Aviation

Flight models are quasi-steady. The atmosphere uses a 6.5 K/km lapse rate through 11 km and an isothermal layer above. Mach and local sound speed give flight velocity V. Diffuser recovery multiplies inlet total pressure.

    T₂ = T (1 + 0.2 M²)
    p₂ = p (1 + 0.2 M²)^3.5 ηinlet
    Tcompressor,out / Tin = 1 + (PR^(2/7) − 1) / ηc
    f = (cp,g T₄ − cp,a T₃) / (ηburn LHV − cp,g T₄)

The compressor schedule scales design pressure rise with squared normalized spool speed. Corrected flow is referenced to 58 kg/s for the turbofan core, 32 for the turbojet and 5 for shaft machines. A ramjet instead captures ρVA with no driven compressor. Its zero-speed thrust is zero. Dry air uses γ = 1.4, R = 287.05 J/kg·K and cp = 3.5R = 1,004.675 J/kg·K. The hot-gas value rises linearly with burner temperature rise to 1,150 J/kg·K over 900 K. The assumed burner pressure loss is 5%, combustion efficiency 99%, and fuel LHV 43 MJ/kg.

For the turbofan, zero throttle cuts fuel. At a positive command u expressed as a fraction below 0.5, the burner takes a fraction 0.25 + u² of the rise from compressor exit to the inlet temperature limit. Above 0.5 it takes u. The two branches have the same value and slope at half throttle. This assumes a lit idle and excludes starting and windmilling.

The scheduled fan pressure ratio is a ceiling. If the bypass jet would be faster than the core jet, the model reduces fan loading until both speeds agree or the fan pressure rise reaches zero. Each trial recomputes compression, fuel, turbine work and nozzle energy at the prescribed overall pressure ratio. Both streams must still have enough pressure to discharge. This rule stands in for component maps and a controller. It does not predict surge margin. At standard sea level and zero airspeed, 50%, 85% and 100% throttle give 74.99, 128.39 and 149.75 kN. Useful flight power is zero at rest.

The core turbine drives the compressor and fan with 99% mechanical efficiency. A free turbine can extract additional work for a propeller or output shaft before the remaining gas expands in the nozzle. A fully expanded nozzle omits pressure thrust. With bypass ratio β,

    F = ṁcore [(1 + f) Ve − V + β (Vfan − V)] + Fprop

Ambient and nozzle exit readings are static. Interior stations use total temperature and pressure. The core nozzle converts 96% of its available isentropic enthalpy drop to kinetic energy. The separate bypass nozzle uses 97%.

    Tcore exit = T₆ − Ve²/(2cp,g)
    Tbypass exit = Tfan − Vfan²/(2cp,a)
    Ė = ṁ (cp Tstatic + V²/2) = ṁ cp Ttotal

The station explorer assigns core and bypass mass separately from the free stream through the fan. Fuel mass joins the core at the burner. Change in energy rate is relative to the previous station in the same stream. A loss of total pressure can accompany unchanged total enthalpy, for example in the diffuser. At Mach 0.78 and 10,500 m the default turbofan has a 246.66 K diffuser, 640.63 K core exit and 225.36 K bypass exit. The two air streams admit 21.00 and 189.02 kg/s respectively. See [NASA Glenn on airflow](https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/mass-flow-rate-equations/).

For propellers, bisection solves Pdisk = 2ρA vi(V + vi)². Thrust is Pdisk/(V + vi). Diameter affects disk area. The piston propeller assumes governed shaft speed. Turboshaft torque is reported at equivalent modeled spool speed. Propeller and fan reduction ratios in the drawing are visual approximations.

Flight efficiency is FV divided by fuel power, except on the turboshaft where it uses shaft output. The power card on propeller machines reports shaft output. Static thrust can be positive at zero useful flight power. If the gas path lacks expansion pressure or heat input the model reports an unavailable operating point and zeros output. There are no component maps, transient spool matching, nozzle choking, shock calculations, blade-element loads, or airframe drag.

Further reading includes NASA Glenn’s [compressor and turbine work balance](https://www.grc.nasa.gov/www/k-12/airplane/ctmatch.html), [turbofan momentum](https://www.grc.nasa.gov/WWW/k-12/VirtualAero/BottleRocket/airplane/turbfan.html), [nozzle relations](https://www.grc.nasa.gov/www/k-12/airplane/thsum.html), [ramjet thrust](https://www.grc.nasa.gov/www/BGH/ramth.html), and [propeller momentum theory](https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/propeller-thrust/).

## Reading the 3D overlays

- **Studio** models the hardware procedurally. The piston gas shader integrates emission and opacity along a viewing ray through a moving cylinder. The burn fraction controls flame extent and gas temperature controls brightness. Sub-chamber turbulence, spray patterns and the burner flame are visual cues. The solver treats the chamber as one zone.
- **Airflow** uses stroke phase and swept volume for piston and rotary ports. Blue indicates incoming air or a motored port. Hot exhaust uses orange. The jet traces separate core and bypass paths. Arrow spacing and animation speed are schematic. Use the station panel for numerical velocities.
- **Gas flow** shows direction and relative strength at the Stirling regenerator midpoint. The sealed working gas reverses during the cycle.
- **Steam flow** follows the supply, receiver, exhaust and feed lines. On the atmospheric pump, phase controls the admission, cold spray, delivery and drain markers.
- **Particles** shows magnified molecules in the sample rest frame, ion and electron paths, or incident and reflected photons. Sizes, paths and time scales are illustrative.
- **Field** uses the correct pole count, source location and angular phase. Coil hue shows current sign. The return arcs are schematic. The field probe samples the cylindrical solution described above.
- **Thermal** assigns modeled values to zones. A port represents its gas temperature, a jacket the coolant, a crown the hot surface, and a skirt the bulk piston. Gas colors follow shaft phase. Neutral parts have no assigned reading. The palette saturates outside −40 to 960°C on piston, rotary and Stirling engines, −60 to 1,540°C in jet gas paths, and −20 to 180°C on electric machines. Steam ranges start at 0°C and end at 120°C for the atmospheric pump, 180°C for the beam, 400°C for locomotive and marine cylinders, and 600°C for the turbine. The sunlit panel uses −180 to 420°C. Numerals retain the calculated value beyond those bounds.

Illustrations exaggerate some gaps and thicknesses for visibility. No spatial CFD, 3D stress, contact mechanics or full electromagnetic finite-element solve is performed.

## Rolling road load

The locked-gear model starts at 40 km/h. Let v be road speed in m/s, k the overall ratio divided by the 0.31 m rolling radius, and J the existing base plus material inertia. Use a 1,400 kg car, 93% driveline efficiency, 1.18 kg/m³ air, drag area 0.65 m² and rolling coefficient 0.012. The road angle is arctan(grade percent / 100). These are assumptions for this exercise. For background see [longitudinal vehicle forces](https://www.mathworks.com/help/autoblks/ref/vehiclebody3doflongitudinal.html).

    ω = kv
    R = mg (0.012 cos α + sin α) + ½ ρ CdA v²
    a = (ηkτ − R) / (m + ηJk²)
    Fwheel = ηk (τ − Jka)

At the shaft, opposing torque is R/(ηk) and reflected inertia is m/(ηk²). Use reciprocal efficiency under back-drive so transmission loss stays nonnegative. The shaft work increment τkΔs supplies vehicle and shaft kinetic energy, road work RΔs and transmission loss. The residual is computed independently from these terms. Elevation gain is distance along the slope times sin α.

Use the engine’s steady torque and fuel flow at the midpoint of steps up to 0.02 s. Split steps at timed edits and at the target. Stop if the target exceeds rated speed, if the drive runs out of net force without a future edit, or after 60 s. On a fixed trip, solve for the throttle that holds 80 km/h over the remaining distance. Once cruising, the governor takes over throttle. Cooling edits still apply. A trip too short to reach 80 km/h is flagged.

A replay specifies initial mean piston temperature and timestamped throttle and cooling changes. A pinned B keeps its own parameters and schedule on the same machine. Both runs integrate the bulk crown temperature with the existing wall model. Heat does not change torque in this model. The display samples the completed trajectory, so playback rate cannot change fuel, work or travel. There is no clutch, shift, tyre slip, wheel inertia or engine transient in this test.
