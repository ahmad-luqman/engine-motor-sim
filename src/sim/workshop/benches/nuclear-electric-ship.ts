import { shipPower, steamPerKg } from "../marine/electricShip";
import {
  hullCheck,
  loadPlot,
  pitchPlot,
  shaftCheck,
  shipControls,
} from "../marine/hull";
import { electricSection } from "../marine/sections";
import { check, control, near, type Bench } from "../types";

export const nuclearElectricShip: Bench = {
  id: "nuclear-electric-ship",
  name: "Nuclear-electric ship",
  family: "Marine",
  question:
    "How much heat reaches the propeller after the ship takes its share?",
  summary:
    "Follow heat through the steam turbine, generator and electric motor. Reduce the heat budget or increase the demand for lighting and services until shaft speed falls.",
  source: {
    label: "US Department of Energy · Heat, steam and electricity",
    url: "https://www.energy.gov/ne/articles/nuclear-101-how-does-nuclear-reactor-work",
  },
  related: "steam-turbine",
  cyclePeriod: (p) => 360 / (shipPower(p).rpm || 90),
  limits: [
    "This civilian ship treats nuclear heat as an external energy supply. The model starts at the steam loop and includes no reactor internals.",
    "The steam turbine uses TorqueLab’s water properties and rated speed. Specific work is held fixed as flow changes. Generator and electric drive efficiencies are assumed at 96.5% and 95%.",
    "Ship services have priority. Unused thermal capacity stays unused. The steady hull and propeller are shared with the diesel experiment.",
  ],
  controls: [
    ...shipControls(),
    {
      title: "Ship power",
      items: [
        control("heat", "Heat budget", 24, 0, 42, "MW"),
        control("hotel", "Ship services", 600, 0, 2000, "kW", 100),
        control("back", "Condenser pressure", 12, 5, 25, "kPa"),
      ],
    },
  ],
  solve(p) {
    const r = shipPower(p);
    return {
      readings: [
        { label: "Ship speed", value: r.knots, unit: "kn", digits: 2 },
        { label: "Actual shaft speed", value: r.rpm, unit: "rpm" },
        { label: "Heat used", value: r.heat_W / 1e6, unit: "MW", digits: 2 },
        { label: "Steam flow", value: r.flow, unit: "kg/s", digits: 2 },
        {
          label: "Heat to condenser",
          value: r.condenser_W / 1e6,
          unit: "MW",
          digits: 2,
        },
        {
          label: "Turbine after pump",
          value: r.steamNet_W / 1e6,
          unit: "MW",
          digits: 2,
        },
        {
          label: "Generator output",
          value: r.bus_W / 1e6,
          unit: "MW",
          digits: 2,
        },
        {
          label: "Services supplied",
          value: r.hotel_W / 1000,
          unit: "kW",
          digits: 0,
        },
        { label: "Shaft power", value: r.shaft_W / 1e6, unit: "MW", digits: 3 },
        { label: "Heat to shaft", value: 100 * r.efficiency, unit: "%" },
        { label: "Propeller thrust", value: r.thrust_N / 1000, unit: "kN" },
        {
          label: "Power against drag",
          value: r.tow_W / 1000,
          unit: "kW",
          digits: 0,
        },
      ],
      warning:
        r.shortfall_W > 0
          ? `Ship services are short by ${(r.shortfall_W / 1000).toFixed(0)} kW. No power remains for propulsion.`
          : r.limited
            ? "The motor is using all power left after ship services. The shaft runs below the requested speed."
            : !p.pitch && p.rpm > 0
              ? "The propeller turns at zero pitch with no forward thrust."
              : undefined,
    };
  },
  plots(p) {
    const unit = steamPerKg(p.back);
    const run = shipPower(p, unit),
      supply = () => run.available_W;
    const range = Array.from({ length: 85 }, (_, i) => i / 2);
    const rows = range.map((heat) => shipPower({ ...p, heat }, unit));
    return [
      {
        title: "How the ship uses its heat budget",
        axis: "Available heat (MW)",
        unit: "MW",
        lines: [
          {
            label: "Condenser",
            points: range.map((x, i) => ({ x, y: rows[i].condenser_W / 1e6 })),
          },
          {
            label: "Services",
            points: range.map((x, i) => ({ x, y: rows[i].hotel_W / 1e6 })),
          },
          {
            label: "Shaft",
            points: range.map((x, i) => ({ x, y: rows[i].shaft_W / 1e6 })),
          },
        ],
        marker: { x: p.heat, label: "Budget" },
      },
      loadPlot(p, run, supply),
      pitchPlot(p, supply),
    ];
  },
  draw(p, phase) {
    return electricSection(p, shipPower(p), phase);
  },
  checks(p) {
    const r = shipPower(p);
    const out =
      r.shaft_W +
      r.hotel_W +
      r.mechanical_W +
      r.condenser_W +
      r.driveLoss_W +
      r.generatorLoss_W;
    return [
      check(
        "The steam loop and electrical losses account for the heat supplied",
        near(out, r.heat_W) && r.heat_W <= r.budget_W + 1e-5,
        `${(r.heat_W / 1e6).toFixed(3)} MW enters the steam loop. Shaft power, services, condenser heat and losses total ${(out / 1e6).toFixed(3)} MW.`,
      ),
      check(
        "Electrical demand stays within generator capacity",
        near(r.bus_W, r.motorInput_W + r.hotel_W) &&
          r.bus_W <= r.busLimit_W + 1e-5 &&
          (r.shortfall_W <= 0 || r.shaft_W === 0),
        `${(r.bus_W / 1000).toFixed(0)} kW generated for ${(r.motorInput_W / 1000).toFixed(0)} kW of propulsion and ${(r.hotel_W / 1000).toFixed(0)} kW of services.`,
      ),
      hullCheck(r),
      shaftCheck(r),
    ];
  },
};
