// Frame delivery in a real browser, including the UI, held-speed solver and
// GPU work. Use the same machine, browser and viewport for comparisons.
// Avoid absolute timing assertions in CI, where software GL is common.
import { withChrome, actionTimeout } from "./chrome";
import { firingExample } from "../src/sim/experiment";

await withChrome(async (browser, base) => {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    serviceWorkers: "block",
  });
  page.setDefaultTimeout(actionTimeout);
  await page.addInitScript(() => {
    const w = window as Window & { submissions?: number };
    w.submissions = 0;
    const gl = WebGL2RenderingContext.prototype;
    for (const name of [
      "drawElements",
      "drawArrays",
      "drawElementsInstanced",
      "drawArraysInstanced",
    ] as const) {
      const native = gl[name];
      // Count submissions across all passes, including shadows and finishing.
      Object.defineProperty(gl, name, {
        value(this: WebGL2RenderingContext, ...args: number[]) {
          w.submissions!++;
          return Reflect.apply(native, this, args);
        },
      });
    }
  });
  await page.goto(base + firingExample);
  await page.locator(".means").waitFor();
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  async function run(name: string) {
    await button("Play").press("Enter");
    await button("Pause").waitFor();
    const stats = await page.evaluate(async () => {
      for (let i = 0; i < 15; i++)
        await new Promise<number>((r) => requestAnimationFrame(r));
      const w = window as unknown as Window & { submissions: number };
      let last = await new Promise<number>((r) => requestAnimationFrame(r));
      const begin = w.submissions,
        times: number[] = [];
      for (let i = 0; i < 75; i++) {
        const now = await new Promise<number>((r) => requestAnimationFrame(r));
        times.push(now - last);
        last = now;
      }
      times.sort((a, b) => a - b);
      const gl = document.querySelector("canvas")!.getContext("webgl2")!;
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      return {
        renderer: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : "hidden",
        pixels: [gl.drawingBufferWidth, gl.drawingBufferHeight],
        drawsPerFrame: Math.round((w.submissions - begin) / times.length),
        fps: +((times.length * 1000) / times.reduce((a, b) => a + b)).toFixed(
          1,
        ),
        medianMs: +times[Math.floor(times.length / 2)].toFixed(2),
        p95Ms: +times[Math.floor(0.95 * times.length)].toFixed(2),
      };
    });
    await button("Pause").press("Enter");
    await button("Play").waitFor();
    console.log(name, stats);
  }
  await run("One view");
  if (await button("Dual 3D").count()) {
    await button("Dual 3D").click();
    await run("Dual 3D");
    await button("Dual 3D").click();
    await run("One view restored");
  }
});
