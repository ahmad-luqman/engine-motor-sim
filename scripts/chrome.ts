import { chromium, type Browser } from "playwright";
import { createServer, preview } from "vite";

// Always use the URL chosen by Vite. A developer's own server can keep
// running on its existing port during verification and documentation.
export async function withChrome(
  run: (browser: Browser, base: string) => Promise<void>,
) {
  const address = { host: "127.0.0.1", port: 5194 };
  const base = process.argv.includes("--subpath") ? "/engine-motor-sim/" : "./";
  const server = process.argv.includes("--dist")
    ? await preview({ base, preview: address })
    : await createServer({ base, server: address });
  let browser: Browser | undefined;
  try {
    if ("listen" in server) await server.listen();
    browser = await chromium.launch({
      channel: process.env.CHROME_CHANNEL ?? "chrome",
      args: ["--enable-unsafe-swiftshader"],
    });
    await run(browser, server.resolvedUrls!.local[0]);
  } finally {
    await browser?.close();
    await server.close();
  }
}
