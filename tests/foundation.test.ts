import { describe, expect, it } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import type { Database, Statement } from "../lib/db/types";
import { handleApi } from "../lib/api/handler";
import { validateProject } from "../lib/projects/types";

function database(): Database {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(readFileSync("migrations/0001_foundation.sql", "utf8"));
  return { prepare(sql: string): Statement {
    let values: (string | number | null)[] = [];
    const statement: Statement = {
      bind(...args) { values = args; return statement; },
      async first<T>() { return (sqlite.prepare(sql).get(...values) ?? null) as T | null; },
      async all<T>() { return { results: sqlite.prepare(sql).all(...values) as T[] }; },
      async run() { return sqlite.prepare(sql).run(...values); },
    };
    return statement;
  } };
}
const input = { name: "Atlas", description: "Workspace", project_type: "Website", status: "Active" };
function request(method: string, body?: unknown) {
  return new Request("https://example.test/api/v1", { method, ...(body ? { body: JSON.stringify(body), headers: { "Content-Type": "application/json" } } : {}) });
}
describe("foundation", () => {
  it("validates project fields", () => {
    expect(validateProject({ ...input, name: " Atlas " }).name).toBe("Atlas");
    expect(() => validateProject({ ...input, name: " " })).toThrow();
    expect(() => validateProject({ ...input, status: "unknown" })).toThrow();
  });
  it("reports missing storage and planned services honestly", async () => {
    expect((await handleApi(request("GET"), ["health"], {})).status).toBe(200);
    expect((await handleApi(request("GET"), ["projects"], {})).status).toBe(503);
    expect((await handleApi(request("GET"), ["models"], {})).status).toBe(200);
  });
  it("runs migration and project lifecycle through the API", async () => {
    const bindings = { DB: database() };
    const created = await handleApi(request("POST", input), ["projects"], bindings);
    expect(created.status).toBe(201);
    const { data: project } = await created.json() as { data: { id: string } };
    const list = await handleApi(request("GET"), ["projects"], bindings);
    expect((await list.json() as { data: unknown[] }).data).toHaveLength(1);
    const stats = await handleApi(request("GET"), ["dashboard", "stats"], bindings);
    expect((await stats.json() as { data: unknown }).data).toEqual({ total: 1, active: 1, completed: 0, published: 0 });
    expect((await handleApi(request("PATCH", { ...input, status: "Completed" }), ["projects", project.id], bindings)).status).toBe(200);
    expect((await handleApi(request("DELETE"), ["projects", project.id], bindings)).status).toBe(200);
    expect((await handleApi(request("GET"), ["projects", project.id], bindings)).status).toBe(404);
  });
  it("returns validation and storage errors", async () => {
    expect((await handleApi(request("POST", { ...input, name: "" }), ["projects"], { DB: database() })).status).toBe(400);
    const broken: Database = { prepare() { throw new Error("unavailable"); } };
    expect((await handleApi(request("GET"), ["projects"], { DB: broken })).status).toBe(500);
  });
});