import { runBatch, type Job } from "./batch";

self.onmessage = ({ data }: MessageEvent<Job>) => {
  try {
    self.postMessage({ result: runBatch(data) });
  } catch (err) {
    self.postMessage({
      error: err instanceof Error ? err.message : String(err),
    });
  }
};
