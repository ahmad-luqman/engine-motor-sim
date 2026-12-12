import { spawnSync } from "node:child_process";
import { strict as assert } from "node:assert";
import { test } from "node:test";
function run(...args: string[]) {
  return spawnSync(
    process.execPath,
    ["--import", "tsx", "scripts/bench.ts", ...args],
    { encoding: "utf8" },
  );
}
test("headless bench uses the requested operating point and refuses unknown keys", () => {
  const { stdout, status } = run("point", "i4", "rpm=3300", "throttle=80");
  assert.equal(status, 0);
  const point = JSON.parse(stdout);
  assert.equal(point.rpm, 3300);
  assert.equal(point.parameters.throttle, 80);
  assert.equal(run("point", "i4", "typo=1").status, 1);
});
test("sweep and chamber CSV have stable sampling and no log lines", () => {
  const sweep = run("sweep", "fan").stdout.trim().split("\n");
  assert.equal(sweep.length, 122);
  assert.equal(sweep[0], "x,torque,power,efficiency,fuel,thrust,rpm");
  assert.equal(run("cycle", "r2").stdout.trim().split("\n").length, 1081);
});
