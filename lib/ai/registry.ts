import snapshot from "./catalog.json";
import type { Database } from "../db/types";
import type { Catalog, Model, Provider } from "./types";

export const catalog = snapshot as Catalog;
export class RegistryRepository {
  constructor(private db?: Database) {}
  async providers(): Promise<Provider[]> {
    if (!this.db) return catalog.providers;
    const rows = await this.db.prepare("SELECT registry_metadata FROM ai_providers WHERE registry_metadata IS NOT NULL ORDER BY provider_name").all<{ registry_metadata: string }>();
    return rows.results.map(row => JSON.parse(row.registry_metadata) as Provider);
  }
  async models(): Promise<Model[]> {
    if (!this.db) return catalog.models;
    const rows = await this.db.prepare("SELECT registry_metadata FROM ai_models WHERE registry_metadata IS NOT NULL ORDER BY model_name").all<{ registry_metadata: string }>();
    return rows.results.map(row => JSON.parse(row.registry_metadata) as Model);
  }
  async verificationLogs(): Promise<unknown[]> {
    if (!this.db) return [];
    return (await this.db.prepare("SELECT provider_id, result, scope, checked_at, elapsed_ms FROM provider_verification_logs ORDER BY checked_at DESC LIMIT 100").all()).results;
  }
  get source() { return this.db ? "database" as const : "snapshot" as const; }
}