# Local solver API v1

[The TypeScript entry point](../src/sim/api.ts) runs every preset and Workshop bench without a browser. The [JSON adapter](../scripts/solver.ts) accepts one request as an argument or on standard input. Both run from this repository after `npm ci`. There is no network service.

## Try the marine collection

```sh
npm run --silent solver -- '{"version":1,"action":"list"}'
npm run --silent solver -- '{"version":1,"action":"describe","id":"ship-diesel"}'
npm run --silent solver -- '{"version":1,"action":"point","id":"nuclear-electric-ship","parameters":{"heat":10}}'
echo '{"version":1,"action":"sweep","id":"research-submersible","control":"ballast","values":[600,700,800]}' | npm run --silent solver
```

Read `points[0].readings["Survey endurance"]` for the first ballast setting. It contains a numeric `value` and a `unit` of hours. At 600 kg the endurance is 16.47 h. At 700 kg it reaches 22.43 h. Append a point’s `link` to the app URL to inspect its settings and animation.

For local TypeScript, import `solve` and use the action to select the return type.

```ts
import { solve } from "./src/sim/api";

for (const id of ["ship-diesel", "nuclear-electric-ship"]) {
  const result = solve({
    version: 1,
    action: "point",
    id,
    parameters: { rpm: 90, pitch: 90 },
  });
  const speed = result.point.readings["Ship speed"];
  console.log(id, speed.value.toFixed(3), speed.unit);
}
```

Both rows print 11.604 kn. Give the electric ship a 10 MW heat budget to see the drive constraint in `point.warning`.

## Contract

Every request carries the number `version: 1` and one action. Successful responses repeat both and include the existing `solver` revision. Pin the Git commit too when exact numerical reproducibility matters. Version 1 describes the data format. Model refinements may change the numbers.

| Action | Inputs besides version and action | Response fields |
| --- | --- | --- |
| `list` | None | `models` with id, kind, name and family |
| `describe` | `id` | `model`, `controls` and the preset operating `axis` key or null |
| `point` | `id`, optional `parameters` | `point` with validated parameters, link, readings, details, checks and warning |
| `sweep` | `id`, `control`, numeric `values`, optional fixed `parameters` | `control` and an array of full `points` in input order, including duplicates |

- A model id comes from `list`. Valid custom piston layouts also work. A control description includes its label, section, default, minimum, maximum, step, unit and option labels. Options use zero-based numeric indices. A null step permits continuous shaft speed. The existing validators also accept precise operating-map samples.
- Each request starts from model defaults. A held shaft defaults to half its maximum rpm, as in `bench point`. Use `mach` on aircraft, including the governed propeller. Use `rate` on the Newcomen pump. Preset piston engines accept a `cut` bit mask. A Workshop `rpm` control follows its own stated limits.
- Each reading contains `value` and `unit`. Preset keys are `rpm`, `torque`, `power`, `efficiency`, `input`, `fuel`, `thrust`, `heat` and `current`. Efficiency is a fraction. Model-specific quantities are in `details`. Workshop readings use the bench’s quantity names as keys, with the same units as the panel. The available readings can depend on the selected mode or operating point. Use keys and units instead of positional indices. Checks contain `claim`, `pass` and `detail`. Warnings describe modeled conditions such as a drive limit.
- A sweep varies one declared control. Give it only in `control`, with a nonempty array of values. Each sample is independent. For time integration, comparison experiments or a bench’s own plots, see the [existing CLI](../README.md#reproducible-runs).
- Unknown actions, versions, fields, parameters, out-of-range values and non-finite numbers raise an error. A bad sweep includes the one-based sample number and returns no partial results. The JSON adapter exits with status 1 and prints a JSON error to stderr. A successful call prints only JSON on stdout.

The [contract tests](../tests/api.test.ts) compare defaults and control endpoints with shared links, check SI units and both ship drives, and exercise stdin and error behaviour. Keep existing fields and units compatible within v1. Introduce a new version for breaking schema changes.
