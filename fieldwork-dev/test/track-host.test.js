import { test } from "node:test";
import assert from "node:assert/strict";
import { analyzePcm, compareRuns, passes } from "./lib/run.js";
import { hostAnalyze, hostMissing } from "./lib/host.js";
import { loadFixture } from "./lib/fixture.js";
import { renderTrack } from "../../fieldwork/host/track/synth.js";

const skip = hostMissing() ?? false;

// Needs the host checkout: runs the host's analyzer now, over the demo track, and checks both
// that the port matches it on every hop (all bands, all spectra) and that the committed fixture is
// what the host makes today.
test("the port matches a fresh run of the host's analyzer on every hop, and the fixture is current", { skip }, () => {
  const pcm = passes(renderTrack(), 2), host = hostAnalyze(pcm.left, pcm.right);
  const result = compareRuns(analyzePcm(pcm.left, pcm.right), host);
  assert.deepEqual(result.flagMismatches, []);
  for (const [name, w] of Object.entries(result.worst)) assert.ok(w.ratio <= 1, `${name}: ${w.ratio}x at ${w.at}`);
  const ref = loadFixture();
  assert.equal(ref.hostCommit, host.meta.hostCommit, "fixture was made from another host commit");
  assert.deepEqual(Array.from(ref.scalars), Array.from(host.scalars));
  assert.deepEqual(Array.from(ref.flags), Array.from(host.flags));
});
