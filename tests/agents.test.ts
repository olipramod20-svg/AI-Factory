import { describe, expect, it, vi } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import type { Database, Statement } from "../lib/db/types";
import type { Model } from "../lib/ai/types";
import { defaultConfig, type InferenceAdapter, type ProviderHealth } from "../lib/ai/router/types";
import { AgentRepository } from "../lib/agents/repository";
import { Orchestrator, validateResult } from "../lib/agents/orchestrator";
import { validatePlan } from "../lib/agents/plan";
import { agents } from "../lib/agents/profiles";
import { WorkersAiAdapter, workersModelKey } from "../lib/ai/providers/workers-ai";
import { handleApi } from "../lib/api/handler";

function database(): Database {
  const sql = new DatabaseSync(":memory:");
  for (const file of ["0001_foundation","0002_model_registry","0003_registry_seed","0004_routing","0005_agent_workflows","0006_workers_ai_catalog","0007_project_builder"])
    sql.exec(readFileSync("migrations/" + file + ".sql","utf8"));
  sql.prepare("INSERT INTO projects (id,name,project_type,status,created_at,updated_at) VALUES ('p','Project','Website','Active','2026','2026')").run();
  const operations = new WeakMap<Statement,()=>unknown>();
  const db: Database = {
    prepare(query) {
      let values: (string|number|null)[] = [];
      const stmt: Statement = {
        bind(...v) { values=v; return stmt; },
        async first<T>() { return (sql.prepare(query).get(...values) ?? null) as T|null; },
        async all<T>() { return {results:sql.prepare(query).all(...values) as T[]}; },
        async run() { return sql.prepare(query).run(...values); }
      };
      operations.set(stmt,()=>sql.prepare(query).run(...values));
      return stmt;
    },
    async batch(statements) {
      sql.exec("BEGIN");
      try { const results=statements.map(s=>operations.get(s)!()); sql.exec("COMMIT"); return results; }
      catch (e) { sql.exec("ROLLBACK"); throw e; }
    }
  };
  return db;
}
const model: Model = {id:"test",providerId:"test",modelKey:"test",name:"Test",version:null,description:"",
  capabilities:["text","reasoning","coding","research"],inputModalities:["text"],outputModalities:["text"],
  contextWindow:16000,maxOutputTokens:4096,streaming:false,toolCalling:false,structuredOutput:true,
  availability:"available",freeTierStatus:"verified_free",verificationStatus:"verified",verifiedAt:null,rateLimits:null,sourceUrl:"https://example.test"};
const health: ProviderHealth = {connection:"connected",successes:0,failures:0,timeouts:0,rateLimits:0,
  averageLatencyMs:null,lastSuccessAt:null,lastFailureAt:null,cooldownUntil:null};
const plan = {tasks:[
  {key:"a",title:"Research",description:"Analyze requirements",agent:"research",dependsOn:[]},
  {key:"b",title:"Design",description:"Design components",agent:"architect",dependsOn:["a"]},
  {key:"c",title:"Assets",description:"Plan artwork",agent:"assets",dependsOn:[]}
]};
function setup() {
  const db=database(), repo=new AgentRepository(db);
  const invoke=vi.fn(async (_model: Model, request: {task:string}) => ({
    mode:"structured" as const, output:request.task.includes("Return JSON with tasks") ? plan : {summary:"Done",artifact:"Result"},
    usage:{inputTokens:10,outputTokens:20,totalTokens:30,source:"provider" as const}
  }));
  const adapter: InferenceAdapter = {providerId:"test",modes:["structured"],invoke};
  const context={models:[model],adapters:new Map([["test",adapter]]),health:new Map([["test",health]]),quotas:new Map()};
  return {db,repo,invoke,context,engine:new Orchestrator(repo,context,{...defaultConfig,backoffMs:0})};
}
describe("agent workflows",()=>{
  it("registers profiles and validates dependency graphs",()=>{
    expect(agents).toHaveLength(8);
    expect(new Set(agents.map(a=>a.id)).size).toBe(8);
    expect(validatePlan(plan,15)).toHaveLength(3);
    expect(()=>validatePlan({tasks:[{...plan.tasks[0],dependsOn:["b"]},plan.tasks[1]]},15)).toThrow("Circular");
    expect(()=>validatePlan({tasks:[{...plan.tasks[0],dependsOn:["missing"]}]},15)).toThrow("Unknown");
    expect(()=>validateResult({summary:"",artifact:"x"},100)).toThrow();
  });
  it("persists plans, gates dependencies on review and completes independent tasks",async()=>{
    const {repo,engine,invoke}=setup();
    const w=await repo.create("p","Build a small project");
    await engine.step(w.id);
    let tasks=await repo.tasks(w.id);
    const planner=tasks.find(t=>t.agent_type==="planner")!;
    expect(planner.status).toBe("review");
    expect(tasks).toHaveLength(4);
    expect((await engine.step(w.id))?.executed).toBe(false);
    await repo.review(w,planner,"approved","");
    await Promise.all([engine.step(w.id),engine.step(w.id),engine.step(w.id)]);
    tasks=await repo.tasks(w.id);
    expect(tasks.find(t=>t.title==="Design")?.status).toBe("pending");
    expect(tasks.filter(t=>t.status==="review")).toHaveLength(2);
    for(const t of tasks.filter(t=>t.status==="review")) await repo.review(w,t,"approved","");
    await engine.step(w.id);
    const design=(await repo.tasks(w.id)).find(t=>t.title==="Design")!;
    await repo.review(w,design,"warnings","");
    expect((await repo.workflow(w.id))?.status).toBe("completed");
    expect(invoke).toHaveBeenCalledTimes(4);
    expect(await repo.artifacts(w.id)).toHaveLength(4);
    expect(await repo.messages(w.id)).toHaveLength(13);
  });
  it("bounds revisions and replaces a rejected plan",async()=>{
    const {repo,engine}=setup();
    const w=await repo.create("p","Build a small project");
    await engine.step(w.id);
    let planner=(await repo.tasks(w.id)).find(t=>t.agent_type==="planner")!;
    await repo.review(w,planner,"changes_requested","Revise scope");
    expect(await repo.tasks(w.id)).toHaveLength(1);
    await engine.step(w.id);
    planner=(await repo.task(planner.id))!;
    await repo.review(w,planner,"changes_requested","Revise again");
    await engine.step(w.id);
    planner=(await repo.task(planner.id))!;
    expect((await repo.review(w,planner,"changes_requested","Stop"))?.status).toBe("failed");
    expect((await repo.workflow(w.id))?.status).toBe("paused");
  });
  it("pauses without a free model and resumes without spending calls",async()=>{
    const {repo,context}=setup();
    const w=await repo.create("p","Build a small project");
    const engine=new Orchestrator(repo,{...context,models:[{...model,freeTierStatus:"paid_only"}]},defaultConfig);
    await engine.step(w.id);
    expect((await repo.workflow(w.id))?.status).toBe("paused");
    expect((await repo.tasks(w.id))[0]).toMatchObject({status:"waiting",calls:0});
    await repo.control(w.id,"resume");
    expect((await repo.tasks(w.id))[0].status).toBe("pending");
    await repo.control(w.id,"cancel");
    expect((await repo.tasks(w.id))[0].status).toBe("cancelled");
  });
  it("rejects invalid model output and permits bounded retry",async()=>{
    const {repo,context}=setup();
    const broken: InferenceAdapter={providerId:"test",modes:["structured"],invoke:async()=>({
      mode:"structured",output:{tasks:[]},usage:{inputTokens:null,outputTokens:null,totalTokens:null,source:"unknown"}
    })};
    const engine=new Orchestrator(repo,{...context,adapters:new Map([["test",broken]])},defaultConfig);
    const w=await repo.create("p","Build a small project");
    await engine.step(w.id);
    const task=(await repo.tasks(w.id))[0];
    expect(task.status).toBe("failed");
    expect((await repo.retry(w,task))?.status).toBe("pending");
  });
  it("serves profiles and validates workflow creation",async()=>{
    const {db}=setup();
    const req=(body:unknown)=>new Request("https://example.test",{method:"POST",body:JSON.stringify(body)});
    expect((await handleApi(new Request("https://example.test"),["agents"],{})).status).toBe(200);
    expect((await handleApi(req({projectId:"p",request:"short"}),["agents","workflows"],{DB:db})).status).toBe(400);
    expect((await handleApi(req({projectId:"p",request:"Build a small project"}),["agents","workflows"],{DB:db})).status).toBe(201);
  });
  it("maps Workers AI structured responses through the adapter",async()=>{
    const run=vi.fn(async()=>({response:{summary:"done",artifact:"text"},usage:{prompt_tokens:3,completion_tokens:4,total_tokens:7}}));
    const adapter=new WorkersAiAdapter({run});
    const result=await adapter.invoke({...model,providerId:"cloudflare",modelKey:workersModelKey},
      {task:"Write a summary",mode:"structured"},new AbortController().signal);
    expect(result.output).toEqual({summary:"done",artifact:"text"});
    expect(result.usage.totalTokens).toBe(7);
    expect(run).toHaveBeenCalledOnce();
  });
});

describe("review and project files",()=>{
  it("records an agent review without approving the task",async()=>{
    const {repo,context}=setup();
    const adapter: InferenceAdapter={providerId:"test",modes:["structured"],invoke:async (_m,r)=>({
      mode:"structured",output:r.task.startsWith("Review this") ? {outcome:"warnings",feedback:"Check scope"} : plan,
      usage:{inputTokens:null,outputTokens:null,totalTokens:null,source:"unknown"}
    })};
    const engine=new Orchestrator(repo,{...context,adapters:new Map([["test",adapter]])},defaultConfig);
    const w=await repo.create("p","Build a small project");
    await engine.step(w.id);
    const t=(await repo.tasks(w.id)).find(x=>x.agent_type==="planner")!;
    await engine.review(w.id,t.id);
    expect((await repo.task(t.id))?.status).toBe("review");
    expect(await repo.reviews(w.id)).toHaveLength(1);
    await expect(engine.review(w.id,t.id)).resolves.toBeUndefined();
    await expect(engine.review(w.id,t.id)).rejects.toThrow("limit");
  });
  it("applies only approved developer files and is repeatable",async()=>{
    const {repo,db,context}=setup();
    const adapter: InferenceAdapter={providerId:"test",modes:["structured"],invoke:async (_m,r)=>({
      mode:"structured",output:r.task.includes("Return JSON with tasks") ?
        {tasks:[{key:"d",title:"Implement",description:"Create a page",agent:"developer",dependsOn:[]}]} :
        {summary:"Page",artifact:"Implementation",files:[{path:"src/page.ts",content:"export const page = 1;"}]},
      usage:{inputTokens:null,outputTokens:null,totalTokens:null,source:"unknown"}
    })};
    const engine=new Orchestrator(repo,{...context,adapters:new Map([["test",adapter]])},defaultConfig);
    const w=await repo.create("p","Build a small project");
    await engine.step(w.id);
    const planner=(await repo.tasks(w.id)).find(t=>t.agent_type==="planner")!;
    await repo.review(w,planner,"approved","");
    await engine.step(w.id);
    const developer=(await repo.tasks(w.id)).find(t=>t.agent_type==="developer")!;
    const put=vi.fn(async()=>{});
    const bindings={DB:db,FILES:{put,get:async()=>null,delete:async()=>{}}};
    const {applyDeveloperFiles}=await import("../lib/agents/project-files");
    await expect(applyDeveloperFiles(bindings,developer.id)).rejects.toThrow("Approve");
    await repo.review(w,developer,"approved","");
    expect(await applyDeveloperFiles(bindings,developer.id)).toEqual({files:["src/page.ts"]});
    await applyDeveloperFiles(bindings,developer.id);
    expect(put).toHaveBeenCalledOnce();
    const rows=await db.prepare("SELECT file_path,version FROM project_files").all();
    expect(rows.results).toEqual([{file_path:"src/page.ts",version:1}]);
  });
  it("rejects limits above the configured ceiling",async()=>{
    const {validateLimits}=await import("../lib/agents/plan");
    expect(validateLimits({concurrency:1}).concurrency).toBe(1);
    expect(()=>validateLimits({concurrency:4})).toThrow();
  });
});
