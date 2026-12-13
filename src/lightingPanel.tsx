import { Range } from "./range";
import { useEffect, useRef } from "react";
import { SunMedium, X, RotateCcw } from "lucide-react";
import {
  baseLight,
  lights,
  qualities,
  sections,
  type Lighting,
} from "./scene/lighting";
type Props = { light: Lighting; set: (v: Lighting) => void; close: () => void };
export function LightingPanel({ light, set, close }: Props) {
  const area = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const outside = (e: PointerEvent) => {
      if (
        !area.current?.contains(e.target as Node) &&
        !(e.target as HTMLElement).closest('[title="Lighting and quality"]')
      )
        close();
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [close]);
  const sliders = [
    ["ev", "Exposure", -1.5, 1.5, 0.05, light.ev.toFixed(2) + " EV"],
    ["rotation", "Light angle", -180, 180, 1, light.rotation + "°"],
  ] as const;
  return (
    <div className="lightingPanel" ref={area}>
      <div className="labHeader">
        <h2>
          <SunMedium />
          Lighting
        </h2>
        <button
          className="text"
          title="Reset lighting"
          onClick={() => set(baseLight)}
        >
          <RotateCcw />
          Reset
        </button>
        <button className="text" title="Close lighting" onClick={close}>
          <X />
        </button>
      </div>
      <div className="lightChoices">
        {lights.map((preset) => (
          <button
            key={preset}
            aria-pressed={preset === light.preset}
            onClick={() => set({ ...light, preset })}
          >
            {preset}
          </button>
        ))}
      </div>
      {sliders.map(([key, title, min, max, step, text]) => (
        <label key={key}>
          {title}
          <b>{text}</b>
          <Range
            aria-label={title}
            min={min}
            max={max}
            step={step}
            value={light[key]}
            onChange={(e) => set({ ...light, [key]: +e.target.value })}
          />
        </label>
      ))}
      <span>Render quality</span>
      <div className="lightChoices">
        {qualities.map((quality) => (
          <button
            key={quality}
            aria-pressed={quality === light.quality}
            onClick={() => set({ ...light, quality })}
          >
            {quality}
          </button>
        ))}
      </div>
      <span>Section plane</span>
      <div className="lightChoices">
        {sections.map((section) => (
          <button
            key={section}
            aria-pressed={section === light.section}
            title={
              section === "Off"
                ? "Show the whole machine"
                : "Cut across the " + section + " axis"
            }
            onClick={() => set({ ...light, section })}
          >
            {section}
          </button>
        ))}
      </div>
      {light.section !== "Off" && (
        <label>
          Section position
          <b>{light.cut}%</b>
          <Range
            aria-label="Section position"
            min={-95}
            max={95}
            step={1}
            value={light.cut}
            onChange={(e) => set({ ...light, cut: +e.target.value })}
          />
        </label>
      )}
    </div>
  );
}
