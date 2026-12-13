# Roadmap implementation plan

The four priority experiments and the electric drive follow-up from the [roadmap](ROADMAP.md) are implemented. Each uses the same solver in the browser and the [command line](../README.md#reproducible-runs). The existing free bench, bare preset URLs and saved JSON remain available.

## Try the experiments

Run `npm ci` and `npm run dev` from the project root. The examples below use Vite’s default port. If Vite chooses a different one, open the printed address and choose **Experiments**.

| Open locally | What to look for | Inspect the result |
| --- | --- | --- |
| [Firing patterns](http://localhost:5173/#i4?v=1&d=1&cut=3&compare=i4&b.cut=9&rpm=3600&angle=405&view=Cutaway&overlay=Studio) | Both runs average 40.81 N·m. Only A has an 89.39 N·m half-order component. Use the port temperatures to identify the cut cylinders. | [Cutaway](firing.jpg) · [Tests](../tests/experiment.test.ts) |
| [Engine balance](http://localhost:5173/#custom-inline-petrol-0-1.2.3.4?v=1&d=1&lab=balance&rpm=3600&angle=0) | The 1 → 2 → 3 → 4 crank has a 406.98 N·m primary rocking moment. Switch to 1 → 3 → 4 → 2 and compare the moment and torque plots. | [Vectors](balance.jpg) · [Forces](../tests/balance.test.ts) · [Flywheel](../tests/flywheel.test.ts) |
| [Road load](http://localhost:5173/#i4?v=1&d=1&lab=road&throttle=100&wall=175&ratio=5&grade=4) | Ratio 8 reaches 80 km/h in 6.04 s on the 4% grade. Try a fixed trip for equal distances. Pin B before changing A’s cooling. | [Pull](road.jpg) · [Work and replay](../tests/road.test.ts) |
| [Operating map](http://localhost:5173/#i4?v=1&d=1&lab=map&throttle=100&wall=175&ratio=5&grade=4&trip=300&at=4) | Inspect a warm drive at 4 s. Of 2,541 grid cells, 273 lack positive shaft output. Compare observations at speeds reserved for testing. | [Overlay](operating-map.jpg) · [Grid](../tests/maps.test.ts) · [CSV guide](MAPS.md) |
| [Field weakening](http://localhost:5173/#pmsm?v=1&d=1&lab=drive&rpm=8000&weakening=1&winding=25&overlay=Field) | At 8,000 rpm and 25 °C the PM motor retains 68.57 N·m. The q-only drive is open and shaft drag contributes −10.05 N·m. | [Current limits](drive.jpg) · [Tests](../tests/drive.test.ts) |

## Implementation order

1. **Firing patterns.** Start with the two-cut round trip. Use a pinned defaults snapshot, checked controls and a common operating-axis definition. Add an imposed shaft speed, a shared angle, separate torque and synthesis scales, a guided diagnosis with thermal evidence and portable results. Exercise direct links, history, custom engines, older files, keyboard and phone layouts.
2. **Engine balance.** Resolve reciprocating reactions and moments from crank phase, bank, mass and spacing. Verify the inline-four, inline-six and opposed layouts. Check work, period and slow-speed behavior before applying 720° flywheel ripple to displayed motion.
3. **Road load.** Keep the brake as the default load. Integrate the locked-gear rolling start with a work balance, speed limits, repeatable time-stamped inputs and an equal-distance comparison. Check all four [reference pulls](ROADMAP-CHECKS.md#a-rolling-start) to 1%.
4. **Operating maps.** Share the grid solver between the CLI and a cancelable worker. Preserve unavailable regions, overlay the drive, restore individual operating points and check measured data separately. Verify the 273 masked inline-four cells and cross-check motor, fan and marine predictions.
5. **Follow-up physics.** Use the roadmap’s first follow-up, equal-inductance PM field weakening. Check the voltage and current limits, losses and continuity through base speed. Keep illustrative geometry separate from the electrical model.

## Reproduce the checks

With Node 22.13 or newer and the dependencies installed, run the same checks as the [CI workflow](../.github/workflows/check.yml).

```sh
npx playwright install chromium
export CHROME_CHANNEL=chromium
npm run check
npm run test:framing -- --dist
```

On Linux runners without a GPU, the workflow sets `LIBGL_ALWAYS_SOFTWARE=1` and runs both npm commands under `xvfb-run -a`. This gives Chromium a virtual display and Mesa software rendering. The tests use the same production app, graphics settings and camera checks.

The [browser tests](../tests/experiments.ts) load the packaged app under `/engine-motor-sim/`. They cover keyboard and narrow-screen interactions, links, saved experiments, chart exports, worker cancellation, the two road CSVs after replay and precise map selections. The [CLI tests](../tests/cli.test.ts) check the same reference points without a renderer. The [framing suite](../tests/framing.ts) checks 640 camera positions, including the shared experiments and all 36 presets.

The results above are predictions under the [model assumptions](PHYSICS.md). The [measurement tests](../tests/measurements.test.ts) use synthetic data to check the import, fit and held-out errors. An independent dataset is needed to assess physical accuracy. Public hosting, a distribution license and additional machine families remain separate decisions.
