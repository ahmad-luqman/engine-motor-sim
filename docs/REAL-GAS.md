# Recuperated Brayton cycles

Two [Workshop](../README.md#workshop) benches use offline single-phase properties. Each shows six temperatures around a closed loop. The arrows in the middle show heat passing between opposite streams in a recuperator. The other arrows show heat entering and leaving the cycle.

## A supercritical power cycle

Open [Supercritical CO₂ cycle](http://localhost:5173/#lab/supercritical-co2?v=1) and change the compressor inlet from 305 to 308 K at 8 MPa. Density falls from 657 to 436 kg/m³. The ideal-gas curve misses how quickly the compression work changes. At the default 308 K, the compressor takes 26.31 kJ/kg, the turbine supplies 132.83 kJ/kg, and 10 kg/s delivers 1,065 kW. Turn heat recovery down to zero. Shaft work stays fixed while the required external heat rises.

The [NETL cycle survey](https://netl.doe.gov/projects/files/AnalysisofBraytonCyclesUtilizingSupercriticalCarbonDioxide_070114.pdf#page=9) describes supercritical CO₂ cycles. This example uses one compressor and one turbine. The cold side stays at 8 MPa. Choose a high pressure from 12 to 28 MPa in 2 MPa steps. All states stay above the critical temperature and pressure. A negative net work reading means the loop needs power from outside.

## A cold helium loop

Open the [real-gas helium refrigerator](http://localhost:5173/#lab/real-helium?v=1). At a flow of 1 g/s and a 20 K load outlet, the returning helium at 0.5 MPa cools the 1 MPa supply from 300 to 23.34 K in the recuperator. Expansion brings the supply to 18.97 K. Warming it back to 20 K absorbs 5.646 W. An [ideal helium model](http://localhost:5173/#lab/cryocooler?v=1) at matched conditions predicts 6.962 W.

The cold-end temperature is an input. Lower the recuperator effectiveness until the turbine outlet is warmer than the load outlet. The heat lift becomes negative and cooling COP is reported as zero. The fixed return pressures are 0.25, 0.4, 0.5 and 0.625 MPa. The loop omits phase change, pressure losses, parasitic heat leaks and drive losses.

## Property tables and checks

[CoolProp](https://coolprop.org/) 8.1.0 supplies the equations of state for [carbon dioxide](https://coolprop.org/fluid_properties/fluids/CarbonDioxide.html) and [helium](https://coolprop.org/fluid_properties/fluids/Helium.html). To regenerate both checked-in JSON files, run `uv run scripts/gas-properties.py`. The application and tests run without Python. Each isobar stores temperature, specific enthalpy, specific entropy, constant-pressure heat capacity, density and its temperature derivative. Tables cover 304.5–1,100 K for CO₂ and 7–850 K for helium. The [interpolator](../src/sim/workshop/realGas.ts) rejects unknown pressures and temperatures outside these ranges.

- Cubic Hermite interpolation uses the slopes `dh/dT = cp` and `ds/dT = cp/T` on each isobar. The generator checks three interior states and bisects the interval until enthalpy, entropy, both slopes and density meet its tolerances. Inverse lookups use bracketed Newton iterations.
- For compression and expansion, solve for the outlet at constant entropy, apply the specified isentropic efficiency to the enthalpy change, then invert the new enthalpy. The [cycle code](../src/sim/workshop/brayton.ts) accounts for shaft work and external heat by enthalpy differences.
- For equal mass flows the recuperator duty per kilogram cannot exceed `h_hot,in − h_hot(T) + h_cold(T) − h_cold,in` at **any** temperature between the inlets. The solver tests the endpoints and every interior minimum of the cubic on each overlapping interval. Effectiveness multiplies that minimum. The last plot shows both temperature profiles at the actual duty.
- The [tests](../tests/realGas.test.ts) check the NIST Chemistry WebBook isobars for [CO₂ at 8 MPa](https://webbook.nist.gov/cgi/fluid.cgi?Action=Data&Wide=on&Type=IsoBar&Digits=6&RefState=DEF&TUnit=K&PUnit=MPa&DUnit=kg%2Fm3&HUnit=kJ%2Fkg&WUnit=m%2Fs&VisUnit=uPa*s&STUnit=N%2Fm&ID=C124389&P=8&THigh=320&TLow=305&TInc=1) and [helium at 1 MPa](https://webbook.nist.gov/cgi/fluid.cgi?Action=Data&Wide=on&Type=IsoBar&Digits=6&RefState=DEF&TUnit=K&PUnit=MPa&DUnit=kg%2Fm3&HUnit=kJ%2Fkg&WUnit=m%2Fs&VisUnit=uPa*s&STUnit=N%2Fm&ID=C7440597&P=1&THigh=300&TLow=10&TInc=10). Six complete cycles are compared to direct CoolProp calculations using enthalpy and entropy flashes and 20,001 temperature samples for the exchanger. The tests also invert every interpolation interval and exercise all combinations of control endpoints. These comparisons check property lookup and cycle arithmetic. They do not measure the performance of a particular plant.

```sh
npm run --silent bench -- point supercritical-co2 inlet=308 high=20 hot=900
npm run --silent bench -- point real-helium cold=20 eff=99
npm run --silent bench -- sweep real-helium plot=3 > recuperator.csv
```
