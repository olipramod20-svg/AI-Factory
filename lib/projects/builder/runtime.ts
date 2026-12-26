import type { ProjectFilesystem } from "../builder/filesystem";

export interface RuntimePreflight {
  projectId:string; runtime:string; runtimes:string[]; packageManager:string|null;
  availableScripts:{name:string;command:string}[]; lockfile:string|null; files:number;
  build:{status:"not_run";script:string|null}; tests:{status:"not_run";scripts:string[]};
  preview:{status:"unavailable";reason:string}; generatedCodeExecuted:false;
}
const runtimeNames:Record<string,string>={
  next:"Next.js",react:"React",vite:"Vite",phaser:"Phaser",three:"Three.js",babylonjs:"Babylon.js",
  electron:"Electron",expo:"Expo", "react-native":"React Native",wrangler:"Cloudflare Worker"
};
function object(value:unknown):value is Record<string,unknown> { return !!value && typeof value==="object" && !Array.isArray(value); }
export async function inspectRuntime(projectId:string,fs:ProjectFilesystem):Promise<RuntimePreflight> {
  const files=await fs.list("",200);
  const names=new Set(files.map(f=>f.file_path));
  let manifest:Record<string,unknown>={}, packageManager:string|null=null;
  const packageFile=files.find(f=>f.file_path==="package.json" && !f.deleted);
  if (packageFile && packageFile.file_type==="text") {
    try {
      const parsed:unknown=JSON.parse(await fs.text(packageFile));
      if (object(parsed)) {
        manifest=parsed;
        packageManager=typeof parsed.packageManager==="string" ? parsed.packageManager.split("@")[0] : null;
      }
    } catch { /* Report an unclassified project when its manifest is invalid. */ }
  }
  const deps={...(object(manifest.dependencies)?manifest.dependencies:{}),...(object(manifest.devDependencies)?manifest.devDependencies:{})};
  const detected=Object.keys(runtimeNames).filter(name=>Object.hasOwn(deps,name) ||
    (name==="wrangler" && names.has("wrangler.jsonc")));
  const runtimeLabels=detected.map(name=>runtimeNames[name]);
  if (!packageFile && names.has("index.html")) runtimeLabels.push("Static HTML");
  const scripts=object(manifest.scripts) ? Object.entries(manifest.scripts)
    .filter((entry):entry is [string,string]=>typeof entry[1]==="string")
    .slice(0,30).map(([name,command])=>({name,command:command.slice(0,300)})) : [];
  const lockfile=["package-lock.json","pnpm-lock.yaml","yarn.lock","bun.lockb","bun.lock"].find(f=>names.has(f)) ?? null;
  const tests=scripts.filter(s=>["test","test:unit","test:e2e","check"].includes(s.name)).map(s=>s.name);
  const build=scripts.find(s=>s.name==="build")?.name ?? null;
  return {projectId,runtime:runtimeLabels[0] ?? "Unclassified",runtimes:runtimeLabels,packageManager,availableScripts:scripts,
    lockfile,files:files.length,build:{status:"not_run",script:build},tests:{status:"not_run",scripts:tests},
    preview:{status:"unavailable",reason:"No isolated execution provider is configured."},generatedCodeExecuted:false};
}
