import { bindings, defineConfig, defineWorker } from "cf/config";
const databaseId = process.env.FACTORY_D1_ID;
const bucketName = process.env.FACTORY_R2_BUCKET;
export default defineConfig({
  worker: defineWorker({
    name: "ai-factory",
    entrypoint: "vinext/server/fetch-handler",
    compatibilityDate: "2026-12-22",
    assets: { htmlHandling: "none", notFoundHandling: "none", runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"] },
    env: {
      ASSETS: bindings.assets(),
      ...(process.env.BUILDER_MAX_FILES ? { BUILDER_MAX_FILES: bindings.text(process.env.BUILDER_MAX_FILES) } : {}),
      ...(process.env.BUILDER_STORAGE_BYTES ? { BUILDER_STORAGE_BYTES: bindings.text(process.env.BUILDER_STORAGE_BYTES) } : {}),
      ...(process.env.FACTORY_WORKERS_AI === "true" ? { AI: bindings.ai({ dev: { remote: true } }) } : {}),
      ...(process.env.WORKERS_AI_FREE_PLAN ? { WORKERS_AI_FREE_PLAN: bindings.text(process.env.WORKERS_AI_FREE_PLAN) } : {}),
      ...(process.env.FREE_ONLY_MODE ? { FREE_ONLY_MODE: bindings.text(process.env.FREE_ONLY_MODE) } : {}),
      ...(databaseId ? { DB: bindings.d1({ id: databaseId, name: "ai-factory" }) } : {}),
      ...(bucketName ? { FILES: bindings.r2({ name: bucketName }) } : {}),
    },
  }),
});
