import { test } from "node:test";
import assert from "node:assert/strict";
import { analyzePcm, compareRuns, passes, summarize } from "./lib/run.js";
import { BAND_EVERY, loadFixture } from "./lib/fixture.js";
import { renderTrack } from "../../fieldwork/host/track/synth.js";
import { N_BANDS } from "../../fieldwork/host/analysis/util.js";

// The fixture holds the host analyzer's output for the demo track played twice in a row: for every
// hop the 16 scalars, both flags, host time, frame index and digests of the bands, the spectrum and
// the waveform, left and right planes (energy and a position-weighted sum); the 64 bands of every
// 4th hop; the spectrum of every 75th. A band or spectrum bin wrong only on a hop in between is seen
// only through its digest, at a coarser grain.
test("the port matches the host's analysis of the demo track hop by hop at the host's tolerance", () => {
  const ref = loadFixture(), t = renderTrack();
  assert.equal(ref.hops, 6000);  // two passes of the loop
  const pcm = passes(t, 2), run = analyzePcm(pcm.left, pcm.right);
  const bands = new Float32Array(ref.bands.length), got = new Float32Array(ref.bands.length);
  for (let k = 0; k < bands.length / N_BANDS; k++) {
    got.set(run.bands.subarray(k * BAND_EVERY * N_BANDS, (k * BAND_EVERY + 1) * N_BANDS), k * N_BANDS);
  }
  const result = compareRuns({ ...run, bands: got }, { ...ref, bands: ref.bands });
  console.log(summarize(result));
  assert.deepEqual(result.flagMismatches, []);
  for (const [name, w] of Object.entries(result.worst)) assert.ok(w.ratio <= 1, `${name}: ${w.ratio}x at ${w.at}`);
  // not vacuous
  assert.ok(ref.flags.filter((v, i) => i % 2 === 0 && v).length > 100, "reference holds onsets");
  assert.ok(ref.scalars.filter((v, i) => i % 16 === 9 && v > 0).length > 1500, "reference holds a tempo");
  assert.ok(ref.flags.filter((v, i) => i % 2 === 1 && v).length > 100, "reference holds the silent rest");
});
