import {
  type ClipDurationCatalog,
  EXPANDED_INTERACTION_PREVIEW,
  INTERACTION_PREVIEW,
  interactionCuesAtTick,
  type InteractionPreview,
  type InteractionSample,
  sampleInteractionPreview,
  selectInteractionPreview,
  validateInteractionPreview,
} from "../src/interaction-preview.ts";
const input: unknown = INTERACTION_PREVIEW;
const fixture: InteractionPreview = validateInteractionPreview(input);
const frame: InteractionSample = sampleInteractionPreview(0, fixture);
const cue = interactionCuesAtTick(91, fixture)[0];
const clips: ClipDurationCatalog = {
  punch: { duration: 1 },
  receive: { duration: 37 / 30 },
};
const selected: InteractionPreview = selectInteractionPreview(clips);
void selected;
// @ts-expect-error a sample tick is numeric
sampleInteractionPreview("0", fixture);
// @ts-expect-error fixture root samples are read-only
fixture.roots[0][0] = 42;
// @ts-expect-error only two authored actor identities
const actor: "C" = frame.actors[0].id;
// @ts-expect-error valid region is a closed union
const region: "unknown" = cue.region;
void actor;
void region;
void EXPANDED_INTERACTION_PREVIEW;
