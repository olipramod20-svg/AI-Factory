"use client";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Folder, FileText, Save, Play, Plus, RefreshCw, Download } from "lucide-react";
import type { Project } from "@/lib/projects/types";
import type { Specification, Category } from "@/lib/projects/builder/specification";
import { categories } from "@/lib/projects/builder/specification";
import type { DraftPlan } from "@/lib/projects/builder/service";
import type { FileRow } from "@/lib/projects/builder/filesystem";

type Plan={id:string;workflow_id:string|null;status:string;plan:DraftPlan};
type Checkpoint={id:string;description:string;created_at:string};
type Tab={path:string;content:string;version:number;saved:string};
type Workflow={workflow:{status:string;reason:string|null};tasks:{id:string;title:string;status:string;agent_type:string}[]};
type TemplateInfo={id:string;name:string;description:string;instructions:string;limitations:string};
type RuntimeInfo={runtime:string;runtimes:string[];packageManager:string|null;availableScripts:{name:string;command:string}[];
  lockfile:string|null;files:number;build:{status:string;script:string|null};tests:{status:string;scripts:string[]};
  preview:{status:string;reason:string};generatedCodeExecuted:false};
async function call<T>(path:string,method="GET",data?:unknown):Promise<T> {
  const r=await fetch("/api/v1/"+path,{method,...(data===undefined ? {} : {headers:{"Content-Type":"application/json"},body:JSON.stringify(data)})});
  const result=await r.json() as {data:T;error?:{message:string}};
  if (!r.ok) throw new Error(result.error?.message ?? "Request failed.");
  return result.data;
}
const base=(id:string)=>"projects/"+encodeURIComponent(id);
const pathQuery=(p:string)=>encodeURIComponent(p);
function highlight(text:string) {
  const parts=text.split(/(\/\/[^\n]*|#[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\b(?:import|from|export|default|const|let|function|return|class|if|else|async|await|new|type|interface|true|false|null|throw)\b|\b\d+(?:\.\d+)?\b)/g);
  return parts.map((p,i)=><span key={i} className={/^(\/\/|#)/.test(p)?"syntax-comment":/^["']/.test(p)?"syntax-string":/^(import|from|export|default|const|let|function|return|class|if|else|async|await|new|type|interface|true|false|null|throw|\d)/.test(p)?"syntax-keyword":undefined}>{p}</span>);
}
function Editor({tab,change}:{tab:Tab;change:(s:string)=>void}) {
  const [scroll,setScroll]=useState({top:0,left:0});
  return <div className="code-editor">
    <pre aria-hidden="true" style={{transform:"translate("+(-scroll.left)+"px,"+(-scroll.top)+"px)"}}>{highlight(tab.content+"\n")}</pre>
    <textarea aria-label={"Edit "+tab.path} spellCheck={false} value={tab.content} onChange={e=>change(e.target.value)}
      onScroll={e=>setScroll({top:e.currentTarget.scrollTop,left:e.currentTarget.scrollLeft})}/>
  </div>;
}
type Tree={name:string;path:string;children:Tree[];file?:FileRow};
function treeOf(files:FileRow[],dirs:string[]):Tree[] {
  const root:Tree[]=[];
  function add(path:string,file?:FileRow) {
    let list=root, current="";
    const parts=path.split("/");
    parts.forEach((name,i)=>{
      current=current ? current+"/"+name : name;
      let node=list.find(n=>n.name===name);
      if (!node) {node={name,path:current,children:[]};list.push(node);}
      if (i===parts.length-1 && file) node.file=file;
      list=node.children;
    });
  }
  dirs.forEach(p=>add(p)); files.forEach(f=>add(f.file_path,f));
  return root;
}
function TreeView({nodes,open}:{nodes:Tree[];open:(f:FileRow)=>void}) {
  return <ul className="file-tree">{nodes.map(n=><li key={n.path}>{n.file ?
    <button className="tree-file" onClick={()=>open(n.file!)}><FileText size={14}/>{n.name}</button> :
    <details open><summary><Folder size={14}/> {n.name}</summary><TreeView nodes={n.children} open={open}/></details>}</li>)}</ul>;
}
export function ProjectBuilder() {
  const [projects,setProjects]=useState<Project[]>([]);
  const [id,setId]=useState("");
  const [request,setRequest]=useState("");
  const [name,setName]=useState("");
  const [category,setCategory]=useState("");
  const [templates,setTemplates]=useState<TemplateInfo[]>([]);
  const [template,setTemplate]=useState("");
  const [spec,setSpec]=useState<Specification|null>(null);
  const [plan,setPlan]=useState<Plan|null>(null);
  const [files,setFiles]=useState<FileRow[]>([]);
  const [dirs,setDirs]=useState<string[]>([]);
  const [checkpoints,setCheckpoints]=useState<Checkpoint[]>([]);
  const [history,setHistory]=useState<FileRow[]>([]);
  const [comparison,setComparison]=useState<{path:string;before:number|null;after:number|null}[]|null>(null);
  const [activity,setActivity]=useState<{action:string;detail:string;created_at:string}[]>([]);
  const [workflow,setWorkflow]=useState<Workflow|null>(null);
  const [runtime,setRuntime]=useState<RuntimeInfo|null>(null);
  const [tabs,setTabs]=useState<Tab[]>([]);
  const [active,setActive]=useState("");
  const [query,setQuery]=useState("");
  const [instruction,setInstruction]=useState("");
  const [message,setMessage]=useState("");
  const [busy,setBusy]=useState(false);
  const [section,setSection]=useState<"overview"|"files"|"activity">("overview");
  const tab=tabs.find(t=>t.path===active);
  useEffect(()=>{
    call<Project[]>("projects").then(setProjects).catch(e=>setMessage(e.message));
    call<TemplateInfo[]>("projects/templates").then(setTemplates).catch(e=>setMessage(e.message));
    const params=new URLSearchParams(window.location.search);
    setId(params.get("id") ?? "");setRequest((params.get("request") ?? "").slice(0,6000));
  },[]);
  const refresh=useCallback(async (project:string)=>{
    if (!project) return;
    const p=base(project);
    const [s,pl,f,d,c,a]=await Promise.all([
      call<Specification>(p+"/specification"),call<Plan|null>(p+"/plan"),call<FileRow[]>(p+"/files?limit=200"),
      call<{path:string}[]>(p+"/directories"),call<Checkpoint[]>(p+"/checkpoints"),
      call<{action:string;detail:string;created_at:string}[]>(p+"/activity")
    ]);
    setSpec(s);setPlan(pl);setFiles(f);setDirs(d.map(x=>x.path));setCheckpoints(c);setActivity(a);
    setRuntime(await call<RuntimeInfo>(p+"/runtime"));
    if (pl?.workflow_id) {
      const w=await call<Workflow>("agents/workflows/"+pl.workflow_id);setWorkflow(w);
    } else setWorkflow(null);
  },[]);
  useEffect(()=>{if(id) refresh(id).catch(e=>setMessage(e.message));},[id,refresh]);
  useEffect(()=>{
    if (!tabs.some(t=>t.content!==t.saved)) return;
    const before=(e:BeforeUnloadEvent)=>{e.preventDefault();};
    window.addEventListener("beforeunload",before);
    return ()=>window.removeEventListener("beforeunload",before);
  },[tabs]);
  useEffect(()=>{
    if (!id) return;
    let cancelled=false;
    const timer=setTimeout(()=>call<FileRow[]>(base(id)+"/files?limit=200&q="+pathQuery(query))
      .then(f=>{if(!cancelled)setFiles(f);}).catch(e=>{if(!cancelled)setMessage(e.message);}),200);
    return ()=>{cancelled=true;clearTimeout(timer);};
  },[id,query]);
  useEffect(()=>{
    if (!id || !active) {setHistory([]);return;}
    let cancelled=false;
    call<FileRow[]>(base(id)+"/versions?path="+pathQuery(active)).then(h=>{if(!cancelled)setHistory(h);}).catch(()=>{if(!cancelled)setHistory([]);});
    return ()=>{cancelled=true;};
  },[id,active,files]);
  const tree=useMemo(()=>treeOf(files,dirs),[files,dirs]);
  async function action(fn:()=>Promise<void>) {
    setBusy(true);setMessage("");
    try {await fn();} catch(e){setMessage(e instanceof Error?e.message:"Request failed.");} finally{setBusy(false);}
  }
  function selectProject(p:string) {
    if (tabs.some(t=>t.content!==t.saved) && !window.confirm("Discard unsaved editor changes?")) return;
    setTabs([]);setActive("");setSpec(null);setPlan(null);setWorkflow(null);setQuery("");setTemplate("");setId(p);
    window.history.replaceState(null,"","/project-builder"+(p?"?id="+encodeURIComponent(p):""));
  }
  async function create(e:FormEvent) {
    e.preventDefault();await action(async()=>{
      const result=await call<{project:Project}>("projects/create","POST",{request,...(name.trim()?{name}:{}),...(category?{category}:{})});
      setProjects(p=>[result.project,...p]);setRequest("");setName("");setCategory("");selectProject(result.project.id);
    });
  }
  async function open(f:FileRow) {
    if (f.file_type!=="text") {window.open("/api/v1/"+base(id)+"/assets/"+f.id,"_blank","noopener");return;}
    if (tabs.some(t=>t.path===f.file_path)) {setActive(f.file_path);return;}
    await action(async()=>{
      const data=await call<{file:FileRow;content:string}>(base(id)+"/files/content?path="+pathQuery(f.file_path));
      setTabs(t=>[...t,{path:data.file.file_path,content:data.content,saved:data.content,version:data.file.version}]);setActive(f.file_path);
    });
  }
  async function save() {
    if (!tab) return;
    await action(async()=>{
      const f=await call<FileRow>(base(id)+"/files","PATCH",{path:tab.path,content:tab.content,expectedVersion:tab.version});
      setTabs(ts=>ts.map(t=>t.path===tab.path?{...t,version:f.version,saved:tab.content}:t));await refresh(id);
    });
  }
  async function fileAction(op:"create"|"directory"|"rename"|"copy"|"delete") {
    const name=op==="create"||op==="directory" ? window.prompt(op==="create"?"New file name":"Directory name") :
      op==="rename"||op==="copy" ? window.prompt("Destination name",active) : active;
    if (!name || (op==="delete" && !window.confirm("Delete this file? Earlier versions remain available."))) return;
    await action(async()=>{
      const p=base(id);
      if(op==="create") {
        const prior=await call<FileRow[]>(p+"/versions?path="+pathQuery(name));
        if(prior[0] && !prior[0].deleted) throw new Error("A file with this name already exists.");
        const created=await call<FileRow>(p+"/files","POST",{path:name,content:"",expectedVersion:prior[0]?.version ?? 0});
        setTabs(ts=>[...ts,{path:created.file_path,content:"",saved:"",version:created.version}]);setActive(created.file_path);
      }
      if(op==="directory") await call(p+"/directories","POST",{path:name});
      if((op==="rename"||op==="copy") && tab) await call(p+"/files/"+op,"POST",{from:tab.path,to:name,expectedVersion:tab.version});
      if(op==="delete" && tab) await call(p+"/files","DELETE",{path:tab.path,expectedVersion:tab.version});
      if(op==="rename"||op==="delete") {setTabs(ts=>ts.filter(t=>t.path!==active));setActive("");}
      await refresh(id);
    });
  }
  async function planAction(op:"plan"|"plan/refresh"|"build"|"build/step") {
    await action(async()=>{await call(base(id)+"/"+op,"POST",op==="plan" && template?{templateId:template}:{});await refresh(id);});
  }
  async function saveSpec() {
    if(!spec)return;
    await action(async()=>{setSpec(await call<Specification>(base(id)+"/specification","PATCH",spec));setMessage("Specification saved.");});
  }
  async function checkpoint(rollback?:string) {
    const description=rollback ? "" : window.prompt("Checkpoint description","Milestone checkpoint");
    if ((!rollback && !description) || (rollback && !window.confirm("Restore this checkpoint? Current files will retain their version history."))) return;
    await action(async()=>{await call(base(id)+(rollback?"/rollback":"/checkpoints"),"POST",rollback?{id:rollback}:{description});
      if(rollback){setTabs([]);setActive("");}await refresh(id);});
  }
  async function restoreVersion(file:FileRow) {
    if(!tab || tab.content!==tab.saved || !window.confirm("Restore this version as a new revision?"))return;
    await action(async()=>{
      await call(base(id)+"/versions/restore","POST",{id:file.id,expectedVersion:tab.version});
      const data=await call<{file:FileRow;content:string}>(base(id)+"/files/content?path="+pathQuery(tab.path));
      setTabs(ts=>ts.map(t=>t.path===tab.path?{...t,content:data.content,saved:data.content,version:data.file.version}:t));await refresh(id);
    });
  }
  async function aiRequest(kind:"modify"|"refactor"|"explain") {
    await action(async()=>{
      const result=await call<{id?:string;explanation?:unknown}>(base(id)+"/ai/"+kind,"POST",{request:instruction,path:active});
      setMessage(kind==="explain"?String(result.explanation):"Workflow created: "+result.id);
      if(result.id) window.location.assign("/agent-center?workflowId="+result.id);
    });
  }
  async function upload(file:File) {
    await action(async()=>{
      const r=await fetch("/api/v1/"+base(id)+"/assets?path="+pathQuery(file.name),{method:"POST",body:file,headers:{"Content-Type":file.type||"application/octet-stream"}});
      if(!r.ok){const b=await r.json() as {error?:{message:string}};throw new Error(b.error?.message??"Upload failed.");}
      await refresh(id);
    });
  }
  function downloadBrief() {
    if (!spec) return;
    const lines=[
      `# ${spec.name}`,
      "",
      `- Category: ${spec.category}`,
      `- Objective: ${spec.objective}`,
      `- Audience: ${spec.audience || "Not specified"}`,
      `- Technologies: ${spec.technologies.join(", ") || "Not specified"}`,
      `- Design direction: ${spec.design || "Not specified"}`,
      "",
      "## Features",
      ...(spec.features.length ? spec.features.map(feature=>`- ${feature}`) : ["- Not specified"]),
      "",
      "## Open questions",
      ...(spec.questions.length ? spec.questions.map(question=>`- ${question}`) : ["- None recorded"]),
      "",
      "## Development plan",
      ...(plan ? [
        `- Status: ${plan.status}`,
        `- Source: ${plan.plan.source}`,
        `- Starter template: ${plan.plan.templateId}`,
        "",
        plan.plan.architecture,
        "",
        "### Milestones",
        ...(plan.plan.milestones.length ? plan.plan.milestones.map(milestone=>`- ${milestone.title}`) : ["- None recorded"]),
      ] : ["No development plan has been generated."]),
      "",
      "## Current project state",
      `- Files listed: ${files.length}`,
      `- Execution: ${runtime?.generatedCodeExecuted ? "Executed" : "Not executed by AI Factory"}`,
      `- Preview: ${runtime?.preview.status ?? "Unavailable"}`,
      "",
    ];
    const blob=new Blob([lines.join("\n")],{type:"text/markdown;charset=utf-8"});
    const url=URL.createObjectURL(blob);
    const link=document.createElement("a");
    link.href=url;
    link.download=(spec.name.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"")||"ai-factory-project")+"-brief.md";
    link.click();
    URL.revokeObjectURL(url);
  }
  return <>
    <div className="page-heading"><div><div className="eyebrow">PROJECT WORKSPACE</div><h1>Project Builder<span className="heading-dot">.</span></h1>
      <p>Create a specification, review a plan and work with versioned project files.</p></div></div>
    {message && <p className="inline-notice" role="status" style={{whiteSpace:"pre-wrap"}}>{message}</p>}
    <section className="section-block"><div className="section-heading"><h2>Workspace</h2></div>
      <select className="field" aria-label="Choose project" value={id} onChange={e=>selectProject(e.target.value)}>
        <option value="">Create a project</option>{projects.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select>
      {!id && <form className="detail-card project-form" onSubmit={create}><label>Describe your project
        <textarea required minLength={12} maxLength={6000} value={request} onChange={e=>setRequest(e.target.value)} placeholder="Build a responsive portfolio website..."/></label>
        <label>Project name, optional<input className="field" value={name} maxLength={100} onChange={e=>setName(e.target.value)}/></label>
        <label>Category, optional<select className="field" value={category} onChange={e=>setCategory(e.target.value)}><option value="">Infer from description</option>{categories.map(c=><option key={c}>{c}</option>)}</select></label>
        <button className="primary" disabled={busy}><Plus size={16}/> Create project</button></form>}
    </section>
    {id && <>
      {projects.find(p=>p.id===id) && <p className="registry-note">{projects.find(p=>p.id===id)?.status} · {files.length} files shown · Updated {projects.find(p=>p.id===id)?.updated_at}</p>}
      <div className="command-actions">{(["overview","files","activity"] as const).map(s=><button key={s} className={section===s?"primary":"secondary"} onClick={()=>setSection(s)}>{s}</button>)}</div>
      {section==="overview" && spec && <>
        {runtime && <section className="section-block"><div className="section-heading"><h2>Runtime preflight</h2></div>
          <div className="detail-card"><p>Detected runtime · {runtime.runtimes.join(", ")||runtime.runtime}</p>
            <p>Package manager · {runtime.packageManager ?? "Unknown"} · Lockfile · {runtime.lockfile ?? "None detected"} · Files · {runtime.files}</p>
            <p>Build · {runtime.build.status}{runtime.build.script ? " · "+runtime.build.script : ""} · Tests · {runtime.tests.scripts.join(", ")||"No familiar test script detected"}</p>
            {runtime.availableScripts.length>0 && <details><summary>Declared package scripts</summary>{runtime.availableScripts.map(s=><p key={s.name}><code>{s.name}</code> · <code>{s.command}</code></p>)}</details>}
            <p>Generated code executed · No. Preview · Unavailable. {runtime.preview.reason}</p>
          </div>
        </section>}
        <section className="section-block"><div className="section-heading"><h2>Project specification</h2>
          <button disabled={!spec} onClick={downloadBrief}><Download size={15}/> Download project brief</button></div>
          <div className="detail-card project-form">
            <label>Name<input className="field" value={spec.name} onChange={e=>setSpec({...spec,name:e.target.value})}/></label>
            <label>Category<select className="field" value={spec.category} onChange={e=>setSpec({...spec,category:e.target.value as Category})}>{categories.map(c=><option key={c}>{c}</option>)}</select></label>
            <label>Objective<textarea value={spec.objective} onChange={e=>setSpec({...spec,objective:e.target.value})}/></label>
            <label>Audience<input className="field" value={spec.audience} onChange={e=>setSpec({...spec,audience:e.target.value})}/></label>
            <label>Technologies, comma separated<input className="field" value={spec.technologies.join(", ")} onChange={e=>setSpec({...spec,technologies:e.target.value.split(",").map(x=>x.trim()).filter(Boolean)})}/></label>
            <label>Features, one per line<textarea value={spec.features.join("\n")} onChange={e=>setSpec({...spec,features:e.target.value.split("\n")})}/></label>
            <label>Design direction<input className="field" value={spec.design} onChange={e=>setSpec({...spec,design:e.target.value})}/></label>
            {spec.questions.length>0 && <p>Questions · {spec.questions.join(" · ")}</p>}
            <div className="command-actions"><button className="primary" disabled={busy} onClick={saveSpec}>Save specification</button>
              <button disabled={busy} onClick={()=>action(async()=>setSpec(await call<Specification>(base(id)+"/specification/derive","POST",{})))}>Suggest with AI</button></div>
          </div>
        </section>
        <section className="section-block"><div className="section-heading"><h2>Development plan</h2></div>
          <div className="detail-card"><p>{plan ? plan.status+" · "+plan.plan.source+" · "+plan.plan.templateId : "No plan yet."}</p>
            <label>Starter template<select className="field" value={template} onChange={e=>setTemplate(e.target.value)}><option value="">Automatic</option>{templates.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
            {template && <p>{templates.find(t=>t.id===template)?.limitations}</p>}
            {plan && <><p>{plan.plan.architecture}</p><ul>{plan.plan.milestones.map(m=><li key={m.title}>{m.title}</li>)}</ul>
              {plan.plan.tasks && <pre style={{whiteSpace:"pre-wrap"}}>{JSON.stringify(plan.plan.tasks,null,2)}</pre>}</>}
            <div className="command-actions"><button disabled={busy} onClick={()=>planAction("plan")}>Generate plan</button>
              {plan?.status==="draft" && <button disabled={busy} onClick={()=>planAction("plan/refresh")}><RefreshCw size={14}/> Retry planning</button>}
              {plan?.status==="proposed" && <button className="primary" disabled={busy} onClick={()=>planAction("build")}><Play size={15}/> Approve and initialize</button>}
              {plan?.status==="approved" && <button className="primary" disabled={busy} onClick={()=>planAction("build/step")}>Run next task</button>}</div>
            {workflow && <><p>Workflow · {workflow.workflow.status} {workflow.workflow.reason}</p>
              {workflow.tasks.map(t=><p key={t.id}>{t.title} · {t.status}</p>)}
              <a className="text-link" href={"/agent-center?workflowId="+plan?.workflow_id}>Review in Agent Center</a></>}
          </div>
        </section>
      </>}
      {section==="files" && <section className="section-block"><div className="section-heading"><h2>Project files</h2><span>{files.length} files shown</span></div>
        <div className="builder-layout"><aside className="detail-card"><input className="field" aria-label="Search files" placeholder="Search files" value={query} onChange={e=>setQuery(e.target.value)}/>
          <div className="command-actions"><button disabled={busy} onClick={()=>fileAction("create")}>New file</button><button disabled={busy} onClick={()=>fileAction("directory")}>Folder</button></div>
          <TreeView nodes={tree} open={open}/>
          <label>Upload asset<input type="file" disabled={busy} onChange={e=>{const f=e.target.files?.[0];if(f)void upload(f);}}/></label>
        </aside><div className="detail-card">
          <div className="editor-tabs">{tabs.map(t=><button className={active===t.path?"primary":"secondary"} key={t.path} onClick={()=>setActive(t.path)}>{t.path}{t.content!==t.saved?" •":""}</button>)}</div>
          {tab ? <><Editor key={tab.path} tab={tab} change={content=>setTabs(ts=>ts.map(t=>t.path===tab.path?{...t,content}:t))}/>
            <div className="command-actions"><button className="primary" disabled={busy||tab.content===tab.saved} onClick={save}><Save size={15}/> Save</button>
              <button disabled={busy||tab.content!==tab.saved} onClick={()=>fileAction("rename")}>Rename or move</button>
              <button disabled={busy||tab.content!==tab.saved} onClick={()=>fileAction("copy")}>Copy</button>
              <button disabled={busy||tab.content!==tab.saved} onClick={()=>fileAction("delete")}>Delete</button></div>
            <details><summary>Version history</summary>{history.filter(f=>!f.deleted).map(f=><p key={f.id}>Version {f.version} · {f.change_description} <button disabled={busy||tab.content!==tab.saved||f.version===tab.version} onClick={()=>restoreVersion(f)}>Restore</button></p>)}</details></>
            : <p>Select a file to edit.</p>}
        </div></div>
        <div className="detail-card project-form"><label>AI development request<textarea value={instruction} onChange={e=>setInstruction(e.target.value)} placeholder="Describe a change to the existing project"/></label>
          <div className="command-actions">{(["modify","refactor","explain"] as const).map(k=><button key={k} disabled={busy||!instruction.trim()||(k==="explain"&&!active)} onClick={()=>aiRequest(k)}>{k}</button>)}</div></div>
      </section>}
      {section==="activity" && <section className="section-block"><div className="section-heading"><h2>Checkpoints and activity</h2>
        <button disabled={busy} onClick={()=>checkpoint()}>Create checkpoint</button></div>
        {checkpoints.map(c=><div className="detail-card" key={c.id}><p>{c.description} · {c.created_at}</p><button disabled={busy} onClick={()=>checkpoint(c.id)}>Restore</button>
          <button disabled={busy} onClick={()=>action(async()=>setComparison(await call(base(id)+"/checkpoints/"+c.id+"/compare")))}>Compare with current</button></div>)}
        {comparison && <div className="detail-card"><h3>Checkpoint comparison</h3>{comparison.length ? comparison.map(c=><p key={c.path}>{c.path} · {c.before ?? "Absent"} → {c.after ?? "Absent"}</p>) : <p>No changes.</p>}</div>}
        {activity.map((a,i)=><p className="detail-card" key={i}>{a.created_at} · {a.action} · {a.detail}</p>)}
      </section>}
    </>}
  </>;
}

