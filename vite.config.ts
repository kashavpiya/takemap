import { defineConfig, type Plugin } from "vite";
import { cloudflare } from "@cloudflare/vite-plugin";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const MODEL_REL = "models/en-ru-uk.tzf.gz";
const MAX_PART_BYTES = 18 * 1024 * 1024;

// Split the 32 MiB TinyASR model into <25 MiB chunks for Cloudflare Workers Static Assets.
function splitLargeModel(): Plugin {
  let outDir = "dist";
  return {
    name: "split-large-model",
    apply: "build",
    configResolved(config) {
      outDir = config.build.outDir;
    },
    closeBundle() {
      const target = resolve(outDir, MODEL_REL);
      if (!existsSync(target)) return;
      const data = readFileSync(target);
      if (data.byteLength <= 24 * 1024 * 1024) return;
      const midpoint = Math.ceil(data.byteLength / 2);
      const chunks = [data.subarray(0, midpoint), data.subarray(midpoint)];
      if (chunks.some((c) => c.byteLength > MAX_PART_BYTES)) {
        throw Error("Model chunk exceeds safe Cloudflare asset size.");
      }
      chunks.forEach((chunk, i) => {
        writeFileSync(`${target}.part${i}`, chunk);
      });
      rmSync(target);
    },
  };
}

const isSpace = process.env.SPACE_BUILD === "1";

export default defineConfig(({ command }) => ({
  // Keep plain `vite dev` serving public/models directly; activate the Cloudflare Worker on builds (or `CF_DEV=1`).
  plugins:
    !isSpace && (command === "build" || process.env.CF_DEV === "1")
      ? [splitLargeModel(), cloudflare()]
      : [],
  build: isSpace ? { outDir: "dist-space", emptyOutDir: true } : undefined,
}));
