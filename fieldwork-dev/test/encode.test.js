import { test } from "node:test";
import assert from "node:assert/strict";
import { createFrameEncoder, FRAME_BYTES_STEREO } from "../../fieldwork/host/encode.js";
import { createAudioFrame, decodeInto, peekFlags, FLAG_ONSET, FLAG_SILENT, FLAG_STEREO, SCALAR_NAMES } from "../../fieldwork/sdk/frame.js";
import { Analyzer, HOP } from "../../fieldwork/host/analysis/analyzer.js";
import { renderTrack } from "../../fieldwork/host/track/synth.js";

test("a stereo frame is 29,024 bytes, the size the host documents (protocols.md section 1)", () => {
  assert.equal(FRAME_BYTES_STEREO, 29024);
});

test("the copied decoder reads back every field the encoder wrote", () => {
  const t = renderTrack(), an = new Analyzer(48000), enc = createFrameEncoder();
  let f;
  for (let i = 0; i < 400; i++) f = an.process(t.left.subarray(i * HOP, (i + 1) * HOP), t.right.subarray(i * HOP, (i + 1) * HOP));
  f.onset = true; // force the flag whatever this hop held
  const buf = enc.encode(f);
  assert.equal(buf.byteLength, FRAME_BYTES_STEREO);
  assert.equal(peekFlags(buf) & (FLAG_ONSET | FLAG_STEREO), FLAG_ONSET | FLAG_STEREO);
  const d = decodeInto(createAudioFrame(), buf);
  assert.equal(d.frameIndex, 399);
  assert.equal(d.sampleRate, 48000);
  assert.equal(d.hostTime, (400 * HOP) / 48000);
  assert.equal(d.onset, true);
  assert.equal(d.silent, f.silent);
  SCALAR_NAMES.forEach((name, i) => assert.equal(d.scalars[i], f.scalars[i], name));
  assert.deepEqual(Array.from(d.bands), Array.from(f.bands));
  assert.deepEqual(Array.from(d.spectrum), Array.from(f.spectrum));
  assert.deepEqual(Array.from(d.waveform), Array.from(f.waveform));
  assert.deepEqual(Array.from(d.left), Array.from(f.left));
  assert.deepEqual(Array.from(d.right), Array.from(f.right));
  assert.ok(d.bands.some((v) => v > 0) && d.spectrum.some((v) => v > 0), "the frame is not empty");
});

test("silent and quiet flags travel", () => {
  const an = new Analyzer(48000), enc = createFrameEncoder(), z = new Float32Array(HOP);
  const f = an.process(z, z);
  const d = decodeInto(createAudioFrame(), enc.encode(f));
  assert.equal(d.silent, true);
  assert.equal(peekFlags(enc.encode(f)) & FLAG_SILENT, FLAG_SILENT);
});
