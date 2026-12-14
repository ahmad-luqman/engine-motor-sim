import { researchDive } from "../marine/submersible";
import { waterControl, gravity } from "../marine/hull";
import { subSection } from "../marine/sections";
import { check, control, near, type Bench } from "../types";

export const researchSubmersible: Bench = {
  id: "research-submersible",
  name: "Research submersible",
  family: "Marine",
  question: "How much battery range does neutral buoyancy save?",
  summary:
    "Change the water density or trim ballast, then compare free drift with powered hover. Adjust survey speed to trade time on station for distance travelled.",
  source: {
    label:
      "Woods Hole Oceanographic Institution · Research submersibles and buoyancy",
    url: "https://www2.whoi.edu/site/seafloortospacestation/submersible-alvin-and-research-vessel-atlantis/",
  },
  related: "pmsm",
  cyclePeriod: (p) => 8 / (p.speed || 2),
  controls: [
    {
      title: "Buoyancy",
      items: [
        waterControl(),
        control("ballast", "Trim ballast", 700, 0, 1000, "kg", 10),
      ],
    },
    {
      title: "Survey",
      items: [
        control("speed", "Survey speed", 2, 0, 5, "kn", 0.1),
        control("science", "Instruments and lights", 2, 0.5, 6, "kW", 0.5),
      ],
    },
    {
      title: "Battery",
      items: [
        control("battery", "Battery capacity", 100, 40, 200, "kWh", 5),
        control("reserve", "Energy reserve", 20, 10, 40, "%", 5),
      ],
    },
  ],
  limits: [
    "The fictional research vehicle displaces 20 m³ when fully immersed and weighs 19,800 kg before trim water. Density is uniform and the hull is rigid.",
    "Unpowered drift assumes quadratic drag in an unbounded water column. Powered hover exactly cancels excess buoyancy or weight, with unlimited thrust and an assumed 62% efficiency.",
    "Endurance uses constant electrical loads to the selected reserve. Range is total distance through still water. No route planning, currents, battery ageing or life-support predictions are included.",
  ],
  solve(p) {
    const r = researchDive(p);
    return {
      readings: [
        {
          label: "Range to reserve",
          value: r.range_nm,
          unit: "nmi",
          digits: 2,
        },
        { label: "Survey endurance", value: r.hours, unit: "h", digits: 2 },
        { label: "Neutral ballast", value: r.neutral, unit: "kg", digits: 0 },
        {
          label: "Net lift before trim thrust",
          value: r.lift_N / 1000,
          unit: "kN",
          digits: 2,
        },
        { label: "Free rise after 60 s", value: r.drift(60).metres, unit: "m" },
        {
          label: "Hover power",
          value: r.hover_W / 1000,
          unit: "kW",
          digits: 2,
        },
        {
          label: "Cruise power",
          value: r.cruise_W / 1000,
          unit: "kW",
          digits: 2,
        },
        {
          label: "Total electrical load",
          value: r.load_W / 1000,
          unit: "kW",
          digits: 2,
        },
        { label: "Usable energy", value: r.usable_kWh, unit: "kWh", digits: 1 },
      ],
    };
  },
  plots(p) {
    const r = researchDive(p);
    const ballast = Array.from({ length: 101 }, (_, i) => i * 10);
    const speed = Array.from({ length: 51 }, (_, i) => i / 10);
    return [
      {
        title: "Range with and without trim thrust",
        axis: "Survey speed (kn)",
        unit: "nmi",
        lines: [
          {
            label: "Current ballast",
            points: speed.map((x) => ({
              x,
              y: researchDive({ ...p, speed: x }).range_nm,
            })),
          },
          {
            label: "Neutral",
            points: speed.map((x) => ({
              x,
              y: researchDive({ ...p, speed: x, ballast: r.neutral }).range_nm,
            })),
          },
        ],
        marker: { x: p.speed, label: "Speed" },
      },
      {
        title: "Power to hold depth",
        axis: "Trim ballast (kg)",
        unit: "kW",
        lines: [
          {
            label: "Vertical thrusters",
            points: ballast.map((x) => ({
              x,
              y: researchDive({ ...p, ballast: x }).hover_W / 1000,
            })),
          },
        ],
        marker: { x: p.ballast, label: "Ballast" },
      },
      {
        title: "Unpowered vertical motion",
        axis: "Time (s)",
        unit: "m",
        lines: [
          {
            label: "Rise (+) or sink (−)",
            points: Array.from({ length: 61 }, (_, x) => ({
              x,
              y: r.drift(x).metres,
            })),
          },
        ],
      },
    ];
  },
  draw(p, phase) {
    return subSection(p, researchDive(p), phase);
  },
  checks(p) {
    const r = researchDive(p);
    const neutral = researchDive({ ...p, ballast: r.neutral });
    const spent = (r.load_W * r.hours) / 1000;
    return [
      check(
        "Weight and buoyancy balance at neutral trim",
        near(r.buoyancy_N - r.mass * gravity, r.lift_N, 1e-9, 1e-7) &&
          neutral.hover_W === 0,
        `${(r.buoyancy_N / 1000).toFixed(2)} kN of buoyancy acts against ${((r.mass * gravity) / 1000).toFixed(2)} kN of weight. At ${r.neutral} kg of trim ballast the two match.`,
      ),
      check(
        "Trim thrust cannot increase endurance",
        r.hours <= neutral.hours + 1e-7,
        `${r.hours.toFixed(2)} h at this ballast against ${neutral.hours.toFixed(2)} h at neutral trim.`,
      ),
      check(
        "Electrical loads leave the selected energy reserve",
        near(spent, p.battery * (1 - p.reserve / 100)),
        `${spent.toFixed(2)} kWh consumed and ${(p.battery - spent).toFixed(2)} kWh left from ${p.battery} kWh.`,
      ),
      check(
        "Doubling survey speed multiplies propulsive power by eight",
        near(
          8 * r.cruise_W,
          researchDive({ ...p, speed: p.speed * 2 }).cruise_W,
        ),
        `The quadratic drag model takes ${(r.cruise_W / 1000).toFixed(2)} kW at ${p.speed} kn and ${((8 * r.cruise_W) / 1000).toFixed(2)} kW at twice that speed.`,
      ),
    ];
  },
};
