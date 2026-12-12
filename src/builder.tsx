import { useState } from "react";
import { ArrowRight } from "lucide-react";
import {
  counts,
  customMachine,
  defaults,
  displacement,
  piston,
  type Layout,
  type Machine,
  type Params,
} from "./sim/catalog";
import { combustion } from "./sim/thermal";
import { fmt } from "./widgets";
export function Builder({
  base,
  params,
  choose,
}: {
  base: Machine;
  params: Params;
  choose: (m: Machine, p: Params) => void;
}) {
  const start = piston(base) && base.kind !== "prop";
  const [layout, arrange] = useState<Layout>(start ? base.layout : "inline");
  const [diesel, ignite] = useState(base.kind === "diesel");
  const [n, count] = useState(start ? base.n : 4);
  const [angle, tilt] = useState(
    base.layout === "V" ? (base.angle ?? (base.n === 8 ? 90 : 60)) : 90,
  );
  const [order, fire] = useState(start ? base.order.join(" ") : "1 3 4 2");
  const [bore, resize] = useState(start ? params.bore : 86),
    [stroke, travel] = useState(start ? params.stroke : 86);
  const sequence = order
    .trim()
    .split(/[\s,–-]+/)
    .map(Number);
  const model =
    sequence.length === n && bore > 0 && stroke > 0
      ? customMachine(layout, diesel ? "diesel" : "petrol", sequence, angle)
      : undefined;
  const p: Params = model ? { ...defaults(model), bore, stroke } : {};
  function changeN(k: number) {
    count(k);
    fire(Array.from({ length: k }, (_, i) => i + 1).join(" "));
  }
  return (
    <form
      className="builder"
      onSubmit={(e) => {
        e.preventDefault();
        if (model) choose(model, p);
      }}
    >
      <label className="option">
        Configuration
        <select
          value={layout}
          onChange={(e) => {
            const next = e.target.value as Layout;
            arrange(next);
            if (!counts[next].includes(n)) changeN(4);
          }}
        >
          <option value="inline">Inline</option>
          <option value="V">V engine</option>
          <option value="boxer">Flat</option>
        </select>
      </label>
      <label className="option">
        Cycle
        <select
          value={Number(diesel)}
          onChange={(e) => ignite(!!+e.target.value)}
        >
          <option value={0}>Spark ignition</option>
          <option value={1}>Diesel</option>
        </select>
      </label>
      <label className="option">
        Cylinders
        <select value={n} onChange={(e) => changeN(+e.target.value)}>
          {counts[layout].map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
      </label>
      {layout === "V" && (
        <label className="option">
          Bank angle (°)
          <input
            type="number"
            value={angle}
            min={45}
            max={120}
            onChange={(e) => tilt(+e.target.value)}
          />
        </label>
      )}
      <label className="option">
        Bore (mm)
        <input
          type="number"
          min={55}
          max={135}
          value={bore}
          onChange={(e) => resize(+e.target.value)}
        />
      </label>
      <label className="option">
        Stroke (mm)
        <input
          type="number"
          min={45}
          max={130}
          value={stroke}
          onChange={(e) => travel(+e.target.value)}
        />
      </label>
      <label>
        Firing order
        <input
          required
          maxLength={60}
          value={order}
          onChange={(e) => fire(e.target.value)}
        />
      </label>
      {model ? (
        <>
          <strong>
            {fmt(displacement(model, p), 2)} L · {fmt(720 / n, 0)}° intervals ·{" "}
            {fmt(combustion(model, p, 2400).power / 1000)} kW at 2,400 rpm
          </strong>
          <p>
            Preview at default throttle. Each cylinder has an independently
            phased crank throw. The model assumes even firing and does not check
            mechanical balance or interference.
          </p>
        </>
      ) : (
        <p>
          Enter each cylinder number from 1 to {n} once, separated by spaces. V
          angles range from 45° to 120°.
        </p>
      )}
      <button className="primary" disabled={!model}>
        Load on bench
        <ArrowRight />
      </button>
    </form>
  );
}
