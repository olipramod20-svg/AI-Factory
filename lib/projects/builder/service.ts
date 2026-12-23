import type { Bindings, Statement } from "../../db/types";
import { ProjectRepository } from "../repository";
import { inferSpecification, projectType, validateSpec, type Category, type Specification, categories } from "./specification";
import { selectTemplate } from "./templates";
import { ProjectFilesystem } from "./filesystem";
import { AgentRepository } from "../../agents/repository";
import { Orchestrator } from "../../agents/orchestrator";
import { routingContext } from "../../ai/router/context";
import { RoutingHistoryRepository } from "../../ai/router/history";

const now=()=>new Date().toISOString(), uuid=()=>crypto.randomUUID();
export interface DraftPlan {
  overview:string; stack:string[]; architecture:string; directory:string[]; milestones:{title:string;dependsOn:number[]}[];
  features:string[]; database:string; api:string; design:string; assets:string[]; testing:string[]; risks:string[];
  acceptance:string[]; templateId:string; source:"template"|"agent"; tasks?:unknown[];
  specification?:Specification;
}
const areas:Record<Category,string[]> = {
  website:["Content and layout","Responsive styling","Review content and navigation"],
  web_app:["Application structure","Interactive features","Review user flows"],
  mobile:["Screen structure","Navigation and interactions","Review device layouts"],
  desktop:["Window structure","Desktop interactions","Review application behavior"],
  game_2d:["Game loop and scenes","Controls and mechanics","Review gameplay"],
  game_3d:["Scene and camera","Interaction and rendering","Review performance plan"],
  api:["Endpoint design","Request and data handling","Review API behavior"],
  ai:["Application interface","Model workflow design","Review response handling"],
  research:["Research questions","Source review and findings","Review conclusions"],
  business:["Business workflows","Reports and interactions","Review acceptance criteria"],
  software:["Module design","Core implementation","Review behavior"]
};
export function draftPlan(spec:Specification,templateId?:string):DraftPlan {
  const template=selectTemplate(spec,templateId);
  const milestones=areas[spec.category].map((title,i)=>({title,dependsOn:i ? [i-1] : []}));
  return {overview:spec.objective,stack:spec.technologies.length ? spec.technologies : template.technologies,
    architecture:areas[spec.category].slice(0,2).join(" and "),directory:Object.keys(template.files),
    milestones,features:spec.features.length ? spec.features : [spec.objective],database:spec.database || "To be determined",
    api:spec.api || "To be determined",design:spec.design || "To be determined",assets:spec.assets,
    testing:spec.testing.length ? spec.testing : ["Review acceptance criteria and propose tests"],
    risks:spec.questions,acceptance:spec.requirements.length ? spec.requirements : ["Review the requested objective with the user"],
    templateId:template.id,source:"template"};
}
export class BuilderService {
  constructor(private bindings:Bindings) { if (!bindings.DB) throw new Error("D1 is required."); }
  private get db() { return this.bindings.DB!; }
  private stmt(sql:string,...values:(string|number|null)[]) { return this.db.prepare(sql).bind(...values); }
  private async batch(s:Statement[]) { if (!this.db.batch) throw new Error("Atomic batches are required."); await this.db.batch(s); }
  async project(id:string) {
    const p=await new ProjectRepository(this.db).get(id); if (!p) throw new Error("Project not found."); return p;
  }
  async create(input:Record<string,unknown>) {
    if (typeof input.request!=="string" || input.request.trim().length<12 || input.request.length>6000) throw new Error("Describe the project in 12–6000 characters.");
    if (input.name!==undefined && (typeof input.name!=="string" || input.name.trim().length>100)) throw new Error("Invalid project name.");
    if (input.category!==undefined && !categories.some(c=>c===input.category)) throw new Error("Unknown category.");
    const spec=inferSpecification(input.request, input.name as string|undefined,input.category as Category|undefined);
    if (input.technologies!==undefined) spec.technologies=input.technologies as string[];
    if (input.features!==undefined) spec.features=input.features as string[];
    if (input.design!==undefined) spec.design=input.design as string;
    validateSpec(spec);
    const id=uuid(), at=now();
    await this.batch([
      this.stmt("INSERT INTO projects (id,name,description,project_type,status,visibility,created_at,updated_at) VALUES (?,?,?,?,'Draft','shared',?,?)",
        id,spec.name,spec.objective.slice(0,2000),projectType(spec.category),at,at),
      this.stmt("INSERT INTO project_specifications (project_id,specification,updated_at) VALUES (?,?,?)",id,JSON.stringify(spec),at)
    ]);
    return {project:await this.project(id),specification:spec};
  }
  async specification(id:string) {
    await this.project(id);
    const row=await this.stmt("SELECT specification FROM project_specifications WHERE project_id=?",id).first<{specification:string}>();
    if (row) return JSON.parse(row.specification) as Specification;
    const p=await this.project(id);
    return inferSpecification(p.description || p.name,p.name);
  }
  async saveSpecification(id:string,value:unknown) {
    await this.project(id); const spec=validateSpec(value), at=now();
    await this.batch([
      this.stmt("INSERT INTO project_specifications (project_id,specification,updated_at) VALUES (?,?,?) ON CONFLICT(project_id) DO UPDATE SET specification=excluded.specification,updated_at=excluded.updated_at",id,JSON.stringify(spec),at),
      this.stmt("UPDATE projects SET name=?,description=?,project_type=?,updated_at=? WHERE id=?",spec.name,spec.objective.slice(0,2000),projectType(spec.category),at,id)
    ]);
    return spec;
  }
  async plan(id:string) {
    await this.project(id);
    const row=await this.stmt("SELECT * FROM project_plans WHERE project_id=? ORDER BY created_at DESC LIMIT 1",id).first<{id:string;workflow_id:string|null;plan:string;status:string}>();
    return row ? {...row,plan:JSON.parse(row.plan) as DraftPlan} : null;
  }
  async generatePlan(id:string,templateId?:string) {
    const spec=await this.specification(id), plan={...draftPlan(spec,templateId),specification:spec}, at=now(), planId=uuid();
    const agents=new AgentRepository(this.db);
    const workflow=await agents.create(id,("Develop this project using starter "+plan.templateId+
      ". Plan the necessary architecture and developer tasks, with review dependencies. Specification: "+JSON.stringify(spec)).slice(0,6000));
    await this.stmt("INSERT INTO project_plans (id,project_id,workflow_id,plan,status,created_at,updated_at) VALUES (?,?,?,?,'draft',?,?)",
      planId,id,workflow.id,JSON.stringify(plan),at,at).run();
    await this.advance(id);
    return this.plan(id);
  }
  async advance(id:string,resume=false) {
    const plan=await this.plan(id); if (!plan?.workflow_id) throw new Error("Generate a plan first.");
    const repo=new AgentRepository(this.db), w=await repo.workflow(plan.workflow_id);
    if (!w) throw new Error("Workflow not found.");
    if (resume && w.status==="paused" && (await repo.tasks(w.id)).some(t=>t.status==="waiting")) await repo.control(w.id,"resume");
    const {context,config}=await routingContext(this.bindings);
    const engine=new Orchestrator(repo,context,config,new RoutingHistoryRepository(this.db),async (w,t,max)=>this.context(id,t.task_description,t.id,max,w.request));
    await engine.step(w.id);
    const tasks=await repo.tasks(w.id), planner=tasks.find(t=>t.agent_type==="planner");
    if (planner && ["review","completed"].includes(planner.status) && plan.status==="draft") {
      const artifact=(await repo.artifacts(w.id)).find(a=>a.task_id===planner.id);
      if (artifact) {
        const generated={...plan.plan,source:"agent" as const,tasks:(JSON.parse(artifact.content) as {tasks:unknown[]}).tasks};
        await this.stmt("UPDATE project_plans SET plan=?,status='proposed',updated_at=? WHERE id=? AND status='draft'",JSON.stringify(generated),now(),plan.id).run();
      }
    }
    return this.plan(id);
  }
  async build(id:string) {
    const plan=await this.plan(id);
    if (!plan?.workflow_id || plan.status!=="proposed") throw new Error("A proposed agent plan is required before building.");
    if (JSON.stringify(plan.plan.specification)!==JSON.stringify(await this.specification(id))) throw new Error("Specification changed. Generate a new plan.");
    const repo=new AgentRepository(this.db), w=await repo.workflow(plan.workflow_id);
    const planner=(await repo.tasks(plan.workflow_id)).find(t=>t.agent_type==="planner");
    if (!w || !planner || !["review","completed"].includes(planner.status)) throw new Error("Planner review is required.");
    const fs=new ProjectFilesystem(this.bindings,id), template=selectTemplate(await this.specification(id),plan.plan.templateId);
    // Preserve existing files when initializing a workspace.
    for (const [path,content] of Object.entries(template.files)) {
      if (!await fs.latest(path)) await fs.write(path,content,0,"template","Initialized from "+template.id);
    }
    await fs.checkpoint("Initial workspace from "+template.name);
    if (planner.status==="review") await repo.review(w,planner,"approved","Plan approved in Project Builder.");
    await this.stmt("UPDATE project_plans SET status='approved',updated_at=? WHERE id=?",now(),plan.id).run();
    await this.stmt("UPDATE projects SET status='Active',updated_at=? WHERE id=?",now(),id).run();
    return this.plan(id);
  }
  async context(id:string,task:string,taskId?:string,maxChars=6000,request="") {
    const spec=await this.specification(id), fs=new ProjectFilesystem(this.bindings,id);
    const words=task.toLowerCase().match(/[a-z0-9_]{4,}/g) ?? [];
    const found=new Map<string,Awaited<ReturnType<typeof fs.list>>[number]>();
    const target=request.match(/Target file: ([a-zA-Z0-9_./-]+)/)?.[1];
    if (target) { const f=await fs.latest(target); if (f && !f.deleted && f.file_type==="text") found.set(f.id,f); }
    for (const word of [...new Set(words)].slice(0,5)) {
      for (const f of await fs.list(word,4)) if (f.file_type==="text") found.set(f.id,f);
    }
    const result=["Project specification: "+JSON.stringify(spec).slice(0,Math.min(600,Math.floor(maxChars*0.1)))];
    let remaining=Math.min(2600,Math.floor(maxChars*0.65)-result[0].length-100);
    for (const f of [...found.values()].slice(0,4)) {
      try {
        const content=await fs.text(f), entry="Existing file "+f.file_path+" version "+f.version+"\n"+content;
        if (entry.length>remaining) { result.push("File "+f.file_path+" version "+f.version+" exceeds context budget."); continue; }
        result.push(entry); remaining-=entry.length;
        if (taskId) await this.stmt("INSERT OR IGNORE INTO project_task_context_files (task_id,file_id) VALUES (?,?)",taskId,f.id).run();
      }
      catch { result.push("Content unavailable for "+f.file_path); }
    }
    return result;
  }
}
