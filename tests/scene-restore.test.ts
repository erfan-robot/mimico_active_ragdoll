import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { ensureScene, sha256 } from "../tools/restore-scene.ts";

Deno.test("a clean checkout restores the exact tracked scene without clobbering local edits", async () => {
  const temp = await Deno.makeTempDir({ dir: "tests" });
  try {
    const dir = pathToFileURL(temp + "/");
    const filename = new URL("character-lab.babylon", dir);
    const expected = new TextEncoder().encode('{"meshes":[]}');
    const compressed = await new Response(new Blob([expected]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer();
    await Deno.writeFile(new URL("character-lab.babylon.gz", dir), new Uint8Array(compressed));
    await Deno.writeTextFile(new URL("character-lab.babylon.sha256", dir), await sha256(expected));
    await ensureScene(false, dir);
    assert.deepEqual(await Deno.readFile(filename), expected);
    await Deno.writeTextFile(filename, '{"meshes":[],"localEdit":true}');
    await ensureScene(false, dir);
    assert.match(await Deno.readTextFile(filename), /localEdit/);
    await assert.rejects(ensureScene(true, dir), /differs from the tracked scene/);
    await Deno.remove(filename);
    await Deno.writeTextFile(new URL("character-lab.babylon.sha256", dir), "invalid");
    await assert.rejects(ensureScene(false, dir), /SHA-256 mismatch/);
    await assert.rejects(Deno.stat(filename), Deno.errors.NotFound);
  } finally {
    await Deno.remove(temp, { recursive: true });
  }
});
