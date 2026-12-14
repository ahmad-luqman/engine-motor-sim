import { strict as assert } from "node:assert";
import { mkdir } from "node:fs/promises";
import { actionTimeout, withChrome } from "../scripts/chrome";
import { decodeExperiment, firingExample } from "../src/sim/experiment";

await withChrome(async (browser, base) => {
  const shots = process.argv.find((a) => a.startsWith("--shots="))?.slice(8);
  if (shots) await mkdir(shots, { recursive: true });
  const page = await browser.newPage({
    serviceWorkers: "block",
    viewport: { width: 1440, height: 900 },
  });
  page.setDefaultTimeout(actionTimeout);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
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
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const title = (label: string) => page.getByTitle(label, { exact: true });
  const canvas = page.locator(".viewport > canvas");
  const capture = async () => {
    const samples = await page.evaluate(async () => {
      await new Promise<void>((r) =>
        requestAnimationFrame(() => requestAnimationFrame(() => r())),
      );
      const source = document.querySelector("canvas")!;
      const stacked = matchMedia("(max-width:640px)").matches;
      const w = source.clientWidth,
        h = source.clientHeight;
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      const ctx = c.getContext("2d")!;
      ctx.drawImage(source, 0, 0, w, h);
      const pixels = ctx.getImageData(0, 0, w, h).data;
      const results = [0, 1].map(() => ({
        pixels: 0,
        margin: Infinity,
        hash: 0,
      }));
      for (let i = 0; i < w * h; i++) {
        const x = i % w,
          y = Math.floor(i / w);
        if (pixels[i * 4 + 3] < 80) continue;
        const axis = stacked ? y : x;
        const split = stacked ? h / 2 : w / 2;
        const r = results[Number(axis >= split)];
        r.pixels++;
        r.margin = Math.min(
          r.margin,
          Math.abs(axis - split),
          x,
          w - x - 1,
          y,
          h - y - 1,
        );
        r.hash =
          (Math.imul(r.hash, 31) +
            pixels[i * 4] +
            3 * pixels[i * 4 + 1] +
            5 * pixels[i * 4 + 2]) |
          0;
      }
      return results;
    });
    for (const s of samples) assert.ok(s.pixels > 750, JSON.stringify(samples));
    return samples;
  };
  await page.goto(base + firingExample);
  await button("Dual 3D").press("Enter");
  await title("Thermal").click();
  await page.locator(".paneNames").waitFor();
  assert.equal(await canvas.count(), 1);
  const before = await capture();
  assert.notEqual(before[0].hash, before[1].hash);
  await page.getByLabel("Comparison angle").fill("92");
  const after = await capture();
  for (const [i, r] of after.entries()) assert.notEqual(r.hash, before[i].hash);
  assert.deepEqual(await page.locator(".paneNames em").allTextContents(), [
    "92°",
    "92°",
  ]);
  const box = (await canvas.boundingBox())!;
  await page.mouse.move(box.x + 80, box.y + 80);
  await page.mouse.down();
  await page.mouse.move(box.x + 116, box.y + 94, { steps: 3 });
  await page.mouse.up();
  const orbit = await capture();
  for (const [i, r] of orbit.entries()) assert.notEqual(r.hash, after[i].hash);
  await title("Reset camera").click();
  await button("Tune A").click();
  await title("Enable cylinder 1").click();
  await canvas.click({
    position: { x: box.width * 0.75, y: box.height * 0.5 },
  });
  await button("Tune B").waitFor();
  await page.getByLabel("Imposed speed").fill("2900");
  await button("Share").click();
  const url = await page.locator(".shareExperiment input").inputValue();
  const saved = decodeExperiment(new URL(url).hash);
  assert.equal(saved.active, "b");
  assert.equal(saved.dual, 1);
  assert.equal(saved.angle, 92);
  assert.equal(saved.rpm, 2900);
  assert.equal(saved.a.p.cut, 2);
  assert.equal(saved.b?.p.cut, 9);
  await title("Close").click();
  await page.goto(url);
  await page.locator(".paired.activeB").waitFor();
  await title("Play").press("Enter");
  await page.waitForFunction(
    () => document.querySelector(".paneNames em")?.textContent !== "92°",
  );
  await title("Pause").press("Enter");
  const current = await page.getByLabel("Shaft angle").inputValue();
  assert.deepEqual(await page.locator(".paneNames em").allTextContents(), [
    current + "°",
    current + "°",
  ]);
  await button("View A").press("Enter");
  await page.getByLabel("Comparison angle").fill("405");
  for (const [width, height] of [
    [1440, 900],
    [1024, 768],
    [820, 850],
    [390, 845],
    [340, 680],
  ]) {
    await page.setViewportSize({ width, height });
    await title("Reset camera").press("Enter");
    const result = await capture();
    if (shots) await page.screenshot({ path: shots + "/" + width + ".png" });
    console.log(
      width,
      result.map((r) => [r.pixels, r.margin]),
    );
    assert.ok(
      result.every((r) => r.margin >= 3),
      "edge clipping at " + width,
    );
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    assert.deepEqual(errors, []);
  }
  await button("Dual 3D").press("Enter");
  assert.equal(await page.locator(".paneNames").count(), 0);
  await button("View B").click();
  assert.equal(await page.getByLabel("Comparison angle").inputValue(), "405");
  await page.goto(
    base + "#i4?v=1&d=1&compare=v8&rpm=2400&angle=300&dual=1&view=Exploded",
  );
  await page.locator(".paneNames").waitFor();
  assert.match(await page.locator(".paneNames").innerText(), /V8/i);
  await capture();
  await button("View B").click();
  await capture();
  assert.deepEqual(errors, []);
  console.log(
    "Verified two live rigs in one canvas, camera, thermal cuts, links, playback and stacking",
  );
});
