import { describe, expect, it, vi } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import type { Database, Statement } from "../lib/db/types";
import { handleApi } from "../lib/api/handler";
import { catalog } from "../lib/ai/registry";
import { normalizeOpenRouter, OpenRouterCatalog } from "../lib/ai/providers/openrouter";
import { publicCatalogAdapters } from "../lib/ai/providers";

function database(): Database {
  const sqlite = new DatabaseSync(":memory:");
  for (const migration of ["0001_foundation", "0002_model_registry", "0003_registry_seed"]) {
    sqlite.exec(readFileSync("migrations/" + migration + ".sql", "utf8"));
  }
  return { prepare(sql: string): Statement {
    let values: (string | number | null)[] = [];
    const statement: Statement = {
      bind(...args) { values = args; return statement; },
      async first<T>() { return (sqlite.prepare(sql).get(...values) ?? null) as T | null; },
      async all<T>() { return { results: sqlite.prepare(sql).all(...values) as T[] }; },
      async run() { return sqlite.prepare(sql).run(...values); }
    };
    return statement;
  } };
}
function call(path: string[], db?: Database, method = "GET", query = "") {
  return handleApi(new Request("https://example.test/api/v1/" + path.join("/") + query, { method }), path, { DB: db });
}
describe("model registry", () => {
  it("has unique providers and models with known providers", () => {
    expect(new Set(catalog.providers.map(p => p.id)).size).toBe(catalog.providers.length);
    expect(new Set(catalog.models.map(m => m.id)).size).toBe(catalog.models.length);
    expect(catalog.models.every(m => catalog.providers.some(p => p.id === m.providerId))).toBe(true);
    expect(catalog.models.every(m => m.freeTierStatus !== "verified_free")).toBe(true);
  });
  it("reads the migrated database and filters model metadata", async () => {
    const db = database();
    const providers = await (await call(["providers"], db)).json() as { data: unknown[]; source: string };
    expect(providers.source).toBe("database");
    expect(providers.data).toHaveLength(catalog.providers.length);
    const models = await (await call(["models"], db, "GET", "?provider=openrouter&capability=reasoning&free=free_documented")).json() as { data: unknown[] };
    expect(models.data).toHaveLength(1);
    expect((await call(["models"], db, "GET", "?capability=unknown")).status).toBe(400);
    expect((await call(["models", "missing"], db)).status).toBe(404);
    expect((await call(["providers", "verification"], db)).status).toBe(200);
  });
  it("falls back to the labeled snapshot without D1", async () => {
    const result = await (await call(["models"])).json() as { source: string; data: unknown[] };
    expect(result.source).toBe("snapshot");
    expect(result.data).toHaveLength(catalog.models.length);
  });
  it("normalizes only catalog-supported capabilities and pricing", () => {
    const model = normalizeOpenRouter({ id: "sample:free", name: "Sample", context_length: 8192,
      architecture: { input_modalities: ["text", "image"], output_modalities: ["text"] },
      supported_parameters: ["tools"], pricing: { prompt: "0", completion: "0" } }, "2026-12-23");
    expect(model?.capabilities).toEqual(["text", "image_understanding"]);
    expect(model?.toolCalling).toBe(true);
    expect(model?.freeTierStatus).toBe("free_documented");
    expect(normalizeOpenRouter({ id: "sample", name: "Sample", pricing: { prompt: "1", completion: "0" } }, "date")?.freeTierStatus).toBe("unverified");
    expect(normalizeOpenRouter({ id: 1 }, "date")).toBeNull();
  });
  it("handles catalog failures and distinguishes catalog checks from inference", async () => {
    const adapter = new OpenRouterCatalog(async () => new Response("unavailable", { status: 503 }));
    await expect(adapter.listModels()).rejects.toThrow("Public catalog is unavailable");
    const live = publicCatalogAdapters.get("openrouter")!;
    const mock = vi.spyOn(live, "listModels").mockResolvedValue(catalog.models);
    try {
      const r = await call(["providers", "openrouter", "test"], undefined, "POST");
      const body = await r.json() as { data: { status: string; scope: string } };
      expect(body.data.status).toBe("catalog_reachable");
      expect(body.data.scope).toBe("public_catalog");
    } finally { mock.mockRestore(); }
    expect((await call(["providers", "groq", "catalog"])).status).toBe(503);
  });
  it("reports database failures instead of silently substituting the snapshot", async () => {
    const db: Database = { prepare() { throw new Error("unavailable"); } };
    expect((await call(["providers"], db)).status).toBe(503);
  });
});