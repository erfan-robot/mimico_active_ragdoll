const assert = {
  ok(value: unknown, label = "Expected true") {
    if (!value) throw Error(label);
  },
  equal(a: unknown, b: unknown, label = "Values differ") {
    if (a !== b) throw Error(label + ": " + a + " != " + b);
  },
  notStrictEqual(a: unknown, b: unknown) {
    if (a === b) throw Error("Expected independent values");
  },
  deepEqual(a: unknown, b: unknown, label = "Structures differ") {
    if (JSON.stringify(a) !== JSON.stringify(b)) throw Error(label);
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
  INTERACTION_TIMELINE_FORMAT,
  type InteractionTimeline,
  validateInteractionTimeline,
} from "../src/lab/interaction-timeline.ts";
import { loadCombatCatalog } from "../src/combat-clips.mjs";

const catalogData = JSON.parse(
  await Deno.readTextFile("assets/animations/combat-preview.json"),
);
const catalog = await loadCombatCatalog(
  catalogData.joints,
  async (url: string) => JSON.parse(await Deno.readTextFile(new URL(url))),
);
const durations = new Map<string, number>(
  Object.entries(catalog.clips as Record<string, { duration: number }>).map((
    [id, c],
  ) => [id, c.duration]),
);
const valid = () => ({
  format: INTERACTION_TIMELINE_FORMAT,
  tickRate: 60,
  durationTicks: 120,
  tracks: {
    A: {
      roots: [[0, -1, 0, 0, 1.57], [120, -1, 0, 0, 1.57]],
      clips: [{
        startTick: 10,
        endTick: 60,
        clip: "punch",
        fromSeconds: 0,
        toSeconds: .9,
      }],
    },
    B: {
      roots: [[0, 1, 0, 0, -1.57], [120, 1, 0, 0, -1.57]],
      clips: [{
        startTick: 30,
        endTick: 90,
        clip: "receive",
        fromSeconds: 0,
        toSeconds: 1,
      }],
    },
  },
  cues: [{
    tick: 42,
    id: 1,
    actor: "B",
    region: "torso",
    intensity: .7,
    directionWorld: [2, 0, 0],
    options: { animation: true },
  }],
});

Deno.test("catalog-bound timeline validates and makes immutable isolated data; cue direction normalized", () => {
  const input = valid(),
    before = JSON.stringify(input),
    f = validateInteractionTimeline(input, durations);
  assert.equal(JSON.stringify(input), before);
  assert.notStrictEqual(f.tracks.A.roots, input.tracks.A.roots);
  assert.deepEqual(f.cues[0].directionWorld, [1, 0, 0]);
  for (
    const o of [
      f,
      f.tracks,
      f.tracks.A,
      f.tracks.A.roots,
      f.tracks.A.roots[0],
      f.tracks.A.clips,
      f.tracks.A.clips[0],
      f.cues,
      f.cues[0],
      f.cues[0].directionWorld,
      f.cues[0].options,
    ]
  ) assert.ok(Object.isFrozen(o));
  input.tracks.A.roots[0][1] = 9;
  input.cues[0].directionWorld[0] = 50;
  assert.equal(f.tracks.A.roots[0][1], -1);
  assert.equal(f.cues[0].directionWorld[0], 1);
  assert.deepEqual(validateInteractionTimeline(f, durations), f);
});
Deno.test("reject malformed bounds, root and clip order, unknown actors/fields/clips and cues", () => {
  const cases: ((f: ReturnType<typeof valid>) => void)[] = [
    (f) => {
      f.tickRate = 30;
    },
    (f) => {
      f.durationTicks = 59;
    },
    (f) => {
      f.durationTicks = 1801;
    },
    (f) => {
      f.tracks.A.roots[0][0] = 1;
    },
    (f) => {
      f.tracks.A.roots[1][0] = 0;
    },
    (f) => {
      f.tracks.A.roots[0][1] = Infinity;
    },
    (f) => {
      f.tracks.A.roots[0][2] = 11;
    },
    (f) => {
      f.tracks.A.roots[0][4] = 4;
    },
    (f) => {
      delete f.tracks.A.roots[0][1];
    },
    (f) => {
      f.tracks.A.clips[0].clip = "unknown";
    },
    (f) => {
      f.tracks.A.clips[0].toSeconds = 99;
    },
    (f) => {
      f.tracks.A.clips[0].fromSeconds = 1;
    },
    (f) => {
      f.tracks.A.clips[0].endTick = 9;
    },
    (f) => {
      f.tracks.A.clips.push({
        ...f.tracks.A.clips[0],
        startTick: 20,
        endTick: 30,
      });
    },
    (f) => {
      f.tracks.A.roots = Array.from({ length: 201 }, (_, i) => [i, 0, 0, 0, 0]);
    },
    (f) => {
      f.tracks.A.clips = Array(101).fill(f.tracks.A.clips[0]);
    },
    (f) => {
      f.cues[0].actor = "C";
    },
    (f) => {
      f.cues[0].region = "unknown";
    },
    (f) => {
      f.cues[0].tick = 120;
    },
    (f) => {
      f.cues[0].tick = 1.5;
    },
    (f) => {
      f.cues[0].directionWorld = [0, 0, 0];
    },
    (f) => {
      f.cues[0].directionWorld = [NaN, 0, 0];
    },
    (f) => {
      f.cues[0].intensity = 2;
    },
    (f) => {
      f.cues.push({ ...f.cues[0], tick: 44 });
    },
    (f) => {
      f.cues.push({ ...f.cues[0], id: 2 });
    },
    (f) => {
      f.cues = Array(101).fill(f.cues[0]);
    },
    (f) => {
      Object.assign(f, { url: "https://example.invalid" });
    },
    (f) => {
      Object.assign(f.tracks, { C: f.tracks.A });
    },
    (f) => {
      Object.assign(f.cues[0], { contact: {} });
    },
    (f) => {
      Object.assign(f.cues[0].options, { slack: "yes" });
    },
  ];
  for (const mutate of cases) {
    const f = valid();
    mutate(f);
    assert.throws(
      () => validateInteractionTimeline(f, durations),
      /Invalid interaction timeline/,
    );
  }
  let calls = 0;
  const f = valid();
  Object.defineProperty(f.tracks.A, "roots", {
    enumerable: true,
    get() {
      calls++;
      return [];
    },
  });
  assert.throws(
    () => validateInteractionTimeline(f, durations),
    /Invalid interaction timeline/,
  );
  assert.equal(calls, 0);
  assert.throws(
    () => validateInteractionTimeline(valid(), new Map()),
    /\.clip/,
  );
});

// Frozen independently authored acceptance criterion for the real recovery
// example. Shared validation is necessary but not sufficient for this brief.
export function checkRecoveryFixture(raw: unknown): InteractionTimeline {
  const f = validateInteractionTimeline(raw, durations);
  assert.equal(f.durationTicks, 120);
  assert.ok(
    f.tracks.A.roots[0][1] < 0 && f.tracks.B.roots[0][1] > 0,
    "initial A left and B right",
  );
  for (const a of ["A", "B"] as const) {
    const roots = f.tracks[a].roots;
    assert.ok(roots.length >= 3, a + " has intermediate host key");
    assert.deepEqual(
      roots[0].slice(1),
      roots.at(-1)!.slice(1),
      a + " returns to start",
    );
    assert.ok(
      roots.slice(1, -1).some((r) =>
        Math.hypot(
          r[1] - roots[0][1],
          r[2] - roots[0][2],
          r[3] - roots[0][3],
        ) >= .2
      ),
      a + " host movement >= .2m",
    );
  }
  assert.equal(f.tracks.A.clips.length, 1);
  assert.equal(f.tracks.B.clips.length, 1);
  const a = f.tracks.A.clips[0], b = f.tracks.B.clips[0];
  assert.equal(a.clip, "punch");
  assert.equal(b.clip, "receive");
  assert.ok(a.endTick <= 90 && b.endTick <= 90, "30 recovery ticks");
  assert.equal(f.cues.length, 1);
  const c = f.cues[0];
  assert.equal(c.actor, "B");
  assert.equal(c.region, "torso");
  assert.ok(
    c.tick >= 30 && c.tick <= 60 && c.tick >= b.startTick &&
      c.tick < b.endTick && c.tick >= a.startTick && c.tick < a.endTick,
  );
  assert.ok(c.intensity >= .65 && c.intensity <= .9);
  assert.deepEqual(c.directionWorld, [1, 0, 0]);
  assert.deepEqual(
    (raw as { cues: { directionWorld: unknown }[] }).cues[0].directionWorld,
    [1, 0, 0],
    "authored direction exactly one",
  );
  assert.deepEqual(c.options, { animation: true, impulse: true, slack: true });
  return f;
}

Deno.test("both committed local actor-only fixtures use the real authored catalog", async () => {
  const read = async (name: string) =>
    JSON.parse(
      await Deno.readTextFile("examples/interaction/" + name + ".json"),
    );
  const recovery = checkRecoveryFixture(await read("recovery"));
  assert.equal(recovery.durationTicks / 60, 2);
  const sparring = validateInteractionTimeline(
    await read("sparring"),
    durations,
  );
  assert.equal(sparring.durationTicks / 60, 4);
  assert.deepEqual(sparring.cues.map((c) => c.actor), ["B", "A"]);
  for (const name of ["A", "B"] as const) {
    const t = sparring.tracks[name];
    assert.deepEqual(t.clips.map((c) => c.clip).sort(), ["punch", "receive"]);
    assert.deepEqual(t.roots[0].slice(1), t.roots.at(-1)!.slice(1));
    for (const cue of sparring.cues) {
      assert.ok(
        t.clips.some((c) => cue.tick >= c.startTick && cue.tick < c.endTick),
      );
    }
  }
});

Deno.test("separated movement fixture is catalog-valid and has no authored hit cues", async () => {
  const input = JSON.parse(
    await Deno.readTextFile("examples/interaction/separated.json"),
  );
  const f = validateInteractionTimeline(input, durations);
  assert.equal(f.durationTicks, 180);
  assert.equal(f.cues.length, 0);
  assert.equal(f.tracks.A.clips[0].clip, "punch");
  assert.equal(f.tracks.B.clips[0].clip, "punch");
  for (const name of ["A", "B"] as const) {
    const t = f.tracks[name];
    assert.deepEqual(t.roots[0].slice(1), t.roots.at(-1)!.slice(1));
    assert.ok(
      t.roots.slice(1, -1).some((r) =>
        Math.hypot(r[1] - t.roots[0][1], r[3] - t.roots[0][3]) >= .2
      ),
    );
  }
  // This is an authored expectation. RAG23/RAG64 must witness no native
  // contacts during actual playback, not infer physics from the data alone.
});
