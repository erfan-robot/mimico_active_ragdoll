import {fileURLToPath} from "node:url";
import {BROWSER_MODULES} from "./lab-files.mjs";

export const isEmittedModule=pathname=>Object.hasOwn(BROWSER_MODULES,pathname);

// Only explicitly listed actor and lab source is compiled. Preserve browser ESM
// specifiers; Deno import aliases resolve those same specifiers to typed
// source. No network, npm CLI, bundling or maintained duplicate JS.
/** @param {URL} root @param {URL} destination @param {Readonly<Record<string,string>>} modules */
export async function emitActorBrowserModules(root,destination,modules=BROWSER_MODULES){
  for(const [pathname,sourcePath] of Object.entries(modules)){
    const source=new URL(sourcePath.slice(1),root),target=new URL(pathname.slice(1),destination);
    const stat=await Deno.stat(source);
    if(!stat.isFile||stat.size===0)throw Error("Missing TypeScript source: "+sourcePath);
    await Deno.mkdir(new URL("./",target),{recursive:true});
    const result=await new Deno.Command(Deno.execPath(),{
      args:["transpile","--no-check","--no-config","--no-lock","--no-remote","--no-npm","--source-map","none",
        "--output",fileURLToPath(target),fileURLToPath(source)],
      stdout:"piped",stderr:"piped"
    }).output();
    if(!result.success)throw Error("Browser emit failed: "+new TextDecoder().decode(result.stderr).trim());
    if((await Deno.stat(target)).size===0)throw Error("Empty browser module: "+pathname);
  }
}
