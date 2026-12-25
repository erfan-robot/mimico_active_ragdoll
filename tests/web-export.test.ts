import assert from "node:assert/strict";
import { fileURLToPath, pathToFileURL } from "node:url";
import { buildWeb } from "../tools/build-web.ts";
import { LAB_FILES } from "../tools/lab-files.mjs";

Deno.test("static web export copies only runtime allowlist, with scene intact and subpath-safe entry references",async()=>{
  const testsDir=new URL("./",import.meta.url);
  const temp=await Deno.makeTempDir({dir:fileURLToPath(testsDir),prefix:"web-build-test-"});
  const base=pathToFileURL(temp+"/"),dest=new URL("site/",base);
  try{
    await Deno.mkdir(dest);await Deno.writeTextFile(new URL("unrelated.txt",dest),"preserve");
    await assert.rejects(()=>buildWeb(dest),/Refusing to overwrite/);
    assert.equal(await Deno.readTextFile(new URL("unrelated.txt",dest)),"preserve");
    await Deno.remove(dest,{recursive:true});
    const result=await buildWeb(dest);
    assert.equal(result.files,LAB_FILES.length);
    const entries=[];
    async function walk(url:URL,prefix=""){
      for await(const entry of Deno.readDir(url)){
        const path=prefix+entry.name;
        if(entry.isDirectory)await walk(new URL(entry.name+"/",url),path+"/");
        else entries.push(path);
      }
    }
    await walk(dest);
    assert.deepEqual(entries.sort(),[...LAB_FILES.map(x=>x.slice(1)),".nojekyll",".mimico-static-web-export"].sort());
    const source=await Deno.readFile(new URL("../assets/character-lab.babylon",import.meta.url)),exported=await Deno.readFile(new URL("assets/character-lab.babylon",dest));
    assert.deepEqual(await crypto.subtle.digest("SHA-256",source),await crypto.subtle.digest("SHA-256",exported));
    for(const html of ["index.html","duet.html"]){
      const text=await Deno.readTextFile(new URL(html,dest));
      for(const [,ref] of text.matchAll(/(?:src|href)="([^"]+)"/g)){
        assert.ok(!ref.startsWith("/"),"root-relative file: "+ref);
        const resolved=new URL(ref,"https://example.invalid/mimico_active_ragdoll/"+html);
        assert.ok(resolved.pathname.startsWith("/mimico_active_ragdoll/"));
        if(ref!=="./")assert.ok(LAB_FILES.includes("/"+ref.replace(/^\.\//,"")),ref);
      }
    }
    for(const name of ["main.mjs","duet.mjs","combat-clips.mjs"]){
      const text=await Deno.readTextFile(new URL("src/"+name,dest));
      assert.ok(!/["']\/(?:assets|node_modules)\//.test(text));
      for(const [,ref] of text.matchAll(/(?:new URL\(|import\()["'](\.\.\/(?:assets|node_modules)\/[^"']*)["']/g)){
        if(ref.endsWith("/"))continue;
        const url=new URL(ref,"https://example.invalid/mimico_active_ragdoll/src/"+name);
        assert.ok(url.pathname.startsWith("/mimico_active_ragdoll/"));
        assert.ok(LAB_FILES.includes(url.pathname.slice("/mimico_active_ragdoll".length)),ref);
      }
    }
    const rebuild=await buildWeb(dest);
    assert.deepEqual(rebuild,result);
  }finally{await Deno.remove(base,{recursive:true});}
});
