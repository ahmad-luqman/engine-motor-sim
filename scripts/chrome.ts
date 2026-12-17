import { chromium, type Browser } from "playwright";
import { createServer, preview } from "vite";

// Software WebGL on hosted runners can take several seconds to compile
// the first frame and to read back a high-resolution PNG.
export const actionTimeout = process.env.CI ? 60_000 : 12_000;

// Always use the URL chosen by Vite. A developer's own server can keep
// running on its existing port during verification and documentation.
export async function withChrome(
  run: (browser: Browser, base: string) => Promise<void>,
) {
  const address = { host: "127.0.0.1", port: 5194 };
  const base = process.argv.includes("--subpath") ? "/torquelab/" : "./";
  const server = process.argv.includes("--dist")
    ? await preview({ base, preview: address })
    : await createServer({ base, server: address });
  let browser: Browser | undefined;
  try {
    if ("listen" in server) await server.listen();
    // Under Xvfb let ANGLE use Mesa's CPU OpenGL driver. SwiftShader can
    // leave several seconds of animated frames queued before a UI action.
    const mesa =
      process.platform === "linux" &&
      process.env.DISPLAY &&
      process.env.LIBGL_ALWAYS_SOFTWARE === "1";
    browser = await chromium.launch({
      // --headed uses the real GPU, which frame-time profiles need.
      headless: !process.argv.includes("--headed"),
      channel: process.env.CHROME_CHANNEL ?? "chrome",
      args: mesa
        ? [
            "--enable-gpu",
            "--use-gl=angle",
            "--use-angle=gl",
            "--ignore-gpu-blocklist",
          ]
        : ["--enable-unsafe-swiftshader"],
    });
    await run(browser, server.resolvedUrls!.local[0]);
  } finally {
    await browser?.close();
    await server.close();
  }
}
