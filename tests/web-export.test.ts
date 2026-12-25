import assert from "node:assert/strict";
import { fileURLToPath, pathToFileURL } from "node:url";
import { buildWeb, buildMetadata, parseBuildRevision } from "../tools/build-web.ts";
import { localBuildTime, localizeBuildStamp } from "../src/build-stamp.mjs";
import { LAB_FILES } from "../tools/lab-files.mjs";

Deno.test("static web export copies only runtime allowlist, with scene intact and subpath-safe entry references",async()=>{
  const testsDir=new URL("./",import.meta.url);
  const temp=await Deno.makeTempDir({dir:fileURLToPath(testsDir),prefix:"web-build-test-"});
  const base=pathToFileURL(temp+"/"),dest=new URL("site/",base);
  const revision="0123456789abcdef0123456789abcdef01234567", builtAt=new Date("2026-12-25T11:41:08.123Z");
  const options={builtAt,revision};
  try{
    await Deno.mkdir(dest);await Deno.writeTextFile(new URL("unrelated.txt",dest),"preserve");
    await assert.rejects(()=>buildWeb(dest),/Refusing to overwrite/);
    assert.equal(await Deno.readTextFile(new URL("unrelated.txt",dest)),"preserve");
    await Deno.remove(dest,{recursive:true});
    const result=await buildWeb(dest,undefined,options);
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
      assert.ok(text.includes('<span id="buildStamp" class="build-stamp">Build <time id="buildTime" datetime="2026-12-25T11:41:08.123Z"'));
      assert.ok(text.includes("25.12.2026, 11:41:08 UTC"));
      assert.ok(text.includes('data-revision="'+revision+'">0123456</code>'));
      assert.ok(!text.includes("Lokale Entwicklung · kein statischer Build"));
      const sourceHtml=await Deno.readTextFile(new URL("../"+html,import.meta.url));
      assert.ok(sourceHtml.includes("Lokale Entwicklung · kein statischer Build"));
      assert.ok(!sourceHtml.includes('id="buildTime"'));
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
    const rebuild=await buildWeb(dest,undefined,options);
    assert.deepEqual(rebuild,result);
    // No false revision on a standalone build, and the same timestamp in both pages.
    await buildWeb(dest,undefined,{builtAt});
    for(const html of ["index.html","duet.html"]){
      const text=await Deno.readTextFile(new URL(html,dest));
      assert.ok(text.includes('datetime="2026-12-25T11:41:08.123Z"'));
      assert.ok(text.includes("Git unbekannt"));
      assert.ok(!text.includes("data-revision="));
    }
  }finally{await Deno.remove(base,{recursive:true});}
});


Deno.test("build metadata accepts only a supplied Git revision and localizes the static UTC clock independently of WebGL",()=>{
  const ci="0123456789abcdef0123456789abcdef01234567";
  assert.equal(parseBuildRevision([],ci),ci);
  assert.equal(parseBuildRevision([],undefined),null);
  assert.equal(parseBuildRevision(["--revision","abcdef0"],ci),"abcdef0");
  assert.equal(parseBuildRevision(["--revision=abcdef0"],ci),"abcdef0");
  assert.throws(()=>parseBuildRevision(["--revision="]),/Usage/);
  assert.throws(()=>parseBuildRevision(["--secret","value"]),/Usage/);
  assert.throws(()=>buildMetadata({revision:'<script>alert(1)</script>'}),/Invalid build revision/);
  assert.throws(()=>buildMetadata({builtAt:new Date(NaN)}),/Invalid build timestamp/);
  const iso="2026-12-25T11:41:08.123Z";
  assert.deepEqual(buildMetadata({builtAt:new Date(iso),revision:"ABCDEF0"}),{builtAt:iso,revision:"abcdef0"});
  assert.equal(buildMetadata({builtAt:new Date(iso)}).revision,null);
  assert.ok(localBuildTime(iso,{timeZone:"Europe/Berlin"})!.includes("12:41:08"));
  assert.ok(localBuildTime(iso,{timeZone:"UTC"})!.includes("11:41:08"));
  assert.equal(localBuildTime("not a timestamp"),null);
  const time={getAttribute:(name:string)=>name==="datetime"?iso:null,textContent:"UTC fallback"};
  assert.equal(localizeBuildStamp({getElementById:()=>time}),true);
  assert.ok(time.textContent!== "UTC fallback");
  assert.equal(localizeBuildStamp({getElementById:()=>null}),false);
});
