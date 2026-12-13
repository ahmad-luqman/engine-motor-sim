import { createHash } from "node:crypto";
import { readdirSync } from "node:fs";
import { defineConfig, type Plugin } from "vite";

// Offline use: precache the built app under a name derived from its files.
// Hashed assets are served from the cache. A navigation tries the network
// first, so a new build replaces the old one on the next online visit.
function offline(): Plugin {
  return {
    name: "torquelab-offline",
    apply: "build",
    generateBundle(_, bundle) {
      const files = [
        "./",
        "index.html",
        ...readdirSync("public"),
        ...Object.keys(bundle).filter((f) => f !== "index.html"),
      ];
      const version = createHash("sha256")
        .update(
          Object.values(bundle)
            .map((f) => f.fileName + ("code" in f ? f.code.length : ""))
            .join("|"),
        )
        .digest("hex")
        .slice(0, 12);
      this.emitFile({
        type: "asset",
        fileName: "sw.js",
        source: `const cache = "torquelab-${version}";
const files = ${JSON.stringify(files)};
self.addEventListener("install", (e) =>
  e.waitUntil(
    caches
      .open(cache)
      .then((c) => c.addAll(files))
      .then(() => self.skipWaiting()),
  ),
);
self.addEventListener("activate", (e) =>
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith("torquelab-") && k !== cache)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  ),
);
// A module script and the precache request differ in their headers.
const lookup = { ignoreVary: true };
self.addEventListener("fetch", (e) => {
  const request = e.request;
  if (request.method !== "GET" || !request.url.startsWith(self.location.origin))
    return;
  e.respondWith(
    request.mode === "navigate"
      ? fetch(request).catch(() => caches.match("index.html", lookup))
      : caches.match(request, lookup).then((hit) => hit ?? fetch(request)),
  );
});
`,
      });
    },
  };
}

export default defineConfig({
  base: "./",
  plugins: [offline()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("/three/build/three.core.js")) return "three-core";
          if (id.includes("/three/")) return "three-renderer";
          if (
            id.includes("/react-dom/") ||
            id.includes("/react/") ||
            id.includes("/scheduler/")
          )
            return "react";
        },
      },
    },
  },
});
