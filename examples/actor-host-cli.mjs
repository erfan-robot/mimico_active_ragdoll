// Runtime adapter only: the typed host accepts a host-owned Babylon V2 plugin.
// The pinned Havok loader's Emscripten declarations are not part of the Actor API.
import B from "babylonjs";
import Havok from "@babylonjs/havok";
import { runActorHost } from "./actor-host.mjs";

const [sceneFile, wasmFile] = Deno.args;
if (!sceneFile || !wasmFile || Deno.args.length !== 2) {
  throw Error(
    "Usage: actor-host-cli.mjs <prepared .babylon scene> <HavokPhysics.wasm>",
  );
}
const engine = new B.NullEngine();
try {
  const wasmBinary = (await Deno.readFile(wasmFile)).buffer;
  const plugin = new B.HavokPlugin(true, await Havok({ wasmBinary }));
  const result = await runActorHost(
    B,
    engine,
    await Deno.readTextFile(sceneFile),
    plugin,
  );
  console.log(JSON.stringify(result, null, 2));
  if (
    result.steps !== 60 || result.actorSteps !== 60 ||
    result.activeBodies !== 13 || result.gloveSamples !== 120 ||
    !result.cueAccepted || !result.hostUnchanged || !result.disposed ||
    !result.bodyCountRestored || !result.skinRestored || !result.sourceAlive
  ) {
    throw Error("Actor-host lifecycle witness did not pass");
  }
} finally {
  engine.dispose();
}
