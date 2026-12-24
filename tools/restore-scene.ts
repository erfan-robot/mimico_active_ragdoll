// Restore the exact uploaded 0.2.6 scene from the losslessly compressed Git asset.
const compressed = new URL("../assets/character-lab.babylon.gz", import.meta.url);
const scene = new URL("../assets/character-lab.babylon", import.meta.url);
const expected = "474405a36d4b74fcd5a7e031e6913c5cb1df16c5a3189b14bb4897d5f0f0c6a2";
async function sha256(bytes: Uint8Array): Promise<string> {
  const buffer = bytes.slice().buffer;
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", buffer)), n => n.toString(16).padStart(2, "0")).join("");
}
try {
  const current = await Deno.readFile(scene);
  if (await sha256(current) !== expected) {
    throw new Error("An existing scene differs from the uploaded baseline. Back it up before restoring; it will not be overwritten.");
  }
  console.log("Babylon scene is already restored and verified.");
} catch (error) {
  if (!(error instanceof Deno.errors.NotFound)) throw error;
  const source = await Deno.readFile(compressed);
  const stream = new Blob([source.slice().buffer]).stream().pipeThrough(new DecompressionStream("gzip"));
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  if (await sha256(bytes) !== expected) throw new Error("Scene SHA-256 mismatch; no output written.");
  await Deno.writeFile(scene, bytes, { createNew: true });
  console.log("Babylon scene restored and SHA-256 verified.");
}
