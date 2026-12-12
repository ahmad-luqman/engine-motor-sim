import type { ComponentProps, CSSProperties } from "react";
import { clamp } from "./sim/common";

type Props = Omit<
  ComponentProps<"input">,
  "style" | "type" | "min" | "max" | "value"
> & {
  min: number;
  max: number;
  value: number;
};
export function Range(props: Props) {
  const { min, max, value } = props;
  const progress = max > min ? clamp((value - min) / (max - min)) : 0;
  return (
    <input
      type="range"
      {...props}
      style={{ "--progress": progress * 100 + "%" } as CSSProperties}
    />
  );
}
