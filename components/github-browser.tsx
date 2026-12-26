"use client";
import { useState } from "react";
import { GitBranch, GitCommit, ExternalLink, RefreshCw } from "lucide-react";

type Repository={full_name:string;html_url:string;description:string|null;private:boolean;default_branch:string;updated_at:string;language:string|null;stargazers_count:number;forks_count:number;open_issues_count:number};
type Branch={name:string;protected:boolean;commit:{sha:string}};
type Commit={sha:string;html_url:string;commit:{message:string;author:{name:string;date:string}|null};author:{login:string}|null};
type WorkflowRun={id:number;name:string;status:string;conclusion:string|null;html_url:string;created_at:string;head_branch:string};
type Data={repo:Repository;branches:Branch[];commits:Commit[];runs:WorkflowRun[]};
const apiBase="https://api.github.com/repos/";
async function read<T>(url:string):Promise<T> {
  const response=await fetch(url,{headers:{Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2026-03-10"},cache:"no-store"});
  if (!response.ok) {
    if(response.status===404)throw new Error("Public repository or resource not found.");
    if(response.status===403)throw new Error("GitHub denied this request or its public API rate limit was reached.");
    throw new Error("GitHub API returned HTTP "+response.status+".");
  }
  return response.json() as Promise<T>;
}
export function GithubBrowser() {
  const [owner,setOwner]=useState("olipramod20-svg"),[name,setName]=useState("AI-Factory");
  const [data,setData]=useState<Data|null>(null),[error,setError]=useState(""),[busy,setBusy]=useState(false);
  async function load() {
    setBusy(true);setError("");setData(null);
    try {
      const root=apiBase+encodeURIComponent(owner.trim())+"/"+encodeURIComponent(name.trim());
      const [repo,branches,commits,runs]=await Promise.all([
        read<Repository>(root),read<Branch[]>(root+"/branches?per_page=20"),
        read<Commit[]>(root+"/commits?per_page=10"),
        read<{workflow_runs:WorkflowRun[]}>(root+"/actions/runs?per_page=10").catch(()=>({workflow_runs:[]}))
      ]);
      setData({repo,branches,commits,runs:runs.workflow_runs});
    } catch(e) {setError(e instanceof Error?e.message:"Unable to load public repository data.");}
    finally {setBusy(false);}
  }
  return <>
    <div className="page-heading"><div><div className="eyebrow">PUBLIC REPOSITORY DATA</div>
      <h1>GitHub Center<span className="heading-dot">.</span></h1>
      <p>View public repository details, branches, commits and available workflow runs.</p></div></div>
    <section className="section-block"><form className="detail-card project-form" onSubmit={e=>{e.preventDefault();void load();}}>
      <label>Owner<input className="field" required maxLength={100} value={owner} onChange={e=>setOwner(e.target.value)}/></label>
      <label>Repository<input className="field" required maxLength={100} value={name} onChange={e=>setName(e.target.value)}/></label>
      <p>This viewer reads public GitHub data. It does not connect an account or change a repository.</p>
      <button className="primary" disabled={busy}>{busy?"Loading…":"Load public repository"} <RefreshCw size={15}/></button>
    </form></section>
    {error&&<p className="inline-notice" role="alert">{error}</p>}
    {data&&<><section className="section-block"><div className="section-heading"><h2>{data.repo.full_name}</h2>
        <a className="text-link" href={data.repo.html_url} target="_blank" rel="noreferrer">Open on GitHub <ExternalLink size={15}/></a></div>
      <div className="detail-card"><p>{data.repo.description??"No description."}</p>
        <p>{data.repo.private?"Private":"Public"} · Default branch {data.repo.default_branch} · {data.repo.language??"Language not listed"}</p>
        <p>Updated {data.repo.updated_at} · Stars {data.repo.stargazers_count} · Forks {data.repo.forks_count} · Open issues {data.repo.open_issues_count}</p></div>
    </section>
    <section className="section-block"><div className="section-heading"><h2>Branches</h2></div>
      {data.branches.length?<div className="registry-providers">{data.branches.map(b=><article className="cap-card" key={b.name}><GitBranch size={16}/><strong>{b.name}</strong><p>{b.commit.sha.slice(0,12)} · {b.protected?"Protected":"Unprotected"}</p></article>)}</div>:<div className="empty-card">No public branch data returned.</div>}
    </section>
    <section className="section-block"><div className="section-heading"><h2>Recent commits</h2></div>
      {data.commits.length?data.commits.map(c=><article className="detail-card" key={c.sha}><p><GitCommit size={15}/> {c.commit.message.split("\n")[0]}</p>
        <p>{c.author?.login??c.commit.author?.name??"Unknown author"} · {c.commit.author?.date??"Date unavailable"} · {c.sha.slice(0,12)}</p>
        <a href={c.html_url} target="_blank" rel="noreferrer">View commit</a></article>):<div className="empty-card">No public commit data returned.</div>}
    </section>
    <section className="section-block"><div className="section-heading"><h2>Public workflow runs</h2></div>
      {data.runs.length?data.runs.map(run=><article className="detail-card" key={run.id}><p>{run.name} · {run.status} · {run.conclusion??"No conclusion yet"}</p>
        <p>{run.head_branch} · {run.created_at}</p><a href={run.html_url} target="_blank" rel="noreferrer">View workflow</a></article>):
        <div className="empty-card">No public workflow runs returned, or workflow data is unavailable.</div>}
    </section></>}
  </>;
}
