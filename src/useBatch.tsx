import { useEffect, useRef, useState } from "react";
import type { BatchResult, Job } from "./sim/batch";

type Reply = { job: Job; result?: BatchResult; error?: string };
// A terminated worker cannot finish an obsolete grid in the background.
// Ignore queued messages too, even when a new job uses the same machine.
export function useBatch<T extends Job>(job: T | undefined) {
  const [reply, receive] = useState<Reply>();
  const [attempt, retry] = useState(0);
  const stop = useRef<() => void>(() => {});
  useEffect(() => {
    if (!job) {
      receive(undefined);
      return;
    }
    const current = job;
    let live = true;
    let worker: Worker | undefined;
    function close() {
      live = false;
      worker?.terminate();
    }
    function finish(data: Omit<Reply, "job">) {
      if (live) receive({ job: current, ...data });
      close();
    }
    stop.current = () => finish({ error: "Calculation canceled." });
    try {
      worker = new Worker(new URL("./sim/batch.worker.ts", import.meta.url), {
        type: "module",
      });
      worker.onmessage = (e) => finish(e.data);
      worker.onerror = (e) =>
        finish({ error: e.message || "Unable to start the calculation." });
      worker.postMessage(job);
    } catch (err) {
      finish({ error: String(err) });
    }
    return close;
  }, [job, attempt]);
  const active = reply?.job === job ? reply : undefined;
  const result = active?.result as
    Extract<BatchResult, { kind: T["kind"] }> | undefined;
  const status =
    !job || result ? null : (
      <div className="batchStatus" role="status">
        {active?.error ?? "Calculating…"}
        {active?.error ? (
          <button
            className="text"
            onClick={() => {
              receive(undefined);
              retry((v) => v + 1);
            }}
          >
            Recalculate
          </button>
        ) : (
          <button className="text" onClick={() => stop.current()}>
            Cancel
          </button>
        )}
      </div>
    );
  return { result, status };
}
