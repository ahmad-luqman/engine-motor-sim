import type { Machine, SteamKind, Params } from "./sim/catalog";
import { mod } from "./sim/common";
import { steamTravel } from "./sim/steamMotion";
import type { SteamState } from "./sim/steam";
export type SteamInspect = (
  angle: number,
  mode?: "Thermal" | "Steam flow",
) => void;
export const steamStories: Record<
  SteamKind,
  { title: string; short: string; history: string }
> = {
  newcomen: {
    title: "Atmospheric pumping engine",
    short:
      "The pump rods pull the piston up. A cold water spray condenses the steam below it. Air pressure then drives the piston down to lift water.",
    history:
      "This early pumping engine has a cylinder open to the atmosphere at its top. Steam fills the lower chamber on the return stroke. Injecting cool water condenses the steam, so pressure falls and outside air drives the piston down. The other end of the rocking beam raises a pump rod. Watt’s separate condenser later reduced the need to reheat the same cylinder on each stroke.",
  },
  locomotive: {
    title: "Double-acting cylinder",
    short:
      "Steam pushes on alternate sides of a piston. A connecting rod turns the driving wheel. Exhaust escapes through the chimney.",
    history:
      "The model follows one side of a locomotive. Steam from the boiler enters one end of the cylinder while the other end exhausts. Closing admission early lets the steam expand through the rest of the stroke. The returning piston produces a second power stroke.",
  },
  beam: {
    title: "Rotative beam engine",
    short:
      "A rocking beam transmits both strokes to a flywheel. A separate condenser cools the exhaust and lowers the opposing pressure.",
    history:
      "This Watt-style mill engine combines double action with a separate condenser. Condensing the exhaust outside the power cylinder keeps the cylinder warmer. A crank and a guided crosshead simplify the many historical arrangements of gears and parallel motion.",
  },
  marine: {
    title: "Three expansion stages",
    short:
      "Steam passes from the small high-pressure cylinder to the intermediate and low-pressure cylinders before condensing.",
    history:
      "Three double-acting cylinders turn a common crankshaft. Each receives the previous stage’s exhaust. Specific volume grows as pressure falls, so the next cylinder needs more space for the same mass. The model assumes equal pressure ratios and negligible storage changes in the receivers.",
  },
  steamTurbine: {
    title: "Condensing turbine",
    short:
      "Steam expands through fixed guide vanes and rotating blade rows. The condenser turns exhaust back into liquid water.",
    history:
      "A continuous stream replaces individual piston strokes. The guide vanes direct steam onto moving blades, transferring angular momentum to the shaft. Progressively larger passages accommodate the rising specific volume. This is a single thermodynamic expansion with illustrative blade rows.",
  },
};
export const steamStory = (m: Machine) => steamStories[m.kind as SteamKind];
// Use the same crank sample for the pressure fill, heat map and part probe.
export function cylinderEnds(s: SteamState, angle: number, stage: number) {
  const local = mod(angle + stage * 120, 360);
  const i = Math.floor(local);
  const cylinder = s.stages[stage];
  return { local, head: cylinder.head[i], rear: cylinder.rear[i] };
}
export function steamPhase(
  m: Machine,
  p: Params,
  s: SteamState,
  angle: number,
  stage: number,
) {
  const { local, head, rear } = cylinderEnds(s, angle, stage);
  const { opening, travel } = steamTravel(m, local);
  const fraction = opening ? travel : 1 - travel;
  const cylinder = s.stages[stage];
  const active = opening ? head : rear;
  const phase =
    fraction < p.cutoff / 100
      ? "Admission"
      : active.pressure <= cylinder.outlet.P
        ? "Release"
        : "Expansion";
  return { opening, fraction, phase, head, rear, local };
}
export const marineDials = [
  "HP inlet gauge",
  "IP inlet gauge",
  "LP inlet gauge",
];
export const marineRanges = [22, 6, 1.6]; // full scale, absolute bar
export function stageForPart(part: string) {
  if (part === "Power cylinder") return 0;
  const index = Math.max(
    ["HP cylinder", "IP cylinder", "LP cylinder"].indexOf(part),
    marineDials.indexOf(part),
  );
  if (index >= 0) return index;
  return undefined;
}
export const steamParts: Record<string, string> = {
  "Arch beam":
    "Each chain wraps around a curved head, keeping its rod vertical as the beam moves.",
  "Piston chain":
    "The piston pulls down on the beam when the pressure under it falls.",
  "Pump chain":
    "The opposite chain pulls up on the water pump during the power stroke.",
  "Engine house":
    "A masonry pier carries the bearing. Pump and cylinder loads act on opposite arms.",
  "Open cylinder":
    "The top face of the piston stays open to the atmosphere. Condensing steam below the piston lets air pressure drive the stroke.",
  "Atmospheric piston":
    "The pressure difference between the air above and the steam below produces the indicated force.",
  "Injection tank":
    "Cool water from this reservoir is used to condense steam in the cylinder.",
  "Cold spray":
    "Water takes up heat from the steam, reducing the pressure in the cylinder.",
  "Steam valve":
    "Steam enters when the pump rods descend. Its pressure approximately balances the air above the piston.",
  "Warm drain":
    "Condensate and injection water leave together carrying heat from the cylinder.",
  "Lift pump":
    "The rising rod displaces water. The model assumes an equivalent pump sized for the selected lift height.",
  "Pump rod":
    "The weight of this rod raises the steam piston on the return stroke.",
  "Delivery spout":
    "Raised water flows out during the power stroke. This water is separate from the steam circuit.",
  "Water trough":
    "This receives the raised water. The selected height is the full lift from the underground source.",
  Boiler:
    "Heat brings the pressurized water to saturation. Further heat changes liquid to vapor and can superheat the vapor.",
  "Pressure gauge":
    "The dial tracks the selected absolute boiler pressure. Numerical values are shown in the panel.",
  "HP inlet gauge":
    "The high-pressure stage takes steam from the boiler. This dial spans 0 to 22 bar absolute.",
  "IP inlet gauge":
    "Steam from the first receiver enters the intermediate stage. This dial spans 0 to 6 bar absolute.",
  "LP inlet gauge":
    "The low-pressure stage takes steam from the second receiver. This dial spans 0 to 1.6 bar absolute.",
  "Steam supply":
    "High-pressure steam brings enthalpy from the boiler to the first expansion stage.",
  "Steam exhaust": "Steam carries away energy that did not become shaft work.",
  Feedwater:
    "The pump raises the liquid pressure before water returns to the boiler.",
  Condenser:
    "The cooling surface removes energy from the exhaust until it is liquid. Low exhaust pressure increases the available expansion work.",
  "Valve chest":
    "Admission alternates between the two ends of the cylinder. The cut-off setting controls how far the piston travels before admission closes.",
  "Valve gear":
    "An eccentric and link illustrate how the shaft times admission and release.",
  Crosshead:
    "The guide takes the side load from the connecting rod so the piston rod can travel in a straight line.",
  "Power cylinder":
    "The two sides of a double-acting piston take turns admitting steam. The other side pushes exhaust out.",
  "HP cylinder":
    "The smallest cylinder receives steam directly from the boiler.",
  "IP cylinder":
    "The intermediate cylinder receives the high-pressure exhaust.",
  "LP cylinder":
    "This large cylinder takes in the expanded steam and sends it to the condenser.",
  "HP receiver":
    "This intermediate space carries the high-pressure cylinder’s exhaust to the next cylinder.",
  "IP receiver": "The second receiver feeds the low-pressure cylinder.",
  "Steam piston":
    "The pressure difference across the piston produces force in both directions.",
  "Driving wheel":
    "The connecting rod applies a turning moment to an offset crank pin.",
  "Rocking beam":
    "The central pivot reverses the direction of motion. An articulated link accommodates the arc of the beam tip.",
  "Beam link":
    "This short link joins the beam tip to a guided vertical crosshead.",
  Firebox:
    "The external heat source transfers energy to water through the boiler tubes. The simulator accounts for the heat delivered to the water.",
  Smokebox:
    "The front chamber gathers flow leaving the fire tubes. The modeled steam path ends at atmospheric pressure.",
  "Rotating blades":
    "Rotor blades transfer angular momentum from flowing steam to the shaft.",
  "Guide vanes": "Stationary vanes redirect steam between moving blade rows.",
  Casing:
    "The shell around the blade rows exchanges heat with the steam and the room.",
  "Turbine shaft":
    "The rotor turns continuously. Its output depends on mass flow, enthalpy drop and shaft speed.",
};
