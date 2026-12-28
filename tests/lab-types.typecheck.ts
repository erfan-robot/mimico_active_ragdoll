/// <reference lib="dom" />
import type { Engine, Vector3 } from "babylonjs";
import { localBuildTime, localizeBuildStamp } from "../src/lab/build-stamp.ts";
import { type LabStartupResult, startLab } from "../src/lab/lab-startup.ts";
import {
  type ActorStatusSource,
  readActorStatus,
} from "../src/lab/actor-status.ts";
import type { ActorHitStatus } from "../src/actor/expressive-visual-ragdoll.ts";

declare const doc: Document;
declare const Babylon: { Engine: typeof Engine };
declare const status: ActorHitStatus;
declare const vector: Vector3;
const ready: Promise<LabStartupResult> = startLab({
  BABYLON: Babylon,
  doc,
  initialize(engine) {
    engine.dispose();
  },
});
void ready;
const stamp: string | null = localBuildTime("2026-12-28T20:00:00.000Z", {
  timeZone: "UTC",
});
void stamp;
localizeBuildStamp(doc);
const source: ActorStatusSource = {
  actors: [{ name: "A" }],
  playerBodySamples() {
    return [{ body: vector, root: vector }];
  },
  visualHitStatus() {
    return status;
  },
  sourceProfile() {
    return "clip";
  },
};
const snapshot = readActorStatus(source, {
  ticks: 60,
  overlays: { playerBody: 2 },
});
// @ts-expect-error HUD status snapshot must not be mutable.
snapshot.transport.ticks = 0;
// @ts-expect-error clock ticks must be numeric.
readActorStatus(source, { ticks: "60" });
// @ts-expect-error build timestamp input is not a number.
localBuildTime(0);
