import { assertLegacyGenerationLayout } from "../tools/scene-generation-preflight.ts";

function check(value: unknown, detail: string): asserts value {
  if (!value) throw Error(detail);
}

Deno.test("legacy layout accepts self-contained sources and rejects split Actor shims", () => {
  assertLegacyGenerationLayout(
    "export class CharacterRig {}",
    "export class ActiveVisualRagdoll {}",
  );
  for (const [rig, ragdoll] of [
    ["export class CharacterRig extends ExplicitCharacterRig {}", "export class ActiveVisualRagdoll {}"],
    ["export class CharacterRig {}", 'export {ActiveVisualRagdoll} from "./actor/active-visual-ragdoll.mjs"'],
    ['import {helper} from "./actor/rig-math.mjs"; export class CharacterRig {}', "export class ActiveVisualRagdoll {}"],
  ]) {
    let rejected = false;
    try {
      assertLegacyGenerationLayout(rig, ragdoll);
    } catch (error) {
      rejected = String(error).includes("Scene regeneration blocked");
    }
    check(rejected, "Incompatible generated source must be rejected");
  }
});

async function snapshot(dir: URL, result: Map<string, string>): Promise<void> {
  for await (const entry of Deno.readDir(dir)) {
    const path = new URL(entry.name + (entry.isDirectory ? "/" : ""), dir);
    if (entry.isDirectory) await snapshot(path, result);
    else if (entry.isFile) await fingerprint(path, result);
  }
}

async function fingerprint(path: URL, result: Map<string, string>): Promise<void> {
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", await Deno.readFile(path)));
  result.set(path.href, Array.from(hash).map((n) => n.toString(16).padStart(2, "0")).join(""));
}

async function protectedFiles(root: URL): Promise<string> {
  const result = new Map<string, string>();
  for (const folder of ["editor/assets/", "editor/src/"]) {
    await snapshot(new URL(folder, root), result);
  }
  for (const file of ["editor/project.bjseditor", "src/rig.mjs", "src/active-ragdoll.mjs", "src/hand-proxy-data.mjs"]) {
    await fingerprint(new URL(file, root), result);
  }
  return JSON.stringify([...result].sort(([a], [b]) => a.localeCompare(b)));
}

Deno.test("build:scene refuses before dependency setup or authored scene mutation", async () => {
  const root = new URL("../", import.meta.url);
  const before = await protectedFiles(root);
  const result = await new Deno.Command(Deno.execPath(), {
    args: ["task", "build:scene"], cwd: root,
    stdout: "piped", stderr: "piped",
  }).output();
  const log = new TextDecoder().decode(result.stdout) + new TextDecoder().decode(result.stderr);
  check(result.code !== 0 && log.includes("Scene regeneration blocked"), "Actual task must fail closed: " + log);
  check(!log.includes("Task deps:ensure"), "Dependency setup must not start");
  check(await protectedFiles(root) === before, "Authored Editor assets and protected source changed");
});
