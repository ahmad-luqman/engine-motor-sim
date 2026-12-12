# Heat, expansion and material choice

## A reproducible experiment

Open the inline-4. Pause and press **Restart** to get 1,872 rpm, 65% throttle and an initial solid temperature of 25°C. In **Physics → Compare materials**, select **Clearance**. Leave the duration at 180 seconds and probe 60 seconds. The three trials use the same 86 mm bore, 90°C coolant and 0.22 mm diametral clearance at 20°C.

![Piston clearance and 16-cell temperatures for three materials at a common operating point](materials.jpg)

| Material | Bulk temperature | Diametral growth | Remaining clearance |
| --- | ---: | ---: | ---: |
| Al 4032 | 154.31°C | 224.09 µm | 62.13 µm |
| Al 2618 | 154.25°C | 257.47 µm | 28.75 µm |
| Grey iron | 145.18°C | 118.42 µm | 167.80 µm |

The two aluminium pistons reach almost the same bulk temperature. Their thermal expansion coefficients differ, so the second consumes about 33 µm more clearance. The iron sample heats more slowly and grows less in this experiment. It also adds more reciprocating mass. These are predictions for simplified geometries. They are unsuitable for setting real piston tolerances.

Run the same calculation without a browser.

```sh
npm run --silent bench -- soak i4 rpm=1872 seconds=180 > crowns.csv
```

## Property inputs

[Material definitions](../src/sim/materials.ts) use representative room-temperature constants for common grades. Temper, microstructure, oil flow, coatings and temperature all matter in real parts. Constants are rounded model inputs and can differ from an individual datasheet.

| Stock | Density ρ (kg/m³) | Specific heat c (J/kg·K) | Conductivity k (W/m·K) | Expansion α (µm/m·K) |
| --- | ---: | ---: | ---: | ---: |
| [Al 4032](https://www.matweb.com/search/DataSheet.aspx?MatGUID=65e57fb7a98a4ae7b24d8fcaeca706b0&ckck=1) | 2680 | 900 | 154 | 19.4 |
| [Al 2618](https://asm.matweb.com/search/SpecificMaterial.asp?bassnum=MA2618A) | 2770 | 875 | 146 | 22.3 |
| [Grey iron](https://asia.matweb.com/search/SpecificMaterial.asp?bassnum=DSI001) | 7150 | 490 | 46 | 11.0 |
| [Stainless 304](https://matweb.com/search/DataSheet.aspx?MatGUID=ba9d30ff56a94d7e857e66fe8d3d53fb) | 8000 | 500 | 16.2 | 17.3 |
| [Nickel alloy 718](https://asm.matweb.com/search/specificmaterial.asp?bassnum=ninc34) | 8190 | 435 | 11.4 | 13.0 |
| Copper | 8960 | 385 | 398 | 16.5 |
| Aluminium | 2700 | 900 | 237 | 23.1 |

Thermal diffusivity is k/(ρc) in m²/s. The interface multiplies by 10⁶ to show mm²/s. See the [ASM compilation on wrought aluminium hosted by NIST](https://materialsdata.nist.gov/bitstream/handle/11115/179/Properties%20of%20Wrought%20Aluminum.pdf?isAllowed=y&sequence=3#page=20) for context on how composition and temper influence properties.

## Live bench

The solid has area A, thickness t, capacitance C and a single bulk temperature T. Each heat-transfer path has a fluid film in series with conduction through half the solid. Temperatures in this model are °C. Differences in °C equal differences in K.

    C = ρ c A t
    Gh = A / (1/hh + t/(2k))
    Gc = A / (1/hc + t/(2k))
    Q̇in = Gh (Th − T)
    Q̇out = Gc (T − Tc)
    C dT/dt = Q̇in − Q̇out
    T∞ = (Gh Th + Gc Tc) / (Gh + Gc)
    τ = C / (Gh + Gc)
    T(t + Δt) = T∞ + (T(t) − T∞) exp(−Δt/τ)
    Tgas face = T + Q̇in t/(2k A)

The time update is exact for fixed boundaries over the step. The cold side can supply heat during startup, so heat rejected can be negative. The live projection holds those conditions fixed and marks one time constant, about 63% of the change toward equilibrium. The displayed Biot number is max(hh,hc)t/(2k). Above 0.1 the app warns that gradients may matter. See [NTHU on transient conduction and lumped capacitance](https://ocw.nthu.edu.tw/ocw/upload/77/832/HTchap5.pdf#page=5).

| Part | Approximate dimensions | Hot and cold boundaries |
| --- | --- | --- |
| Piston crown | 7 mm thick disk of bore diameter | Cycle-mean chamber gas and oil at the cooling-fluid setting |
| Wankel flank | 12 mm wall, area equal to generating radius times rotor width | Cycle-mean chamber gas and oil |
| Turbine vane or ramjet liner | 2.2 mm wall, 0.011 m², 85 mm gauge length | Burner exit and compressor bleed, or diffuser air on a ramjet |
| Stirling heater | 5 mm wall, 0.011 m² | Prescribed hot and cold reservoirs |
| Steam cylinder or casing | 12 mm wall, 0.24 m², 200 mm gauge length | Steam temperature estimate and room air |

For an internal combustion or rotary engine, the gas film coefficient in W/m²·K is 15 + 310 √(rpm/rated) pinlet, with pinlet in bar. The internal combustion calculation prescribes its retained energy fraction separately. Changing the wall does not feed its heat flux back into that gas loop. For a powered jet the gas film coefficient is 550 W/m²·K. When unpowered, both reservoirs go to ambient with a gas coefficient of 18 W/m²·K. Stirling coefficients are 520 and 90 W/m²·K. These are illustrative boundary conditions. Bleed mass and cooling power are omitted.

For [steam engines](STEAM.md), the first cylinder’s head-end temperature is averaged over a turn. The atmospheric pump and steam turbine use the mean of the hot and cold stations. The assumed steam-side coefficient is 380 W/(m²·K). The room-side coefficient is adjustable. The bulk wall trial represents one test section. Only the Newcomen model also assigns a thin active skin to the cyclic reheating calculation. That separate estimate changes steam consumption.

Each combustion piston has a separate thermal history. A disabled cylinder pumps unfueled gas through its own exhaust port. Its wall cools at a finite rate and retains its temperature when fuel is restored. The main crown reading and comparison trial use the mean over the bank. **Physics → Cylinder temperatures** shows each cylinder. The history CSV records crown, port and clearance channels by cylinder number.

## Expansion and inertia

For gauge length L in mm and α in µm/m·K, free growth in µm is

    ΔL = L α (T − 20) / 1000
    clearance = 1000 clearance_mm + bore_mm αiron (Tcoolant − 20)/1000 − ΔL

Clearance is diametral. A zero or negative estimate raises an interference warning. The solver continues because it has no contact, wear, oil-film, seizure or failure model.

For non-governed combustion piston presets the effective moving mass per cylinder is ρπ(B/2)²(0.24B), using bore B in metres. The first harmonic of slider motion contributes mean inertia ½Nm(S/2)² for N cylinders of stroke S. Rotary presets use an effective rotor mass 0.84ρbR² and add Nm(e² + 0.4R²/9) for rotor width b, generating radius R and eccentricity e. The factor 1/9 reflects one-third rotor speed. This contribution adds to the base inertia when integrating shaft speed.

## Fixed-point comparison

[The wall solver](../src/sim/soak.ts) starts every sample at the same uniform bulk temperature from the moment the dialog opens. Speed, gas and cooling conditions remain fixed for the trial. A one-dimensional slab of 16 equal finite volumes resolves the temperature through the thickness. Each cell has width Δx = t/16 and areal capacity ρcΔx. Adjacent cell centres exchange heat with conductance k/Δx per unit area. At a fluid boundary the conductance per unit area is 1/(1/h + Δx/(2k)).

Backward Euler gives a tridiagonal linear system with a step of at most 0.1 seconds. The solver records 181 points including both endpoints. CSV includes all cell centres plus the two reconstructed surface temperatures. The gradient bars share a color range across all samples at the selected time. The tests check energy conservation each step and convergence to the steady series-resistance solution.

A winding uses a fixed-volume thermal mass and linear cooling. Its heat source is resistive loss. The live projection freezes loss for the time-constant sketch. The comparison solver recalculates steady current, resistance and loss each step at fixed speed and drive. The induction model puts both stator and rotor losses into one equivalent thermal node. See [electrical equations and field maps](PHYSICS.md#electric-machines).

The model omits thermal stress, 3D conduction, creep, phase changes and material failure. All reference properties remain constant except the temperature laws for resistance and magnet strength.

## Sunlit panel

In any [spacecraft experiment](SPACE.md), open **Physics → Compare materials**. A sun-facing 0.1 m² panel is 1 mm thick and has a 100 mm gauge length. For each metal the heat capacity is mass times specific heat. The panel has one emitting face, no convection, no internal heat and a 3 K background. The visible and infrared properties are separate adjustable model inputs.

    C dT/dt = A [α S − ε σ (T⁴ − 3⁴)]
    T_equilibrium = [α S / (ε σ) + 3⁴]^(1/4)

Here temperatures are in kelvin, α is solar absorptance, ε is infrared emissivity, σ = 5.670374419 × 10⁻⁸ W/(m²·K⁴), and S is incident irradiance in W/m². This α is distinct from the expansion coefficient in the table. The solver uses fourth-order Runge–Kutta with steps no longer than one second. Equal coatings give the same equilibrium temperature. The three heat capacities give different warm-up rates.

At 1 AU with the default coating, an aluminium sample starting at 20°C absorbs 43.552 W and initially radiates 34.339 W. Its equilibrium temperature is 37.95°C. Double the solar distance and the absorbed power falls to one quarter. The panel temperature does not change the spacecraft propulsion readings.

```sh
npm run --silent bench -- soak sail distance=1 seconds=300 > sun.csv
npm run --silent bench -- soak sail distance=2 seconds=300 > far.csv
```
