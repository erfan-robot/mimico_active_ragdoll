// The legacy native generator copies two self-contained source modules into
// editor/src. Detect incompatible layouts before it can delete authored assets.
export function assertLegacyGenerationLayout(rig: string, ragdoll: string): void {
  const legacyRig = rig.includes("export class CharacterRig {");
  const legacyRagdoll = ragdoll.includes("export class ActiveVisualRagdoll");
  const splitActor = /["']\.\/actor\//.test(rig) || /["']\.\/actor\//.test(ragdoll);
  if (!legacyRig || !legacyRagdoll || splitActor) {
    throw Error(
      "Scene regeneration blocked: the legacy native Editor generator cannot copy the split Actor modules. " +
        "Preserve the authored Editor scene and scripts; use the existing saved scene until a native Actor adapter is verified (RAG-29).",
    );
  }
}

export async function assertSceneGenerationReady(): Promise<void> {
  const [rig, ragdoll] = await Promise.all([
    Deno.readTextFile(new URL("../src/rig.mjs", import.meta.url)),
    Deno.readTextFile(new URL("../src/active-ragdoll.mjs", import.meta.url)),
  ]);
  assertLegacyGenerationLayout(rig, ragdoll);
}

if (import.meta.main) await assertSceneGenerationReady();
