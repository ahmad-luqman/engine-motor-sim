import { gasLab, type Machine, type Params } from "./catalog";
import { rad, result, type Reading } from "./common";
import { gasSample, type GasSample } from "./molecules";

export const sun = 1361; // W/m² at 1 AU
export const lightSpeed = 299792458;
export const charge = 1.602176634e-19;
export const xenonMass = 0.131293 / 6.02214076e23; // kg per atom

type Beam = {
  type: "beam";
  voltage: number;
  ionSpeed: number;
  ionRate: number;
  beamCurrent: number;
  flow: number;
  input: number;
  output: number;
  force: number;
};
type Sail = {
  type: "sail";
  incident: number;
  reflected: number;
  absorbed: number;
  normal: number;
  tangential: number;
  force: number;
  tilt: number;
  area: number;
};
export type SpaceState = { flux: number; distance: number } & (
  ({ type: "gas" } & GasSample) | Beam | Sail
);

export function spaceAxis(m: Machine, p: Params) {
  return gasLab(m)
    ? {
        value: p.sampleTemp,
        min: 500,
        max: 1200,
        label: "Sample temperature (K)",
        unit: "K",
        key: "sampleTemp",
      }
    : {
        value: p.distance,
        min: 0.5,
        max: 3.5,
        label: "Distance from Sun (AU)",
        unit: "AU",
        key: "distance",
      };
}

export function inSpace(m: Machine, p: Params, x: number) {
  const gas = gasLab(m);
  const distance = gas ? p.distance : x;
  const flux = sun / distance ** 2;
  const base: Reading[] = [
    ["Sun distance", distance, "AU"],
    ["Solar flux", flux, "W/m²"],
    ["Atmospheric intake", 0, "kg/s"],
  ];
  // Separate the observation cell from the illustrated source of gas.
  // Gas thermochemistry alone cannot give propulsion performance.
  if (gas) {
    const g = gasSample(p.gas ?? 0, x);
    return result(
      0,
      0,
      0,
      [
        ["Sample temperature", x, "K"],
        ["Molar mass", g.mass, "g/mol"],
        ["Heat capacity · Cp", g.cp, "J/mol·K"],
        ["Heat capacity · Cv", g.cv, "J/mol·K"],
        ["Heat capacity ratio", g.gamma, ""],
        ["Enthalpy above 298 K", g.enthalpy, "kJ/mol"],
        ["Standard entropy", g.entropy, "J/mol·K"],
        ["Translational energy", g.translation, "kJ/mol"],
        ["Most probable speed", g.mode, "m/s"],
        ["Mean speed", g.mean, "m/s"],
        ["RMS speed", g.rms, "m/s"],
        ...base,
      ],
      { space: { type: "gas", distance, flux, ...g } },
    );
  }
  if (m.kind === "sail") {
    // Opaque planar sail. Absorbed: p=E/c along the incident ray.
    // Specular: only the normal component of photon momentum reverses.
    const tilt = p.tilt * rad;
    const incident = flux * p.area * Math.cos(tilt);
    const reflected = incident * (p.reflect / 100),
      absorbed = incident - reflected;
    const normal = ((absorbed + 2 * reflected) * Math.cos(tilt)) / lightSpeed;
    const tangential = (absorbed * Math.sin(tilt)) / lightSpeed;
    const force = Math.hypot(normal, tangential);
    return result(
      0,
      0,
      incident,
      [
        ["Light force", force * 1e6, "µN"],
        ["Normal force", normal * 1e6, "µN"],
        ["Tangential force", tangential * 1e6, "µN"],
        ["Pressure", (normal * 1e9) / p.area, "nPa"],
        ["Incident light", incident / 1000, "kW"],
        ["Reflected light", reflected / 1000, "kW"],
        ["Absorbed light", absorbed / 1000, "kW"],
        ...base,
      ],
      {
        thrust: force,
        heat: absorbed,
        space: {
          type: "sail",
          flux,
          distance,
          incident,
          reflected,
          absorbed,
          normal,
          tangential,
          force,
          tilt,
          area: p.area,
        },
      },
    );
  }
  // Simplified singly charged solar-electric ion beam. Fixed educational
  // energy scales and loss factors, no throttling or device performance map.
  const voltage = m.kind === "ion" ? 1100 : 300;
  const efficiency = m.kind === "ion" ? 0.65 : 0.55;
  const input = flux * p.array * (p.conversion / 100) * (p.fraction / 100);
  const output = input * efficiency;
  const ionSpeed = Math.sqrt((2 * charge * voltage) / xenonMass);
  const ionRate = output / (charge * voltage);
  const beamCurrent = charge * ionRate;
  const flow = ionRate * xenonMass;
  const force = flow * ionSpeed;
  return result(
    0,
    0,
    input,
    [
      ["Beam thrust", force * 1000, "mN"],
      ["Xenon flow", flow * 1e6, "mg/s"],
      ["Ion energy", voltage, "eV"],
      ["Ion speed", ionSpeed / 1000, "km/s"],
      ["Beam current", beamCurrent, "A"],
      ["Ion count", ionRate / 1e18, "10¹⁸/s"],
      ["Electrical input", input, "W"],
      ["Beam power", output, "W"],
      ["Other losses", input - output, "W"],
      ...base,
    ],
    {
      power: output,
      efficiency: input ? efficiency : 0,
      current: beamCurrent,
      thrust: force,
      heat: input - output,
      space: {
        type: "beam",
        distance,
        flux,
        voltage,
        ionSpeed,
        ionRate,
        beamCurrent,
        flow,
        input,
        output,
        force,
      },
    },
  );
}

// Column names carry units for CLI and browser exports.
type Keys<T> = T extends unknown ? keyof T : never;
type SpaceRow = Partial<Record<Keys<ReturnType<typeof columns>>, number>>;
export function spaceColumns(s: SpaceState): SpaceRow {
  return columns(s);
}
function columns(s: SpaceState) {
  const common = { distance_AU: s.distance, irradiance_W_m2: s.flux };
  if (s.type === "gas")
    return {
      sample_K: s.T,
      gas_index: s.gas,
      Cp_J_molK: s.cp,
      Cv_J_molK: s.cv,
      gamma: s.gamma,
      enthalpy_kJ_mol: s.enthalpy,
      entropy_J_molK: s.entropy,
      translation_kJ_mol: s.translation,
      mode_m_s: s.mode,
      mean_m_s: s.mean,
      rms_m_s: s.rms,
      ...common,
    };
  if (s.type === "sail")
    return {
      ...common,
      force_uN: s.force * 1e6,
      normal_uN: s.normal * 1e6,
      tangent_uN: s.tangential * 1e6,
      pressure_nPa: (s.normal * 1e9) / s.area,
      incident_kW: s.incident / 1000,
      absorbed_kW: s.absorbed / 1000,
      reflected_kW: s.reflected / 1000,
    };
  return {
    ...common,
    force_mN: s.force * 1000,
    beam_W: s.output,
    supply_W: s.input,
    ion_km_s: s.ionSpeed / 1000,
    xenon_mg_s: s.flow * 1e6,
    beam_A: s.beamCurrent,
  };
}

// Omit the generic workbench's placeholder shaft and combustion channels.
export function spaceTable<T extends object>(
  s: SpaceState,
  rows: T[],
  history = false,
) {
  const columns = [
    ...(history ? ["time_s"] : []),
    ...Object.keys(spaceColumns(s)),
    ...(history
      ? [
          "material_index",
          "solid_C",
          "equilibrium_C",
          "growth_um",
          "heatIn_W",
          "heatOut_W",
        ]
      : []),
  ];
  return rows.map((row) =>
    Object.fromEntries(columns.map((key) => [key, row[key as keyof T]])),
  );
}
