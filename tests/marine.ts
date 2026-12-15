import { strict as assert } from "node:assert";
import { mkdir } from "node:fs/promises";
import { withChrome, actionTimeout } from "../scripts/chrome";
import { decodeLab } from "../src/sim/workshop";

const shots = process.argv.find((arg) => arg.startsWith("--shots="))?.slice(8);
await withChrome(async (browser, base) => {
  if (shots) await mkdir(shots, { recursive: true });
  const page = await browser.newPage({
    serviceWorkers: "block",
    viewport: { width: 1440, height: 920 },
  });
  page.setDefaultTimeout(actionTimeout);
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(err.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = new Proxy(
      HTMLCanvasElement.prototype.getContext,
      {
        apply(fn, canvas, args) {
          if (args[0] === "webgl2")
            args[1] = { ...args[1], preserveDrawingBuffer: true };
          return Reflect.apply(fn, canvas, args);
        },
      },
    );
  });
  const tab = async (name: string) => {
    await page
      .getByRole("navigation", { name: "Marine collection" })
      .getByRole("link", { name, exact: true })
      .click();
    await page
      .locator(".vesselTabs [aria-current]")
      .filter({ hasText: name })
      .waitFor();
  };
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  const set = (label: string, value: number) =>
    page.getByRole("slider", { name: label, exact: true }).fill(String(value));
  const params = () => decodeLab(new URL(page.url()).hash).p;
  const cutaway = page.locator(".vesselView canvas");
  const captured = async () =>
    cutaway.evaluate(async (el) => {
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      );
      const canvas = el as HTMLCanvasElement;
      const surface = document.createElement("canvas");
      const w = (surface.width = 320),
        h = (surface.height = Math.round((320 * canvas.height) / canvas.width));
      const ctx = surface.getContext("2d")!;
      ctx.drawImage(canvas, 0, 0, w, h);
      const data = ctx.getImageData(0, 0, w, h).data;
      let margin = w,
        count = 0,
        digest = 0;
      for (let i = 0; i < w * h; i++) {
        if (data[4 * i + 3] < 80) continue;
        count++;
        const x = i % w,
          y = Math.floor(i / w);
        margin = Math.min(margin, x, y, w - x - 1, h - y - 1);
        digest =
          (Math.imul(digest, 31) +
            data[4 * i] +
            data[4 * i + 1] * 3 +
            data[4 * i + 2] * 7) |
          0;
      }
      return { count, margin, digest };
    });
  const layout = async (label: string) => {
    const ok = await page.evaluate(() => {
      const nav = document
        .querySelector(".vesselTabs")!
        .getBoundingClientRect();
      return (
        nav.bottom <=
          document.querySelector(".benchTitle")!.getBoundingClientRect().top +
            1 &&
        [
          document.documentElement,
          ...document.querySelectorAll(
            ".workshopBody,.benchPage,.benchSide,.vesselTabs,.shipStudy,.tracePlot,.schematic",
          ),
        ].every((e) => e.scrollWidth - e.clientWidth <= 1)
      );
    });
    assert.ok(ok, label + " fits without overflow or obscuring the title");
    assert.equal(await page.locator(".benchChecks .fail").count(), 0);
  };
  await page.goto(base + "#i4?v=1&d=1");
  await button("Experiments");
  await page.getByRole("link", { name: /Marine collection/ }).click();
  await set("Requested shaft speed", 115);
  await set("Blade pitch", 120);
  await set("Fuel rack limit", 60);
  await page.locator(".benchWarning").waitFor();
  await tab("Nuclear-electric");
  await set("Heat budget", 8);
  assert.equal(params().pitch, 120);
  assert.equal(params().rpm, 115);
  await tab("Research sub");
  await set("Water density", 1000);
  await button("Trim to neutral");
  assert.equal(params().ballast, 200);
  await tab("Ship diesel");
  await page.getByRole("slider", { name: "Fuel rack limit" }).waitFor();
  assert.equal(params().rack, 60);
  assert.equal(params().pitch, 120);
  assert.equal(params().density, 1000);
  await tab("Nuclear-electric");
  await page
    .getByRole("slider", { name: "Heat budget", exact: true })
    .waitFor();
  assert.equal(params().heat, 8);
  await page.goBack();
  await page.getByRole("slider", { name: "Fuel rack limit" }).waitFor();
  assert.equal(params().rack, 60);
  // The saved comparison must also work outside the current tab.
  await button("3D model");
  await cutaway.waitFor();
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await button("Share experiment");
  await button("Copy link");
  await page.getByText("Link copied", { exact: true }).waitFor();
  await page.keyboard.press("Escape");
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  assert.equal(copied, page.url());
  const snapshot = decodeLab(new URL(copied).hash);
  assert.equal(snapshot.view, "3d");
  assert.equal(snapshot.fleet?.heat, 8);
  assert.equal(snapshot.fleet?.ballast, 200);
  const table = await page.locator(".shipStudy").innerText();
  const other = await browser.newPage({ serviceWorkers: "block" });
  other.setDefaultTimeout(actionTimeout);
  other.on("pageerror", (err) => errors.push(err.message));
  await other.goto(copied);
  await other.locator(".vesselView canvas").waitFor();
  assert.equal(await other.locator(".shipStudy").innerText(), table);
  await other
    .locator(".vesselTabs")
    .getByRole("link", { name: "Nuclear-electric" })
    .click();
  await other
    .getByRole("slider", { name: "Heat budget", exact: true })
    .waitFor();
  await other.locator(".vesselView canvas").waitFor();
  assert.equal(decodeLab(new URL(other.url()).hash).p.heat, 8);
  await other
    .locator(".vesselTabs")
    .getByRole("link", { name: "Research sub" })
    .click();
  await other.getByRole("button", { name: "Balanced" }).waitFor();
  await other.locator(".vesselView canvas").waitFor();
  assert.equal(decodeLab(new URL(other.url()).hash).p.ballast, 200);
  await other.close();
  await page.bringToFront();
  await button("Diagram");
  assert.equal(decodeLab(new URL(page.url()).hash).view, undefined);

  for (const id of [
    "ship-diesel",
    "research-submersible",
    "nuclear-electric-ship",
  ]) {
    await page.goto(base + "#lab/" + id + "?v=1");
    await page.locator(`.vesselTabs [aria-current][href*="/${id}?"]`).waitFor();
    await page.locator(".schematic>svg").waitFor();
    await layout(id);
    await button("3D model");
    await cutaway.waitFor();
    await cutaway.scrollIntoViewIfNeeded();
    const start = await captured();
    console.log(id, start);
    if (shots) await page.screenshot({ path: shots + "/" + id + ".png" });
    assert.ok(start.margin > 2 && start.count > 4500, JSON.stringify(start));
    await set("Cycle phase", 0.213);
    const changed = await captured();
    assert.notEqual(changed.digest, start.digest);
    await button("Close hull");
    assert.notEqual((await captured()).digest, changed.digest);
    await button("Inspect machinery");
    if (shots)
      await page
        .locator(".vesselView")
        .screenshot({ path: shots + "/" + id + "-zoom.png" });
    await button("Reset camera");
    for (const width of [820, 390, 340]) {
      await page.setViewportSize({ width, height: 820 });
      await cutaway.scrollIntoViewIfNeeded();
      await layout(id + " at " + width);
      const mobile = await captured();
      assert.ok(
        mobile.margin > 2 && mobile.count > 3500,
        JSON.stringify(mobile),
      );
      if (shots && width === 390)
        await page.screenshot({ path: shots + "/" + id + "-phone.png" });
    }
    await button("Diagram");
    await page.locator(".schematic>svg").waitFor();
    assert.equal(await cutaway.count(), 0);
    await page.setViewportSize({ width: 1440, height: 920 });
  }
  assert.deepEqual(errors, []);
  console.log(
    "Verified copied vessel comparisons, transfers, trim, mobile layout and all three 3D cutaways",
  );
});
