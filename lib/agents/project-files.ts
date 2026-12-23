import type { Bindings } from "../db/types";
import { AgentRepository } from "./repository";
import { validateFiles } from "./orchestrator";
import { ProjectFilesystem } from "../projects/builder/filesystem";

export async function applyDeveloperFiles(bindings: Bindings, taskId: string) {
  if (!bindings.DB || !bindings.FILES) throw new Error("Project file storage requires D1 and R2.");
  const repo = new AgentRepository(bindings.DB), task = await repo.task(taskId);
  if (!task || task.agent_type !== "developer" || task.status !== "completed") throw new Error("Approve a developer result before applying files.");
  const workflow = await repo.workflow(task.workflow_id);
  if (!workflow || workflow.status === "cancelled") throw new Error("Workflow is closed.");
  const artifact = (await repo.artifacts(task.workflow_id)).find(a => a.task_id === task.id);
  if (!artifact) throw new Error("Developer artifact was not found.");
  const files = validateFiles((JSON.parse(artifact.content) as {files?:unknown}).files);
  const fs = new ProjectFilesystem(bindings,task.project_id);
  let checkpoint=false;
  for (const [index,file] of files.entries()) {
    const id=artifact.id+"-"+index;
    if (await fs.byId(id)) continue;
    const prior=await fs.latest(file.path);
    if (prior && !prior.deleted) {
      const inspected=await bindings.DB.prepare("SELECT file_id FROM project_task_context_files WHERE task_id=? AND file_id=?").bind(task.id,prior.id).first();
      if (!inspected || file.expectedVersion!==prior.version) throw new Error("Existing file was not inspected at its current version: "+file.path);
    }
    if (!checkpoint) { await fs.checkpoint("Before applying developer task "+task.title); checkpoint=true; }
    await fs.write(file.path,file.content,file.expectedVersion ?? 0,"developer","Applied "+task.title,id);
  }
  return { files:files.map(f=>f.path) };
}
