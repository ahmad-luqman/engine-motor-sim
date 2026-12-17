// Load and frame-time profile of every preset and Workshop bench.
//
//   npm run profile -- --dist --headed [--only=i4,centrifugal-pump] [--out=FILE]
//
// Each machine opens in a fresh page, on a desktop profile and on a phone
// profile (small viewport, 3x pixels, CPU slowed 4x). A final pass browses
// everything in one tab to expose heap or WebGL-context growth.
// Use --headed for GPU timings: headless Chrome usually renders in software.
// Compare runs on the same computer only; this is not a CI assertion.
import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import type { Browser, Page } from "playwright";
import { actionTimeout, withChrome } from "./chrome";
import { machines } from "../src/sim/catalog";
import { benches, encodeLab } from "../src/sim/workshop";
import { benchDefaults } from "../src/sim/workshop/types";

const arg = (name: string) =>
  process.argv.find((a) => a.startsWith(`--${name}=`))?.split("=")[1];
const only = arg("only")?.split(",");
const out = arg("out") ?? "output/profile.json";
// Frame intervals snap to the display refresh, so repeat and take medians.
const repeat = Number(arg("repeat") ?? 1);

type Target = { id: string; kind: "preset" | "bench"; hash: string };
const targets: Target[] = [
  ...machines.map((m) => ({
    id: m.id,
    kind: "preset" as const,
    hash: "#" + m.id,
  })),
  ...benches.map((b) => ({
    id: b.id,
    kind: "bench" as const,
    hash: encodeLab(b, benchDefaults(b)).replace(/^#?/, "#"),
  })),
].filter((t) => !only || only.includes(t.id));

const profiles = {
  desktop: { viewport: { width: 1440, height: 900 }, dpr: 1, cpu: 1 },
  phone: { viewport: { width: 390, height: 844 }, dpr: 3, cpu: 4 },
};

// Counts draw submissions, long tasks and main-thread time spent in
// animation-frame callbacks, and stamps readiness inside the page so that
// Playwright's polling interval is not part of the load time.
function instrument() {
  const w = window as Window & {
    draws?: number;
    longTasks?: number[];
    readyAt?: number;
    rafMs?: number;
  };
  w.draws = 0;
  w.longTasks = [];
  w.rafMs = 0;
  const native = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) =>
    native((t) => {
      const start = performance.now();
      cb(t);
      w.rafMs! += performance.now() - start;
    });
  const stamp = () => {
    if (w.readyAt === undefined) w.readyAt = performance.now();
  };
  new MutationObserver(() => {
    if (document.querySelector(".schematic > svg")) stamp();
  }).observe(document, { subtree: true, childList: true });
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) w.longTasks!.push(e.duration);
  }).observe({ type: "longtask", buffered: true });
  const gl = WebGL2RenderingContext.prototype;
  for (const name of [
    "drawElements",
    "drawArrays",
    "drawElementsInstanced",
    "drawArraysInstanced",
  ] as const) {
    const native = gl[name];
    Object.defineProperty(gl, name, {
      value(this: WebGL2RenderingContext, ...args: number[]) {
        w.draws!++;
        stamp();
        return Reflect.apply(native, this, args);
      },
    });
  }
}

// Frame times while the machine animates, after a short warm-up.
function sampleFrames(frames: number) {
  const raf = () => new Promise<number>((r) => requestAnimationFrame(r));
  return (async () => {
    const w = window as unknown as {
      draws: number;
      longTasks: number[];
      rafMs: number;
    };
    for (let i = 0; i < 10; i++) await raf();
    const longBefore = w.longTasks.length;
    const drawsBefore = w.draws;
    const rafBefore = w.rafMs;
    let last = await raf();
    const times: number[] = [];
    for (let i = 0; i < frames; i++) {
      const now = await raf();
      times.push(now - last);
      last = now;
    }
    const sorted = [...times].sort((a, b) => a - b);
    const during = w.longTasks.slice(longBefore);
    const mem = (performance as { memory?: { usedJSHeapSize: number } }).memory;
    return {
      medianMs: sorted[Math.floor(sorted.length / 2)],
      p95Ms: sorted[Math.floor(sorted.length * 0.95)],
      drawsPerFrame: (w.draws - drawsBefore) / frames,
      // Callback time includes this sampler's own trivial callbacks.
      scriptMsPerFrame: (w.rafMs - rafBefore) / frames,
      longTasksWhileRunning: during.length,
      longestTaskMs: Math.max(0, ...during),
      heapMB: mem ? mem.usedJSHeapSize / 2 ** 20 : NaN,
    };
  })();
}

async function openPage(browser: Browser, p: (typeof profiles)["desktop"]) {
  const context = await browser.newContext({
    viewport: p.viewport,
    deviceScaleFactor: p.dpr,
    serviceWorkers: "block",
  });
  const page = await context.newPage();
  page.setDefaultTimeout(actionTimeout * 2);
  // tsx keeps function names with a helper that the page lacks.
  await page.addInitScript("globalThis.__name = (f) => f");
  await page.addInitScript(instrument);
  const cdp = await context.newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: p.cpu });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  return { page, cdp, errors };
}

// A preset is ready when its canvas has drawn its first frame.
// A bench opens paused from a link, so start its animation first.
async function ready(page: Page, t: Target) {
  if (t.kind === "preset") {
    await page.locator("canvas").first().waitFor();
    await page.waitForFunction(() => (window as { draws?: number }).draws! > 0);
  } else {
    await page.locator(".schematic > svg").waitFor();
    await page.getByTitle("Play animation").click();
  }
}

async function measure(
  browser: Browser,
  base: string,
  t: Target,
  name: string,
) {
  const p = profiles[name as keyof typeof profiles];
  const { page, errors } = await openPage(browser, p);
  await page.goto(base + t.hash);
  await ready(page, t);
  const nav = await page.evaluate(() => {
    const w = window as unknown as { longTasks: number[]; readyAt: number };
    return {
      // From navigation start to the first 3D draw or the bench diagram.
      readyMs: w.readyAt,
      longTasksDuringLoad: w.longTasks.length,
      blockingMs: w.longTasks.reduce((s, d) => s + Math.max(0, d - 50), 0),
    };
  });
  const frames = await page.evaluate(sampleFrames, 90);
  await page.context().close();
  return { ...nav, ...frames, errors };
}

// Browse every machine in one tab with hash navigation, as a learner would.
async function browse(browser: Browser, base: string) {
  const { page, cdp } = await openPage(browser, profiles.desktop);
  await page.goto(base + targets[0].hash);
  await ready(page, targets[0]);
  const heap = async () => {
    await cdp.send("HeapProfiler.collectGarbage");
    return page.evaluate(
      () =>
        (performance as unknown as { memory: { usedJSHeapSize: number } })
          .memory.usedJSHeapSize /
        2 ** 20,
    );
  };
  const trail: { id: string; heapMB: number; canvases: number }[] = [];
  for (const round of [1, 2])
    for (const t of targets) {
      await page.evaluate((h) => (location.hash = h), t.hash);
      await ready(page, t);
      await page.waitForTimeout(150);
      if (t === targets[targets.length - 1] || t === targets[0])
        trail.push({
          id: `round ${round} ${t.id}`,
          heapMB: await heap(),
          canvases: await page.locator("canvas").count(),
        });
    }
  await page.context().close();
  return trail;
}

// The median of every numeric field across repeated runs.
function median<R extends Record<string, unknown>>(runs: R[]): R {
  const mid = (k: string) => {
    const v = runs.map((r) => r[k] as number).sort((a, b) => a - b);
    return v[Math.floor(v.length / 2)];
  };
  return Object.fromEntries(
    Object.entries(runs[0]).map(([k, v]) => [
      k,
      typeof v === "number" ? mid(k) : v,
    ]),
  ) as R;
}

await withChrome(async (browser, base) => {
  const results: Record<string, unknown>[] = [];
  for (const name of Object.keys(profiles))
    for (const t of targets) {
      try {
        const runs = [];
        for (let i = 0; i < repeat; i++)
          runs.push(await measure(browser, base, t, name));
        const r = median(runs);
        results.push({ profile: name, id: t.id, kind: t.kind, ...r });
        process.stdout.write(
          `${name.padEnd(8)} ${t.id.padEnd(28)} ready ${r.readyMs.toFixed(0).padStart(5)} ms  ` +
            `frame p50 ${r.medianMs.toFixed(1).padStart(5)} p95 ${r.p95Ms.toFixed(1).padStart(5)}  ` +
            `script ${r.scriptMsPerFrame.toFixed(2).padStart(5)}  ` +
            `draws ${r.drawsPerFrame.toFixed(0).padStart(4)}  heap ${r.heapMB.toFixed(0)} MB\n`,
        );
      } catch (e) {
        results.push({
          profile: name,
          id: t.id,
          kind: t.kind,
          failed: String(e),
        });
        console.log(`${name} ${t.id} FAILED ${e}`);
      }
    }
  const trail = only ? [] : await browse(browser, base);
  console.table(trail);
  // output/ is ignored by git, so a fresh checkout has no such folder.
  await mkdir(dirname(out), { recursive: true });
  await writeFile(out, JSON.stringify({ results, trail }, null, 1));
  console.log("Wrote " + out);
});
