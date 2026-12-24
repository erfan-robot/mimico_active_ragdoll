// Explicitly persist a regenerated/edited scene to the tracked compressed asset.
import { scene, sha256 } from "./restore-scene.ts";
const bytes = await Deno.readFile(scene);
JSON.parse(new TextDecoder().decode(bytes)); // Refuse to pack invalid JSON.
const stream = new Blob([bytes.slice().buffer]).stream().pipeThrough(new CompressionStream("gzip"));
const compressed = new Uint8Array(await new Response(stream).arrayBuffer());
await Deno.writeFile(new URL("character-lab.babylon.gz", scene), compressed);
await Deno.writeTextFile(new URL("character-lab.babylon.sha256", scene), (await sha256(bytes)) + "\n");
console.log("Scene packed. Review and commit the .gz and .sha256 files together.");
