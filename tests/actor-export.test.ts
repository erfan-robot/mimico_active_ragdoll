import assert from "node:assert/strict";
import B from "babylonjs";
import Havok from "@babylonjs/havok";
import { pathToFileURL } from "node:url";
import { buildActor } from "../tools/build-actor.ts";
import { ACTOR_BROWSER_MODULES } from "../tools/lab-files.mjs";
import { runActorHost } from "../examples/actor-host.ts";

async function collectFiles(dir: URL, prefix = ""): Promise<string[]> {
  const files: string[] = [];
  for await (const entry of Deno.readDir(dir)) {
    if (entry.isDirectory) {
      files.push(
        ...await collectFiles(
          new URL(entry.name + "/", dir),
          prefix + entry.name + "/",
        ),
      );
    } else files.push(prefix + entry.name);
  }
  return files;
}

Deno.test("isolated actor distribution runs a real host lifecycle without any Lab files", async () => {
  const temp = await Deno.makeTempDir({
    dir: "tests",
    prefix: "actor-export-",
  });
  const folder = pathToFileURL(temp + "/");
  const dest = new URL("package/", folder);
  try {
    await Deno.mkdir(dest);
    await Deno.writeTextFile(new URL("unrelated.txt", dest), "preserve");
    await assert.rejects(() => buildActor(dest), /Refusing to overwrite/);
    assert.equal(
      await Deno.readTextFile(new URL("unrelated.txt", dest)),
      "preserve",
    );
    await Deno.remove(dest, { recursive: true });
    assert.equal(
      await buildActor(dest),
      Object.keys(ACTOR_BROWSER_MODULES).length + 1,
    );
    const files = await collectFiles(dest);
    const expected = [
      ...Object.entries(ACTOR_BROWSER_MODULES).flatMap((
        [out, src],
      ) => [out.slice(1), src.slice(1)]),
      "examples/actor-host.mjs",
      "examples/actor-host.ts",
      "README.md",
      "deno.json",
      ".mimico-actor-export",
    ];
    assert.deepEqual(files.sort(), expected.sort());
    // Import the actual emitted ESM from its separate directory, where there
    // are no Lab modules or project source aliases. All native runtime imports
    // must resolve from this package alone.
    const host = await import(
      new URL("examples/actor-host.mjs", dest).href
    ) as typeof import("../examples/actor-host.ts");
    const api = await import(new URL("src/actor/index.mjs", dest).href);
    assert.equal(api.ACTOR_JOINT_NAMES.length, 33);
    assert.equal(api.ACTOR_CONTROL_NAMES.length, 10);
    assert.ok(Object.isFrozen(api.ACTOR_CONTROL_NAMES));
    const data = await Deno.readTextFile("assets/character-lab.babylon");
    const wasm = await Deno.readFile(
      "node_modules/@babylonjs/havok/lib/esm/HavokPhysics.wasm",
    );
    const expectedWitness = {
      steps: 60,
      actorSteps: 60,
      activeBodies: 13,
      gloveSamples: 120,
      cueAccepted: true,
      hostUnchanged: true,
      disposed: true,
      bodyCountRestored: true,
      skinRestored: true,
      sourceAlive: true,
    };
    for (const run of [runActorHost, host.runActorHost]) {
      const engine = new B.NullEngine();
      try {
        assert.deepEqual(
          await run(B, engine, data, await Havok({ wasmBinary: wasm.buffer })),
          expectedWitness,
        );
      } finally {
        engine.dispose();
      }
    }
  } finally {
    await Deno.remove(folder, { recursive: true });
  }
});
