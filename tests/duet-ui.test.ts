import assert from "node:assert/strict";
Deno.test("fight preview exposes only scene and transport while all debug controls remain accessible",async()=>{
  const html=await Deno.readTextFile(new URL("../duet.html",import.meta.url));
  const script=await Deno.readTextFile(new URL("../src/duet.mjs",import.meta.url));
  const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
  assert.equal(new Set(ids).size,ids.length);
  const cut=html.indexOf('<details class="technical-panel" id="technicalPanel">');
  assert.ok(cut>html.indexOf('id="canvas"'),"technical disclosure starts closed below scene");
  for(const id of ["preset","approach","play","speed","reset"])assert.ok(html.indexOf('id="'+id+'"')<cut,id);
  for(const id of ["freeze","step","hitPanel","triggerHit","headClearance","headClearanceStrength","hostDiagnostics","showPlayerBodyCollider","showRagdollColliders","hitOnlyColliders","actorHud","hudPhaseA","hudPhaseB","clipCatalogText","viewportContact","fps"])assert.ok(html.indexOf('id="'+id+'"')>cut,id);
  assert.equal((html.match(/<details\b/g)??[]).length,(html.match(/<\/details>/g)??[]).length);
  assert.ok(/<details class="inspector-group" id="hitPanel" hidden>/.test(html));
  assert.ok(script.includes('if(!interactionOption.disabled)'));assert.ok(script.includes('prefers-reduced-motion'));
  assert.ok(script.includes('(clips.length+aliasCount)+" von 12 Quelldateien eingebunden."'));
  assert.ok(script.includes('$("showPlayerBodyCollider").checked=["playerbody","movement"].includes($("preset").value)'));
  for(const id of ["showContactPoints","showPlayerBodyCollider","showRagdollColliders"])assert.ok(!new RegExp('id="'+id+'"[^>]*\\bchecked\\b').test(html),id);
});
Deno.test("solo keeps clip selection and playback visible, editor and ragdoll diagnostics closed",async()=>{
 const html=await Deno.readTextFile(new URL("../index.html",import.meta.url));
 const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
 assert.equal(new Set(ids).size,ids.length);
 const cut=html.indexOf('<details class="solo-editor" id="soloEditor">');
 assert.ok(cut>html.indexOf('id="canvas"'));
 for(const id of ["clip","play","speed","seek","viewTarget","viewRagdoll"])assert.ok(html.indexOf('id="'+id+'"')<cut,id);
 for(const id of ["targets","inspector","ragSettings","viewCompare","viewColliders","loadReplay","saveReplay","fps","showTargets","showBones"])assert.ok(html.indexOf('id="'+id+'"')>cut,id);
 assert.equal((html.match(/<details\b/g)??[]).length,(html.match(/<\/details>/g)??[]).length);
});
