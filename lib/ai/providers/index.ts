import { OpenRouterCatalog } from "./openrouter";
import type { PublicCatalogAdapter } from "../types";
export const publicCatalogAdapters: ReadonlyMap<string, PublicCatalogAdapter> = new Map([
  ["openrouter", new OpenRouterCatalog()]
]);