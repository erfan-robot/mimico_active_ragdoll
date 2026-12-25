import assert from "node:assert/strict";
Deno.test("duet controls retain unique IDs, accessible mode navigation and independent collapsed inspector groups",async()=>{
  const html=await Deno.readTextFile(new URL("../duet.html",import.meta.url));
  const script=await Deno.readTextFile(new URL("../src/duet.mjs",import.meta.url));
  const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
  assert.equal(new Set(ids).size,ids.length);
  for(const id of ["preset","approach","play","speed","freeze","step","reset","hitPanel","triggerHit","headClearance","headClearanceStrength","hostDiagnostics","showPlayerBodyCollider","showRagdollColliders","hitOnlyColliders","actorHud","hudPhaseA","hudPhaseB","clipCatalogText"])assert.ok(ids.includes(id),id);
  assert.deepEqual([...html.matchAll(/data-lab-mode="([^"]+)"/g)].map(x=>x[1]),["interaction","authored","onhit","playerbody","press"]);
  assert.ok(html.includes('role="group" aria-label="Testmodus"'));
  assert.ok(html.indexOf('id="preset"')<html.indexOf('id="canvas"'),"mode selector visible above canvas");
  assert.ok(html.indexOf('id="approach"')>html.indexOf('id="canvas"'),"timeline adjacent to transport");
  assert.equal((html.match(/<details\b/g)??[]).length,(html.match(/<\/details>/g)??[]).length);
  assert.ok(/<details class="inspector-group" id="hitPanel" hidden>/.test(html));
  assert.ok(script.includes('if(!interactionOption.disabled)'));assert.ok(script.includes('prefers-reduced-motion'));
  assert.ok(script.includes('clips.length+" von 12 Quelldateien eingebunden."'));
});
