import { ensureScene } from "./restore-scene.ts";
const root = new URL("../", import.meta.url);
const port = Number(Deno.env.get("PORT") || 5173);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("PORT must be an integer from 1 to 65535.");
const types = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".png": "image/png", ".babylon": "application/json", ".json": "application/json", ".wasm": "application/wasm" };
const files = new Set(["/index.html","/duet.html","/duet.css","/src/duet.mjs","/src/duet-rig.mjs","/src/combat-clips.mjs","/src/lab-player-body.mjs","/src/visual-hit-cue.mjs","/src/visual-hit-animation.mjs","/src/visual-hit-impulse.mjs","/src/collider-debug.mjs","/src/actor-status.mjs","/assets/animations/combat-preview.json","/src/hand-proxies.mjs","/src/hand-proxy-data.mjs","/style.css","/src/main.mjs","/src/rig.mjs","/src/active-ragdoll.mjs","/node_modules/@babylonjs/havok/lib/esm/HavokPhysics_es.js","/node_modules/@babylonjs/havok/lib/esm/HavokPhysics.wasm","/node_modules/babylonjs/babylon.js","/node_modules/babylonjs-loaders/babylonjs.loaders.min.js","/assets/character-lab.babylon",...["01","04","10","12","15"].map(x=>"/assets/"+x+".png")]);
const fileURL = (pathname) => new URL(pathname.slice(1), root);

// Fail before opening a port if a fresh checkout is incomplete.
await ensureScene();
for (const pathname of files) {
  try {
    const stat = await Deno.stat(fileURL(pathname));
    if (!stat.isFile || stat.size === 0) throw new Error("Not a nonempty file");
  } catch (error) {
    throw new Error(`Required file ${pathname} is unavailable. Run deno task setup. ${error.message}`);
  }
}
Deno.serve({ hostname: "127.0.0.1", port, onListen: ({port}) => console.log(`Character Lab: http://127.0.0.1:${port}`) }, async (request) => {
  let pathname = new URL(request.url).pathname;
  if (pathname === "/") pathname = "/index.html";
  if (!files.has(pathname)) return new Response("Not found", { status: 404 });
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response("Method not allowed", { status: 405, headers: { Allow: "GET, HEAD" } });
  }
  try {
    const url = fileURL(pathname);
    const stat = await Deno.stat(url);
    const headers = {
      "Content-Type": types[pathname.slice(pathname.lastIndexOf("."))] || "application/octet-stream",
      "Content-Length": String(stat.size),
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-cache",
    };
    return new Response(request.method === "HEAD" ? null : (await Deno.open(url, { read: true })).readable, { headers });
  } catch (error) {
    console.error(`Cannot serve ${pathname}:`, error.message);
    return new Response("Required project file unavailable. Stop the server and run deno task setup.", { status: 503 });
  }
});
