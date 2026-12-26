import type { Bindings } from "../../db/types";
import { BuilderService } from "./service";
import { ProjectFilesystem, fileLimits } from "./filesystem";
import { templates } from "./templates";
import { AgentRepository } from "../../agents/repository";
import { Orchestrator } from "../../agents/orchestrator";
import { routingContext } from "../../ai/router/context";
import { executeRoute } from "../../ai/router/engine";
import { RoutingHistoryRepository } from "../../ai/router/history";
import { validateSpec } from "./specification";
import { inspectRuntime } from "./runtime";

const reply=(data:unknown,status=200)=>Response.json({data},{status});
const fail=(message:string,status=400)=>Response.json({error:{code:"BUILDER_REQUEST_FAILED",message}},{status});
async function bytes(request:Request,max:number) {
  const reader=request.body?.getReader(); if (!reader) return new Uint8Array();
  const chunks:Uint8Array[]=[]; let size=0;
  while (true) {
    const part=await reader.read(); if (part.done) break;
    size+=part.value.length; if (size>max) { await reader.cancel(); throw new Error("Request exceeds the size limit."); }
    chunks.push(part.value);
  }
  const result=new Uint8Array(size); let offset=0;
  for (const chunk of chunks) {result.set(chunk,offset);offset+=chunk.length;} return result;
}
async function body(request:Request):Promise<Record<string,unknown>> {
  const value:unknown=JSON.parse(new TextDecoder().decode(await bytes(request,100000)));
  if (!value || typeof value!=="object" || Array.isArray(value)) throw new Error("Provide a JSON object.");
  return value as Record<string,unknown>;
}
function str(v:unknown,label:string,max=6000) {
  if (typeof v!=="string" || !v.trim() || v.length>max) throw new Error("Invalid "+label+".");
  return v.trim();
}
function version(v:unknown) {
  if (typeof v!=="number" || !Number.isSafeInteger(v) || v<0) throw new Error("A file version is required.");
  return v;
}
function number(v:string|null,fallback:number,max:number) {
  if (v===null) return fallback;
  const n=Number(v); if (!Number.isSafeInteger(n) || n<0 || n>max) throw new Error("Invalid pagination."); return n;
}
export async function handleBuilderApi(request:Request,path:string[],bindings:Bindings):Promise<Response|null> {
  if (path[0]!=="projects") return null;
  if (path.length===2 && path[1]==="templates" && request.method==="GET") return reply(templates.map(({files,...t})=>({...t,files:Object.keys(files)})));
  const create=path.length===2 && path[1]==="create";
  const op=path[2];
  if (!create && !["specification","plan","build","files","directories","versions","checkpoints","rollback","assets","activity","ai","runtime"].includes(op)) return null;
  // Retain the Phase 4 file-by-ID endpoint.
  if (op==="files" && path.length===4 && request.method==="GET" && path[3]!=="content") return null;
  if (!bindings.DB) return fail("Workspace storage is not configured.",503);
  const service=new BuilderService(bindings), method=request.method;
  try {
    if (create && method==="POST") return reply(await service.create(await body(request)),201);
    if (create) return fail("Method not supported.",405);
    const id=path[1]; await service.project(id);
    const fs=new ProjectFilesystem(bindings,id), params=new URL(request.url).searchParams;
    if (op==="runtime" && method==="GET") return reply(await inspectRuntime(id,fs));
    if (op==="specification") {
      if (path.length===3 && method==="GET") return reply(await service.specification(id));
      if (path.length===3 && method==="PATCH") return reply(await service.saveSpecification(id,await body(request)));
      if (path[3]==="derive" && method==="POST") {
        const spec=await service.specification(id);
        const {context,config}=await routingContext(bindings);
        const prompt="Return a JSON project specification with the same fields and types as this draft. Refine requirements from the original request. Preserve originalRequest. Leave unknown fields empty.\n"+JSON.stringify(spec);
        if (prompt.length>8000) throw new Error("Specification is too large for a model request.");
        const result=await executeRoute({task:prompt,category:"reasoning",mode:"structured",freeOnly:true,maxOutputTokens:1024},context,config,{projectId:id,sink:new RoutingHistoryRepository(bindings.DB)});
        if (!result.result) return fail(result.explanation,503);
        return reply(validateSpec({...result.result.output as object,originalRequest:spec.originalRequest}));
      }
    }
    if (op==="plan") {
      if (path.length===3 && method==="GET") return reply(await service.plan(id));
      if (path.length===3 && method==="POST") {
        const input=await body(request);
        return reply(await service.generatePlan(id,typeof input.templateId==="string" ? input.templateId : undefined),201);
      }
      if (path[3]==="refresh" && method==="POST") return reply(await service.advance(id,true));
    }
    if (op==="build" && method==="POST") {
      if (path.length===3) return reply(await service.build(id));
      if (path[3]==="step") {
        const plan=await service.plan(id);
        if (!plan?.workflow_id || plan.status!=="approved") throw new Error("Approve a plan first.");
        const {context,config}=await routingContext(bindings);
        const engine=new Orchestrator(new AgentRepository(bindings.DB),context,config,new RoutingHistoryRepository(bindings.DB),
          (w,t,max)=>service.context(id,t.task_description,t.id,max,w.request));
        return reply(await engine.step(plan.workflow_id));
      }
    }
    if (op==="files") {
      if (path.length===3 && method==="GET") return reply(await fs.list(params.get("q") ?? "",number(params.get("limit"),50,200),number(params.get("offset"),0,100000)));
      if (path[3]==="content" && method==="GET") {
        const file=await fs.latest(str(params.get("path"),"path",200));
        if (!file || file.deleted || file.file_type!=="text") return fail("Text file not found.",404);
        return reply({file,content:await fs.text(file)});
      }
      if (path.length===3 && (method==="POST" || method==="PATCH")) {
        const input=await body(request);
        return reply(await fs.write(str(input.path,"path",200),typeof input.content==="string" ? input.content : (()=>{throw new Error("Content is required.");})(),
          version(input.expectedVersion),"user",typeof input.description==="string" ? input.description.slice(0,500) : "Edited in workspace"),method==="POST"?201:200);
      }
      if (path.length===3 && method==="DELETE") {
        const input=await body(request); return reply(await fs.remove(str(input.path,"path",200),version(input.expectedVersion)));
      }
      if ((path[3]==="rename" || path[3]==="copy") && method==="POST") {
        const input=await body(request);
        return reply(await fs.transfer(str(input.from,"source",200),str(input.to,"destination",200),version(input.expectedVersion),path[3]==="copy"));
      }
    }
    if (op==="directories" && method==="GET") return reply(await fs.directories());
    if (op==="directories" && method==="POST") { const input=await body(request); await fs.mkdir(str(input.path,"directory",200)); return reply({created:true},201); }
    if (op==="versions" && method==="GET") return reply(await fs.versions(str(params.get("path"),"path",200)));
    if (op==="versions" && path[3]==="restore" && method==="POST") {
      const input=await body(request); return reply(await fs.restoreFile(str(input.id,"version ID",100),version(input.expectedVersion)));
    }
    if (op==="checkpoints") {
      if (method==="GET" && path.length===3) return reply(await fs.checkpoints());
      if (method==="GET" && path[4]==="compare") return reply(await fs.compare(path[3]));
      if (method==="POST" && path.length===3) {const input=await body(request);return reply(await fs.checkpoint(str(input.description,"description",500)),201);}
    }
    if (op==="rollback" && method==="POST") {const input=await body(request);await fs.rollback(str(input.id,"checkpoint",100));return reply({restored:true});}
    if (op==="activity" && method==="GET") return reply(await fs.logEntries());
    if (op==="assets") {
      if (path.length===3 && method==="GET") return reply(await fs.assets());
      if (path.length===3 && method==="POST") {
        const type=request.headers.get("content-type")?.split(";")[0] ?? "application/octet-stream";
        const data=await bytes(request,fileLimits.assetBytes);
        const file=await fs.writeBytes(str(params.get("path"),"path",200),data,number(params.get("version"),0,100000),type,"user","Uploaded asset");
        await fs.registerAsset(file.id,type,params.get("source") ?? "User upload",params.get("license") ?? "");
        return reply(file,201);
      }
      if (path.length===4 && method==="GET") {
        const file=await fs.byId(path[3]); if (!file) return fail("Asset not found.",404);
        return new Response(await fs.read(file),{headers:{"Content-Type":"application/octet-stream","Content-Disposition":"attachment"}});
      }
    }
    if (op==="ai" && method==="POST") {
      const input=await body(request), instruction=str(input.request,"request");
      if (path[3]==="modify" || path[3]==="refactor") {
        const spec=await service.specification(id);
        const target=typeof input.path==="string" && input.path ? await fs.latest(input.path) : null;
        const prompt=(target && !target.deleted ? "Target file: "+target.file_path+"\n" : "")+
          (path[3]==="refactor"?"Refactor":"Modify")+" the existing project "+spec.name+". Inspect relevant files and preserve unrelated work. "+instruction;
        return reply(await new AgentRepository(bindings.DB).create(id,prompt.slice(0,6000)),201);
      }
      if (path[3]==="explain") {
        const f=await fs.latest(str(input.path,"path",200)); if (!f || f.deleted || f.file_type!=="text") return fail("Text file not found.",404);
        const prompt=(instruction+"\nFile "+f.file_path+":\n"+await fs.text(f)).slice(0,8000);
        const {context,config}=await routingContext(bindings);
        const result=await executeRoute({task:prompt,category:"conversation",freeOnly:true},context,config,{projectId:id,sink:new RoutingHistoryRepository(bindings.DB)});
        return result.result ? reply({explanation:result.result.output}) : fail(result.explanation,503);
      }
    }
    return fail("Endpoint not found.",404);
  } catch (e) { return fail(e instanceof Error ? e.message : "Project request failed."); }
}
