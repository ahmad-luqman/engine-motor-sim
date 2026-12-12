import { chromium } from "playwright";
import { strict as assert } from "node:assert";
import { machines } from "../src/sim/catalog";
import { createServer } from "vite";
const server = await createServer({
  server: { host: "127.0.0.1", port: 5194 },
});
await server.listen();
const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL ?? "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1366, height: 820 },
  });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (e) => {
    if (e.type() === "error") errors.push(e.text());
  });
  const base = server.resolvedUrls!.local[0];
  await page.goto(base);
  page.setDefaultTimeout(12000);
  const click = async (s: string) => page.locator(s).first().click();
  const title = async (s: string) => click('[title="' + s + '"]');
  const nav = async (name: string) =>
    page.getByRole("navigation").getByText(name).click();
  const text = async (s: string) => page.locator(s).first().innerText();
  const check = async () => {
    assert(!(await page.locator(".no3d").count()));
    assert(!/(NaN|undefined|Infinity)/.test(await text("body")));
    assert.deepEqual(errors, []);
  };
  await page.locator("canvas").waitFor();
  await title("Pause");
  await check();
  const slider = page.locator('[aria-label="Shaft angle"]');
  await slider.focus();
  await slider.press("Home");
  await title("Step 5°");
  assert.equal(await slider.inputValue(), "5");
  await title("Part labels (L)");
  await click(".labels button");
  assert.ok((await text(".part p")).length > 10);
  await title("Dismiss");
  await title("Part labels (L)");
  await title("Enable sound");
  await title("Mute sound");
  await click(".save button");
  await page.locator("form input").fill("Reference");
  await click("form button");
  await title("Close");
  await page.reload();
  await title("Pause");
  await click(".saved");
  assert.match(await text("dialog"), /Reference/);
  await click(".savedList div button");
  await click('[title="Edit Throttle"]');
  await page.locator("input[type=number]").fill("90");
  await page.keyboard.press("Enter");
  assert.equal(await page.locator("#throttle").inputValue(), "90");
  await nav("Dyno");
  await page.locator('[aria-label="Compare saved setup"]').selectOption("0");
  assert.match(await text(".legend"), /Reference/);
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    click(".pageTop button"),
  ]);
  assert.equal(file.suggestedFilename(), "i4-dyno.csv");
  await nav("Learn");
  await page.getByText("Temperature", { exact: true }).first().click();
  assert.match(await text(".cycle"), /Temperature/);
  await nav("Simulator");
  await title("Focus mode");
  await page.keyboard.press("Escape");
  await page.getByText("Firing order", { exact: true }).click();
  await title("Cut fuel to cylinder 1");
  assert.match(await text(".status"), /3 . 4/);
  await title("Enable cylinder 1");
  await page.getByText("Details", { exact: true }).click();
  await page.locator(".cycle .plot").waitFor();
  await title("Close");
  await page.getByText("History", { exact: true }).click();
  const [history] = await Promise.all([
    page.waitForEvent("download"),
    click("dialog .primary"),
  ]);
  assert.equal(history.suggestedFilename(), "i4-history.csv");
  await title("Close");
  await title("Play");
  await click(".machine");
  await page.getByText("Build engine", { exact: true }).click();
  await page.locator(".builder select").first().selectOption("V");
  await page.locator(".builder select").nth(2).selectOption("10");
  await click(".builder .primary");
  assert.match(await text(".machine"), /V10/);
  await click(".save button");
  await click("form .primary");
  const [setup] = await Promise.all([
    page.waitForEvent("download"),
    page.locator('[title="Export setup JSON"]').last().click(),
  ]);
  assert.ok(setup.suggestedFilename().startsWith("custom-V-"));
  await page.locator(".import input").setInputFiles(await setup.path());
  await page.locator(".savedList>div").nth(2).waitFor();
  await page.locator(".savedList>div").nth(2).locator("button").first().click();
  assert.match(await text(".machine"), /V10/);
  for (const m of machines) {
    await click(".machine");
    await page.locator(".choices button").nth(machines.indexOf(m)).click();
    assert.match(await text(".machine"), new RegExp(m.name));
    for (const v of ["Exploded", "Assembled", "Cutaway"]) await title(v);
    await check();
    await page.getByText("Details", { exact: true }).click();
    if (m.group === "Electric")
      assert.ok(await page.locator(".powerbar").count());
    if (m.group === "Aviation" && m.id !== "prop")
      assert.ok(await page.locator(".station").count());
    await title("Close");
    console.log("OK", m.name);
  }
  for (const width of [390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 840 });
    for (const name of ["Simulator", "Dyno", "Learn"]) {
      await nav(name);
      await check();
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        width + " " + name,
      );
    }
  }
  console.log("Browser verification passed");
} finally {
  await browser.close();
  await server.close();
}
