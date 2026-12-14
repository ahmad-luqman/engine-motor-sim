"""Regenerate the small offline isobar tables used by the two Brayton benches.

Run with "uv run scripts/gas-properties.py". Only regenerating the checked-in
numbers needs Python. Normal builds, the CLI and offline playback use TypeScript.
"""
# /// script
# requires-python = ">=3.11,<3.14"
# dependencies = ["CoolProp==8.1.0", "numpy==2.5.5"]
# ///
import json
from functools import lru_cache
from pathlib import Path

import CoolProp
import CoolProp.CoolProp as cp

OUT = Path(__file__).resolve().parents[1] / "src" / "sim" / "workshop" / "data"


def curve(fluid, pressure, low, high):
    gas = cp.AbstractState("HEOS", fluid)

    @lru_cache(maxsize=None)
    def point(t):
        gas.update(cp.PT_INPUTS, pressure * 1e6, t)
        return (t, gas.hmass()/1000, gas.smass()/1000, gas.cpmass()/1000,
                gas.rhomass(), gas.first_partial_deriv(cp.iDmass, cp.iT, cp.iP))

    def accurate(a, b):
        dt = b[0] - a[0]
        for u in (0.25, 0.5, 0.75):
            t, h, s, heat, density, _ = point(a[0] + dt*u)

            def cubic(i, da, db):
                # Hermite interpolant and its temperature derivative.
                first = da*dt
                second = 3*(b[i] - a[i]) - (2*da + db)*dt
                third = 2*(a[i] - b[i]) + (da + db)*dt
                return (a[i] + u*(first + u*(second + u*third)),
                        (first + u*(2*second + 3*u*third))/dt)

            enthalpy, dh = cubic(1, a[3], b[3])
            entropy, ds = cubic(2, a[3]/a[0], b[3]/b[0])
            rho, _ = cubic(4, a[5], b[5])
            if (abs(enthalpy-h) > 0.001 or abs(entropy-s)*t > 0.001 or
                    abs(rho/density - 1) > 1e-4 or abs(dh/heat - 1) > 0.0004 or
                    abs(ds*t/heat - 1) > 0.0004):
                return False
        return True

    nodes = [point(low)]

    def refine(a, b):
        if accurate(a, b):
            nodes.append(b)
        else:
            mid = point((a[0]+b[0])/2)
            refine(a, mid)
            refine(mid, b)

    refine(point(low), point(high))
    return [[float(f"{value:.11g}") for value in row] for row in nodes]


def save(name, fluid, pressures, low, high):
    result = {str(p): curve(fluid, p, low, high) for p in pressures}
    path = OUT / f"{name}-isobars.json"
    data = {"fluid": fluid, "source": "CoolProp " + CoolProp.__version__ + " HEOS",
            "columns": ["K", "kJ/kg", "kJ/(kg K)", "cp kJ/(kg K)", "kg/m³", "dρ/dT kg/(m³ K)"],
            "MPa": result}
    path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n")
    print(name, sum(map(len, result.values())), "points,", path.stat().st_size, "bytes")


if __name__ == "__main__":
    save("co2", "CarbonDioxide", [8, 12, 14, 16, 18, 20, 22, 24, 26, 28], 304.5, 1100)
    save("helium", "Helium", [0.25, 0.4, 0.5, 0.625, 1], 7, 850)
