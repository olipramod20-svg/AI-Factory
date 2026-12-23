import type { Bindings } from "../db/types";
import { capabilities, freeStatuses } from "./types";
import { RegistryRepository } from "./registry";
import { publicCatalogAdapters } from "./providers";

const response = (data: unknown, status = 200) => Response.json(data, { status });
const error = (code: string, message: string, status: number) => response({ error: { code, message } }, status);

export async function handleRegistryApi(request: Request, path: string[], bindings: Bindings): Promise<Response> {
  const repo = new RegistryRepository(bindings.DB);
  const [resource, id, operation] = path;
  if (path.length > 3) return error("NOT_FOUND", "Endpoint not found.", 404);
  try {
    if (resource === "models" && request.method === "GET") {
      if (id === "capabilities" && !operation) return response({ data: capabilities });
      if (operation) return error("NOT_FOUND", "Endpoint not found.", 404);
      const models = await repo.models();
      if (id) {
        const model = models.find(m => m.id === id);
        return model ? response({ data: model, source: repo.source }) : error("NOT_FOUND", "Model not found.", 404);
      }
      const params = new URL(request.url).searchParams;
      const cap = params.get("capability");
      const free = params.get("free");
      if (cap && !capabilities.some(c => c === cap)) return error("VALIDATION", "Unknown capability.", 400);
      if (free && !freeStatuses.some(s => s === free)) return error("VALIDATION", "Unknown free-tier status.", 400);
      const provider = params.get("provider");
      const query = (params.get("q") ?? "").toLowerCase();
      return response({ source: repo.source, data: models.filter(m =>
        (!provider || m.providerId === provider) && (!cap || m.capabilities.some(c => c === cap)) &&
        (!free || m.freeTierStatus === free) && (!query || (m.name + " " + m.modelKey).toLowerCase().includes(query))) });
    }
    if (resource === "providers") {
      if (id === "verification" && !operation && request.method === "GET") {
        return response({ data: await repo.verificationLogs(), source: repo.source });
      }
      const providers = await repo.providers();
      if (!id && request.method === "GET") return response({ data: providers, source: repo.source });
      const provider = providers.find(p => p.id === id);
      if (!provider) return error("NOT_FOUND", "Provider not found.", 404);
      if (!operation && request.method === "GET") return response({ data: provider, source: repo.source });
      if (operation === "test" && request.method === "POST") {
        const adapter = publicCatalogAdapters.get(provider.id);
        if (!adapter) return response({ data: { status: "not_supported", scope: "public_catalog" } }, 200);
        const start = Date.now();
        try {
          const models = await adapter.listModels();
          return response({ data: { status: "catalog_reachable", scope: "public_catalog", modelCount: models.length,
            elapsedMs: Date.now() - start, checkedAt: new Date().toISOString() } });
        } catch {
          return response({ data: { status: "catalog_unavailable", scope: "public_catalog",
            elapsedMs: Date.now() - start, checkedAt: new Date().toISOString() } }, 503);
        }
      }
      if (operation === "catalog" && request.method === "GET") {
        const adapter = publicCatalogAdapters.get(provider.id);
        if (!adapter) return error("NOT_SUPPORTED", "Public catalog refresh is unavailable for this provider.", 503);
        try { return response({ data: await adapter.listModels(), source: "public_catalog" }); }
        catch { return error("CATALOG_UNAVAILABLE", "The public catalog could not be loaded.", 503); }
      }
    }
    return error("METHOD_NOT_ALLOWED", "Method not supported.", 405);
  } catch {
    return error("REGISTRY_UNAVAILABLE", "Registry storage is unavailable. Check database migrations.", 503);
  }
}