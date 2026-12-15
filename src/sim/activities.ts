import type { Frame } from "./bench";
import {
  aviation,
  electric,
  gasLab,
  getMachine,
  space,
  steamEngine,
  type Machine,
  type Params,
} from "./catalog";
import {
  decodeExperiment,
  firingExample,
  preset,
  type Experiment,
} from "./experiment";
import { nearestMapCell } from "./mapSpec";
import { experiments } from "./registry";
import { roadDefaults } from "./roadPlan";

export type GuideId = NonNullable<Experiment["lab"]> | "firing";

export const guides = {
  firing: {
    name: "Firing patterns",
    question:
      "Which of two inline-fours with the same mean torque fires unevenly?",
    example: "i4",
  },
  balance: {
    name: "Engine balance",
    question:
      "How does firing order change the forces and rocking moments at the mounts?",
    example: "i4",
  },
  road: {
    name: "Road load",
    question: "Which gear uses less fuel from 40 to 80 km/h on a hill?",
    example: "i4",
  },
  map: {
    name: "Operating map",
    question: "Where does the machine perform best across its operating range?",
    example: "i4",
  },
  drive: {
    name: "Field weakening",
    question: "How much torque can a motor deliver above its base speed?",
    example: "pmsm",
  },
} satisfies Record<
  GuideId,
  { name: string; question: string; example: string }
>;

// The label and the launch use the same decision. The two-cut lesson always
// uses a matched pair, even if the live machine happens to be an Inline-4.
export function guideTarget(id: GuideId, current?: Machine) {
  if (current && id !== "firing" && experiments(current)[id])
    return { machine: current, here: true };
  return { machine: getMachine(guides[id].example), here: false };
}

export type LiveSetup = {
  machine: Machine;
  params: Params;
  frame: Pick<Frame, "heldRpm" | "temp" | "body">;
};

export function startGuide(id: GuideId, live?: LiveSetup): Experiment {
  if (id === "firing") return decodeExperiment(firingExample);
  const { machine, here } = guideTarget(id, live?.machine);
  const current = here ? live : undefined;
  const base = preset(machine, current?.params);
  const { p } = base.a;
  const frame = current?.frame;
  const winding =
    machine.kind === "pmsm"
      ? Math.max(-30, Math.min(220, Math.round(frame?.temp ?? p.ambient)))
      : undefined;
  switch (id) {
    case "balance":
      return { ...base, lab: id, rpm: frame?.heldRpm ?? 3600, angle: 0 };
    case "road":
      return {
        ...base,
        a: { ...base.a, p: { ...p, throttle: 100 } },
        lab: id,
        road: roadDefaults(frame?.body.temp ?? p.ambient),
      };
    case "map":
      return {
        ...base,
        lab: id,
        cell: nearestMapCell(machine, p, frame?.heldRpm),
        winding,
      };
    case "drive":
      return {
        ...base,
        a: { ...base.a, p: { ...p, weakening: 1 } },
        lab: id,
        rpm: frame?.heldRpm ?? 8000,
        overlay: "Field",
        winding,
      };
  }
}

// Each analysis page has a stable place in the header. Its specialist
// name stays searchable, including the former "Dyno" and "Lab" labels.
export function analysisName(m: Machine) {
  if (space(m)) return gasLab(m) ? "Gas lab" : "Solar lab";
  if (m.kind === "newcomen") return "Pumping capacity";
  return aviation(m) ? "Flight envelope" : "Dynamometer";
}

const analysis = {
  Dynamometer: {
    question: "Compare dyno curves at different shaft speeds.",
    example: "i4",
  },
  "Flight envelope": {
    question: "Sweep flight speed at a fixed altitude and throttle.",
    example: "fan",
  },
  "Pumping capacity": {
    question: "How does the stroke rate affect the amount of water lifted?",
    example: "newcomen",
  },
  "Gas lab": {
    question: "Compare molecular speeds and heat capacity for different gases.",
    example: "liquid",
  },
  "Solar lab": {
    question: "How does distance from the Sun affect performance?",
    example: "hall",
  },
} satisfies Record<
  ReturnType<typeof analysisName>,
  { question: string; example: string }
>;

const tools = {
  "Compare your own cuts": {
    question: "Compare firing patterns with a copy or a saved engine.",
    example: "i4",
  },
  "Steam cycle": {
    question: "Trace water, boiling and energy through the steam cycle.",
    example: "steam",
  },
  "Air gap field": {
    question: "Probe the magnetic field around the rotor.",
    example: "pmsm",
  },
  "Gas flow analysis": {
    question: "Follow the pressure and temperature of the working gas.",
    example: "i4",
  },
  "Compare materials": {
    question: "Compare how different materials heat up under load.",
    example: "i4",
  },
  ...analysis,
};
export type MachineTool = keyof typeof tools;
export type OpenTool = (tool: MachineTool, target: Machine) => void;

export const isAnalysis = (tool: MachineTool) => tool in analysis;

export function machineTools(m: Machine): MachineTool[] {
  const names: MachineTool[] = ["Compare materials", analysisName(m)];
  if (steamEngine(m)) names.unshift("Steam cycle");
  else if (electric(m)) names.unshift("Air gap field");
  else if (!space(m)) names.unshift("Gas flow analysis");
  if (experiments(m).firing) names.unshift("Compare your own cuts");
  return names;
}

export function toolTargets(current?: Machine) {
  const live = current ? machineTools(current) : [];
  return (Object.keys(tools) as MachineTool[]).map((name) => {
    const { question, example } = tools[name];
    const here = !!current && live.includes(name);
    return {
      name,
      question,
      here,
      machine: here ? current : getMachine(example),
    };
  });
}
