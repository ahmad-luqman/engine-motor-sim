import {
  dieselLHV,
  dieselSupply,
  displacement_m3,
  shipDieselPoint,
} from "../marine/diesel";
import {
  hullCheck,
  loadPlot,
  pitchPlot,
  shaftCheck,
  shipControls,
} from "../marine/hull";
import { dieselSection } from "../marine/sections";
import { check, control, near, type Bench } from "../types";

export const shipDiesel: Bench = {
  id: "ship-diesel",
  name: "Two-stroke ship diesel",
  family: "Marine",
  question: "When does increasing blade pitch slow the engine down?",
  summary:
    "Set the shaft to 115 rpm and increase pitch until the fuel limit takes over. Switch to the electric ship to keep the hull, propeller and sea conditions.",
  source: {
    label: "MAN Energy Solutions · Basic principles of ship propulsion",
    url: "https://www.man-es.com/docs/default-source/document-sync-archive/basic-principles-of-ship-propulsion-eng.pdf",
  },
  related: "d6",
  cyclePeriod: (p) => 270 / (shipDieselPoint(p).rpm || 90),
  limits: [
    "An assumed six-cylinder crosshead engine drives the propeller directly. Each 550 mm bore has a 2.1 m stroke. The animation slows one revolution for inspection.",
    "The brake pressure limit, friction and 51% indicated efficiency are assumed. There is no turbocharger transient, emissions model or measured fuel map.",
    "Both ships use the same 110 m hull, 5.2 m screw and illustrative open-water curves. Only steady forward motion in calm water is modelled.",
  ],
  controls: [
    ...shipControls(),
    {
      title: "Engine governor",
      items: [control("rack", "Fuel rack limit", 90, 30, 100, "%", 5)],
    },
  ],
  solve(p) {
    const r = shipDieselPoint(p);
    return {
      readings: [
        { label: "Ship speed", value: r.knots, unit: "kn", digits: 2 },
        { label: "Actual shaft speed", value: r.rpm, unit: "rpm" },
        { label: "Fuel flow", value: r.fuel_kg_h, unit: "kg/h" },
        ...(r.fuelPerMile === null
          ? []
          : [
              {
                label: "Fuel per nautical mile",
                value: r.fuelPerMile,
                unit: "kg/nmi",
                digits: 2,
              },
            ]),
        { label: "Shaft power", value: r.shaft_W / 1e6, unit: "MW", digits: 3 },
        { label: "Engine torque", value: r.engine_Nm / 1000, unit: "kN·m" },
        {
          label: "Brake mean pressure",
          value: r.brakePa / 1e5,
          unit: "bar",
          digits: 2,
        },
        {
          label: "Brake efficiency",
          value: r.brakeEfficiency * 100,
          unit: "%",
        },
        { label: "Propeller thrust", value: r.thrust_N / 1000, unit: "kN" },
        { label: "Hull resistance", value: r.drag_N / 1000, unit: "kN" },
        {
          label: "Power against drag",
          value: r.tow_W / 1000,
          unit: "kW",
          digits: 0,
        },
      ],
      warning: r.limited
        ? "The fuel rack limits torque. Reduce pitch or raise the rack limit to recover shaft speed."
        : r.rpm === 0
          ? "Engine stopped. Fuel flow and thrust are zero."
          : !p.pitch
            ? "Zero pitch produces no headway. A turning shaft still consumes fuel."
            : undefined,
    };
  },
  plots(p) {
    const run = shipDieselPoint(p);
    const supply = dieselSupply(p);
    const points = Array.from({ length: 61 }, (_, i) => {
      const x = i * 2;
      return { x, y: shipDieselPoint({ ...p, rpm: x }).fuel_kg_h };
    });
    return [
      loadPlot(p, run, supply),
      pitchPlot(p, supply),
      {
        title: "Fuel required by the governor",
        axis: "Requested shaft speed (rpm)",
        unit: "kg/h",
        lines: [{ label: "Fuel flow", points }],
        marker: { x: p.rpm, label: "Request" },
      },
    ];
  },
  draw(p, phase) {
    return dieselSection(p, shipDieselPoint(p), phase);
  },
  checks(p) {
    const r = shipDieselPoint(p);
    const work = displacement_m3 * r.brakePa;
    const fromFuel = (r.fuel_kg_h * dieselLHV) / 3600;
    return [
      hullCheck(r),
      shaftCheck(r),
      check(
        "One power stroke per revolution gives the shaft work",
        near(work, 2 * Math.PI * r.engine_Nm),
        `${(work / 1000).toFixed(2)} kJ from mean pressure and swept volume against ${((2 * Math.PI * r.engine_Nm) / 1000).toFixed(2)} kJ from torque.`,
      ),
      check(
        "Fuel energy covers the engine and shaft",
        near(fromFuel, r.shaft_W + r.thermalLoss_W + r.friction_W),
        `${(fromFuel / 1e6).toFixed(2)} MW in fuel supplies ${(r.shaft_W / 1e6).toFixed(2)} MW at the shaft and ${((r.thermalLoss_W + r.friction_W) / 1e6).toFixed(2)} MW of losses.`,
      ),
    ];
  },
};
