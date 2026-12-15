import { strict as assert } from "node:assert";
import { firingExample } from "../src/sim/experiment";
import { machines } from "../src/sim/catalog";
import { actionTimeout, withChrome } from "../scripts/chrome";

// Read back the alpha channel instead of comparing GPU-dependent colors.
// The production canvas can discard its framebuffer at the end of a frame.
await withChrome(async (browser, base) => {
  const page = await browser.newPage({ serviceWorkers: "block" });
  page.setDefaultTimeout(actionTimeout);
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
  // Start paused so the first camera measurement has no live frames queued.
  await page.goto(base + "#i4");
  await page.getByTitle("Pause", { exact: true }).press("Enter");
  await page.getByTitle("Play", { exact: true }).waitFor();
  const capture = () =>
    page.evaluate(async () => {
      await new Promise<void>((done) =>
        requestAnimationFrame(() => requestAnimationFrame(() => done())),
      );
      const source = document.querySelector("canvas")!;
      const rect = source.getBoundingClientRect();
      const surface = document.createElement("canvas");
      const w = (surface.width = Math.round(rect.width)),
        h = (surface.height = Math.round(rect.height));
      const ctx = surface.getContext("2d")!;
      ctx.drawImage(source, 0, 0, w, h);
      const pixels = ctx.getImageData(0, 0, w, h).data;
      const controls = [
        ...document.querySelectorAll<HTMLElement>(
          ".machine,.mapButtons,.liveProbe,.views,.tools,.status,.playback",
        ),
      ]
        .filter((el) => el.offsetWidth)
        .map((el) => ({
          name: el.className,
          bounds: el.getBoundingClientRect(),
          hits: 0,
        }));
      let count = 0,
        margin = Infinity;
      for (let i = 0; i < w * h; i += 2) {
        if (pixels[i * 4 + 3] < 80) continue;
        const x = i % w,
          y = Math.floor(i / w);
        count++;
        margin = Math.min(margin, x, y, w - x - 1, h - y - 1);
        for (const c of controls) {
          const { left, right, top, bottom } = c.bounds;
          if (
            rect.x + x >= left &&
            rect.x + x <= right &&
            rect.y + y >= top &&
            rect.y + y <= bottom
          )
            c.hits++;
        }
      }
      return {
        count,
        margin,
        overlap: controls.filter((c) => c.hits > 3).map((c) => c.name),
      };
    });
  const failures: string[] = [];
  let tests = 0;
  for (const [width, height] of [
    [1440, 900],
    [1024, 768],
    [390, 845],
    [820, 850],
  ]) {
    await page.setViewportSize({ width, height });
    for (const [i, m] of machines.entries()) {
      await page.locator(".machine").click();
      await page.locator(".choices button").nth(i).click();
      assert.equal(new URL(page.url()).hash, "#" + m.id);
      for (const view of ["Cutaway", "Assembled", "Exploded"]) {
        if (view !== "Cutaway")
          await page.locator('[title="' + view + '"]').click();
        const angles =
          m.kind === "newcomen" ||
          m.kind === "beam" ||
          m.kind === "locomotive" ||
          m.kind === "marine"
            ? [-1, 0, 90, 180, 270]
            : [-1];
        for (const angle of angles) {
          if (angle >= 0)
            await page
              .getByLabel(m.kind === "newcomen" ? "Cycle phase" : "Shaft angle")
              .evaluate((el, angle) => {
                const setter = Object.getOwnPropertyDescriptor(
                  HTMLInputElement.prototype,
                  "value",
                )!.set!;
                setter.call(el, String(angle));
                el.dispatchEvent(new Event("input", { bubbles: true }));
              }, angle);
          const stats = await capture();
          tests++;
          if (stats.overlap.length || stats.count < 100 || stats.margin < 3)
            failures.push(
              [width, height, m.id, view, angle, JSON.stringify(stats)].join(
                " ",
              ),
            );
        }
      }
    }
    // Experiments reserve space for a different chart, imposed speed
    // and overlay controls. Exercise actual shared starting conditions.
    for (const link of [
      firingExample,
      firingExample.replace("Studio", "Thermal"),
      "#v12?v=1&d=1&lab=balance&rpm=7800",
      "#pmsm?v=1&d=1&weakening=1&lab=drive&rpm=8000&overlay=Field",
    ]) {
      await page.goto(base + link);
      await page.locator(".labSide").waitFor();
      const stats = await capture();
      tests++;
      if (stats.overlap.length || stats.count < 100 || stats.margin < 3)
        failures.push([width, height, link, JSON.stringify(stats)].join(" "));
    }
    console.log("Checked", width, "×", height);
  }
  assert.deepEqual(failures, []);
  console.log(tests, "camera bounds passed");
});
