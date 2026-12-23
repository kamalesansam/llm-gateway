import { resolve } from "node:path";
import { defineConfig, type Plugin } from "vite";
import { fillSlots, siteSlots } from "./src/site.ts";

// Writes the graph, the tables, the proof and the ticket into the HTML from the replay itself, so
// the first view needs no script, and fails the build when the copy's claims stop being true.
function replaySlots(): Plugin {
  let slots: Record<string, string> | undefined;
  return {
    name: "replay-slots",
    async transformIndexHtml(html) {
      slots ??= await siteSlots();
      return fillSlots(html, slots);
    },
  };
}

// Preloads the headline face, the largest text on the first screen, by its built file name.
function preloadVoice(): Plugin {
  return {
    name: "preload-voice",
    transformIndexHtml: {
      order: "post",
      handler(_html, ctx) {
        const file = Object.keys(ctx.bundle ?? {}).find((name) =>
          /old-standard-tt-latin-400-normal.*\.woff2$/.test(name),
        );
        if (!file) return [];
        return [
          {
            tag: "link",
            attrs: {
              rel: "preload",
              as: "font",
              type: "font/woff2",
              crossorigin: "",
              href: `/llm-gateway/${file}`,
            },
            injectTo: "head-prepend",
          },
        ];
      },
    },
  };
}

export default defineConfig({
  base: "/llm-gateway/",
  plugins: [replaySlots(), preloadVoice()],
  build: {
    target: "es2023",
    assetsInlineLimit: 0,
    rollupOptions: { input: { main: resolve("index.html"), notfound: resolve("404.html") } },
  },
});
