const assert = {
  equal(a: unknown, b: unknown) {
    if (a !== b) throw Error(`${a} != ${b}`);
  },
  ok(a: unknown) {
    if (!a) throw Error("Expected true");
  },
  deepEqual(a: unknown, b: unknown) {
    if (JSON.stringify(a) !== JSON.stringify(b)) {
      throw Error(
        `Structures differ: ${JSON.stringify(a)} vs ${JSON.stringify(b)}`,
      );
    }
  },
  throws(fn: () => unknown, pattern: RegExp) {
    try {
      fn();
    } catch (e) {
      if (pattern.test(String(e))) return;
      throw e;
    }
    throw Error("Expected rejection");
  },
};
import {
  createTimelinePlayer,
  type ReplayActor,
  type TimelineHost,
} from "../src/lab/timeline-player.ts";
import { validateInteractionTimeline } from "../src/lab/interaction-timeline.ts";

const raw = {
  format: "mimico.actor-interaction/v1",
  tickRate: 60,
  durationTicks: 60,
  tracks: {
    A: {
      roots: [[0, 0, 0, 0, 0], [60, 6, 0, 0, 0]],
      clips: [{
        startTick: 1,
        endTick: 3,
        clip: "punch",
        fromSeconds: 0,
        toSeconds: 1,
      }],
    },
    B: { roots: [[0, 2, 0, 0, 0], [60, 2, 0, 0, 0]], clips: [] },
  },
  cues: [{
    tick: 1,
    actor: "B",
    id: 1,
    region: "torso",
    directionWorld: [1, 0, 0],
    intensity: .5,
    options: { slack: false },
  }],
};
Deno.test("timeline uses explicit host input, independent samples and strict tick/cue ordering", () => {
  const timeline = validateInteractionTimeline(raw, new Map([["punch", 1]]));
  let events: string[] = [], steps = 0, broken = false;
  const fake = (id: string) =>
    ({
      sampleHostClip(name: string, seconds: number) {
        events.push(`${id}:${name}:${seconds}`);
      },
      setVisualHitOptions(options: unknown) {
        events.push(`${id}:options:${JSON.stringify(options)}`);
      },
      onHit(cue: { id: number }) {
        events.push(`${id}:cue:${cue.id}`);
        return { ok: true };
      },
      beforeStep(dt: number) {
        assert.equal(dt, 1 / 60);
        events.push(`${id}:before`);
      },
      afterStep() {
        events.push(`${id}:after`);
      },
    }) as unknown as ReplayActor;
  const host: TimelineHost = {
    actors: { A: fake("A"), B: fake("B") },
    setRoot(id, r) {
      events.push(`${id}:root:${r[0]}`);
    },
    resetPhysics(prepare) {
      events.push("reset");
      steps = 0;
      prepare();
    },
    stepPhysics(dt) {
      assert.equal(dt, 1 / 60);
      events.push("world");
      if (broken) throw Error("native failure");
      steps++;
    },
  };
  const player = createTimelinePlayer(timeline, host);
  assert.equal(player.status().tick, 0);
  events = [];
  player.step();
  assert.deepEqual(events, [
    "A:root:0",
    "A:Bind pose:0",
    "B:root:2",
    "B:Bind pose:0",
    "A:before",
    "B:before",
    "world",
    "A:after",
    "B:after",
  ]);
  events = [];
  player.step();
  assert.equal(steps, 2);
  assert.equal(player.status().cueCount, 1);
  assert.deepEqual(events, [
    "A:root:0.1",
    "A:punch:0",
    "B:root:2",
    "B:Bind pose:0",
    'B:options:{"animation":true,"impulse":true,"slack":false}',
    "B:cue:1",
    "A:before",
    "B:before",
    "world",
    "A:after",
    "B:after",
  ]);
  events = [];
  player.step();
  assert.ok(events.includes("A:punch:0.5"));
  player.seek(1);
  assert.equal(steps, 1);
  assert.equal(player.status().cueCount, 0);
  assert.throws(() => player.seek(2.5), /outside/);
  assert.equal(steps, 1);
  broken = true;
  assert.throws(() => player.step(), /failure/);
  assert.ok(player.status().failed);
  assert.throws(() => player.step(), /restart/);
  broken = false;
  player.restart();
  assert.equal(steps, 0);
  player.seek(60);
  assert.equal(steps, 60);
  assert.equal(player.step(), false);
});
