import { species } from "./molecules";
export type SpaceKind =
  "solid" | "liquid" | "hybrid" | "resistojet" | "ion" | "hall" | "sail";
export type SteamKind =
  "newcomen" | "locomotive" | "beam" | "marine" | "steamTurbine";
export type Kind =
  | SteamKind
  | SpaceKind
  | "petrol"
  | "rotary"
  | "diesel"
  | "stirling"
  | "dc"
  | "bldc"
  | "pmsm"
  | "induction"
  | "turbofan"
  | "turbojet"
  | "turboprop"
  | "turboshaft"
  | "ramjet"
  | "prop";
export type Layout = "inline" | "V" | "boxer";
export type Machine = {
  id: string;
  name: string;
  kind: Kind;
  group: string;
  angle?: number;
  layout: Layout;
  n: number;
  order: number[];
  limit: number;
};
const models: Machine[] = [];
function add(
  id: string,
  name: string,
  kind: Kind,
  group: string,
  limit: number,
  layout: Layout = "inline",
  order: number[] = [1],
) {
  models.push({ id, name, kind, group, limit, layout, n: order.length, order });
}
const four = [1, 3, 4, 2],
  six = [1, 5, 3, 6, 2, 4];
add("i4", "Inline-4", "petrol", "Combustion", 7200, "inline", four);
add("single", "Single cylinder", "petrol", "Combustion", 7200);
add("twin", "Parallel twin", "petrol", "Combustion", 7200, "inline", [1, 2]);
add("i3", "Inline-3", "petrol", "Combustion", 7200, "inline", [1, 3, 2]);
add("i6", "Inline-6", "petrol", "Combustion", 7200, "inline", six);
add("flat", "Boxer-4", "petrol", "Combustion", 7200, "boxer", [1, 3, 2, 4]);
add("v6", "V6", "petrol", "Combustion", 7600, "V", [1, 2, 3, 4, 5, 6]);
add("v8", "V8", "petrol", "Combustion", 7000, "V", [1, 8, 4, 3, 6, 5, 7, 2]);
add(
  "v12",
  "V12",
  "petrol",
  "Combustion",
  7800,
  "V",
  [1, 2, 9, 10, 5, 6, 11, 12, 3, 4, 7, 8],
);
add("d4", "Diesel inline-4", "diesel", "Combustion", 4800, "inline", four);
add("d6", "Diesel inline-6", "diesel", "Combustion", 4800, "inline", six);
add("r1", "Single-rotor Wankel", "rotary", "Combustion", 9000);
add("r2", "Twin-rotor Wankel", "rotary", "Combustion", 9000, "inline", [1, 2]);
add("alpha", "Alpha Stirling", "stirling", "External heat", 2400, "V", [1, 2]);
add("dc", "Brushed DC", "dc", "Electric", 8000);
add("bldc", "Brushless DC", "bldc", "Electric", 11000);
add("pmsm", "PM synchronous", "pmsm", "Electric", 12500);
add("induction", "AC induction", "induction", "Electric", 6000);
add("fan", "High-bypass turbofan", "turbofan", "Aviation", 11500);
add("jet", "Turbojet", "turbojet", "Aviation", 16000);
add(
  "prop",
  "Piston propeller",
  "prop",
  "Aviation",
  3000,
  "boxer",
  [1, 4, 5, 2, 3, 6],
);
add("tp", "Turboprop", "turboprop", "Aviation", 27000);
add("ts", "Turboshaft", "turboshaft", "Aviation", 32000);
add("ram", "Ramjet", "ramjet", "Aviation", 0);
add("solid", "Solid rocket", "solid", "Space", 0);
add("liquid", "Liquid rocket", "liquid", "Space", 0);
add("hybrid", "Hybrid rocket", "hybrid", "Space", 0);
add("resistojet", "Steam resistojet", "resistojet", "Space", 0);
add("ion", "Gridded ion thruster", "ion", "Space", 0);
add("hall", "Hall thruster", "hall", "Space", 0);
add("sail", "Solar sail", "sail", "Space", 0);
add("steam", "Locomotive steam", "locomotive", "Steam", 420);
add("beam", "Watt beam engine", "beam", "Steam", 68);
add("marine", "Triple expansion", "marine", "Steam", 180, "inline", [1, 2, 3]);
add("newcomen", "Newcomen pump", "newcomen", "Steam", 20);
add("steam-turbine", "Steam turbine", "steamTurbine", "Steam", 5400);
export const machines = models;
export const defaultRate = (m: Machine) =>
  m.kind === "beam" || m.kind === "newcomen"
    ? 1
    : m.kind === "marine"
      ? 0.5
      : m.kind === "locomotive"
        ? 0.25
        : 1 / 64;

export const counts = {
  inline: [1, 2, 3, 4, 5, 6, 8],
  V: [2, 4, 6, 8, 10, 12],
  boxer: [2, 4, 6, 8],
};
export function customMachine(
  layout: Layout,
  kind: "diesel" | "petrol",
  order: number[],
  angle: number,
): Machine | undefined {
  const n = order.length;
  if (
    !counts[layout].includes(n) ||
    new Set(order).size !== n ||
    order.some((i) => !Number.isInteger(i) || i < 1 || i > n)
  )
    return;
  if (layout === "V" && (!Number.isInteger(angle) || angle < 45 || angle > 120))
    return;
  const degrees = layout === "V" ? angle : layout === "inline" ? 0 : 180;
  const id = ["custom", layout, kind, degrees, order.join(".")].join("-");
  const name =
    (layout === "inline" ? "Inline-" : layout === "V" ? "V" : "Boxer-") +
    n +
    (kind === "diesel" ? " diesel" : " custom");
  return {
    id,
    name,
    kind,
    group: "Combustion",
    layout,
    n,
    order,
    angle: degrees,
    limit: kind === "diesel" ? 4800 : 7200,
  };
}
export function getMachine(id: string) {
  if (id.startsWith("custom-") && id.length < 72) {
    const [, layout, kind, angle, order] = id.split("-");
    if (
      (layout === "V" || layout === "boxer" || layout === "inline") &&
      (kind === "diesel" || kind === "petrol") &&
      order
    ) {
      const model = customMachine(
        layout,
        kind,
        order.split(".").map(Number),
        Number(angle),
      );
      if (model?.id === id) return model;
    }
  }
  return models.find((m) => m.id === id) ?? models[0];
}
export const space = (m: Machine): m is Machine & { kind: SpaceKind } =>
  m.group === "Space";
export const chemical = (m: Machine) =>
  ["solid", "liquid", "hybrid"].includes(m.kind);
export const gasLab = (m: Machine) => chemical(m) || m.kind === "resistojet";
export const steamEngine = (m: Machine): m is Machine & { kind: SteamKind } =>
  m.group === "Steam";
export const electric = (m: Machine) => m.group === "Electric";
export const aviation = (m: Machine) => m.group === "Aviation";
export const piston = (m: Machine) =>
  ["petrol", "diesel", "prop"].includes(m.kind);
export const combustionEngine = (m: Machine) =>
  piston(m) || m.kind === "rotary";
export const turbine = (m: Machine) => aviation(m) && !piston(m);
export const jet = (m: Machine) => aviation(m) && m.kind !== "turboshaft";
export const bank = (m: Machine, i: number) =>
  m.layout === "inline"
    ? 0
    : (i % 2 ? 1 : -1) *
      (m.id === "v8" ? -1 : 1) *
      (m.angle
        ? m.angle / 2
        : m.layout === "boxer"
          ? 90
          : m.n === 6 || m.n === 12
            ? 30
            : 45);
export const offset = (m: Machine, i: number) =>
  m.kind === "stirling" ? 90 * i : (720 * m.order.indexOf(i + 1)) / m.n;
export type Params = Record<string, number>;
export type Control = {
  key: string;
  label: string;
  min: number;
  max: number;
  step: number;
  unit: string;
  value: number;
  options?: string[];
};
export type Section = { title: string; items: Control[] };
const c = (
  key: string,
  label: string,
  value: number,
  min: number,
  max: number,
  unit = "",
  step = 1,
  options?: string[],
): Control => ({ key, label, value, min, max, unit, step, options });
export function controls(m: Machine): Section[] {
  const k = m.kind,
    d = k === "diesel",
    a = k === "prop",
    r = k === "ramjet",
    f = k === "turbofan",
    s = k === "stirling",
    ac = k === "induction",
    pm = k === "pmsm";
  const sections: Section[] = [];
  const group = (title: string, ...items: Control[]) =>
    sections.push({ title, items });
  if (steamEngine(m)) {
    const axial = k === "steamTurbine",
      beam = k === "beam",
      marine = k === "marine";
    if (k === "newcomen") {
      group(
        "Atmospheric cycle",
        c("rate", "Stroke rate", 10, 1, 20, "cycles/min"),
        c("airKPa", "Atmospheric pressure", 101.3, 80, 105, "kPa", 0.1),
        c("backP", "Cold cylinder pressure", 25, 10, 65, "kPa"),
        c("skin", "Cyclic wall depth", 0.6, 0, 2, "mm", 0.05),
      );
      group(
        "Water lift",
        c("bore", "Cylinder bore", 800, 550, 1100, "mm", 10),
        c("lift", "Water lift", 40, 5, 100, "m"),
        c("linkEfficiency", "Pump and linkage", 74, 40, 95, "%"),
      );
    } else {
      group(
        "Steam supply",
        c(
          "boiler",
          "Boiler pressure",
          beam ? 2.2 : axial ? 30 : marine ? 14 : 12,
          beam ? 1.4 : axial ? 10 : 6,
          beam ? 4 : axial ? 65 : 22,
          "bar abs",
          beam ? 0.1 : 0.5,
        ),
        c(
          "superheat",
          "Superheat",
          beam ? 0 : axial ? 175 : marine ? 25 : 65,
          0,
          beam ? 30 : axial ? 290 : 140,
          "K",
          5,
        ),
        ...(k === "locomotive"
          ? []
          : [c("backP", "Condenser pressure", beam ? 22 : 12, 6, 40, "kPa")]),
        ...(axial
          ? [c("steamFlow", "Steam flow", 1, 0.1, 3, "kg/s", 0.05)]
          : [
              c(
                "cutoff",
                "Admission cut-off",
                beam ? 61 : marine ? 52 : 38,
                15,
                90,
                "%",
              ),
            ]),
      );
      group(
        "Shaft",
        c("load", "Brake load", 45, 5, 100, "%"),
        c(
          "expansion",
          "Expansion efficiency",
          axial ? 83 : beam ? 70 : 79,
          50,
          95,
          "%",
        ),
        ...(!axial
          ? [
              c(
                "litres",
                marine ? "HP swept volume" : "Swept volume",
                beam ? 170 : marine ? 22 : 28,
                beam ? 85 : 10,
                beam ? 265 : 50,
                "L",
              ),
            ]
          : []),
        c(
          "inertia",
          "Rotating inertia",
          beam ? 2100 : marine ? 480 : axial ? 26 : 120,
          beam ? 600 : marine ? 140 : axial ? 6 : 45,
          beam ? 4000 : marine ? 1000 : axial ? 60 : 400,
          "kg·m²",
          axial ? 1 : 5,
        ),
      );
    }
    group(
      "Materials",
      c("material", axial ? "Casing" : "Cylinder wall", 0, 0, 2, "", 1, [
        "Grey iron",
        "Stainless 304",
        "Copper",
      ]),
      c(
        "ambient",
        k === "newcomen" ? "Water and room" : "Room temperature",
        20,
        5,
        40,
        "°C",
      ),
      c("cooling", "Outside convection", 25, 5, 90, "W/m²K", 5),
    );
    return sections;
  }
  if (space(m)) {
    const distance = c(
      "distance",
      "Distance from Sun",
      1,
      0.5,
      3.5,
      "AU",
      0.05,
    );
    if (gasLab(m)) {
      group(
        "Gas sample",
        ...(chemical(m)
          ? [
              c(
                "gas",
                "Reference molecule",
                0,
                0,
                2,
                "",
                1,
                species.map((g) => g.name + " · " + g.formula),
              ),
            ]
          : []),
        c("sampleTemp", "Sample temperature", 850, 500, 1200, "K", 5),
      );
      group("Solar environment", distance);
    } else if (k === "sail") {
      group("Sunlight", distance, c("tilt", "Sail tilt", 20, 0, 85, "°"));
      group(
        "Reflector",
        c("area", "Sail area", 80, 10, 200, "m²", 5),
        c("reflect", "Reflectance", 90, 0, 100, "%"),
      );
    } else {
      group(
        "Solar array",
        distance,
        c("array", "Lit area", 4, 1, 10, "m²", 0.5),
        c("conversion", "Cell efficiency", 28, 15, 35, "%"),
      );
      group("Xenon beam", c("fraction", "Power to thruster", 75, 0, 100, "%"));
    }
    group(
      "Materials",
      c("material", "Panel metal", 0, 0, 2, "", 1, [
        "Aluminium",
        "Stainless 304",
        "Copper",
      ]),
      c("ambient", "Initial panel temperature", 20, -60, 80, "°C"),
      c("absorb", "Solar absorptance", 32, 10, 85, "%"),
      c("emissivity", "Infrared emissivity", 82, 40, 95, "%"),
    );
    return sections;
  }
  const load = c("load", "Brake load", 40, 0, 100, "%");
  const throttle = c(
    "throttle",
    electric(m) ? (ac ? "Supply voltage" : "Drive command") : "Throttle",
    aviation(m) ? 85 : 65,
    0,
    100,
    "%",
  );
  if (aviation(m)) {
    group(
      "Flight conditions",
      throttle,
      c(
        "mach",
        "Mach number",
        r
          ? 2
          : f
            ? 0.78
            : k === "turbojet"
              ? 0.6
              : k === "turboshaft"
                ? 0
                : 0.25,
        0,
        r ? 3.5 : f ? 0.95 : k === "turbojet" ? 2 : 0.65,
        "",
        0.01,
      ),
      c("alt", "Altitude", r ? 12000 : f ? 10500 : 1800, 0, 16000, "m", 100),
    );
    if (turbine(m)) {
      const parts = [
        c("tit", "Max turbine inlet", f ? 1650 : 1450, 1150, 1850, "K", 10),
        c("pr", "Design pressure ratio", f ? 36 : 12, 3, f ? 50 : 25, "", 0.5),
        c("etaC", "Compressor efficiency", 86, 65, 95, "%"),
        c("etaT", "Turbine efficiency", 90, 70, 96, "%"),
      ];
      if (f)
        parts.push(
          c("bypass", "Bypass ratio", 9, 2, 14, "", 0.5),
          c("fpr", "Fan pressure ratio", 1.52, 1.1, 1.9, "", 0.01),
        );
      if (k === "turboprop" || k === "turboshaft")
        parts.push(c("extract", "Power extraction", 86, 30, 99, "%"));
      group(
        "Gas path",
        ...(r
          ? [
              c("tit", "Max burner exit", 1900, 1200, 2150, "K", 10),
              c("area", "Capture area", 0.35, 0.1, 1, "m²", 0.01),
            ]
          : parts),
        c("recovery", "Inlet recovery", r ? 89 : 98, 65, 100, "%"),
      );
    }
    if (a || k === "turboprop")
      group(
        "Propeller",
        c("diameter", "Diameter", a ? 2 : 3.5, 1.4, 5, "m", 0.1),
        c("propEff", "Transmission & blade η", 86, 55, 96, "%"),
        ...(a
          ? [c("propRPM", "Governor speed", 2500, 1200, 3000, "rpm", 50)]
          : []),
      );
  } else if (s) {
    group(
      "Operating point",
      c("hot", "Hot end", 880, 400, 1300, "K", 5),
      c("cold", "Cold end", 310, 250, 390, "K", 5),
      load,
    );
    group(
      "Working gas",
      c("charge", "Mean pressure", 10, 2, 30, "bar", 0.5),
      c("regen", "Regenerator η", 90, 0, 100, "%"),
      c("dead", "Dead volume", 100, 40, 350, "cm³", 5),
    );
  } else group("Operating point", throttle, load);
  if (combustionEngine(m)) {
    const fuels = d
      ? ["Diesel"]
      : ["Gasoline", "Ethanol", "Methane", "Hydrogen"];
    group(
      "Combustion",
      c("fuel", "Fuel type", 0, 0, fuels.length - 1, "", 1, fuels),
      c(
        "lambda",
        "Air ratio (λ)",
        d ? 1.55 : 1,
        d ? 1.1 : 0.7,
        d ? 3 : 1.6,
        "",
        0.01,
      ),
      c(
        "advance",
        d ? "Injection timing" : "Spark advance",
        d ? 10 : 16,
        -5,
        40,
        "° BTDC",
      ),
      c(
        "cr",
        "Compression ratio",
        d ? 17 : a ? 8.5 : 10.5,
        d ? 14 : 6,
        d ? 23 : 15,
        ":1",
        0.1,
      ),
      c("boost", "Boost pressure", d ? 0.65 : 0, 0, 1.5, "bar", 0.05),
      c(
        "duration",
        "Burn duration",
        d ? 62 : k === "rotary" ? 72 : 48,
        22,
        95,
        "°",
      ),
    );
  }
  if (k === "rotary")
    group(
      "Rotor geometry",
      c("radius", "Generating radius", 105, 95, 130, "mm"),
      c("ecc", "Eccentricity", 15, 10, 16, "mm", 0.5),
      c("width", "Housing depth", 80, 50, 100, "mm"),
    );
  if (piston(m) || s)
    group(
      "Geometry",
      c("bore", "Bore", a ? 120 : s ? 72 : 86, 55, 135, "mm"),
      c("stroke", "Stroke", a ? 110 : s ? 64 : 86, 45, 130, "mm"),
      c("rod", "Rod length", a ? 190 : 145, 110, 240, "mm"),
    );
  if (electric(m)) {
    if (ac)
      group(
        "AC supply",
        c("voltage", "Line voltage", 400, 100, 480, "V"),
        c("freq", "Frequency", 50, 20, 100, "Hz"),
        c("pairs", "Pole pairs", 2, 1, 5),
        c("rotorR", "Rotor resistance", 0.45, 0.15, 1.5, "Ω", 0.01),
      );
    else
      group(
        "Power supply",
        c(
          "voltage",
          "DC bus voltage",
          pm ? 400 : 48,
          pm ? 100 : 12,
          pm ? 500 : 96,
          "V",
        ),
        c("amps", "Current limit", pm ? 280 : 90, 10, pm ? 500 : 200, "A"),
        ...(pm
          ? [
              c("weakening", "Current control", 0, 0, 1, "", 1, [
                "q-axis only",
                "Field weakening",
              ]),
            ]
          : []),
        c(
          "ke",
          pm ? "Flux linkage" : "Motor constant",
          pm ? 0.072 : k === "dc" ? 0.09 : 0.055,
          0.02,
          0.18,
          pm ? "Wb" : "V·s/rad",
          0.001,
        ),
        ...(k === "dc" ? [] : [c("pairs", "Pole pairs", pm ? 4 : 3, 1, 6)]),
      );
    group(
      "Windings",
      c(
        "resistance",
        "Cu reference at 20°C",
        ac ? 0.6 : pm ? 0.04 : 0.115,
        0.01,
        ac ? 1.5 : 0.4,
        "Ω",
        0.005,
      ),
      c(
        "inductance",
        "Inductance",
        ac ? 3 : pm ? 0.3 : 0.65,
        0.1,
        6,
        "mH",
        0.05,
      ),
      c("cool", "Cooling", pm || ac ? 95 : 12, 2, 180, "W/K"),
    );
  }
  if (!aviation(m))
    group(
      "Test bench",
      c("ambient", "Ambient temperature", 25, -15, 55, "°C"),
      c(
        "inertia",
        combustionEngine(m) ? "Base inertia" : "Inertia",
        s ? 0.08 : electric(m) ? (pm ? 0.12 : 0.025) : 0.08 + 0.035 * m.n,
        0.005,
        1,
        "kg·m²",
        0.005,
      ),
      ...(combustionEngine(m)
        ? [c("pressure", "Atmospheric pressure", 1.01, 0.55, 1.1, "bar", 0.01)]
        : []),
    );
  const choice = (key: string, title: string, options: string[]) =>
    c(key, title, 0, 0, options.length - 1, "", 1, options);
  if (combustionEngine(m)) {
    group(
      "Gas exchange",
      c("intakeRise", "Intake heat soak", 12, 0, 80, "°C"),
      c("intercooler", "Intercooler η", 60, 0, 100, "%"),
      c("restriction", "Intake loss at rated flow", 2, 0, 25, "kPa", 0.5),
      c("back", "Exhaust restriction", 10, 0, 60, "kPa"),
    );
    group(
      "Materials",
      choice("material", k === "rotary" ? "Rotor alloy" : "Piston alloy", [
        "Al 4032",
        "Al 2618",
        "Grey iron",
      ]),
      c("coolant", "Cooling fluid", 90, 25, 130, "°C"),
      c("cooling", "Oil film coefficient", 740, 100, 2000, "W/m²K", 10),
      ...(k === "rotary"
        ? []
        : [c("clearance", "Cold clearance", 0.22, 0.04, 0.6, "mm", 0.01)]),
    );
  } else if (electric(m)) {
    group(
      "Materials",
      choice("material", "Conductor", ["Copper", "Aluminium"]),
      ...(!ac
        ? [
            choice("magnet", "Magnet", ["NdFeB", "Ferrite"]),
            c("gap", "Air gap", 0.8, 0.2, 3, "mm", 0.05),
            c("magTemp", "Magnet temperature", 20, -10, 150, "°C"),
          ]
        : []),
    );
  } else
    group(
      "Materials",
      choice("material", s ? "Heater wall" : r ? "Liner" : "Vane alloy", [
        "Alloy 718",
        "Stainless 304",
      ]),
      ...(!s
        ? [c("cooling", "Film coefficient", 650, 100, 2000, "W/m²K", 10)]
        : []),
    );
  return sections;
}
export const defaults = (m: Machine): Params =>
  Object.fromEntries(
    controls(m).flatMap((g) => g.items.map((i) => [i.key, i.value])),
  );
export const displacement = (m: Machine, p: Params) =>
  m.kind === "rotary"
    ? (3 * Math.sqrt(3) * p.ecc * p.radius * p.width * m.n) / 1e6
    : (m.n * Math.PI * p.bore ** 2 * p.stroke) / 4e6;
