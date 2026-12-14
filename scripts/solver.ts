import { readFileSync } from "node:fs";
import { solve } from "../src/sim/api";

// One JSON request on stdin or as a single argument. Keep stdout machine
// readable and leave the existing human-facing bench commands unchanged.
try {
  if (process.argv.length > 3) throw Error("Supply one JSON request.");
  const request = JSON.parse(process.argv[2] ?? readFileSync(0, "utf8"));
  console.log(JSON.stringify(solve(request)));
} catch (error) {
  console.error(
    JSON.stringify({
      version: 1,
      error: error instanceof Error ? error.message : String(error),
    }),
  );
  process.exitCode = 1;
}
