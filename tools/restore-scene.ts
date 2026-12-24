// Restore the tracked scene without overwriting an edited local scene.
const assets = new URL("../assets/", import.meta.url);
export const scene = new URL("character-lab.babylon", assets);

export async function sha256(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes.slice().buffer);
  return Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, "0")).join("");
}

export async function ensureScene(verifyExisting = false, assetDir = assets): Promise<void> {
  const scene = new URL("character-lab.babylon", assetDir);
  const compressed = new URL("character-lab.babylon.gz", assetDir);
  const checksum = new URL("character-lab.babylon.sha256", assetDir);
  try {
    const current = await Deno.stat(scene);
    if (!current.isFile || current.size === 0) throw new Error("Local scene is not a nonempty file.");
    if (verifyExisting) {
      const expected = (await Deno.readTextFile(checksum)).trim();
      if (await sha256(await Deno.readFile(scene)) !== expected) {
        throw new Error("Local scene differs from the tracked scene; it will not be overwritten. Back it up if restoring, or run deno task assets:pack to track intentional edits.");
      }
    }
    return;
  } catch (error) {
    if (!(error instanceof Deno.errors.NotFound)) throw error;
  }
  const expected = (await Deno.readTextFile(checksum)).trim();
  const stream = (await Deno.open(compressed, { read: true })).readable
    .pipeThrough(new DecompressionStream("gzip"));
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  if (await sha256(bytes) !== expected) throw new Error("Scene SHA-256 mismatch; no output written.");
  // Exclusive creation avoids replacing a local edit made while decompression was running.
  await Deno.writeFile(scene, bytes, { createNew: true });
  console.log("Babylon scene restored and SHA-256 verified.");
}

if (import.meta.main) {
  await ensureScene(true);
  console.log("Babylon scene verified.");
}
