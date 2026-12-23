import type { Bindings } from "../db/types";
import { ProjectFiles } from "../storage/files";
import { AgentRepository } from "./repository";
import { validateFiles } from "./orchestrator";

export async function applyDeveloperFiles(bindings: Bindings, taskId: string) {
  if (!bindings.DB || !bindings.FILES) throw new Error("Project file storage requires D1 and R2.");
  const db = bindings.DB, repo = new AgentRepository(db);
  const task = await repo.task(taskId);
  if (!task || task.agent_type !== "developer" || task.status !== "completed") throw new Error("Approve a developer result before applying files.");
  const workflow = await repo.workflow(task.workflow_id);
  if (!workflow || workflow.status === "cancelled") throw new Error("Workflow is closed.");
  const artifact = (await repo.artifacts(task.workflow_id)).find(a => a.task_id === task.id);
  if (!artifact) throw new Error("Developer artifact was not found.");
  const files = validateFiles((JSON.parse(artifact.content) as {files?:unknown}).files);
  const store = new ProjectFiles(bindings.FILES);
  for (const [index,file] of files.entries()) {
    const fileId = artifact.id + "-" + index;
    const existing = await db.prepare("SELECT id FROM project_files WHERE id=?").bind(fileId).first();
    if (existing) continue;
    const key = "projects/" + task.project_id + "/generated/" + fileId;
    await store.write(key,file.content);
    const at = new Date().toISOString();
    await db.prepare("INSERT OR IGNORE INTO project_files (id,project_id,file_path,file_type,storage_key,version,created_at,updated_at) SELECT ?,?,?,?,?,COALESCE(MAX(version),0)+1,?,? FROM project_files WHERE project_id=? AND file_path=?")
      .bind(fileId,task.project_id,file.path,"text",key,at,at,task.project_id,file.path).run();
  }
  return { files:files.map(f=>f.path) };
}
