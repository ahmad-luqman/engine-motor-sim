import { useState, type CSSProperties } from "react";
import { Pause, Play, Download } from "lucide-react";
import { type Machine, type Params } from "./sim/catalog";
import { type Frame } from "./sim/bench";
import { annulus, fieldVector } from "./sim/field";
import { rad, mod, clamp } from "./sim/common";
import { csv, fmt } from "./widgets";

const at = (radius: number, angle: number) => [
  170 - radius * Math.sin(angle),
  170 - radius * Math.cos(angle),
];
const circle = Array.from({ length: 180 }, (_, i) => (Math.PI * i) / 90);
const north = "#ff713e",
  south = "#40bfff";
export function FieldLab({ m, p, f }: { m: Machine; p: Params; f: Frame }) {
  const [hold, freeze] = useState<Frame>(),
    snapshot = hold ?? f;
  const [angle, move] = useState(16),
    [fraction, depth] = useState(50);
  const field = annulus(m, p, snapshot),
    gap = field.stator - field.rotor,
    r = field.rotor + fraction * 0.01 * gap;
  const probe = fieldVector(field, r, angle * rad);
  const rows = [
    ["Radial field", probe.radial, "T", 4],
    ["Tangential field", probe.tangential * 1000, "mT", 3],
    ["Flux density", probe.magnitude, "T", 4],
    ["Energy density", probe.density / 1000, "kJ/m³", 2],
    ["Normal stress", probe.normalStress / 1000, "kPa", 2],
    ["Shear stress", probe.shearStress / 1000, "kPa", 3],
    ["Rotor speed", snapshot.r.rpm, "rpm", 0],
    ["Field speed", snapshot.r.field!.fieldRPM, "rpm", 0],
  ] as const;
  const [x, y] = at(84 + fraction * 0.37, angle * rad);
  const max = Math.max(0.001, field.peak);
  const positions = (p.pairs ?? 1) * 2;
  const visiblePoles = field.peak > 0 ? positions : 0;
  const exportMap = () =>
    csv(
      Array.from({ length: 360 }, (_, angle) => {
        const v = fieldVector(field, r, angle * rad);
        return {
          angle_deg: angle,
          radius_mm: r * 1000,
          radial_T: v.radial,
          tangential_T: v.tangential,
          flux_T: v.magnitude,
          energy_J_m3: v.density,
          normal_Pa: v.normalStress,
          shear_Pa: v.shearStress,
        };
      }),
      m.id + "-gap",
    );
  return (
    <div className="fieldLab">
      <div className="labHeader">
        <strong>
          {m.name} · {positions} poles
        </strong>
        <button className="text" onClick={() => freeze(hold ? undefined : f)}>
          {hold ? (
            <>
              <Play />
              Follow simulation
            </>
          ) : (
            <>
              <Pause />
              Hold sample
            </>
          )}
        </button>
        <button className="text" onClick={exportMap}>
          <Download />
          CSV
        </button>
      </div>
      <div className="mapBody">
        <div>
          <svg
            viewBox="0 0 340 340"
            role="img"
            aria-label="Air gap cross-section with field vectors. Drag to move the probe."
            onPointerDown={(event) =>
              event.currentTarget.setPointerCapture(event.pointerId)
            }
            onPointerMove={(e) => {
              if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
              const pos = new DOMPoint(e.clientX, e.clientY).matrixTransform(
                e.currentTarget.getScreenCTM()!.inverse(),
              );
              move(
                Math.floor(
                  mod(Math.atan2(170 - pos.x, 170 - pos.y) / rad, 360),
                ),
              );
              depth(
                Math.round(
                  100 * clamp((Math.hypot(pos.x - 170, pos.y - 170) - 84) / 37),
                ),
              );
            }}
          >
            <circle cx="170" cy="170" r="141" fill="#2b323e" stroke="#536175" />
            <circle cx="170" cy="170" r="123" fill="#111820" stroke="#6b737f" />
            <circle cx="170" cy="170" r="82" fill="#323b48" stroke="#657288" />
            {Array.from({ length: 48 }, (_, i) => (
              <path
                key={i}
                d="M170 31v13"
                stroke="#151a23"
                strokeWidth={5}
                transform={`rotate(${-i * 7.5} 170 170)`}
              />
            ))}
            <g transform={`rotate(${-snapshot.angle} 170 170)`}>
              <circle
                cx="170"
                cy="170"
                r="56"
                fill="#232a34"
                stroke="#536170"
              />
              {Array.from({ length: 8 }, (_, i) => (
                <circle
                  key={i}
                  cx="170"
                  cy="128"
                  r="6"
                  fill="#15191f"
                  stroke="#606874"
                  transform={`rotate(${i * 45} 170 170)`}
                />
              ))}
              <circle
                cx="170"
                cy="170"
                r="21"
                fill="#454f5e"
                stroke="#a2afbf"
              />
              <path
                d="M170 135v-24l-5 8h10l-5 -8"
                fill="#e2ebf5"
                stroke="#e2ebf5"
                strokeWidth="2"
              />
            </g>
            <text x="170" y="174" fill="#e1e7ef" textAnchor="middle">
              {Math.floor(mod(snapshot.angle, 360))}°
            </text>
            <g transform={`rotate(${-snapshot.fieldAngle} 170 170)`}>
              {circle.map((a, i) => {
                const v = fieldVector({ ...field, phase: 0 }, r, a);
                const mag = clamp(v.magnitude / max),
                  sign = field.outerSource ? -1 : 1;
                return (
                  <g key={i} transform={`rotate(${-2 * i} 170 170)`}>
                    <path
                      d="M170 49v37"
                      stroke={sign * v.radial >= 0 ? north : south}
                      opacity={visiblePoles ? 0.095 + 0.69 * mag : 0}
                      strokeWidth="4.4"
                    />
                    {i % 5 === 0 && mag > 0.045 && (
                      <g
                        transform={`translate(170 67.5) rotate(${-Math.atan2(v.tangential, v.radial) / rad}) scale(${0.45 + 0.55 * mag})`}
                      >
                        <path
                          d="M0 12v-21M-3 -6l3 -6 3 6"
                          fill="none"
                          stroke="#fff"
                          strokeWidth="1.7"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </g>
                    )}
                  </g>
                );
              })}
              {Array.from({ length: visiblePoles }, (_, i) => {
                const [x, y] = at(
                  field.outerSource ? 132 : 71,
                  (i * 2 * Math.PI) / positions,
                );
                return (
                  <circle
                    key={i}
                    cx={x}
                    cy={y}
                    r={7}
                    fill={i % 2 ? south : north}
                  />
                );
              })}
            </g>
            {Array.from({ length: visiblePoles }, (_, i) => {
              const [x, y] = at(
                field.outerSource ? 132 : 71,
                (i * 2 * Math.PI) / positions + field.phase,
              );
              return (
                <text
                  key={i}
                  x={x}
                  y={y + 3.25}
                  textAnchor="middle"
                  fill="#161a20"
                  fontWeight="700"
                >
                  {i % 2 ? "S" : "N"}
                </text>
              );
            })}
            {[0, 90, 180, 270].map((a) => {
              const [x, y] = at(155, a * rad);
              return (
                <text
                  key={a}
                  fill="#b8c0cd"
                  textAnchor="middle"
                  x={x}
                  y={y + 4}
                >
                  {a}°
                </text>
              );
            })}
            <path
              strokeDasharray="3,4"
              stroke="#fff"
              d={`M${at(23, angle * rad).join(" ")}L${x} ${y}`}
            />
            <circle
              cx={x}
              cy={y}
              r="6"
              stroke="#12171c"
              strokeWidth="2"
              fill="#fff"
            />
          </svg>
          <div className="mapKey">
            {visiblePoles ? (
              <>
                <span style={{ color: north }}>● North</span>
                <span style={{ color: south }}>● South</span>
              </>
            ) : (
              <span>No excitation</span>
            )}
            <span>○ Probe</span>
          </div>
        </div>
        <div className="probeControls">
          <dl className="scienceRows">
            {rows.map(([key, value, unit, d]) => (
              <div key={key}>
                <dt>{key}</dt>
                <dd>
                  {fmt(value, d)} <small>{unit}</small>
                </dd>
              </div>
            ))}
          </dl>
          <label>
            Probe angle <b>{angle}°</b>
          </label>
          <input
            aria-label="Probe angle"
            type="range"
            min="0"
            max="359"
            value={angle}
            style={{ "--progress": angle / 3.59 + "%" } as CSSProperties}
            onChange={(e) => move(+e.target.value)}
          />
          <label>
            From rotor <b>{fmt(fraction * 0.01 * gap * 1000, 3)} mm</b>
          </label>
          <input
            aria-label="Distance from rotor"
            type="range"
            min="0"
            max="100"
            value={fraction}
            style={{ "--progress": fraction + "%" } as CSSProperties}
            onChange={(e) => depth(+e.target.value)}
          />
        </div>
      </div>
      <p>
        Drag the white probe to sample the radial and tangential field. The
        arrows follow the field direction. The grey rotor pointer follows shaft
        angle. The gap is enlarged for clarity.
      </p>
      <p>
        Analytical excitation field for a smooth 50 mm rotor radius and{" "}
        {fmt(gap * 1000, 2)} mm gap. One spatial harmonic, ideal return iron and
        no armature reaction. Local Maxwell stresses exclude load torque.
      </p>
    </div>
  );
}
