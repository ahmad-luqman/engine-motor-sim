import { strict as assert } from "node:assert";
import { actionTimeout, withChrome } from "../scripts/chrome";
import { firingExample } from "../src/sim/experiment";

// Only the built app registers a service worker.
if (!process.argv.includes("--dist"))
  throw Error("Run the offline test against the build: add --dist.");

await withChrome(async (browser, base) => {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 820 },
  });
  const page = await context.newPage();
  const errors: string[] = [];
  page.setDefaultTimeout(actionTimeout);
  page.on("pageerror", (err) => errors.push(err.message));
  page.on("requestfailed", (r) => errors.push("failed " + r.url()));

  // One online visit installs the worker and precaches every build file.
  await page.goto(base + "#i4");
  await page.locator("canvas").waitFor();
  const cached = await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    const names = (await caches.keys()).filter((k) =>
      k.startsWith("torquelab-"),
    );
    const keys = await (await caches.open(names[0])).keys();
    return { names, urls: keys.map((r) => r.url) };
  });
  assert.equal(cached.names.length, 1);
  for (const part of ["index.html", "mark.svg", "workshop-", "three-core-"])
    assert.ok(
      cached.urls.some((u) => u.includes(part)),
      "precached " + part,
    );
  assert.ok(cached.urls.every((u) => u.startsWith(base)));

  // With the network gone, a cold reload still opens a 3D preset, the
  // lazily loaded workshop and a shared experiment.
  await context.setOffline(true);
  await page.reload();
  await page.locator("canvas").waitFor();
  assert.match(await page.locator(".status").innerText(), /Running|Paused/);
  await page.goto(base + "#lab/centrifugal-pump?v=1&speed=1080");
  await page.locator(".benchReadings").waitFor();
  assert.match(
    await page.locator(".benchReadings").innerText(),
    /Delivery\s+6\.45 L\/s/,
  );
  await page.goto(base + firingExample);
  await page.locator(".means").waitFor();
  assert.match(await page.locator(".means").innerText(), /40\.81 N·m/);
  assert.deepEqual(errors, []);
  await context.close();
  console.log(
    `Verified offline reload from ${cached.urls.length} cached files`,
  );
});
