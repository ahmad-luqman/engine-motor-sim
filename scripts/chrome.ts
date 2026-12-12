import { chromium, type Browser } from "playwright";
import { createServer } from "vite";

// Always use the URL chosen by Vite. A developer's own server can keep
// running on its existing port during verification and documentation.
export async function withChrome(
  run: (browser: Browser, base: string) => Promise<void>,
) {
  const server = await createServer({
    server: { host: "127.0.0.1", port: 5194 },
  });
  let browser: Browser | undefined;
  try {
    await server.listen();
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
