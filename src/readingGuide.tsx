import { type Machine, type Params, piston, electric } from "./sim/catalog";
import { rpmRad, type Result } from "./sim/common";
import type { Frame } from "./sim/bench";
import { enabled, portTemperature } from "./sim/thermal";
import { fmt } from "./widgets";

export type ShaftReading = "Torque" | "Power" | "Speed";

function torqueBasis(m: Machine, p: Params, r: Result) {
  if (piston(m)) {
    const enabledCount = m.order.filter((i) => enabled(p, i - 1)).length;
    return (
      <>
        <b>{fmt(r.torque * 4 * Math.PI, 2)} J over 720° ÷ 4π radians</b>
        <p>
          {enabledCount} of {m.n} cylinders enabled at {p.throttle}% throttle.
          The single-zone cycle sums pressure work across the cylinders and
          subtracts modeled friction. A disabled cylinder still pumps air. The
          large reading is the cycle mean. The trace resolves individual pulses.
        </p>
      </>
    );
  }
  if (electric(m))
    return (
      <>
        <b>Electromagnetic torque − viscous drag</b>
        <p>
          {r.field?.drive ? (
            <>
              A surface magnet rotor produces torque from{" "}
              {fmt(r.field.drive.iq_A, 1)} A of q current and {p.pairs} pole
              pairs. Negative d current can extend the speed range.{" "}
            </>
          ) : m.kind === "induction" ? (
            <>
              A {p.freq} Hz supply and {fmt(r.field!.slip * 100, 2)}% slip
              determine air-gap power. The circuit omits the magnetizing
              branch.{" "}
            </>
          ) : (
            <>
              The motor constant times {fmt(r.current, 2)} A gives
              electromagnetic torque. Commutation is averaged.{" "}
            </>
          )}
          The air-gap illustration shows excitation alone.
        </p>
      </>
    );
  if (m.kind === "turboshaft")
    return (
      <>
        <b>Free turbine shaft power ÷ angular speed</b>
        <p>
          The turbine extracts {p.extract}% of available expansion through the
          modeled turbine efficiency and mechanical loss. Throttle sets a
          representative spool speed. The model omits a separately governed
          output shaft.
        </p>
      </>
    );
  if (r.steam)
    return (
      <>
        <b>Steam expansion work after mechanical losses</b>
        <p>
          At {p.boiler} bar supply pressure,{" "}
          {m.kind === "steamTurbine"
            ? "the turbine uses a prescribed speed characteristic."
            : "the enthalpy drop and mass per stroke determine mean torque. The cylinder trace distributes that work over a revolution."}{" "}
          Feed-pump power is accounted for separately.
        </p>
      </>
    );
  return (
    <>
      <b>Cycle work per radian − friction torque</b>
      <p>
        {m.kind === "stirling"
          ? "Helium shares one pressure across the hot and cold spaces. The drive subtracts a speed-dependent friction estimate."
          : "Each rotor contributes one power event per shaft revolution on average. Pressure work uses the modeled chamber volume. The main reading averages over the cycle."}
      </p>
    </>
  );
}

export function ShaftGuide({
  m,
  p,
  f,
  focus,
}: {
  m: Machine;
  p: Params;
  f: Frame;
  focus: ShaftReading;
}) {
  const { r } = f,
    held = f.heldRpm !== undefined;
  const speed = focus === "Speed",
    power = focus === "Power";
  const spool = m.kind === "turboshaft";
  const source =
    speed && !spool && (held || f.time === 0) ? "Prescribed" : "Calculated";
  return (
    <section className="readingGuide">
      <h3>
        <span>{source}</span>
        {focus} ·{" "}
        {speed
          ? fmt(r.rpm, 2) + " rpm"
          : power
            ? fmt(r.power / 1000, 2) + " kW"
            : fmt(r.torque, 2) + " N·m"}
      </h3>
      {speed ? (
        <p>
          {spool
            ? "The steady model estimates spool speed from the square root of throttle. The shaft has no bench brake."
            : held
              ? "The dynamometer imposes mean shaft speed and supplies or absorbs the required torque. The brake is disconnected."
              : "The free shaft starts at the initial speed. Shaft torque, opposing brake torque and rotating inertia determine its acceleration."}{" "}
          Playback rate changes the animation. Heating uses elapsed operating
          time.
        </p>
      ) : (
        <>
          {power ? (
            <>
              <b>
                {fmt(r.torque, 2)} N·m × {fmt(r.rpm * rpmRad, 2)} rad/s ÷ 1,000
              </b>
              <p>
                Shaft power uses torque times angular speed. The sign follows
                the direction of energy transfer. A stopped shaft can produce
                torque while delivering zero power.
              </p>
            </>
          ) : (
            torqueBasis(m, p, r)
          )}
          <small>
            {spool ? "Spool" : held ? "Imposed" : "Free"} speed ·{" "}
            {fmt(r.rpm, 2)} rpm · {fmt(r.rpm * rpmRad, 2)} rad/s
          </small>
        </>
      )}
    </section>
  );
}

export function PortGuide({ r, index }: { r: Result; index: number }) {
  const cycle = r.cylinders?.[index] ?? r.cycle;
  const end = cycle[(3 * (cycle.length - 1)) / 4];
  return (
    <p className="portGuide">
      <b>
        Calculated · Port {index + 1} ·{" "}
        {fmt(portTemperature(r, index) - 273.15, 1)} °C
      </b>
      The gas reaches {fmt(end.temp - 273.15, 1)} °C at the end of expansion.
      Blowdown toward {fmt(cycle.at(-1)!.pressure / 1000, 1)} kPa mixes early
      and late exhaust. The port model removes 10% of the temperature rise above
      the {fmt(cycle[0].temp - 273.15, 1)} °C intake. The crown stores heat
      separately.
    </p>
  );
}
