// Independent sample host: imports only the reusable Actor boundary.
// Babylon/Havok, target animation, root, floor and tick clock are host-owned.
import type * as Babylon from "babylonjs";
import {
  ACTOR_CONTROL_NAMES,
  ACTOR_FIXED_DT,
  ACTOR_JOINT_NAMES,
  type ActorBinding,
  type ActorClip,
  type ActorJointName,
  createActorBinding,
  createVisualActor,
  LAYERS,
  type VisualActor,
} from "../src/actor/index.mjs";

type HavokInstance = Awaited<
  ReturnType<typeof import("@babylonjs/havok").default>
>;

// This adapter knows the names of the supplied sample asset, not the Actor.
// A different game supplies its own explicit maps at its asset-loader boundary.
export function bindExampleAsset(
  B: typeof Babylon,
  scene: Babylon.Scene,
): ActorBinding {
  const root = scene.getMeshByName("__root__");
  if (!root) throw Error("Missing sample root");
  const joints = new Map(ACTOR_JOINT_NAMES.map((key) => {
    const node = scene.getTransformNodeByName("mixamorig" + key);
    if (!node) throw Error("Missing sample joint " + key);
    return [key, node] as const;
  }));
  const controls = new Map(ACTOR_CONTROL_NAMES.map((key) => {
    const node = scene.getMeshByName("CTRL_" + key);
    if (!node) throw Error("Missing sample control " + key);
    return [key, node] as const;
  }));
  const meshes = ["body", "face"].map((name) => {
    const mesh = scene.getMeshByName(name);
    if (!(mesh instanceof B.Mesh) || !mesh.skeleton) {
      throw Error("Missing sample skin " + name);
    }
    return mesh;
  });
  const skeletons = [...new Set(meshes.map((mesh) => mesh.skeleton!))];
  const boneKeys = new Map<Babylon.Bone, ActorJointName>();
  for (const skeleton of skeletons) {
    for (const bone of skeleton.bones) {
      const key = ACTOR_JOINT_NAMES.find((name) =>
        bone.name === "mixamorig" + name
      );
      if (!key) throw Error("Unmapped sample skin bone " + bone.name);
      boneKeys.set(bone, key);
    }
  }
  const clips = new Map<string, ActorClip>();
  const targets = new Set<Babylon.TransformNode>(joints.values());
  for (const group of scene.animationGroups) {
    group.stop();
    clips.set(group.name, {
      from: group.from,
      to: group.to,
      targetedAnimations: group.targetedAnimations.filter((channel) =>
        targets.has(channel.target)
      ),
    });
  }
  return createActorBinding(B, scene, {
    id: "ExampleActor",
    root,
    joints,
    controls,
    meshes,
    skeletons,
    boneKeys,
    clips,
  });
}

function exerciseActor(
  actor: VisualActor,
  binding: ActorBinding,
  physics: Babylon.PhysicsEngineV2,
) {
  let steps = 0, gloveSamples = 0;
  let cueAccepted = false, hostUnchanged = true;
  actor.enable();
  actor.gloves?.setEquipped(true);
  const activeBodies = actor.diagnostics().bodies;
  for (let tick = 0; tick < 60; tick++) {
    // Explicit host commands. Source animation is not simulation feedback.
    binding.root.position.x = tick * .005;
    actor.sampleHostClip("Walk", tick * ACTOR_FIXED_DT, {
      source: "native",
    });
    if (tick === 15) {
      cueAccepted = actor.onHit({
        id: 1,
        region: "torso",
        directionWorld: [1, 0, 0],
        intensity: .4,
      }).ok;
    }
    const targetPose = JSON.stringify(binding.rig.capture());
    const root = binding.root.position.clone();
    actor.beforeStep(ACTOR_FIXED_DT);
    physics._step(ACTOR_FIXED_DT); // exactly one native step, owned by host
    steps++;
    actor.afterStep();
    hostUnchanged &&= binding.root.position.equals(root) &&
      JSON.stringify(binding.rig.capture()) === targetPose;
    gloveSamples += actor.gloves?.slots().filter((slot) =>
      slot.physicalCenter && slot.displayedCenter.every(Number.isFinite)
    ).length ?? 0;
  }
  return { steps, activeBodies, gloveSamples, cueAccepted, hostUnchanged };
}

export async function runActorHost(
  B: typeof Babylon,
  engine: Babylon.AbstractEngine,
  sceneData: string,
  havok: HavokInstance,
) {
  const scene = new B.Scene(engine);
  scene.useRightHandedSystem = true;
  try {
    await B.SceneLoader.AppendAsync(
      "",
      "data:" + sceneData,
      scene,
      null,
      ".babylon",
    );
    const binding = bindExampleAsset(B, scene);
    binding.rig.evaluate("Bind pose", 0);
    scene.enablePhysics(
      new B.Vector3(0, -9.81, 0),
      new B.HavokPlugin(true, havok),
    );
    scene.physicsEnabled = false; // rendering must never advance our fixed clock
    const physics = scene.getPhysicsEngine() as Babylon.PhysicsEngineV2;
    const floorNode = new B.TransformNode("Host visual floor", scene);
    floorNode.position.y = -.075;
    const floorShape = new B.PhysicsShapeBox(
      B.Vector3.Zero(),
      B.Quaternion.Identity(),
      new B.Vector3(8, .15, 8),
      scene,
    );
    floorShape.filterMembershipMask = LAYERS.VISUAL_WORLD;
    floorShape.filterCollideMask = LAYERS.VISUAL;
    const floor = new B.PhysicsBody(
      floorNode,
      B.PhysicsMotionType.STATIC,
      false,
      scene,
    );
    floor.shape = floorShape;
    try {
      const baseline = physics.getBodies().length;
      const actor = createVisualActor(B, {
        scene,
        visualMembership: LAYERS.VISUAL,
        boxingGloves: { engine: B, color: "#214F9B" },
      }, binding);
      let witness: ReturnType<typeof exerciseActor>;
      try {
        witness = exerciseActor(actor, binding, physics);
      } finally {
        actor.dispose(); // does not dispose the source asset, engine or floor
      }
      const result = {
        ...witness,
        actorSteps: actor.diagnostics().completedSteps,
        disposed: actor.diagnostics().disposed,
        bodyCountRestored: physics.getBodies().length === baseline &&
          physics.getBodies().includes(floor),
        skinRestored: [...binding.boneKeys].every(([bone, key]) =>
          bone.getTransformNode() === binding.joints.get(key)
        ),
        sourceAlive: !binding.root.isDisposed() &&
          binding.meshes.every((mesh) => !mesh.isDisposed()),
      };
      return result;
    } finally {
      floor.dispose();
      floorShape.dispose();
    }
  } finally {
    scene.dispose(); // now the host removes its own entire scene
  }
}

// CLI is only a headless, real Havok integration witness. In a game provide
// its real Babylon engine and clock; this host example does not need the Lab UI.
if (import.meta.main) {
  const [sceneFile, wasmFile] = Deno.args;
  if (!sceneFile || !wasmFile || Deno.args.length !== 2) {
    throw Error(
      "Usage: actor-host.ts <prepared .babylon scene> <HavokPhysics.wasm>",
    );
  }
  const { default: B } = await import("babylonjs");
  const { default: Havok } = await import("@babylonjs/havok");
  const engine = new B.NullEngine();
  try {
    const result = await runActorHost(
      B,
      engine,
      await Deno.readTextFile(sceneFile),
      await Havok({ wasmBinary: (await Deno.readFile(wasmFile)).buffer }),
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
}
