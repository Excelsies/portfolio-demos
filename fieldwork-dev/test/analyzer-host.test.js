import { test } from "node:test";
import assert from "node:assert/strict";
import { analyzePcm, compareRuns, summarize } from "./lib/run.js";
import { hostGolden, hostMissing } from "./lib/host.js";

const skip = hostMissing() ?? false;

// The host's own regression yardstick: SyntheticSource("demo"), stereo, 8 s, the second from
// 4 s to 5 s zeroed, 750 hops (tests/fixtures/analysis_golden.npz, case stereo2048).
test("the port reproduces the host's stored golden values hop by hop", { skip }, () => {
  const { left, right, golden } = hostGolden();
  const run = analyzePcm(left, right, 48000, [4, 5]);
  const rows = golden.full.length / 7168;  // each row: spectrum 1024, waveform, left, right (2048 each)
  const spectrum = new Float32Array(rows * 1024);
  for (let r = 0; r < rows; r++) spectrum.set(golden.full.subarray(r * 7168, r * 7168 + 1024), r * 1024);
  const result = compareRuns(run, { scalars: golden.scalars, bands: golden.bands, flags: golden.flags, digest: run.digest, spectrum });
  console.log(summarize(result));
  assert.deepEqual(result.flagMismatches, []);
  for (const [name, w] of Object.entries(result.worst)) assert.ok(w.ratio <= 1, `${name} deviates ${w.ratio}x the allowed amount at hop ${w.at}`);
  // The comparison must not be vacuous: the host's values contain onsets, a tempo and a silence.
  const count = (i) => golden.flags.filter((_, k) => k % 2 === i && golden.flags[k]).length;
  assert.ok(count(0) >= 20, `golden has ${count(0)} onsets`);
  assert.ok(count(1) >= 90, `golden has ${count(1)} silent hops`);
  assert.ok(golden.scalars.filter((_, k) => k % 16 === 9 && golden.scalars[k] > 0).length > 100, "golden has no tempo");
});
