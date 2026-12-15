import { withChrome } from "./chrome";
import { strict as assert } from "node:assert";
import { firingExample } from "../src/sim/experiment";

const pump = "lab/centrifugal-pump?v=1&speed=1080";
const scenes: [string, string, string?, ...string[]][] = [
  ["bench", "i4"],
  ["library", "induction", "Select machine"],
  ["firing", firingExample.slice(1)],
  ["dual", firingExample.slice(1).replace("Studio", "Thermal") + "&dual=1"],
  [
    "balance",
    "custom-inline-petrol-0-1.2.3.4?v=1&d=1&lab=balance&rpm=3600&angle=0",
  ],
  ["road", "i4?v=1&d=1&lab=road&throttle=100&wall=175&ratio=5&grade=4"],
  [
    "operating-map",
    "i4?v=1&d=1&lab=map&throttle=100&wall=175&ratio=5&grade=4&trip=300&at=4",
  ],
  [
    "drive",
    "pmsm?v=1&d=1&lab=drive&rpm=8000&weakening=1&winding=25&overlay=Field",
  ],
  ["turbofan", "fan", "", "Physics"],
  ["motor", "pmsm", "Field", "Physics"],
  ["thermal", "v8", "Thermal", "Physics"],
  ["materials", "i4", "", "Physics", "Compare materials", "Clearance"],
  ["field", "pmsm", "Field", "Physics", "Explore field"],
  ["airflow", "fan", "Airflow", "Physics"],
  ["gas-path", "fan", "", "Physics", "Explore flow", "Burner"],
  ["locomotive", "steam", "Steam flow", "Physics"],
  ["newcomen", "newcomen", "", "Physics"],
  ["beam", "beam"],
  ["marine", "marine", "Steam flow", "Physics"],
  ["steam-thermal", "marine", "Thermal"],
  ["steam-turbine", "steam-turbine"],
  ["water", "marine", "", "Steam cycle"],
  ["boiling", "steam", "", "Steam cycle", "Boiling"],
  ["indicator", "marine", "", "Steam cycle", "Cylinder ends", "Indicator"],
  ["flywheel", "beam", "", "Steam cycle", "Flywheel"],
  ["pump-stroke", "newcomen", "", "Steam cycle", "Water injection"],
  ["space", "liquid", "Particles"],
  ["hall", "hall", "Particles", "Physics"],
  ["sail", "sail", "Particles"],
  ["rockets", "liquid", "", "Compare rockets"],
  ["gas-lab", "liquid", "", "Gas lab"],
  ["torque-roll", "lab/engine-mounts?v=1&motion=1&cutMode=2"],
  ["workshop", pump],
  ["ship-diesel", "lab/ship-diesel?v=1&rpm=115&pitch=120"],
  ["research-submersible", "lab/research-submersible?v=1&ballast=600"],
  ["nuclear-electric-ship", "lab/nuclear-electric-ship?v=1&heat=10"],
  // The original screens in docs/navigation/before-* are the review baseline.
  ["navigation/experiments", "i4", "", "Experiments"],
  ["navigation/guided", "hall", "", "Experiments", "Guided"],
  ["navigation/tablet-pump", pump],
  ["navigation/phone-pump", pump],
  ["navigation/phone-pump-analysis", pump, "", "Analysis"],
  ["navigation/phone-experiments", "i4", "", "Experiments"],
  ["navigation/phone-pump-questions", pump, "", "Experiments"],
  ["navigation/phone-search", pump, "Select machine"],
];
await withChrome(async (browser, base) => {
  const page = await browser.newPage({
    serviceWorkers: "block",
    viewport: { width: 1440, height: 900 },
  });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  const title = (s: string) => page.locator('[title="' + s + '"]').click();
  const selected = process.argv.slice(2).filter((arg) => arg !== "--dist");
  for (const name of selected)
    assert.ok(
      scenes.some((scene) => scene[0] === name),
      "Unknown screenshot " + name,
    );
  for (const [name, id, overlay, ...steps] of scenes) {
    if (selected.length && !selected.includes(name)) continue;
    await page.setViewportSize(
      name.startsWith("navigation/phone-")
        ? { width: 390, height: 844 }
        : name.startsWith("navigation/tablet-")
          ? { width: 820, height: 660 }
          : { width: 1440, height: 900 },
    );
    await page.goto(base + "?preview=" + name + "#" + id);
    if (id.includes("?")) {
      // Shared experiments start paused. Wait for the batch results as
      // well as the regular interface before capturing a road run or map.
      await page
        .locator(".means,.currentDiagram,.runResults,.mapPlot,.schematic")
        .first()
        .waitFor();
      if (name === "road") {
        for (let i = 0; i < 4; i++)
          await page.getByLabel("Road time").press("PageUp");
        await page.getByLabel("Road time").blur();
      }
    } else {
      await title("Pause");
      await title("Restart");
    }
    if (
      ["ship-diesel", "research-submersible", "nuclear-electric-ship"].includes(
        name,
      )
    ) {
      await page.getByRole("button", { name: "3D model", exact: true }).click();
      await page.locator(".vesselView canvas").waitFor();
      await page
        .getByRole("slider", { name: "Cycle phase", exact: true })
        .fill("0.213");
    }
    if (overlay) await title(overlay);
    if (name === "library")
      await page.getByLabel("Search machines").fill("motor");
    if (name === "navigation/phone-search")
      await page.getByLabel("Search machines").fill("neutral buoyancy");
    for (const text of steps) {
      const context = (await page.locator("dialog").count())
        ? page.locator("dialog")
        : page;
      await context.getByRole("button", { name: text, exact: true }).click();
    }
    if (steps.includes("Experiments"))
      await page.locator("dialog [data-result]").first().waitFor();
    await page.mouse.move(0, 0);
    await page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise<void>((done) =>
        requestAnimationFrame(() => requestAnimationFrame(() => done())),
      );
    });
    assert.equal(await page.locator(".no3d").count(), 0);
    assert.deepEqual(errors, []);
    await page.screenshot({
      type: "jpeg",
      quality: 93,
      path: "docs/" + name + ".jpg",
      animations: "disabled",
    });
    console.log("Captured", name);
  }
});
