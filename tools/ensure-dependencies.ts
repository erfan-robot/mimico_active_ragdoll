// Deno-only bootstrap; do not invoke Node.js or npm. Avoid registry access on
// repeated starts when the pinned browser packages and their files are present.
const root = new URL("../", import.meta.url);
const manifest = JSON.parse(await Deno.readTextFile(new URL("package.json", root)));
const required = [
  "node_modules/babylonjs/babylon.js",
  "node_modules/babylonjs-loaders/babylonjs.loaders.min.js",
  "node_modules/@babylonjs/havok/lib/esm/HavokPhysics_es.js",
  "node_modules/@babylonjs/havok/lib/esm/HavokPhysics.wasm",
];
async function installed(): Promise<boolean> {
  try {
    for (const [name, version] of Object.entries(manifest.dependencies)) {
      const pkg = JSON.parse(await Deno.readTextFile(new URL("node_modules/" + name + "/package.json", root)));
      if (pkg.version !== version) return false;
    }
    for (const file of required) if (!(await Deno.stat(new URL(file, root))).isFile) return false;
    return true;
  } catch (error) {
    if (error instanceof Deno.errors.NotFound) return false;
    throw error;
  }
}
if (!(await installed())) {
  console.log("Installing pinned browser dependencies with Deno...");
  const child = new Deno.Command("deno", {
    cwd: root,
    args: ["install", "--node-modules-dir=auto", "--frozen-lockfile"],
    stdin: "inherit", stdout: "inherit", stderr: "inherit",
  }).spawn();
  if (!(await child.status).success || !(await installed())) {
    throw new Error("Dependency installation did not complete. Check registry access and run deno task setup again.");
  }
}
