import { strict as assert } from "node:assert";
import { mkdir, readFile } from "node:fs/promises";
import { actionTimeout, withChrome } from "../scripts/chrome";
import { benches, encodeLab, plotTable } from "../src/sim/workshop";
import { benchDefaults, type Bench } from "../src/sim/workshop/types";

// Pass --shots=DIR to keep a screenshot of every bench for review.
const shots = process.argv
  .find((a) => a.startsWith("--shots="))
  ?.slice("--shots=".length);

// Pass --only=id,id to check a few benches while others are in progress.
const only = process.argv
  .find((a) => a.startsWith("--only="))
  ?.slice("--only=".length)
  .split(",");
const selected = only ? benches.filter((b) => only.includes(b.id)) : benches;
if (only && selected.length !== only.length)
  throw Error("Unknown bench in --only. Is it listed in its slice file?");

await withChrome(async (browser, base) => {
  if (shots) await mkdir(shots, { recursive: true });
  const page = await browser.newPage({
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
  const text = (s: string) => page.locator(s).innerText();
  const check = async (where: string) => {
    assert.deepEqual(errors, [], where);
    assert.doesNotMatch(await text("body"), /NaN|Infinity|undefined/, where);
    const overflow = await page.evaluate(() =>
      [
        document.documentElement,
        ...document.querySelectorAll(
          ".workshopBody,.benchPage,.benchSide,.tracePlot,.schematic",
        ),
      ].map((s) => s.scrollWidth - s.clientWidth),
    );
    assert.ok(Math.max(...overflow) <= 1, where + " overflow " + overflow);
  };

  async function visit(b: Bench) {
    await page.goto(base + encodeLab(b, benchDefaults(b)));
    await page.locator(".schematic > svg").waitFor();
    assert.equal(await text(".benchTitle h1"), b.name);
    assert.ok(
      await page.locator(".schematic").evaluate((el) => el.clientHeight > 200),
      b.id + " diagram has room above the plots",
    );
    assert.equal(await page.locator("canvas").count(), 0);
    // A shared link opens paused, so the drawing is reproducible.
    assert.equal(await page.getByTitle("Play animation").count(), 1);
    assert.ok((await page.locator(".schematic > svg > *").count()) > 4, b.id);
    assert.equal(
      await page.locator(".tracePlot").count(),
      b.plots(benchDefaults(b)).length,
    );
    assert.equal(await page.locator(".benchChecks .fail").count(), 0, b.id);
    assert.ok((await page.locator(".benchChecks .pass").count()) >= 2, b.id);
    await check(b.id);
    if (shots) await page.screenshot({ path: `${shots}/${b.id}.png` });

    // Scrubbing and playing redraw without errors.
    await page.getByLabel("Cycle phase").fill("0.5");
    await page.getByTitle("Play animation").click();
    await page.waitForTimeout(120);
    await page.getByTitle("Pause animation").click();
    await check(b.id + " animated");

    // Moving the first slider rewrites the link in place.
    const first = b.controls.flatMap((s) => s.items).find((c) => !c.options)!;
    const slider = page.getByLabel(first.label, { exact: true });
    await slider.focus();
    await page.keyboard.press(
      first.value < first.max ? "ArrowRight" : "ArrowLeft",
    );
    const moved =
      first.value < first.max
        ? first.value + first.step
        : first.value - first.step;
    await page.waitForFunction(
      ([key, value]) =>
        Math.abs(
          Number(
            new URLSearchParams(location.hash.split("?")[1]).get(key as string),
          ) - (value as number),
        ) < 1e-9,
      [first.key, moved],
    );
    assert.equal(await page.locator(".benchChecks .fail").count(), 0, b.id);
    await check(b.id + " edited");
  }
  for (const b of only ? selected : []) await visit(b);
  if (only) return console.log("Verified " + only.join(", "));

  // The index lists every bench and filters by name.
  await page.goto(base + "#lab");
  await page.locator(".benchIndex a").first().waitFor();
  assert.equal(await page.locator(".benchIndex a").count(), benches.length);
  await page.getByLabel("Search experiments").fill("centrifugal");
  assert.equal(await page.locator(".benchIndex a").count(), 1);
  await page.getByLabel("Search experiments").fill("");
  await check("index");

  for (const b of benches) await visit(b);

  // Phone layout: one column, no sideways scrolling.
  await page.setViewportSize({ width: 390, height: 845 });
  for (const b of benches.slice(0, 3)) {
    await page.goto(base + encodeLab(b, benchDefaults(b)));
    await page.locator(".schematic > svg").waitFor();
    await check(b.id + " on a phone");
  }
  await page.goto(base + "#lab");
  await page.locator(".benchIndex a").first().waitFor();
  await check("index on a phone");
  await page.setViewportSize({ width: 1280, height: 820 });

  // The survey's equal-delivery example, opened from a link.
  await page.goto(base + "#lab/centrifugal-pump?v=1&speed=1440&valve=0.168");
  await page.locator(".benchReadings").waitFor();
  const readings = await text(".benchReadings");
  assert.match(readings, /Delivery\s+6\.45 L\/s/);
  assert.match(readings, /Power in the water\s+907 W/);
  assert.match(readings, /Lost in the valve\s+443 W/);
  assert.match(readings, /Same flow, valve open\s+1,080 rpm/);
  assert.match(readings, /Water power at that speed\s+464 W/);
  const pump = benches.find((b) => b.id === "centrifugal-pump")!;
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    page.getByTitle("Download Pump and system curves as CSV").click(),
  ]);
  const csv = (await readFile(await file.path(), "utf8")).split("\n");
  const rows = plotTable(
    pump.plots({ ...benchDefaults(pump), speed: 1440, valve: 0.168 })[0],
  );
  assert.equal(csv.length, rows.length + 1);
  assert.equal(csv[0], Object.keys(rows[0]).join(","));
  assert.equal(csv[51], Object.values(rows[50]).join(","));

  // Below the static lift the check valve holds and the bench says so.
  await page.goto(base + "#lab/centrifugal-pump?v=1&speed=700");
  await page.locator(".benchWarning").waitFor();
  assert.match(await text(".benchWarning"), /No delivery/);
  assert.match(await text(".benchReadings"), /Delivery\s+0\.00 L\/s/);

  // The embed button copies an iframe for the current settings.
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.getByRole("button", { name: "Share experiment" }).click();
  await page.getByRole("button", { name: "Embed", exact: true }).click();
  await page.getByText("Embed code copied", { exact: true }).waitFor();
  assert.equal(await text(".benchActions [role=status]"), "Embed code copied");
  const frame = await page.evaluate(() => navigator.clipboard.readText());
  const embed = await page.evaluate((markup) => {
    const template = document.createElement("template");
    template.innerHTML = markup;
    const iframe = template.content.querySelector("iframe")!;
    return { title: iframe.title, hash: new URL(iframe.src).hash };
  }, frame);
  assert.equal(embed.title, "Centrifugal pump");
  assert.equal(
    embed.hash,
    encodeLab(pump, { ...benchDefaults(pump), speed: 700 }, true),
  );

  // Embedding drops the header and the index.
  await page.goto(base + "#lab/centrifugal-pump?v=1&embed=1");
  await page.locator(".schematic > svg").waitFor();
  assert.equal(await page.locator("header").count(), 0);
  assert.equal(await page.locator(".benchIndex").count(), 0);
  await check("embed");

  // A bad link explains itself and still offers the index.
  await page.goto(base + "#lab/centrifugal-pump?v=1&speed=1085");
  await page.getByRole("alert").waitFor();
  assert.match(await text("[role=alert]"), /steps of 10/);
  assert.equal(await page.locator(".benchIndex a").count(), benches.length);
  errors.length = 0;

  // Round trip between the 3D bench and the workshop, including Back.
  await page.goto(base + "#i4");
  await page.locator("canvas").waitFor();
  await page.getByRole("button", { name: "Experiments", exact: true }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Workshop", exact: true })
    .click();
  await page.locator(".benchIndex a").first().waitFor();
  assert.equal(await page.locator(".benchIndex a").count(), benches.length);
  await page.locator('.benchIndex a[href="#lab/centrifugal-pump"]').click();
  await page.locator(".schematic > svg").waitFor();
  if (pump.related) {
    await page.getByRole("link", { name: /on the 3D bench/ }).click();
    await page.locator("canvas").waitFor();
    assert.match(page.url(), /#induction$/);
    await page.goBack();
    await page.locator(".schematic > svg").waitFor();
  }
  await page.getByRole("button", { name: "Analysis", exact: true }).click();
  await page.locator(".tracePlot").first().waitFor();
  await page.getByRole("button", { name: "Simulator", exact: true }).click();
  await page.locator(".schematic > svg").waitFor();
  assert.equal(await text(".benchTitle h1"), pump.name);
  await page.goBack();
  await page.locator("canvas").waitFor();
  assert.equal(await page.locator(".workshopBody").count(), 0);
  await check("return to the simulator");

  // Bench predictions: choose, run the test, read a verdict that later
  // edits cannot change. Answers come from the same solve() as the page.
  const lessons = [
    [
      "propeller-stand",
      "Both fall",
      "Set the airspeed to 8 m/s",
      /Yes\..*55\.3% to 51\.0%/s,
    ],
    [
      "heat-pump",
      "It roughly doubles",
      "Halve the lift",
      /Yes\..*7\.53 to 14\.59/s,
    ],
    [
      "marine-propeller-load",
      "Yes, within 10%",
      "Add a 15 kN tow",
      /Not quite\..*30\.8 kW needed against 18\.7 kW/s,
    ],
    [
      "hydraulic-ram",
      "The same amount",
      "Double the drive pipe length",
      /Yes\..*37\.5 to 18\.7.*stays at 6\.95 L\/min/s,
    ],
    [
      "capacitor-start-motor",
      "It rises by more than 1%",
      "Fit the 400 µF capacitor",
      /Not quite\..*89\.8° to 37\.0°.*falls from 11\.13 to 8\.60 N·m/s,
    ],
    [
      "wind-turbine",
      "Thrust alone",
      "Raise axial induction to 0.45",
      /Yes\..*344\.6 to 385\.8 kN.*falls from 2,078 to 1,910 kW/s,
    ],
  ] as const;
  for (const [id, guess, run, verdict] of lessons) {
    await page.goto(base + "#lab/" + id + "?v=1");
    await page.locator(".predict").waitFor();
    await page.getByRole("button", { name: guess, exact: true }).click();
    await page.getByRole("button", { name: run, exact: true }).click();
    const status = page.locator(".predict [role=status]");
    assert.match(await status.innerText(), verdict, id);
    const said = await status.innerText();
    await page.getByRole("button", { name: "Reset" }).click();
    assert.equal(await status.innerText(), said, id + " stays after a reset");
    // Inspecting the physics unmounts the panel; the verdict must return.
    await page.getByRole("button", { name: "Physics", exact: true }).click();
    await page.getByRole("button", { name: "Parameters", exact: true }).click();
    assert.equal(await status.innerText(), said, id + " stays after Physics");
    assert.equal(
      await page
        .getByRole("button", { name: guess, exact: true })
        .getAttribute("aria-pressed"),
      "true",
    );
    await check(id + " prediction");
  }
  // At the test's own setting the bench says what to change instead.
  await page.goto(base + "#lab/propeller-stand?v=1&air=8");
  await page
    .locator(".predict")
    .getByText("already close to its top speed")
    .waitFor();
  console.log(
    `Verified ${benches.length} workshop benches, links, layout and ${lessons.length} predictions`,
  );
});
