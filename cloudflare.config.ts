import { bindings, defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: "takemap",
    compatibilityDate: "2026-12-29",
    entrypoint: "./worker/index.ts",
    domains: ["takemap.piyakashav.xyz"],
    env: {
      ASSETS: bindings.assets(),
    },
    assets: {
      notFoundHandling: "single-page-application",
      runWorkerFirst: ["/models/en-ru-uk.tzf.gz"],
    },
    observability: {
      enabled: true,
      traces: {
        enabled: true,
      },
    },
  },
});
