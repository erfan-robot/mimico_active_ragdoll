import { buildActor } from "../tools/build-actor.ts";
import { ACTOR_BROWSER_MODULES } from "../tools/lab-files.mjs";
import { makeStageDirectory } from "../tools/browser-modules.mjs";

const assert = {
  ok(value: unknown, detail = "Expected true") {
    if (!value) throw Error(detail);
  },
  equal(actual: unknown, expected: unknown) {
    if (actual !== expected) {
      throw Error("Values differ: " + JSON.stringify({ actual, expected }));
    }
  },
  async rejects(fn: () => Promise<unknown>, pattern: RegExp) {
    try {
      await fn();
    } catch (error) {
      if (pattern.test(String(error))) return;
      throw error;
    }
    throw Error("Expected rejection");
  },
};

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
  const folder = await makeStageDirectory(
    new URL("./", import.meta.url),
    "actor-export-",
  );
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
      "examples/actor-host-cli.mjs",
      "README.md",
      "deno.json",
      ".mimico-actor-export",
    ];
    assert.equal(JSON.stringify(files.sort()), JSON.stringify(expected.sort()));
    // Import the actual emitted ESM from its separate directory, where there
    // are no Lab modules or project source aliases. All native runtime imports
    // must resolve from this package alone.
    const api = await import(new URL("src/actor/index.mjs", dest).href);
    assert.equal(api.ACTOR_JOINT_NAMES.length, 33);
    assert.equal(api.ACTOR_CONTROL_NAMES.length, 10);
    assert.ok(Object.isFrozen(api.ACTOR_CONTROL_NAMES));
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
    // Actual runtime adapter subprocesses: source alias and emitted package.
    // The test itself and host API remain strictly typed and need no vendor
    // Emscripten/Node type shims. The root Deno import map does not alias
    // the emitted package's isolated relative module URLs.
    for (
      const launcher of [
        "examples/actor-host-cli.mjs",
        new URL("examples/actor-host-cli.mjs", dest).href,
      ]
    ) {
      const result = await new Deno.Command(Deno.execPath(), {
        args: [
          "run",
          "--no-check",
          "--config=deno.json",
          "--node-modules-dir=manual",
          "--cached-only",
          "--no-lock",
          "--no-remote",
          "--allow-read=assets,node_modules",
          launcher,
          "assets/character-lab.babylon",
          "node_modules/@babylonjs/havok/lib/esm/HavokPhysics.wasm",
        ],
        stdout: "piped",
        stderr: "piped",
      }).output();
      const output = new TextDecoder().decode(result.stdout);
      assert.ok(
        result.success,
        output + new TextDecoder().decode(result.stderr),
      );
      const witness = JSON.parse(output.slice(output.indexOf("{")));
      assert.equal(
        Object.keys(witness).length,
        Object.keys(expectedWitness).length,
      );
      for (const [key, value] of Object.entries(expectedWitness)) {
        assert.equal(witness[key], value);
      }
    }
  } finally {
    await Deno.remove(folder, { recursive: true });
  }
});
