import type { Bindings } from "../db/types";
import { routingContext } from "../ai/router/context";
import { RoutingHistoryRepository } from "../ai/router/history";
import { AgentRepository, type ReviewOutcome } from "./repository";
import { agents, isAgent, profile } from "./profiles";
import { Orchestrator } from "./orchestrator";
import { ProjectRepository } from "../projects/repository";
import { applyDeveloperFiles } from "./project-files";
import { validateLimits } from "./plan";
import { BuilderService } from "../projects/builder/service";

const reply = (data: unknown, status = 200) => Response.json(data,{status});
const fail = (code: string, message: string, status: number) => reply({error:{code,message}},status);
async function body(request: Request): Promise<Record<string,unknown>> {
  const reader = request.body?.getReader();
  if (!reader) throw new Error("A JSON body is required.");
  const chunks: Uint8Array[] = []; let size = 0;
  while (true) {
    const part = await reader.read(); if (part.done) break;
    size += part.value.byteLength;
    if (size > 12000) { await reader.cancel(); throw new Error("Request is too large."); }
    chunks.push(part.value);
  }
  const bytes = new Uint8Array(size); let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk,offset); offset += chunk.length; }
  const value: unknown = JSON.parse(new TextDecoder().decode(bytes));
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid request.");
  return value as Record<string,unknown>;
}
export async function handleAgentsApi(request: Request, path: string[], bindings: Bindings): Promise<Response> {
  const method = request.method, op = path[1];
  if (method === "GET" && path.length === 1) return reply({data:agents});
  if (method === "GET" && path.length === 2 && isAgent(op)) return reply({data:profile(op)});
  if (!bindings.DB) return fail("STORAGE_UNAVAILABLE","Agent workflows require D1.",503);
  const repo = new AgentRepository(bindings.DB);
  try {
    if (method === "GET") {
      if (path.length === 3 && isAgent(op) && path[2] === "tasks") return reply({data:await repo.tasks(undefined,op)});
      if (path.length === 2 && op === "workflows") return reply({data:await repo.workflows()});
      if (path.length === 2 && op === "tasks") return reply({data:await repo.tasks()});
      const workflowId = new URL(request.url).searchParams.get("workflowId") ?? undefined;
      if (path.length === 2 && op === "messages") return reply({data:await repo.messages(workflowId)});
      if (path.length === 2 && op === "reviews") return reply({data:await repo.reviews(workflowId)});
      if (path.length === 3 && op === "workflows") {
        const w = await repo.workflow(path[2]);
        return w ? reply({data:{workflow:w,tasks:await repo.tasks(w.id),dependencies:await repo.dependencies(w.id),
          artifacts:await repo.artifacts(w.id),messages:await repo.messages(w.id),reviews:await repo.reviews(w.id)}})
          : fail("NOT_FOUND","Workflow not found.",404);
      }
      if (path.length === 4 && op === "workflows" && path[3] === "report") {
        const w = await repo.workflow(path[2]);
        if (!w) return fail("NOT_FOUND","Workflow not found.",404);
        const tasks = await repo.tasks(w.id), artifacts = await repo.artifacts(w.id);
        return reply({data:{workflowId:w.id,status:w.status,reason:w.reason,
          counts:tasks.reduce<Record<string,number>>((counts,t)=>{ counts[t.status]=(counts[t.status] ?? 0)+1; return counts; },{}),
          tasks:tasks.map(t=>({id:t.id,title:t.title,agent:t.agent_type,status:t.status,model:t.model_id,failure:t.failure,
            artifacts:artifacts.filter(a=>a.task_id===t.id).map(a=>a.id)})),reviews:await repo.reviews(w.id)}});
      }
      return fail("NOT_FOUND","Endpoint not found.",404);
    }
    if (method !== "POST") return fail("METHOD_NOT_ALLOWED","Method not supported.",405);
    if (op === "workflows" && path.length === 2) {
      const input = await body(request);
      if (typeof input.projectId !== "string" || typeof input.request !== "string" ||
        input.request.trim().length < 12 || input.request.length > 6000) throw new Error("Provide a project ID and a request of 12–6000 characters.");
      if (!await new ProjectRepository(bindings.DB).get(input.projectId)) return fail("NOT_FOUND","Project not found.",404);
      return reply({data:await repo.create(input.projectId,input.request.trim(),validateLimits(input.limits))},201);
    }
    if (op === "workflows" && path.length === 4) {
      const w = await repo.workflow(path[2]);
      if (!w) return fail("NOT_FOUND","Workflow not found.",404);
      const action = path[3];
      if (action === "pause" || action === "resume" || action === "cancel") return reply({data:await repo.control(w.id,action)});
      if (action === "step") {
        const { context, config } = await routingContext(bindings);
        const builder=new BuilderService(bindings);
        return reply({data:await new Orchestrator(repo,context,config,new RoutingHistoryRepository(bindings.DB),
          (workflow,t,max)=>builder.context(workflow.project_id,t.task_description,t.id,max,workflow.request)).step(w.id)});
      }
    }
    if (op === "tasks" && path.length === 4) {
      const t = await repo.task(path[2]);
      const w = t && await repo.workflow(t.workflow_id);
      if (!t || !w) return fail("NOT_FOUND","Task not found.",404);
      if (path[3] === "apply") return reply({data:await applyDeveloperFiles(bindings,t.id)});
      if (w.status === "cancelled" || w.status === "completed") throw new Error("Workflow is closed.");
      if (path[3] === "cancel") return reply({data:await repo.cancelTask(w,t)});
      if (path[3] === "review-check") {
        const {context,config} = await routingContext(bindings);
        await new Orchestrator(repo,context,config,new RoutingHistoryRepository(bindings.DB)).review(w.id,t.id);
        return reply({data:{reviewed:true}});
      }
      if (path[3] === "retry" || path[3] === "reassign") {
        const input = path[3] === "reassign" ? await body(request) : {};
        if (path[3] === "reassign" && !isAgent(input.agent)) throw new Error("Unknown agent.");
        if (path[3] === "reassign" && isAgent(input.agent) && ["pending","ready"].includes(t.status))
          return reply({data:await repo.assign(w,t,input.agent)});
        return reply({data:await repo.retry(w,t,isAgent(input.agent) ? input.agent : undefined)});
      }
      if (path[3] === "review") {
        const input = await body(request);
        if (!["approved","warnings","changes_requested","rejected"].includes(String(input.outcome)) ||
          typeof input.feedback !== "string" || input.feedback.length > 2000) throw new Error("Invalid review.");
        return reply({data:await repo.review(w,t,input.outcome as ReviewOutcome,input.feedback)});
      }
    }
    return fail("NOT_FOUND","Endpoint not found.",404);
  } catch (e) {
    return fail("AGENT_REQUEST_FAILED",e instanceof Error ? e.message : "Agent request failed.",400);
  }
}
