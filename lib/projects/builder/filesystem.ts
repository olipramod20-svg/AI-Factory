import type { Bindings, Statement } from "../../db/types";
import { validateFiles } from "../../agents/orchestrator";

export interface FileRow {
  id:string; project_id:string; file_path:string; file_type:string; storage_key:string; version:number;
  deleted:number; created_by:string; change_description:string; parent_version:number|null; byte_size:number; created_at:string;
  search_terms:string;
}
export const fileLimits = {files:200, textBytes:65536, assetBytes:2097152, storageBytes:52428800};
function limit(value:string|undefined,ceiling:number) {
  const n=Number(value); return value && Number.isSafeInteger(n) && n>0 ? Math.min(n,ceiling) : ceiling;
}
const now=()=>new Date().toISOString();
const uuid=()=>crypto.randomUUID();
export function fileName(path:string) {
  return validateFiles([{path,content:""}])[0].path;
}
export class ProjectFilesystem {
  private limits:typeof fileLimits;
  constructor(private bindings:Bindings, readonly projectId:string) {
    if (!bindings.DB) throw new Error("D1 is required.");
    this.limits={...fileLimits,files:limit(bindings.BUILDER_MAX_FILES,fileLimits.files),
      storageBytes:limit(bindings.BUILDER_STORAGE_BYTES,fileLimits.storageBytes)};
  }
  private get db() { return this.bindings.DB!; }
  private stmt(sql:string,...values:(string|number|null)[]) { return this.db.prepare(sql).bind(...values); }
  private async batch(statements:Statement[]) {
    if (!this.db.batch) throw new Error("Atomic database batches are required.");
    await this.db.batch(statements);
  }
  private log(action:string,detail:string) {
    return this.stmt("INSERT INTO project_change_logs (id,project_id,action,detail,created_at) VALUES (?,?,?,?,?)",uuid(),this.projectId,action,detail.slice(0,2000),now());
  }
  async latest(path:string) {
    return this.stmt("SELECT * FROM project_files WHERE project_id=? AND file_path=? ORDER BY version DESC LIMIT 1",this.projectId,fileName(path)).first<FileRow>();
  }
  async byId(id:string) {
    return this.stmt("SELECT * FROM project_files WHERE project_id=? AND id=?",this.projectId,id).first<FileRow>();
  }
  async list(query="",limit=50,offset=0,includeDeleted=false) {
    const n=Math.max(1,Math.min(200,Math.floor(limit))), start=Math.max(0,Math.floor(offset));
    return (await this.stmt("SELECT f.* FROM project_files f WHERE f.project_id=? AND NOT EXISTS (SELECT 1 FROM project_files n WHERE n.project_id=f.project_id AND n.file_path=f.file_path AND n.version>f.version) AND (?=1 OR f.deleted=0) AND (instr(lower(f.file_path),lower(?))>0 OR instr(lower(f.search_terms),lower(?))>0) ORDER BY f.file_path LIMIT ? OFFSET ?",
      this.projectId,Number(includeDeleted),query.slice(0,200),query.slice(0,200),n,start).all<FileRow>()).results;
  }
  async read(row:FileRow) {
    if (!this.bindings.FILES) throw new Error("R2 is required.");
    const object=await this.bindings.FILES.get(row.storage_key);
    if (!object) throw new Error("Stored content is unavailable.");
    return object.body;
  }
  async text(row:FileRow) { return new Response(await this.read(row)).text(); }
  private insert(row:FileRow) {
    return this.stmt("INSERT INTO project_files (id,project_id,file_path,file_type,storage_key,version,deleted,created_by,change_description,parent_version,byte_size,created_at,updated_at,search_terms) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
      row.id,row.project_id,row.file_path,row.file_type,row.storage_key,row.version,row.deleted,row.created_by,row.change_description,row.parent_version,row.byte_size,row.created_at,row.created_at,row.search_terms);
  }
  private revision(path:string,prior:FileRow|null,fields:Partial<FileRow>):FileRow {
    return {id:uuid(),project_id:this.projectId,file_path:fileName(path),file_type:prior?.file_type ?? "text",
      storage_key:prior?.storage_key ?? "",version:(prior?.version ?? 0)+1,deleted:0,created_by:"user",
      change_description:"",parent_version:prior?.version ?? null,byte_size:prior?.byte_size ?? 0,search_terms:prior?.search_terms ?? "",created_at:now(),...fields};
  }
  private check(prior:FileRow|null,expected:number) {
    if (!Number.isSafeInteger(expected) || expected < 0 || (prior?.version ?? 0)!==expected) throw new Error("File version changed. Reload before saving.");
  }
  private async capacity(extra:number, newFile:boolean) {
    const usage=await this.stmt("SELECT COALESCE(SUM(byte_size),0) AS bytes FROM (SELECT storage_key,MAX(byte_size) AS byte_size FROM project_files WHERE project_id=? GROUP BY storage_key)",this.projectId).first<{bytes:number}>();
    if ((usage?.bytes ?? 0)+extra>this.limits.storageBytes) throw new Error("Project storage limit reached.");
    if (newFile && (await this.list("",200)).length>=this.limits.files) throw new Error("Project file limit reached.");
  }
  async write(path:string,content:string,expected:number,by="user",description="Updated file",id?:string) {
    const bytes=new TextEncoder().encode(content);
    if (bytes.length>fileLimits.textBytes) throw new Error("Text file exceeds the size limit.");
    return this.writeBytes(path,bytes,expected,"text",by,description,id);
  }
  async writeBytes(path:string,bytes:Uint8Array,expected:number,type:string,by:string,description:string,id?:string) {
    if (!this.bindings.FILES) throw new Error("R2 is required.");
    if (bytes.byteLength>(type==="text" ? fileLimits.textBytes : fileLimits.assetBytes)) throw new Error("File exceeds the size limit.");
    if (id) { const existing=await this.byId(id); if (existing) return existing; }
    const prior=await this.latest(path); this.check(prior,expected);
    await this.capacity(bytes.byteLength,!prior || !!prior.deleted);
    const row=this.revision(path,prior,{id:id ?? uuid(),file_type:type,storage_key:"projects/"+this.projectId+"/files/"+uuid(),
      created_by:by,change_description:description,byte_size:bytes.byteLength,
      search_terms:type==="text" ? [...new Set(new TextDecoder().decode(bytes).match(/[a-zA-Z_][a-zA-Z0-9_]{2,}/g) ?? [])].join(" ").slice(0,4000) : ""});
    await this.bindings.FILES.put(row.storage_key,bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength) as ArrayBuffer);
    await this.batch([this.insert(row),this.log(prior && !prior.deleted ? "file_modified" : "file_created",path)]);
    return row;
  }
  async remove(path:string,expected:number) {
    const prior=await this.latest(path); this.check(prior,expected);
    if (!prior || prior.deleted) throw new Error("File not found.");
    const row=this.revision(path,prior,{deleted:1,change_description:"Deleted file"});
    await this.batch([this.insert(row),this.log("file_deleted",path)]); return row;
  }
  async transfer(from:string,to:string,expected:number,copy:boolean) {
    if (from===to) throw new Error("Choose a different destination.");
    const source=await this.latest(from), target=await this.latest(to);
    this.check(source,expected);
    if (!source || source.deleted || target && !target.deleted) throw new Error("Source is missing or destination already exists.");
    const row=this.revision(to,target,{file_type:source.file_type,storage_key:source.storage_key,byte_size:source.byte_size,search_terms:source.search_terms,
      change_description:(copy?"Copied from ":"Moved from ")+from});
    const statements=[this.insert(row)];
    if (!copy) statements.push(this.insert(this.revision(from,source,{deleted:1,change_description:"Moved to "+to})));
    statements.push(this.log(copy?"file_copied":"file_moved",from+" → "+to));
    await this.batch(statements); return row;
  }
  async directories() {
    return (await this.stmt("SELECT path,created_at FROM project_directories WHERE project_id=? ORDER BY path",this.projectId).all<{path:string;created_at:string}>()).results;
  }
  async mkdir(path:string) {
    path=fileName(path);
    await this.batch([this.stmt("INSERT INTO project_directories (project_id,path,created_at) VALUES (?,?,?)",this.projectId,path,now()),this.log("directory_created",path)]);
  }
  async versions(path:string) {
    return (await this.stmt("SELECT * FROM project_files WHERE project_id=? AND file_path=? ORDER BY version DESC LIMIT 200",this.projectId,fileName(path)).all<FileRow>()).results;
  }
  async restoreFile(id:string,expected:number) {
    const old=await this.byId(id); if (!old || old.deleted) throw new Error("File version not found.");
    const prior=await this.latest(old.file_path); this.check(prior,expected);
    const row=this.revision(old.file_path,prior,{storage_key:old.storage_key,file_type:old.file_type,byte_size:old.byte_size,search_terms:old.search_terms,change_description:"Restored version "+old.version});
    await this.batch([this.insert(row),this.log("file_restored",old.file_path)]); return row;
  }
  async checkpoints() {
    return (await this.stmt("SELECT id,parent_id,description,created_by,created_at FROM project_checkpoints WHERE project_id=? ORDER BY created_at DESC LIMIT 100",this.projectId).all()).results;
  }
  async checkpoint(description:string) {
    const files=await this.list("",200), parent=await this.stmt("SELECT id FROM project_checkpoints WHERE project_id=? ORDER BY created_at DESC LIMIT 1",this.projectId).first<{id:string}>();
    const id=uuid(), at=now();
    await this.batch([this.stmt("INSERT INTO project_checkpoints (id,project_id,parent_id,description,created_by,snapshot,created_at) VALUES (?,?,?,?,'user',?,?)",
      id,this.projectId,parent?.id ?? null,description.slice(0,500),JSON.stringify(files.map(f=>f.id)),at),this.log("checkpoint_created",description)]);
    return {id,created_at:at};
  }
  async snapshot(id:string) {
    const row=await this.stmt("SELECT snapshot FROM project_checkpoints WHERE project_id=? AND id=?",this.projectId,id).first<{snapshot:string}>();
    if (!row) throw new Error("Checkpoint not found.");
    const ids=JSON.parse(row.snapshot) as string[];
    const files:FileRow[]=[];
    for (const id of ids) { const file=await this.byId(id); if (file) files.push(file); }
    return files;
  }
  async compare(id:string) {
    const before=await this.snapshot(id), current=await this.list("",200);
    const old=new Map(before.map(f=>[f.file_path,f])), latest=new Map(current.map(f=>[f.file_path,f]));
    return [...new Set([...old.keys(),...latest.keys()])].filter(p=>old.get(p)?.storage_key!==latest.get(p)?.storage_key)
      .map(path=>({path,before:old.get(path)?.version ?? null,after:latest.get(path)?.version ?? null}));
  }
  async rollback(id:string) {
    const snapshot=await this.snapshot(id), current=await this.list("",200);
    const old=new Map(snapshot.map(f=>[f.file_path,f])), latest=new Map(current.map(f=>[f.file_path,f]));
    const statements:Statement[]=[];
    for (const path of new Set([...old.keys(),...latest.keys()])) {
      const a=old.get(path), b=latest.get(path);
      if (a?.storage_key===b?.storage_key) continue;
      const prior=b ?? await this.latest(path);
      statements.push(this.insert(this.revision(path,prior,{...(a ? {storage_key:a.storage_key,file_type:a.file_type,byte_size:a.byte_size,search_terms:a.search_terms} : {deleted:1}),change_description:"Rollback to checkpoint "+id})));
    }
    statements.push(this.log("checkpoint_restored",id)); await this.batch(statements);
  }
  async logEntries() {
    return (await this.stmt("SELECT action,detail,created_at FROM project_change_logs WHERE project_id=? ORDER BY created_at DESC LIMIT 100",this.projectId).all()).results;
  }
  async assets() {
    return (await this.stmt("SELECT a.*,f.file_path,f.version FROM project_assets a JOIN project_files f ON f.id=a.file_id WHERE a.project_id=? ORDER BY a.created_at DESC LIMIT 100",this.projectId).all()).results;
  }
  async registerAsset(fileId:string,mediaType:string,source:string,license:string) {
    const f=await this.byId(fileId); if (!f) throw new Error("File not found.");
    await this.stmt("INSERT INTO project_assets (id,project_id,file_id,media_type,byte_size,source,license,created_at) VALUES (?,?,?,?,?,?,?,?)",
      uuid(),this.projectId,fileId,mediaType,f.byte_size,source.slice(0,500),license.slice(0,500) || null,now()).run();
  }
}
