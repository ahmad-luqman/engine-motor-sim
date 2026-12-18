import { strict as assert } from "node:assert";
import { readFile } from "node:fs/promises";
import { actionTimeout, withChrome } from "../scripts/chrome";
import { getMachine, machines } from "../src/sim/catalog";
import {
  decodeExperiment,
  encodeExperiment,
  firingExample,
  preset,
} from "../src/sim/experiment";
import { driveSweep } from "../src/sim/driveSweep";
import { startGuide } from "../src/sim/activities";
import { mapLesson } from "../src/sim/lessons";
import { operatingMap } from "../src/sim/maps";
import { mapWidth } from "../src/sim/mapSpec";
import { firingComparison, firingTable } from "../src/sim/firing";

await withChrome(async (browser, base) => {
  if (process.argv.includes("--subpath"))
    assert.ok(base.endsWith("/torquelab/"));
  const page = await browser.newPage({
    // The offline suite covers the service worker. Here it would serve the
    // real batch worker from its cache and bypass a stubbed route.
    serviceWorkers: "block",
    viewport: { width: 1280, height: 820 },
  });
  const errors: string[] = [];
  page.setDefaultTimeout(actionTimeout);
  page.on("pageerror", (err) => errors.push(err.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("response", (res) => {
    if (!res.ok() && res.status() !== 304)
      errors.push(res.url() + " " + res.status());
  });
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const title = (name: string) => page.getByTitle(name, { exact: true });
  const text = (s: string) => page.locator(s).innerText();
  const download = async (action: () => Promise<unknown>) => {
    const [file] = await Promise.all([page.waitForEvent("download"), action()]);
    return readFile(await file.path(), "utf8");
  };
  const check = async () => {
    assert.deepEqual(errors, []);
    assert.doesNotMatch(await text("body"), /NaN|Infinity|undefined/);
    const overflow = await page.evaluate(() =>
      [
        document.documentElement,
        ...document.querySelectorAll("dialog,.page,.scroll,.tracePlot"),
      ].map((s) => s.scrollWidth - s.clientWidth),
    );
    assert.ok(Math.max(...overflow) <= 1, "overflow " + overflow);
  };
  const clearPlayback = async (width: number, height: number) => {
    await page.setViewportSize({ width, height });
    const overlaps = await page.evaluate(() => {
      const a = document.querySelector(".playback")!.getBoundingClientRect();
      return Array.from(document.querySelectorAll(".tools,.status,.liveProbe"))
        .filter((el) => {
          const b = el.getBoundingClientRect();
          return (
            Math.min(a.right, b.right) > Math.max(a.left, b.left) + 1 &&
            Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top) + 1
          );
        })
        .map((el) => el.className);
    });
    assert.deepEqual(overlaps, [], "Playback overlaps at " + width);
  };
  await page.goto(base + firingExample);
  await page.locator(".means").waitFor();
  assert.equal(await page.locator("canvas").count(), 1);
  assert.equal(await page.getByLabel("Shaft angle").inputValue(), "405");
  assert.match(await text(".status"), /Paused.*3,600 rpm/s);
  assert.match(
    await text(".means"),
    /40\.81 N·m.*15\.38 kW.*40\.81 N·m.*15\.38 kW/s,
  );
  assert.equal(await title("Enable sound").count(), 1);
  const e = decodeExperiment(firingExample);
  const expected = firingComparison(e.a, e.b!, e.rpm!);
  const csv = await download(() => button("CSV").click());
  assert.equal(csv.split("\n").length, 721);
  const rows = firingTable(expected);
  csv
    .split("\n")
    .slice(1)
    .forEach((row, i) => {
      const nums = row.split(",").map(Number);
      Object.values(rows[i]).forEach((v, j) =>
        assert.ok(Math.abs(v - nums[j]) < 1e-7, "pulse " + i),
      );
    });
  const svg = await download(() => title("Download chart as SVG").click());
  assert.match(svg, /torquelab-1/);
  assert.equal(svg.split("<polyline").length, 3);
  await button("Dyno curves").click();
  const sweep = (await download(() => button("CSV").click()))
    .split("\n")
    .slice(1);
  assert.equal(sweep.length, 121);
  for (const [i, row] of sweep.entries()) {
    const [x, a, b, p, q] = row.split(",").map(Number);
    assert.equal(x, expected.curves[0][i].x);
    assert.equal(a, b);
    assert.equal(p, q);
    assert.ok(Math.abs(a - expected.curves[0][i].torque) < 1e-7);
  }
  await button("Torque pulses").click();
  await page.getByLabel("Comparison angle").press("ArrowRight");
  assert.equal(await page.getByLabel("Shaft angle").inputValue(), "406");
  await button("View B").press("Enter");
  assert.equal(await page.getByLabel("Comparison angle").inputValue(), "406");
  await button("Orders").press("Enter");
  assert.match(await text(".orderGrid"), /89\.39/);
  await button("Synth pulses").click();
  assert.doesNotMatch(await text(".orderGrid"), /89\.39/);
  await button("Diagnose").click();
  await button("Predict A").press("Enter");
  await button("Inspect A in Thermal").press("Enter");
  assert.equal(await title("Thermal").getAttribute("aria-pressed"), "true");
  await page.locator(".portGrid button").nth(0).press("Enter");
  assert.match(
    await text(".portGuide"),
    /Calculated · Port 1 · 37.0 °C.*expansion.*kPa/s,
  );
  await page.locator(".portGrid button").nth(1).press("Enter");
  await button("Check evidence").press("Enter");
  assert.match(await text(".labSide"), /Ports 1 and 2 are cold/);
  await title("Explain torque for A").click();
  assert.match(
    await text(".readingGuide"),
    /Calculated.*40.81 N·m.*2 of 4 cylinders.*Imposed speed/s,
  );
  await title("Close").click();
  await title("Explain power for B").click();
  assert.match(await text(".readingGuide"), /15.38 kW.*rad\/s/s);
  await title("Close").click();
  await button("View B").click();
  const report = JSON.parse(await download(() => button("Report").click()));
  assert.equal(report.experiment.active, "b");
  assert.equal(report.results[1].cursor.x, 406);
  await button("Share").click();
  const url = await page.locator(".shareExperiment input").inputValue();
  assert.ok(url.startsWith(base + "#"));
  await button("Save experiment locally").click();
  await page.locator("form input").fill("Both cuts");
  await button("Save locally").click();
  const json = JSON.parse(
    await download(() => title("Export setup JSON").click()),
  );
  assert.equal(json.link, new URL(url).hash);
  await title("Close").click();
  await button("Listen to B").click();
  await button("Mute").click();
  await check();
  await page.goto(url);
  await page
    .locator(".runs button")
    .last()
    .and(page.locator('[aria-pressed="true"]'))
    .waitFor();
  assert.equal(await page.getByLabel("Comparison angle").inputValue(), "406");
  await title("Leave comparison").click();
  await button("Free shaft").click();
  await title("Play").click();
  await page
    .locator(".metric strong")
    .first()
    .filter({ hasNotText: "3,600" })
    .waitFor();
  await title("Pause").press("Enter");
  await button("Hold speed").click();
  await title("Edit Imposed speed").click();
  await page.locator('input[type="number"]').fill("3600");
  await page.keyboard.press("Enter");
  await title("Restart").click();
  assert.equal(
    await page.locator(".metric strong").first().innerText(),
    "3,600",
  );
  await page.goBack();
  await page.locator(".labSide").waitFor();
  assert.equal(await page.getByLabel("Comparison angle").inputValue(), "406");
  await page.goBack();
  await page.locator('[title="Studio"][aria-pressed=true]').waitFor();
  assert.equal(await page.getByLabel("Comparison angle").inputValue(), "405");
  await page.setViewportSize({ width: 360, height: 812 });
  await button("Predict B").click();
  await button("Inspect A in Thermal").click();
  await page.locator(".portGrid button").nth(0).click();
  await page.locator(".portGrid button").nth(1).click();
  await button("Check evidence").click();
  assert.match(await text(".labSide"), /Revisit your first prediction/);
  await check();
  await button("Orders").click();
  await check();
  await button("Tune A").click();
  await title("Enable cylinder 1").click();
  assert.doesNotMatch(await text(".labSide"), /match at all 121/);
  await page.goto(base + "#i4?v=1&d=1&boost=120");
  await page.getByText("Invalid experiment").waitFor();
  assert.match(await text("dialog"), /0–1.5 bar/);
  await title("Close").click();
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto(base + "#i4?v=1&d=1&rpm=3600");
  await page.locator(".metric").nth(0).click();
  assert.match(await text(".readingGuide"), /Prescribed.*3,600.00 rpm/s);
  await title("Close").click();
  await page.locator(".metric").nth(1).click();
  assert.match(await text(".readingGuide"), /Calculated.*Torque.*720°/s);
  await button("Pressure–volume").click();
  // The same volume occurs on both branches. Click the actual rendered
  // samples and verify that pressure disambiguates compression and expansion.
  const cyclePath = page.locator(".cycle polyline");
  await cyclePath.scrollIntoViewIfNeeded();
  for (const expected of [330, 390]) {
    const at = await cyclePath.evaluate((line, i) => {
      const svg = line as SVGPolylineElement;
      const point = svg.points.getItem(i).matrixTransform(svg.getScreenCTM()!);
      return { x: point.x, y: point.y };
    }, expected);
    await page.mouse.click(at.x, at.y);
    assert.ok(
      Math.abs(
        Number(await page.getByLabel("Reading angle").inputValue()) - expected,
      ) <= 1,
    );
  }
  await page.getByLabel("Reading angle").press("End");
  await button("View angle in 3D").click();
  assert.equal(await page.getByLabel("Shaft angle").inputValue(), "719");
  await page.locator(".metric").nth(2).click();
  await page.setViewportSize({ width: 360, height: 812 });
  await check();
  await title("Close").click();
  await button("Physics").click();
  await page.getByText("Cylinder temperatures", { exact: true }).click();
  await title("Explain exhaust port 1").press("Enter");
  assert.match(await text(".portGuide"), /Calculated.*intake/s);
  await check();
  await page.setViewportSize({ width: 1024, height: 768 });
  console.log(
    "Verified calculated and imposed readings, both PV branches, port inputs and 3D phase",
  );
  await page.goto(base + "#i4");
  await button("Experiments").click();
  await page.getByText("Engine balance", { exact: true }).click();
  // The crank change is the test of a prediction made first.
  assert.equal(await button("Try 1 → 2 → 3 → 4").count(), 0);
  await button("A rocking moment appears").click();
  await button("Try 1 → 2 → 3 → 4").click();
  assert.match(
    await text(".predict [role=status]"),
    /Yes\..*pair cylinders 1 and 4, 2 and 3.*pairs 1 and 3, 2 and 4.*from 0 to 407 N·m/s,
  );
  assert.match(await text(".means"), /407.0 N·m/);
  // After the test the ordinary crank toggle returns.
  assert.equal(await button("Try 1 → 3 → 4 → 2").count(), 1);
  await button("Torque").click();
  await page.getByLabel("Balance angle").press("End");
  assert.equal(await page.getByLabel("Shaft angle").inputValue(), "719");
  await button("Ripple").click();
  await button("Tune crank").click();
  await page.getByLabel("Rotating pin mass").fill("220");
  await page.getByLabel("Counterweight mass").fill("190");
  await page.getByLabel("Counterweight radius").fill("42");
  await page.getByLabel("Rod length").press("ArrowRight");
  await title("Cut fuel to cylinder 2").click();
  await button("Share").click();
  const balanced = await page.locator(".shareExperiment input").inputValue();
  const input = decodeExperiment(new URL(balanced).hash);
  assert.equal(input.a.id, "custom-inline-petrol-0-1.2.3.4");
  assert.equal(input.a.p.cut, 2);
  assert.equal(input.a.p.rod, 146);
  assert.deepEqual(input.weights, { pinMass: 220, cwMass: 190, cwRadius: 42 });
  assert.equal(input.lab, "balance");
  await title("Close").click();
  await page.goto(balanced);
  await page.locator(".vectorPlots").waitFor();
  const csvBalance = await download(() => button("CSV").click());
  assert.equal(csvBalance.split("\n").length, 721);
  assert.match(csvBalance, /primary_My_Nm/);
  assert.match(csvBalance, /rotating_Mz_Nm/);
  assert.match(await text(".labSide"), /190 g counterweight at 42 mm/);
  await page.setViewportSize({ width: 360, height: 812 });
  await check();
  await page.goto(base + "#v12?v=1&d=1&lab=balance&rpm=7800");
  await button("Tune crank").click();
  await page.getByLabel("Balance firing order").fill("1 2");
  assert.match(await text(".labSide"), /Use each number from 1 to 12 once/);
  assert.equal(await button("Apply order").count(), 0);
  assert.match(await text(".labSide"), /lower speed.*7,200 rpm/s);
  await page.getByLabel("Bank angle").press("ArrowRight");
  assert.match(await text(".status"), /7,200 rpm/);
  await button("Share").click();
  const customV12 = decodeExperiment(
    new URL(await page.locator(".shareExperiment input").inputValue()).hash,
  );
  assert.equal(customV12.rpm, 7200);
  assert.equal(getMachine(customV12.a.id).n, 12);
  await title("Close").click();
  await page.goto(base + "#v6?v=1&d=1&lab=balance&rpm=3400");
  await button("Tune crank").click();
  await page.getByLabel("Bank angle").press("ArrowRight");
  assert.equal(await page.getByLabel("Bank angle").inputValue(), "61");
  await check();
  await page.setViewportSize({ width: 1024, height: 768 });
  console.log("Verified balance plots, bank angle and custom crank links");
  await page.goto(base + "#i4?v=1&d=1&lab=road&throttle=100&wall=175");
  await page.locator(".runResults").waitFor();
  assert.match(await text(".runResults"), /7.33 s.*21.92 g.*5.05 s.*23.62 g/s);
  await button("4% uphill").click();
  await page.getByText("28.32 g", { exact: true }).waitFor();
  assert.match(await text(".runResults"), /9.76 s.*29.22 g.*6.04 s.*28.32 g/s);
  const roadCsv = await download(() => title("Download road CSV").click());
  const roadRows = roadCsv.split("\n"),
    keys = roadRows[0].split(",");
  const last = roadRows.at(-1)!.split(",").map(Number);
  assert.ok(Math.abs(last[keys.indexOf("residual_J")]) < 1e-6);
  assert.equal(last[keys.indexOf("time_s")].toFixed(2), "9.76");
  assert.equal(last[keys.indexOf("fuel_g")].toFixed(2), "29.22");
  await page.getByLabel("Replay rate").selectOption("4");
  await button("Play replay").click();
  await page
    .getByLabel("Road time")
    .and(page.locator(':not([value="0"])'))
    .waitFor();
  await page.getByLabel("Road time").press("End");
  await button("Forces").click();
  await page.getByText("Energy balance · A", { exact: true }).click();
  await check();
  await button("Fixed trip").click();
  await page.getByText("41.11 g", { exact: true }).waitFor();
  assert.match(await text(".runResults"), /300.0 m.*52.03 g.*300.0 m/s);
  const original = await download(() => title("Download road CSV").click());
  const referenceCSV = () =>
    download(() => title("Download reference CSV").click());
  await button("Pin A as B").click();
  await button("Timed edits (0)").click();
  await button("Add timed edit").click();
  await page.locator(".runResults").waitFor();
  const replay = await download(() => title("Export road replay").click());
  const record = JSON.parse(replay);
  assert.equal(record.inputs.wall, 175);
  assert.equal(record.inputs.edits[0].time_s, 2);
  assert.equal(record.reference.plan.wall, 175);
  assert.equal(record.reference.plan.edits.length, 0);
  assert.deepEqual(decodeExperiment(record.link).reference, record.reference);
  assert.equal(await referenceCSV(), original);
  const after = await download(() => title("Download road CSV").click());
  assert.notEqual(after, original);
  await page.goto(base + "#i4");
  await button("My setups").click();
  await page.locator(".import input").setInputFiles({
    name: "replay.json",
    mimeType: "application/json",
    buffer: Buffer.from(replay),
  });
  await page
    .locator(".savedList")
    .getByText(/Road replay/)
    .click();
  await page.locator(".runResults").waitFor();
  assert.equal(await download(() => title("Download road CSV").click()), after);
  assert.equal(await referenceCSV(), original);
  await page.setViewportSize({ width: 320, height: 720 });
  await check();
  const clearance = await title("Export road replay").evaluate(
    (el) =>
      el.getBoundingClientRect().left -
      document.querySelector(".machine")!.getBoundingClientRect().right,
  );
  assert.ok(clearance >= 4, "Road export overlaps the machine selector");
  await page.setViewportSize({ width: 360, height: 812 });
  await check();
  await button("View map").click();
  await page.locator(".mapPlot").waitFor();
  await button("Road load").click();
  await page.locator(".runResults").waitFor();
  assert.equal(await referenceCSV(), original);
  await button("Unpin B").click();
  await button("Pin A as B").waitFor();
  assert.notEqual(await referenceCSV(), original);
  await page.getByLabel("Overall ratio").press("End");
  await page.getByText(/exceed rated shaft speed/).waitFor();
  await check();
  await button("Ratio 5").click();
  await page.getByLabel("Initial throttle").press("Home");
  await page.goto(base + "#i4?v=1&d=1&lab=road&cut=15");
  await page.locator(".failed").first().waitFor();
  assert.match(await text(".runResults"), /cannot overcome/);
  await check();
  await button("Simulator").click();
  await page.locator(".telemetry").waitFor();
  await page.setViewportSize({ width: 1024, height: 768 });
  // The road guide asks about a hill after showing the level pull.
  await page.goto(base + encodeExperiment(startGuide("road")));
  await page.locator(".predict").waitFor();
  assert.match(await text(".predict"), /On the level road.*ratio 5\.0/s);
  await button("Ratio 8.0 uses less").click();
  await button("Set a 6% grade").click();
  const verdict = await text(".predict [role=status]");
  assert.match(
    verdict,
    /Yes\..*in ratio 5\.0.*in ratio 8\.0.*ratio 8\.0, spins the engine faster/s,
  );
  // Swapping gears afterwards cannot relabel the frozen verdict.
  await title("Use comparison gear").click();
  await page.locator(".runResults").waitFor();
  assert.equal(await text(".predict [role=status]"), verdict);
  assert.match(await text(".roadPage, .trialPage"), /6\.0% grade/);
  await check();
  // The map guide compares two cells that make the same power.
  await page.goto(base + encodeExperiment(startGuide("map")));
  await page.locator(".predict").waitFor();
  await page.getByRole("button", { name: /rpm at 100% throttle/ }).click();
  await button("Inspect both cells").click();
  assert.match(
    await text(".predict [role=status]"),
    /Yes\..*g\/kWh.*% more fuel for the same power/s,
  );
  await button("Inspect the slow cell").click();
  const mapGuide = startGuide("map");
  const slowCell = mapLesson(
    operatingMap(getMachine(mapGuide.a.id), mapGuide.a.p),
  )!.slow;
  // The inspector's sliders hold the slow cell's column and row.
  assert.equal(
    Number(await page.getByLabel("Map speed").inputValue()),
    slowCell.index % mapWidth,
  );
  assert.equal(
    Number(await page.getByLabel("Map Throttle").inputValue()),
    Math.floor(slowCell.index / mapWidth),
  );
  await check();
  console.log(
    "Verified rolling pulls, cruise, edits, pinned A/B replay, map return and road limits",
  );
  // Keep the first worker pending so cancellation is deterministic even on
  // a fast machine. Recalculate fetches the real, built worker.
  await page.route(
    "**/*batch.worker*",
    (route) =>
      route.fulfill({
        contentType: "text/javascript",
        body: "self.onmessage=()=>{}",
      }),
    { times: 1 },
  );
  await page.goto(base + "#i4?v=1&d=1&lab=map&cell=1633");
  await button("Cancel").click();
  assert.match(await text(".batchStatus"), /canceled/);
  await button("Recalculate").click();
  await page.locator(".mapPlot").waitFor();
  assert.match(await text(".mapFrame p"), /273 of 2,541/);
  assert.match(
    await text(".mapSide"),
    /3,600.00 rpm.*65 %.*g\/kWh.*Local sensitivity/s,
  );
  await check();
  const grid = (await download(() => title("Download map CSV").click())).split(
    "\n",
  );
  const bsfc = grid[0].split(",").indexOf("bsfc_g_kWh");
  assert.equal(grid.length, 2542);
  assert.equal(
    grid.slice(1).filter((row) => row.split(",")[bsfc] === "").length,
    273,
  );
  const template = await download(() => button("CSV template").click());
  assert.equal(
    template,
    "machine,rpm,throttle_pct,bsfc_g_kWh,conditions,source,split\n",
  );
  const observations =
    template +
    [
      'i4,2142.5,70,290,"25 °C, 101 kPa",Synthetic A,fit',
      "i4,3180,75,265,25 °C,Synthetic B,test",
      "i4,3600,75,270,25 °C,Synthetic C,test",
    ].join("\n");
  const importCsv = (data: string) =>
    page.getByLabel("Import measurements").setInputFiles({
      name: "synthetic.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(data),
    });
  await importCsv(observations.replace("3180", "2142.5"));
  await page.getByText(/Keep each speed/).waitFor();
  await importCsv(observations);
  await page.locator(".validation").waitFor();
  assert.equal(await page.locator(".mapPlot circle").count(), 5);
  assert.match(await text(".sampleTable"), /Synthetic A · 25 °C, 101 kPa/);
  await button("Learn").click();
  await button("Return to Operating map").click();
  await page.locator(".validation").waitFor();
  assert.match(await text(".sampleTable"), /Synthetic A · 25 °C, 101 kPa/);
  const fit = JSON.parse(
    await download(() => button("Comparison JSON").click()),
  );
  assert.equal(fit.test, 2);
  assert.ok(Math.abs(fit.rows[0].scaled - 290) < 1e-10);
  assert.equal(fit.rows[0].x, 2142.5);
  assert.equal(fit.rows[2].heldOut, true);
  await page.setViewportSize({ width: 360, height: 812 });
  await check();
  await button("Share").click();
  assert.doesNotMatch(
    await page.locator(".shareExperiment input").inputValue(),
    /Synthetic|2142/,
  );
  await title("Close").click();
  await button("Clear data").click();
  assert.equal(await page.locator(".validation").count(), 0);
  assert.equal(await page.locator(".mapPlot circle").count(), 2);
  await page.setViewportSize({ width: 1024, height: 768 });
  console.log(
    "Verified measurement template, split validation, held-out results and local import",
  );
  await page.getByLabel("Map speed").press("Home");
  assert.match(await text(".cellResult"), /No positive shaft output/);
  await page.locator(".mapPlot").click();
  assert.equal(await page.getByLabel("Map Throttle").inputValue(), "9");
  await page.getByLabel("Map speed").press("End");
  await page.getByLabel("Map Throttle").press("End");
  await button("Contours").click();
  await button("Torque axis").click();
  assert.match(await text(".mapFrame p"), /unique torque/);
  await button("Share").click();
  const shareMap = decodeExperiment(
    new URL(await page.locator(".shareExperiment input").inputValue()).hash,
  );
  assert.equal(shareMap.cell, 2540);
  assert.equal(shareMap.projection, "torque");
  await title("Close").click();
  await button("Open point on bench").click();
  const selected = decodeExperiment(new URL(page.url()).hash);
  assert.equal(selected.rpm, 7200);
  assert.equal(selected.a.p.throttle, 100);
  assert.match(await text(".status"), /7,200 rpm/);
  await page.goBack();
  await page.locator(".mapPlot").waitFor();
  assert.equal(await page.getByLabel("Map speed").inputValue(), "120");
  assert.equal(
    await button("Torque axis").getAttribute("aria-pressed"),
    "true",
  );
  await page.goto(
    base + "#i4?v=1&d=1&lab=road&throttle=100&grade=4&trip=300&wall=175",
  );
  await button("View map").click();
  await page.locator(".fuelBands").waitFor();
  assert.match(await text(".fuelBands h3"), /g total/);
  assert.equal(await page.locator(".mapPlot polyline").count(), 2);
  await page.locator(".fuelBands button").first().click();
  const driveTime = page.getByLabel("Map drive time");
  await driveTime.waitFor();
  await button("Nearest grid cell").click();
  await button("Inspect drive samples").click();
  assert.equal(await driveTime.inputValue(), "0");
  await driveTime.press("ArrowRight");
  assert.equal(await driveTime.inputValue(), "1");
  await button("Nearest grid cell").click();
  await page
    .locator(".mapPlot")
    .evaluate((el) => el.scrollIntoView({ block: "center" }));
  const tracePoint = await page
    .locator(".mapPlot polyline")
    .last()
    .evaluate((element) => {
      const line = element as SVGPolylineElement;
      const { x, y } = line.points
        .getItem(200)
        .matrixTransform(line.getScreenCTM()!);
      if (!document.elementFromPoint(x, y)?.closest(".mapPlot"))
        throw Error("Drive trace is obscured.");
      return { x, y };
    });
  await page.mouse.click(tracePoint.x, tracePoint.y);
  assert.ok(Math.abs(+(await driveTime.inputValue()) - 200) < 5);
  await button("Torque axis").click();
  await driveTime.press("End");
  const finalSample = original
    .trim()
    .split("\n")
    .at(-1)!
    .split(",")
    .map(Number);
  const lastValue = (key: string) => finalSample[keys.indexOf(key)];
  await button("Share").click();
  const driveMap = decodeExperiment(
    new URL(await page.locator(".shareExperiment input").inputValue()).hash,
  );
  assert.equal(driveMap.at, lastValue("time_s"));
  assert.equal(driveMap.cell, undefined);
  await title("Close").click();
  await button("Open point on bench").click();
  const restored = decodeExperiment(new URL(page.url()).hash);
  assert.equal(restored.crown, lastValue("crown_C"));
  assert.equal(restored.a.p.throttle, lastValue("throttle_pct"));
  assert.equal(restored.rpm, lastValue("rpm"));
  await title("Restart").click();
  await button("Experiments").click();
  await page.getByText("Road load", { exact: true }).click();
  assert.equal(
    decodeExperiment(new URL(page.url()).hash).road!.wall,
    restored.crown,
  );
  await page.goBack();
  await page.locator(".telemetry").waitFor();
  await page.goBack();
  await driveTime.waitFor();
  assert.equal(
    await driveTime.getAttribute("max"),
    await driveTime.inputValue(),
  );
  await page.setViewportSize({ width: 360, height: 812 });
  await check();
  await page.goto(base + "#i4?v=1&d=1&lab=map&ratio=14&at=2");
  await button("Inspect grid").click();
  await page.getByLabel("Map speed").press("ArrowLeft");
  await button("Share").click();
  assert.equal(
    decodeExperiment(
      new URL(await page.locator(".shareExperiment input").inputValue()).hash,
    ).at,
    undefined,
  );
  await title("Close").click();
  await page.setViewportSize({ width: 1024, height: 768 });
  await check();
  await page.goto(base + "#pmsm?v=1&d=1&lab=map&cell=1270&winding=90");
  await page.locator(".mapPlot").waitFor();
  assert.match(await text(".mapPage"), /90°C windings/);
  await page.getByLabel("Winding temperature").press("ArrowRight");
  await page.locator(".cellResult").waitFor();
  await button("Open point on bench").click();
  const motor = decodeExperiment(new URL(page.url()).hash);
  assert.equal(motor.rpm, 6250);
  assert.equal(motor.winding, 91);
  assert.equal(motor.a.p.throttle, 50);
  await page.goto(base + "#marine?v=1&d=1&lab=map&cell=1270");
  await page.locator(".mapPlot").waitFor();
  await page.getByLabel("Map quantity").selectOption("net_kW");
  assert.match(
    await text(".mapSide"),
    /Net power.*kW.*Steam flow.*kg\/s.*Feed pump/s,
  );
  await page.setViewportSize({ width: 360, height: 812 });
  await check();
  await page.goto(base + "#fan?v=1&d=1&lab=map&cell=1513");
  await page.locator(".mapPlot").waitFor();
  await check();
  await button("Open point on bench").click();
  const flight = decodeExperiment(new URL(page.url()).hash);
  assert.equal(flight.a.p.mach, (0.95 * 61) / 120);
  assert.equal(flight.a.p.alt, 9600);
  assert.match(await text(".machine"), /Mach 0.482917/);
  await check();
  await page.setViewportSize({ width: 1024, height: 768 });
  console.log(
    "Verified worker cancellation, maps, empty regions, overlay and exact point restoration",
  );
  await button("Experiments").click();
  await page.getByText("Field weakening", { exact: true }).click();
  await page.locator(".currentDiagram").waitFor();
  const drive = decodeExperiment(new URL(page.url()).hash);
  assert.equal(drive.lab, "drive");
  assert.equal(drive.rpm, 8000);
  assert.equal(drive.a.p.weakening, 1);
  assert.equal(await title("Field").getAttribute("aria-pressed"), "true");
  assert.match(
    await text(".limitCard"),
    /5,944 rpm.*-113.4 A.*182.0 A.*68.57 N·m.*230.9 \/ 230.9 V/s,
  );
  // The lesson hides the q-only answer until a prediction is tested.
  assert.doesNotMatch(await text(".limitCard"), /q only/);
  assert.match(await text(".predict"), /At 8,000 rpm.*1.35× base speed/s);
  await button("The drive loses control").click();
  await button("Switch field weakening off").click();
  assert.match(
    await text(".predict [role=status]"),
    /Yes\..*from 7,\d{3} rpm.*-10.05 N·m/s,
  );
  assert.equal(await page.getByLabel("Current control").inputValue(), "0");
  await page.getByLabel("Current control").selectOption("1");
  assert.match(await text(".limitCard"), /q only · shaft drag.*-10.05 N·m/s);
  assert.match(
    (await page.locator(".tracePlot svg[role=img]").textContent()) ?? "",
    /q open -10.1/,
  );
  const table = driveSweep(
    getMachine("pmsm"),
    drive.a.p,
    drive.winding,
    drive.rpm,
  );
  const samples = (await download(() => button("CSV").click()))
    .split("\n")
    .slice(1);
  assert.deepEqual(
    samples,
    table.map((row) => Object.values(row).join(",")),
  );
  await clearPlayback(320, 720);
  await clearPlayback(781, 660);
  await clearPlayback(820, 850);
  await clearPlayback(942, 690);
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.getByLabel("Current control").selectOption("0");
  assert.match(await text(".limitCard"), /Outside the voltage limit/);
  assert.match(await text(".limitCard"), /FW · steady torque.*68.57 N·m/s);
  await button("Voltage").click();
  assert.match(
    (await page.locator(".tracePlot svg[role=img]").textContent()) ?? "",
    /EMF /,
  );
  await page.getByLabel("Current control").selectOption("1");
  await button("Current").click();
  await page.getByLabel("Drive speed").press("Home");
  assert.match(await text(".dqValues"), /d 0.0 A.*q 182.0 A/s);
  await page.getByLabel("Drive speed").press("End");
  assert.match(await text(".status"), /12,500 rpm/);
  await button("Voltage").click();
  await page.locator(".tracePlot svg[role=img]").click();
  await button("Tune motor").click();
  await page.getByLabel("Initial winding").press("ArrowRight");
  await page.getByLabel("DC bus voltage").press("ArrowLeft");
  await button("Current limits").click();
  await check();
  await page.setViewportSize({ width: 360, height: 812 });
  await button("Heat").click();
  await check();
  await button("Share").click();
  const edited = decodeExperiment(
    new URL(await page.locator(".shareExperiment input").inputValue()).hash,
  );
  assert.equal(edited.a.p.voltage, 399);
  assert.equal(edited.winding, 26);
  await title("Close").click();
  await button("Map").click();
  await page.locator(".mapPlot").waitFor();
  assert.match(await text(".mapPage"), /26°C windings/);
  assert.equal(decodeExperiment(new URL(page.url()).hash).a.p.weakening, 1);
  await check();
  await page.setViewportSize({ width: 1024, height: 768 });
  console.log(
    "Verified drive limits, current vector, speed cursor, CSV, shared edits and motor map",
  );
  for (const m of [...machines, getMachine("custom-V-diesel-66-1.3.2.4")]) {
    await page.goto(base + encodeExperiment(preset(m)));
    await page.locator(".machine").filter({ hasText: m.name }).waitFor();
    await check();
  }
  console.log(
    "Verified direct links, paired data, keyboard diagnosis, exports, hold, Back and mobile layout",
  );
});
