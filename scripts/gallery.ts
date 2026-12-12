import { withChrome } from "./chrome";
import { strict as assert } from "node:assert";

const scenes: [string, string, string?, ...string[]][] = [
  ["bench", "i4"],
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
];
await withChrome(async (browser, base) => {
  const page = await browser.newPage({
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
    await page.goto(base + "?preview=" + name + "#" + id);
    await title("Pause");
    await title("Restart");
    if (overlay) await title(overlay);
    for (const text of steps) {
      const context = (await page.locator("dialog").count())
        ? page.locator("dialog")
        : page;
      await context.getByRole("button", { name: text, exact: true }).click();
    }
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
