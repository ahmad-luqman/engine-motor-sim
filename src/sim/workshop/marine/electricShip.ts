import { getMachine, defaults, type Params } from "../../catalog";
import { steam } from "../../steam";
import { governed } from "./hull";

const turbine = getMachine("steam-turbine");
const base = defaults(turbine);
const generator = 0.965,
  drive = 0.95;

// The nuclear source is only an external heat budget. Use the existing
// secondary steam cycle per kg/s, including feed-pump work and condenser.
export function steamPerKg(back: number) {
  const s = steam(
    turbine,
    { ...base, backP: back, steamFlow: 1 },
    turbine.limit * 0.6,
  ).steam!;
  return {
    heat: s.boiler,
    net: s.net,
    rejected: s.rejected,
    mechanical: s.loss,
    electric: s.net * generator,
  };
}

export function shipPower(p: Params, unit = steamPerKg(p.back)) {
  const budget_W = p.heat * 1e6;
  const busLimit_W = (budget_W * unit.electric) / unit.heat;
  const hotel_W = Math.min(p.hotel * 1000, busLimit_W);
  const available_W = (busLimit_W - hotel_W) * drive;
  const run = governed(p, () => available_W);
  const motorInput_W = run.shaft_W / drive;
  const bus_W = hotel_W + motorInput_W;
  const flow = bus_W / unit.electric;
  const heat_W = flow * unit.heat;
  return {
    ...run,
    flow,
    budget_W,
    heat_W,
    hotel_W,
    bus_W,
    motorInput_W,
    shortfall_W: p.hotel * 1000 - hotel_W,
    steamNet_W: flow * unit.net,
    condenser_W: flow * unit.rejected,
    mechanical_W: flow * unit.mechanical,
    generatorLoss_W: flow * unit.net * (1 - generator),
    driveLoss_W: motorInput_W * (1 - drive),
    busLimit_W,
    efficiency: heat_W > 0 ? run.shaft_W / heat_W : 0,
  };
}
