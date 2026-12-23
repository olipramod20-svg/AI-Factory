import { handleAgentsApi } from "../agents/api";
import { handleRouterApi } from "../ai/router/api";
import { handleRegistryApi } from "../ai/api";
import type { Bindings } from "../db/types";
import { ProjectRepository } from "../projects/repository";
import { validateProject } from "../projects/types";
import { handleBuilderApi } from "../projects/builder/api";
function reply(data: unknown, status = 200) { return Response.json(data, { status }); }
function fail(code: string, message: string, status: number) { return reply({ error: { code, message } }, status); }
export async function handleApi(request: Request, path: string[], bindings: Bindings): Promise<Response> {
  const route = path.join("/");
  const method = request.method;
  if (route === "health" && method === "GET") return reply({ data: { service: "ai-factory", status: "ok", storage: bindings.DB ? "configured" : "unconfigured" } });
  if (path[0] === "agents") return handleAgentsApi(request, path, bindings);
  if (path[0] === "router") return handleRouterApi(request, path, bindings);
  if (path[0] === "models" || path[0] === "providers") return handleRegistryApi(request, path, bindings);
  if (path[0] === "projects") {
    const response=await handleBuilderApi(request,path,bindings);
    if (response) return response;
  }
  if (path[0] === "projects" && path[2] === "files" && (path.length === 3 || path.length === 4)) {
    if (method !== "GET") return fail("METHOD_NOT_ALLOWED","Method not supported.",405);
    if (!bindings.DB) return fail("STORAGE_UNAVAILABLE","Workspace storage is not configured.",503);
    try {
      if (!await new ProjectRepository(bindings.DB).get(path[1])) return fail("NOT_FOUND","Project not found.",404);
      if (path.length === 3) {
        const rows = await bindings.DB.prepare("SELECT id,file_path,version,created_at FROM project_files WHERE project_id=? ORDER BY file_path,version DESC LIMIT 200").bind(path[1]).all();
        return reply({data:rows.results});
      }
      const row = await bindings.DB.prepare("SELECT storage_key FROM project_files WHERE project_id=? AND id=?").bind(path[1],path[3]).first<{storage_key:string}>();
      if (!row) return fail("NOT_FOUND","File not found.",404);
      if (!bindings.FILES) return fail("STORAGE_UNAVAILABLE","File storage is not configured.",503);
      const file = await bindings.FILES.get(row.storage_key);
      return file ? new Response(file.body,{headers:{"Content-Type":"text/plain; charset=utf-8"}}) : fail("NOT_FOUND","File content not found.",404);
    } catch { return fail("STORAGE_ERROR","Project files are unavailable.",500); }
  }
  const projects = path[0] === "projects" && path.length <= 2;
  if (!projects && route !== "dashboard/stats") return fail("NOT_FOUND", "Endpoint not found.", 404);
  if (!bindings.DB) return fail("STORAGE_UNAVAILABLE", "Workspace storage is not configured.", 503);
  const repo = new ProjectRepository(bindings.DB);
  try {
    if (route === "dashboard/stats" && method === "GET") return reply({ data: await repo.stats() });
    if (route === "projects" && method === "GET") return reply({ data: await repo.list() });
    if (route === "projects" && method === "POST") {
      let input;
      try { input = validateProject(await request.json()); } catch (e) { return fail("VALIDATION", e instanceof Error ? e.message : "Invalid project.", 400); }
      return reply({ data: await repo.create(input) }, 201);
    }
    if (projects && path[1]) {
      const id = path[1];
      if (method === "GET") {
        const project = await repo.get(id);
        return project ? reply({ data: project }) : fail("NOT_FOUND", "Project not found.", 404);
      }
      if (method === "PATCH") {
        let input;
        try { input = validateProject(await request.json()); } catch (e) { return fail("VALIDATION", e instanceof Error ? e.message : "Invalid project.", 400); }
        const project = await repo.update(id, input);
        return project ? reply({ data: project }) : fail("NOT_FOUND", "Project not found.", 404);
      }
      if (method === "DELETE") return await repo.delete(id) ? reply({ data: { deleted: true } }) : fail("NOT_FOUND", "Project not found.", 404);
    }
    return fail("METHOD_NOT_ALLOWED", "Method not supported.", 405);
  } catch {
    return fail("STORAGE_ERROR", "Workspace storage is unavailable. Check the database configuration and migrations.", 500);
  }
}
