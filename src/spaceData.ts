import { gasLab, type Machine, type SpaceKind } from "./sim/catalog";
import type { spaceColumns } from "./sim/space";

export const concepts: Record<
  SpaceKind,
  { tag: string; summary: string; process: string; source: string }
> = {
  solid: {
    tag: "Solid propellant",
    source: "Combined solid",
    summary:
      "Fuel and oxidizer travel together in one solid. The orange and blue dots mark the two roles.",
    process:
      "A conventional solid releases hot gas as its exposed surface reacts. Once started, the reaction usually continues until the material is spent.",
  },
  liquid: {
    tag: "Liquid bipropellant",
    source: "Two liquids",
    summary:
      "Fuel and oxidizer travel as separate liquids. Orange marks fuel and blue marks oxidizer.",
    process:
      "The liquids meet, mix and react. Separate storage lets many liquid engines vary or stop the flow. Restart capability depends on the system.",
  },
  hybrid: {
    tag: "Two phases",
    source: "Solid + fluid",
    summary:
      "A solid fuel and a separate fluid oxidizer share the work. Their storage phases differ.",
    process:
      "Gas released by the heated solid reacts with the oxidizer above the surface. This combines a solid store with a separate fluid supply.",
  },
  resistojet: {
    tag: "Electric heat",
    source: "Water vapor",
    summary:
      "An electric heater adds energy to water vapor. Steam carries momentum away without combustion.",
    process:
      "Electrical resistance produces heat. As vapor warms, molecules move faster on average. Expansion can turn some of that random motion into directed flow.",
  },
  ion: {
    tag: "Gridded ion",
    source: "Xenon",
    summary:
      "Solar electricity powers an ion beam. Electric fields across grids accelerate charged xenon atoms.",
    process:
      "Removing an electron leaves a positive xenon ion. Electric potential energy becomes directed motion. A separate electron source keeps the outgoing beam nearly neutral.",
  },
  hall: {
    tag: "Hall effect",
    source: "Xenon",
    summary:
      "A magnetic field guides electrons around a ring. An electric field accelerates xenon ions outward.",
    process:
      "Electrons circulate across the electric and magnetic fields and ionize xenon. Heavier positive ions respond mainly to the electric field. An electron source balances the escaping charge.",
  },
  sail: {
    tag: "Radiation pressure",
    source: "Photons",
    summary:
      "Sunlight carries momentum. A reflective film feels a tiny force as it redirects incoming photons.",
    process:
      "An absorbed photon transfers all its momentum. At a mirror, the component normal to the surface reverses. The ideal reflected contribution therefore acts perpendicular to the sail.",
  },
};
export const concept = (m: Machine) => concepts[m.kind as SpaceKind];
type Channel = readonly [
  keyof ReturnType<typeof spaceColumns>,
  string,
  string,
  number,
];
export function spaceChannels(m: Machine): Channel[] {
  if (gasLab(m))
    return [
      ["Cp_J_molK", "Heat capacity", "J/mol·K", 2],
      ["enthalpy_kJ_mol", "Enthalpy rise", "kJ/mol", 2],
      ["rms_m_s", "RMS speed", "m/s", 0],
      ["entropy_J_molK", "Entropy", "J/mol·K", 1],
      ["gamma", "Cp / Cv", "", 3],
      ["translation_kJ_mol", "Translation", "kJ/mol", 2],
    ];
  if (m.kind === "sail")
    return [
      ["force_uN", "Light force", "µN", 2],
      ["pressure_nPa", "Pressure", "nPa", 1],
      ["incident_kW", "Incident light", "kW", 2],
      ["absorbed_kW", "Absorbed", "kW", 2],
      ["normal_uN", "Normal", "µN", 2],
      ["tangent_uN", "Tangential", "µN", 2],
    ];
  return [
    ["force_mN", "Beam thrust", "mN", 2],
    ["xenon_mg_s", "Xenon flow", "mg/s", 3],
    ["beam_W", "Beam power", "W", 1],
    ["beam_A", "Beam current", "A", 3],
    ["supply_W", "Input power", "W", 1],
  ];
}

export const exhibitInfo: Record<string, string> = {
  "Sun panel":
    "A separate metal test panel faces the Sun. Its coating absorbs sunlight and radiates heat into space.",
  "Spacecraft bus":
    "The supporting structure houses the spacecraft’s systems. Gold foil illustrates thermal insulation.",
  "Solar array":
    "Photovoltaic cells convert some of the incident sunlight into electricity.",
  "Solid mixture":
    "Both chemical roles are present together in a solid. The two colors are symbols for those roles.",
  "Liquid fuel":
    "The orange reservoir represents a liquid that releases chemical energy when it reacts with the oxidizer.",
  "Solid fuel":
    "The hybrid carries its fuel in solid form, separate from the fluid oxidizer.",
  Oxidizer:
    "The blue reservoir represents the onboard oxidizer. It allows a chemical reaction even in a vacuum.",
  "Chemical energy":
    "Atoms rearrange during the reaction. Forming the product bonds releases more energy than breaking the starting bonds requires.",
  "Electric heater":
    "Resistance turns electrical energy into heat and raises the enthalpy of water vapor.",
  Water: "Stored water supplies the vapor that carries momentum away.",
  "Observation bay":
    "This model uses color and shape to compare how the onboard materials are stored.",
  "Heat shield":
    "The surrounding cover illustrates the separation of the hot region from other spacecraft systems.",
  Exhaust:
    "Matter carries momentum away. The spacecraft gains momentum in the opposite direction. Plume colors are illustrative.",
  Xenon:
    "This noble gas supplies heavy atoms that can be ionized and accelerated electrically.",
  "Magnetic circuit":
    "A crossed magnetic field bends the paths of electrons in the plasma. The electric field does work on the ions.",
  "Plasma annulus":
    "Positive ions leave this ring as electrons circulate around it.",
  Discharge:
    "Electrons collide with xenon and strip other electrons away. The gas becomes a plasma.",
  "Ion grids":
    "An electric field accelerates ions through an array of openings.",
  "Electron source":
    "Electrons leave the spacecraft to offset positive charge carried away by the beam.",
  "Reflective film":
    "The film redirects photons and gains momentum. Tilting the sail also reduces the area that intercepts sunlight.",
  Booms: "Long supports spread the thin film over a large area.",
  "Tension lines":
    "This cutaway reveals the lines that help keep the film extended.",
};
