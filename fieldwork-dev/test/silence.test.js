import { test } from "node:test";
import assert from "node:assert/strict";
import { Analyzer, HOP } from "../../fieldwork/host/analysis/analyzer.js";

// The host calls a hop silent when its rms is under -70 dBFS (features.py SILENCE_RMS). Literals worked by hand:
// 10^(-69.5/20) = 3.35e-4 (sounding), 10^(-70.5/20) = 2.99e-4 (silent).
const silentAt = (rms) => {
  const an = new Analyzer(48000), block = new Float32Array(HOP).fill(rms);
  let f;
  for (let i = 0; i < 6; i++) f = an.process(block, block);
  return f.silent;
};

test("a hop at -69.5 dBFS is not silent and one at -70.5 dBFS is", () => {
  assert.equal(silentAt(3.35e-4), false);
  assert.equal(silentAt(2.99e-4), true);
});
