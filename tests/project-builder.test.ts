import { describe, expect, it } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import type { Bindings, Database, Statement } from "../lib/db/types";
import { BuilderService, draftPlan } from "../lib/projects/builder/service";
import { ProjectFilesystem } from "../lib/projects/builder/filesystem";
import { inferSpecification, detectCategory, validateSpec } from "../lib/projects/builder/specification";
import { templates, selectTemplate } from "../lib/projects/builder/templates";
import { handleApi } from "../lib/api/handler";
import { AgentRepository } from "../lib/agents/repository";
import { Orchestrator } from "../lib/agents/orchestrator";
import { applyDeveloperFiles } from "../lib/agents/project-files";
import { inspectRuntime } from "../lib/projects/builder/runtime";
import { defaultConfig, type InferenceAdapter, type ProviderHealth } from "../lib/ai/router/types";
import type { Model } from "../lib/ai/types";

function environment():Bindings {
  const sql=new DatabaseSync(":memory:");
  for(const f of ["0001_foundation","0002_model_registry","0003_registry_seed","0004_routing","0005_agent_workflows","0006_workers_ai_catalog","0007_project_builder"])
    sql.exec(readFileSync("migrations/"+f+".sql","utf8"));
  const operations=new WeakMap<Statement,()=>unknown>();
  const db:Database={prepare(query){
    let values:(string|number|null)[]=[];
    const s:Statement={
      bind(...v){values=v;return s;},
      async first<T>(){return (sql.prepare(query).get(...values)??null) as T|null;},
      async all<T>(){return {results:sql.prepare(query).all(...values) as T[]};},
      async run(){return sql.prepare(query).run(...values);}
    };
    operations.set(s,()=>sql.prepare(query).run(...values));return s;
  },async batch(statements){
    sql.exec("BEGIN");
    try{const r=statements.map(s=>operations.get(s)!());sql.exec("COMMIT");return r;}
    catch(e){sql.exec("ROLLBACK");throw e;}
  }};
  const objects=new Map<string,ArrayBuffer|string|ReadableStream>();
  return {DB:db,FILES:{
    async put(k,v){objects.set(k,v);},
    async get(k){const v=objects.get(k);return v===undefined?null:{body:new Response(v).body!};},
    async delete(k){objects.delete(k);}
  }};
}
const model:Model={id:"test",providerId:"test",modelKey:"test",name:"Test",version:null,description:"",
  capabilities:["text","reasoning","coding","research"],inputModalities:["text"],outputModalities:["text"],
  contextWindow:16000,maxOutputTokens:4096,streaming:false,toolCalling:false,structuredOutput:true,
  availability:"available",freeTierStatus:"verified_free",verificationStatus:"verified",verifiedAt:null,rateLimits:null,sourceUrl:""};
const health:ProviderHealth={connection:"connected",successes:0,failures:0,timeouts:0,rateLimits:0,averageLatencyMs:null,lastSuccessAt:null,lastFailureAt:null,cooldownUntil:null};
function context(adapter:InferenceAdapter) {
  return {models:[model],adapters:new Map([["test",adapter]]),health:new Map([["test",health]]),quotas:new Map()};
}
describe("project builder",()=>{
  it("infers categories, preferences and explicit features",()=>{
    expect(detectCategory("Build a 3D exploration game")).toBe("game_3d");
    expect(detectCategory("Create a mobile app")).toBe("mobile");
    const spec=inferSpecification("Build a responsive website with a contact form and a portfolio using React and Vite","Portfolio","website");
    expect(spec.technologies).toContain("React");
    expect(spec.features.length).toBeGreaterThan(0);
    expect(spec.design).toContain("Responsive");
    expect(validateSpec(spec).name).toBe("Portfolio");
    expect(selectTemplate(spec).id).toBe("vite-react");
    expect(()=>validateSpec({...spec,category:"unknown"})).toThrow();
  });
  it("provides distinct starter files and project-specific plans",()=>{
    expect(templates.length).toBeGreaterThanOrEqual(10);
    const game=draftPlan(inferSpecification("Create a 3D game for exploration"));
    expect(game.templateId).toBe("three");
    expect(game.milestones[1].dependsOn).toEqual([0]);
    expect(templates.every(t=>Object.keys(t.files).length>0)).toBe(true);
  });
  it("creates projects and pauses routed planning without a model",async()=>{
    const b=environment(), service=new BuilderService(b);
    const {project}=await service.create({request:"Build a responsive portfolio website"});
    const plan=await service.generatePlan(project.id);
    expect(plan?.status).toBe("draft");
    const w=await new AgentRepository(b.DB!).workflow(plan!.workflow_id!);
    expect(w?.status).toBe("paused");
    await expect(service.build(project.id)).rejects.toThrow("proposed");
    const response=await handleApi(new Request("https://example.test",{method:"GET"}),["projects",project.id,"specification"],b);
    expect(response.status).toBe(200);
  });
  it("versions, searches, moves and restores files without losing earlier content",async()=>{
    const b=environment(), service=new BuilderService(b);
    const {project}=await service.create({request:"Build a small website"});
    const fs=new ProjectFilesystem(b,project.id);
    const first=await fs.write("src/app.ts","export const greeting = 'hello';",0);
    const checkpoint=await fs.checkpoint("Initial");
    const second=await fs.write("src/app.ts","export const greeting = 'world';",1);
    expect(second.version).toBe(2);
    await expect(fs.write("src/app.ts","stale",1)).rejects.toThrow("version");
    expect((await fs.list("greeting")).length).toBe(1);
    await fs.transfer("src/app.ts","src/main.ts",2,false);
    expect((await fs.list()).map(f=>f.file_path)).toEqual(["src/main.ts"]);
    expect((await fs.compare(checkpoint.id)).length).toBe(2);
    await fs.rollback(checkpoint.id);
    const current=await fs.latest("src/app.ts");
    expect(await fs.text(current!)).toContain("hello");
    expect((await fs.list()).map(f=>f.file_path)).toEqual(["src/app.ts"]);
    expect(await fs.text(first)).toContain("hello");
    await fs.restoreFile(second.id,current!.version);
    expect(await fs.text((await fs.latest("src/app.ts"))!)).toContain("world");
    await fs.mkdir("docs");
    expect(await fs.directories()).toHaveLength(1);
  });
  it("stores asset bytes and provenance and enforces configured limits",async()=>{
    const b={...environment(),BUILDER_MAX_FILES:"1"}, service=new BuilderService(b);
    const {project}=await service.create({request:"Build a small website"});
    const fs=new ProjectFilesystem(b,project.id);
    const asset=await fs.writeBytes("image.png",new Uint8Array([1,2,3]),0,"image/png","user","Upload");
    await fs.registerAsset(asset.id,"image/png","User upload","Example license");
    expect(await fs.assets()).toHaveLength(1);
    expect((await new Response(await fs.read(asset)).arrayBuffer()).byteLength).toBe(3);
    await expect(fs.write("other.txt","text",0)).rejects.toThrow("limit");
  });
  it("discovers declared runtime scripts without executing project code",async()=>{
    const b=environment(), service=new BuilderService(b);
    const {project}=await service.create({request:"Build a React application"});
    const fs=new ProjectFilesystem(b,project.id);
    await fs.write("package.json",JSON.stringify({dependencies:{react:"19",vite:"8"},scripts:{build:"vite build",test:"vitest run"}}),0);
    const report=await inspectRuntime(project.id,fs);
    expect(report.runtimes).toContain("React");
    expect(report.runtimes).toContain("Vite");
    expect(report.build).toEqual({status:"not_run",script:"build"});
    expect(report.tests).toEqual({status:"not_run",scripts:["test"]});
    expect(report.generatedCodeExecuted).toBe(false);
    expect(report.preview.status).toBe("unavailable");
  });
  it("uses the existing orchestrator to propose and approve a workspace",async()=>{
    const b=environment(), service=new BuilderService(b);
    const {project}=await service.create({request:"Build a responsive portfolio website"});
    const plan=await service.generatePlan(project.id);
    const repo=new AgentRepository(b.DB!), w=await repo.workflow(plan!.workflow_id!);
    await repo.control(w!.id,"resume");
    const adapter:InferenceAdapter={providerId:"test",modes:["structured"],invoke:async()=>({
      mode:"structured",output:{tasks:[{key:"dev",title:"Implement page",description:"Create portfolio page",agent:"developer",dependsOn:[]}]},
      usage:{inputTokens:null,outputTokens:null,totalTokens:null,source:"unknown"}
    })};
    await new Orchestrator(repo,context(adapter),defaultConfig).step(w!.id);
    expect((await service.advance(project.id))?.status).toBe("proposed");
    expect((await service.build(project.id))?.status).toBe("approved");
    const fs=new ProjectFilesystem(b,project.id);
    expect(await fs.list()).toHaveLength(2);
    expect(await fs.checkpoints()).toHaveLength(1);
  });
  it("applies only inspected current versions for existing files",async()=>{
    const b=environment(), service=new BuilderService(b);
    const {project}=await service.create({request:"Build a small website"});
    const fs=new ProjectFilesystem(b,project.id);
    const file=await fs.write("index.html","Original",0);
    const repo=new AgentRepository(b.DB!), w=await repo.create(project.id,"Modify the existing index page");
    const planner=await repo.claim(w);
    await repo.finish(w,planner!,JSON.stringify({tasks:[]}),"test",[
      {key:"d",title:"Update page",description:"Modify index.html",agent:"developer",dependsOn:[]}
    ]);
    await repo.review(w,(await repo.task(planner!.id))!,"approved","");
    const task=(await repo.tasks(w.id)).find(t=>t.agent_type==="developer")!;
    const claimed=await repo.claim(w);
    await repo.finish(w,claimed!,JSON.stringify({summary:"Update",artifact:"Updated",files:[{path:"index.html",content:"Updated",expectedVersion:1}]}),"test");
    await repo.review(w,(await repo.task(task.id))!,"approved","");
    await expect(applyDeveloperFiles(b,task.id)).rejects.toThrow("not inspected");
    await b.DB!.prepare("INSERT INTO project_task_context_files (task_id,file_id) VALUES (?,?)").bind(task.id,file.id).run();
    await applyDeveloperFiles(b,task.id);
    expect(await fs.text((await fs.latest("index.html"))!)).toBe("Updated");
    expect((await fs.versions("index.html")).map(f=>f.version)).toEqual([2,1]);
  });
});
