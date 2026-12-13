import type { Kind, Machine, Params } from "./catalog";

// Frozen when link format 1 shipped. A change to live tuning must not
// silently change old lessons. New defaults belong in another version.
// prettier-ignore
const snapshot: Record<Kind, Params> = {
  petrol: {"throttle":65,"load":40,"fuel":0,"lambda":1,"advance":16,"cr":10.5,"boost":0,"duration":48,"bore":86,"stroke":86,"rod":145,"ambient":25,"pressure":1.01,"intakeRise":12,"intercooler":60,"restriction":2,"back":10,"material":0,"coolant":90,"cooling":740,"clearance":0.22},
  diesel: {"throttle":65,"load":40,"fuel":0,"lambda":1.55,"advance":10,"cr":17,"boost":0.65,"duration":62,"bore":86,"stroke":86,"rod":145,"ambient":25,"pressure":1.01,"intakeRise":12,"intercooler":60,"restriction":2,"back":10,"material":0,"coolant":90,"cooling":740,"clearance":0.22},
  rotary: {"throttle":65,"load":40,"fuel":0,"lambda":1,"advance":16,"cr":10.5,"boost":0,"duration":72,"radius":105,"ecc":15,"width":80,"ambient":25,"pressure":1.01,"intakeRise":12,"intercooler":60,"restriction":2,"back":10,"material":0,"coolant":90,"cooling":740},
  stirling: {"hot":880,"cold":310,"load":40,"charge":10,"regen":90,"dead":100,"bore":72,"stroke":64,"rod":145,"ambient":25,"inertia":0.08,"material":0},
  dc: {"throttle":65,"load":40,"voltage":48,"amps":90,"ke":0.09,"resistance":0.115,"inductance":0.65,"cool":12,"ambient":25,"inertia":0.025,"material":0,"magnet":0,"gap":0.8,"magTemp":20},
  bldc: {"throttle":65,"load":40,"voltage":48,"amps":90,"ke":0.055,"pairs":3,"resistance":0.115,"inductance":0.65,"cool":12,"ambient":25,"inertia":0.025,"material":0,"magnet":0,"gap":0.8,"magTemp":20},
  pmsm: {"throttle":65,"load":40,"voltage":400,"amps":280,"weakening":0,"ke":0.072,"pairs":4,"resistance":0.04,"inductance":0.3,"cool":95,"ambient":25,"inertia":0.12,"material":0,"magnet":0,"gap":0.8,"magTemp":20},
  induction: {"throttle":65,"load":40,"voltage":400,"freq":50,"pairs":2,"rotorR":0.45,"resistance":0.6,"inductance":3,"cool":95,"ambient":25,"inertia":0.025,"material":0},
  turbofan: {"throttle":85,"mach":0.78,"alt":10500,"tit":1650,"pr":36,"etaC":86,"etaT":90,"bypass":9,"fpr":1.52,"recovery":98,"material":0,"cooling":650},
  turbojet: {"throttle":85,"mach":0.6,"alt":1800,"tit":1450,"pr":12,"etaC":86,"etaT":90,"recovery":98,"material":0,"cooling":650},
  prop: {"throttle":85,"mach":0.25,"alt":1800,"diameter":2,"propEff":86,"propRPM":2500,"fuel":0,"lambda":1,"advance":16,"cr":8.5,"boost":0,"duration":48,"bore":120,"stroke":110,"rod":190,"intakeRise":12,"intercooler":60,"restriction":2,"back":10,"material":0,"coolant":90,"cooling":740,"clearance":0.22},
  turboprop: {"throttle":85,"mach":0.25,"alt":1800,"tit":1450,"pr":12,"etaC":86,"etaT":90,"extract":86,"recovery":98,"diameter":3.5,"propEff":86,"material":0,"cooling":650},
  turboshaft: {"throttle":85,"mach":0,"alt":1800,"tit":1450,"pr":12,"etaC":86,"etaT":90,"extract":86,"recovery":98,"material":0,"cooling":650},
  ramjet: {"throttle":85,"mach":2,"alt":12000,"tit":1900,"area":0.35,"recovery":89,"material":0,"cooling":650},
  solid: {"gas":0,"sampleTemp":850,"distance":1,"material":0,"ambient":20,"absorb":32,"emissivity":82},
  liquid: {"gas":0,"sampleTemp":850,"distance":1,"material":0,"ambient":20,"absorb":32,"emissivity":82},
  hybrid: {"gas":0,"sampleTemp":850,"distance":1,"material":0,"ambient":20,"absorb":32,"emissivity":82},
  resistojet: {"sampleTemp":850,"distance":1,"material":0,"ambient":20,"absorb":32,"emissivity":82},
  ion: {"distance":1,"array":4,"conversion":28,"fraction":75,"material":0,"ambient":20,"absorb":32,"emissivity":82},
  hall: {"distance":1,"array":4,"conversion":28,"fraction":75,"material":0,"ambient":20,"absorb":32,"emissivity":82},
  sail: {"distance":1,"tilt":20,"area":80,"reflect":90,"material":0,"ambient":20,"absorb":32,"emissivity":82},
  locomotive: {"boiler":12,"superheat":65,"cutoff":38,"load":45,"expansion":79,"litres":28,"inertia":120,"material":0,"ambient":20,"cooling":25},
  beam: {"boiler":2.2,"superheat":0,"backP":22,"cutoff":61,"load":45,"expansion":70,"litres":170,"inertia":2100,"material":0,"ambient":20,"cooling":25},
  marine: {"boiler":14,"superheat":25,"backP":12,"cutoff":52,"load":45,"expansion":79,"litres":22,"inertia":480,"material":0,"ambient":20,"cooling":25},
  newcomen: {"rate":10,"airKPa":101.3,"backP":25,"skin":0.6,"bore":800,"lift":40,"linkEfficiency":74,"material":0,"ambient":20,"cooling":25},
  steamTurbine: {"boiler":30,"superheat":175,"backP":12,"steamFlow":1,"load":45,"expansion":83,"inertia":26,"material":0,"ambient":20,"cooling":25},
};
export function defaultsV1(m: Machine): Params {
  const p = { ...snapshot[m.kind] };
  if (m.kind === "petrol" || m.kind === "diesel" || m.kind === "rotary")
    p.inertia = 0.08 + 0.035 * m.n;
  return p;
}
