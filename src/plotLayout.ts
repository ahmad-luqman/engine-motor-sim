import { useLayoutEffect, useRef, useState } from "react";

// Size for the chart's own container, which may be a dialog or an
// embedded panel. Keep readable labels and enough room for touch targets.
export function usePlotLayout() {
  const ref = useRef<SVGSVGElement>(null);
  const [compact, set] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current!;
    const measure = () => set(el.clientWidth < 532);
    const observer = new ResizeObserver(measure);
    measure();
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return { ref, compact };
}
