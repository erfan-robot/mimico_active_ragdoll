import assert from "node:assert/strict";
import { fileURLToPath, pathToFileURL } from "node:url";
import { buildWeb, buildMetadata, parseBuildRevision } from "../tools/build-web.ts";
import { localBuildTime, localizeBuildStamp } from "../src/build-stamp.mjs";
import { LAB_FILES, BROWSER_MODULES, ACTOR_BROWSER_MODULES, LAB_BROWSER_MODULES } from "../tools/lab-files.mjs";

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
    // Import the actual emitted browser path, outside the source import-map
    // aliases. This exercises the JavaScript artifact rather than Deno's TS.
    // Lab adapters are emitted under their original browser URLs. Import the
    // actual exported bytes, not the Deno source alias.
    const browserStamp=await import(new URL("src/build-stamp.mjs",dest).href);
    const browserStartup=await import(new URL("src/lab-startup.mjs",dest).href);
    const browserStatus=await import(new URL("src/actor-status.mjs",dest).href);
    assert.equal(browserStamp.localBuildTime("2026-12-25T11:41:08.123Z",{timeZone:"UTC"}),localBuildTime("2026-12-25T11:41:08.123Z",{timeZone:"UTC"}));
    assert.equal(browserStamp.localBuildTime(null),null);
    assert.equal(browserStartup.describeLabStartupError("WebGL unavailable","engine").status,"WebGL nicht verfügbar");
    const hud=browserStatus.readActorStatus({actors:[{name:"A"}],playerBodySamples:()=>[],visualHitStatus:()=>null,sourceProfile:()=>"idle"},{ticks:60});
    assert.deepEqual(hud.actors,[{id:"A",phase:"tracking",source:"idle",current:null,queued:null,authority:"demo",hostPosition:null,rootOffset:null}]);
    assert.equal(hud.transport.seconds,1);
    const browserCue=await import(new URL("src/visual-hit-cue.mjs",dest).href);
    const typedCue=await import("../src/actor/visual-hit-cue.ts");
    const event={id:1,region:"head",intensity:.5,directionWorld:[3,0,0]};
    assert.deepEqual(browserCue.validateVisualHitCue(event),typedCue.validateVisualHitCue(event));
    assert.deepEqual(browserCue.validateVisualHitCue({...event,directionWorld:[1,NaN,0]}),typedCue.validateVisualHitCue({...event,directionWorld:[1,NaN,0]}));
    // Actual browser artifacts must resolve their own relative native
    // modules without a Deno import map or a package import at runtime.
    const browserBinding=await import(new URL("src/actor-binding.mjs",dest).href);
    const browserRig=await import(new URL("src/rig.mjs",dest).href);
    const browserMath=await import(new URL("src/actor/rig-math.mjs",dest).href);
    const browserProfile=await import(new URL("src/actor/rig-profile.mjs",dest).href);
    assert.equal(browserMath.clamp(2,0,1),1);
    assert.equal(browserRig.shortestArc,browserMath.shortestArc);
    assert.equal(browserBinding.ACTOR_JOINT_NAMES,browserProfile.ACTOR_JOINT_NAMES);
    assert.equal(browserBinding.ACTOR_JOINT_NAMES.length,33);
    assert.equal(browserRig.CONTROL_NAMES.length,10);
    assert.equal(typeof browserBinding.createActorBinding,"function");
    assert.equal(typeof browserBinding.cloneActorBinding,"function");
    const browserPose=await import(new URL("src/actor-pose.mjs",dest).href);
    const browserClips=await import(new URL("src/combat-clips.mjs",dest).href);
    const browserRotation=await import(new URL("src/actor/rotation-catalog.mjs",dest).href);
    assert.equal(browserClips.validateCombatClips,browserRotation.validateCombatClips);
    assert.equal(typeof browserPose.createHostPoseSource,"function");
    const smallClip={fps:60,duration:1/60,frames:[[0,0,0,1],[0,0,0,1]]};
    const clipData={format:"mimico.combat-rotation-clip/v1",joints:["Hips"],clips:{punch:smallClip,receive:smallClip}};
    assert.equal(browserClips.validateCombatClips(clipData,["Hips"]).punch,smallClip);
    assert.throws(()=>browserClips.validateCombatClips({...clipData,joints:["wrong"]},["Hips"]));
    const browserPhysics=await import(new URL("src/active-ragdoll.mjs",dest).href);
    const browserProfilePhysics=await import(new URL("src/actor/visual-physics-profile.mjs",dest).href);
    const browserGeometry=await import(new URL("src/actor/visual-geometry.mjs",dest).href);
    assert.equal(browserPhysics.LAYERS,browserProfilePhysics.LAYERS);
    assert.equal(browserPhysics.SEGMENTS,browserProfilePhysics.SEGMENTS);
    assert.equal(browserPhysics.SEGMENTS.length,13);
    assert.equal(browserPhysics.setWorldRotation,browserGeometry.setWorldRotation);
    const browserAuthor=await import(new URL("src/actor/visual-rig-authoring.mjs",dest).href);
    assert.equal(browserPhysics.authorVisualRig,browserAuthor.authorVisualRig);
    assert.equal(typeof browserAuthor.authorVisualRig,"function");
    const browserNative=await import(new URL("src/actor/active-visual-ragdoll.mjs",dest).href);
    assert.equal(browserPhysics.ActiveVisualRagdoll,browserNative.ActiveVisualRagdoll);
    const browserReaction=await import(new URL("src/actor-reactions.mjs",dest).href);
    const canonicalReaction=await import(new URL("src/actor/expressive-visual-ragdoll.mjs",dest).href);
    assert.equal(browserReaction.ExpressiveVisualRagdoll,canonicalReaction.ExpressiveVisualRagdoll);
    assert.equal(browserReaction.createActorHitController,canonicalReaction.createActorHitController);
    assert.equal(Object.getPrototypeOf(canonicalReaction.ExpressiveVisualRagdoll.prototype),browserNative.ActiveVisualRagdoll.prototype);
    const publicActor=await import(new URL("src/actor/index.mjs",dest).href);
    const legacyActor=await import(new URL("src/visual-actor.mjs",dest).href);
    assert.equal(publicActor.createVisualActor,legacyActor.createVisualActor);
    assert.equal(publicActor.ACTOR_FIXED_DT,1/60);
    assert.equal(publicActor.createActorBinding,browserBinding.createActorBinding);
    assert.equal(publicActor.LAYERS,browserPhysics.LAYERS);
    for(const [browserPath] of Object.entries(ACTOR_BROWSER_MODULES)){
      const module=await Deno.readTextFile(new URL(browserPath.slice(1),dest));
      for(const [,dependency] of module.matchAll(/(?:from|import\()\s*["']([^"']+)["']/g)){
        assert.ok(/^\.\/[a-z-]+\.mjs$/.test(dependency),"Actor module imports outside its own package: "+browserPath+" -> "+dependency);
        assert.ok(entries.includes("src/actor/"+dependency.slice(2)),dependency);
      }
    }


    // Lab adapters are allowed to depend on the reusable actor, never the
    // reverse. Ensure every emitted native import resolves under this export.
    for(const browserPath of Object.keys(LAB_BROWSER_MODULES)){
      const moduleUrl=new URL(browserPath.slice(1),dest),code=await Deno.readTextFile(moduleUrl);
      for(const [,dependency] of code.matchAll(/(?:from|import\()\s*["']([^"']+)["']/g)){
        assert.ok((dependency.startsWith("./")||dependency.startsWith("../")),"Non-relative lab module import: "+dependency);
        const resolved=new URL(dependency,moduleUrl);
        assert.ok(resolved.href.startsWith(dest.href)&&entries.includes(resolved.href.slice(dest.href.length)),dependency);
      }
    }
    const browserPreview=await import(new URL("src/interaction-preview.mjs",dest).href);
    const typedPreview=await import("../src/interaction-preview.ts");
    assert.deepEqual(browserPreview.INTERACTION_PREVIEW,typedPreview.INTERACTION_PREVIEW);
    assert.deepEqual(browserPreview.EXPANDED_INTERACTION_PREVIEW,typedPreview.EXPANDED_INTERACTION_PREVIEW);
    assert.deepEqual(browserPreview.sampleInteractionPreview(91),typedPreview.sampleInteractionPreview(91));
    assert.deepEqual(browserPreview.interactionCuesAtTick(91),typedPreview.interactionCuesAtTick(91));
    const browserPlayerBody=await import(new URL("src/lab-player-body.mjs",dest).href);
    const browserCollider=await import(new URL("src/collider-debug.mjs",dest).href);
    const typedPlayerBody=await import("../src/lab-player-body.ts");
    assert.deepEqual(browserPlayerBody.LAB_PLAYER_CAPSULE,typedPlayerBody.LAB_PLAYER_CAPSULE);
    const separated=[[-1,0,0],[1,0,0]],requested=[[-.8,0,0],[.8,0,0]];
    assert.deepEqual(browserPlayerBody.resolvePlayerBodyMovementPair(separated,requested),typedPlayerBody.resolvePlayerBodyMovementPair(separated,requested));
    assert.equal(typeof browserPlayerBody.LabPlayerBody,"function");
    assert.equal(typeof browserCollider.createColliderDebug,"function");
    const browserHitboxes=await import(new URL("src/player-hitboxes.mjs",dest).href);
    const browserWindows=await import(new URL("src/host-hit-windows.mjs",dest).href);
    const typedHitboxes=await import("../src/player-hitboxes.ts");
    const typedWindows=await import("../src/host-hit-windows.ts");
    assert.deepEqual(browserHitboxes.PLAYER_HITBOX_PROFILE,typedHitboxes.PLAYER_HITBOX_PROFILE);
    assert.equal(browserHitboxes.PLAYER_HIT_QUERY,typedHitboxes.PLAYER_HIT_QUERY);
    assert.deepEqual(browserWindows.LAB_HIT_WINDOWS,typedWindows.LAB_HIT_WINDOWS);
    const emptyWindows=browserWindows.createHostHitWindows({actorIds:["A","B"],windows:[],activate(){},query:()=>[],submit:()=>({ok:false,reason:"none"}),lastAcceptedId:()=>null});
    assert.equal(emptyWindows.step(0),null);assert.equal(emptyWindows.status().windowCount,0);
    assert.ok(entries.includes("src/actor/visual-hit-cue.mjs"));
    assert.ok(!entries.some(p=>p.endsWith(".ts")));
    // Replay fixtures and modules are explicit Lab-only entries, never Actor dependencies.
    assert.deepEqual(entries.filter(p=>p.startsWith("examples/interaction/")).sort(),["examples/interaction/recovery.json","examples/interaction/separated.json","examples/interaction/sparring.json"]);
    for (const p of Object.keys(ACTOR_BROWSER_MODULES)) assert.ok(!p.includes("replay")&&!p.includes("timeline"));
    const denoConfig=JSON.parse(await Deno.readTextFile(new URL("../deno.json",import.meta.url)));
    for(const [browserPath,sourcePath] of Object.entries(BROWSER_MODULES)){
      assert.equal(denoConfig.imports["."+browserPath],"."+sourcePath,"Deno and browser path maps must agree");
      assert.ok(LAB_FILES.includes(browserPath));
    }
    const source=await Deno.readFile(new URL("../assets/character-lab.babylon",import.meta.url)),exported=await Deno.readFile(new URL("assets/character-lab.babylon",dest));
    assert.deepEqual(await crypto.subtle.digest("SHA-256",source),await crypto.subtle.digest("SHA-256",exported));
    for(const html of ["index.html","duet.html","replay.html"]){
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
    for(const html of ["index.html","duet.html","replay.html"]){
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
