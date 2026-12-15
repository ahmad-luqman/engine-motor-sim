import { createHash } from "node:crypto";
import { readdirSync } from "node:fs";
import { defineConfig, type Plugin } from "vite";

import { benchGroups } from "./src/sim/workshop";
import type { BenchSummary } from "./src/sim/workshop/types";

// The lazy picker and Workshop share this metadata without importing solvers.
// A solver update regenerates it in development and for production builds.
function workshopCatalog(): Plugin {
  const module = "virtual:workshop-catalog";
  return {
    name: "torquelab-workshop-catalog",
    resolveId(id) {
      if (id === module) return "\0" + module;
    },
    load(id) {
      if (id !== "\0" + module) return;
      const index: BenchSummary[] = Object.entries(benchGroups).flatMap(
        ([slice, group]) =>
          group.map(({ id, name, family, question, related, companion }) => ({
            id,
            name,
            family,
            question,
            related,
            companion,
            slice,
          })),
      );
      return "export default " + JSON.stringify(index);
    },
  };
}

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
        source: `// Cache Storage is shared by a whole origin. The scope keeps two copies
// hosted under different paths from deleting each other's files.
const prefix = "torquelab|" + self.registration.scope + "|";
const cache = prefix + "${version}";
const files = ${JSON.stringify(files)};
// A new build waits here until every tab of the old one has closed. An
// open tab keeps the worker and the cache that hold its lazy chunks.
self.addEventListener("install", (e) =>
  e.waitUntil(caches.open(cache).then((c) => c.addAll(files))),
);
self.addEventListener("activate", (e) =>
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith(prefix) && k !== cache)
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
  const own = caches.open(cache);
  e.respondWith(
    request.mode === "navigate"
      ? fetch(request).catch(() => own.then((c) => c.match("index.html", lookup)))
      : own
          .then((c) => c.match(request, lookup))
          .then((hit) => hit ?? fetch(request)),
  );
});
`,
      });
    },
  };
}

export default defineConfig({
  base: "./",
  plugins: [workshopCatalog(), offline()],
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
