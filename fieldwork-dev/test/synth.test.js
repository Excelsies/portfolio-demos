import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { buildEvents, renderTrack } from "../../fieldwork/host/track/synth.js";
import * as score from "../../fieldwork/host/track/score.js";

const track = renderTrack();
const sha = (a) => createHash("sha256").update(Buffer.from(a.buffer, a.byteOffset, a.byteLength)).digest("hex");

test("the track is 16 bars of 120 BPM at 48 kHz: 1,536,000 samples in each channel", () => {
  // 16 bars x 4 beats x 0.5 s = 32 s; 32 x 48000 = 1,536,000 (worked by hand, not from the code)
  assert.equal(track.left.length, 1536000);
  assert.equal(track.right.length, 1536000);
  assert.equal(track.sampleRate, 48000);
});

test("the last bar is exact digital silence and everything before it sounds", () => {
  const restStart = 15 * 96000;
  for (const ch of [track.left, track.right]) {
    for (let i = restStart; i < ch.length; i++) if (ch[i] !== 0) assert.fail(`sample ${i} is ${ch[i]}`);
    let peak = 0;
    for (let i = 0; i < restStart; i++) peak = Math.max(peak, Math.abs(ch[i]));
    assert.ok(peak > 0.3 && peak <= 0.9, `peak ${peak}`);
  }
});

test("the channels differ: a real stereo image, not a doubled mono", () => {
  let diff = 0, sum = 0;
  for (let i = 0; i < track.left.length; i++) { diff += (track.left[i] - track.right[i]) ** 2; sum += track.left[i] ** 2 + track.right[i] ** 2; }
  assert.ok(diff / sum > 0.02, `side/total energy ${diff / sum}`);
});

test("two renders give the same bytes, and the bytes match the pinned hash", async () => {
  assert.equal(sha(renderTrack().left), sha(track.left));
  const pinned = JSON.parse((await import("node:fs")).readFileSync(new URL("../fixtures/track-sha256.json", import.meta.url), "utf8"));
  assert.equal(sha(track.left), pinned.left);
  assert.equal(sha(track.right), pinned.right);
});

test("the lead stays between 200 Hz and 2 kHz so the pitch gate can follow it", () => {
  const notes = buildEvents().filter((e) => e.kind === "lead").map((e) => e.midi);
  assert.ok(notes.length > 40);
  // midi 55 = 196 Hz, midi 95 = 1976 Hz
  assert.ok(Math.min(...notes) >= 55 && Math.max(...notes) <= 95, `${Math.min(...notes)}..${Math.max(...notes)}`);
});

test("the form is four sections of four bars with the rest in the last bar", () => {
  assert.equal(score.SECTIONS.length * 4, score.BARS);
  assert.equal(score.REST_FROM_BAR, 15);
  const kinds = new Set(buildEvents().filter((e) => e.bar >= 15 && e.kind !== "pad").map((e) => e.kind));
  assert.equal(kinds.size, 0);
});

test("the rest begins with a short release, not a cut: no step between neighboring samples around 30 s", () => {
  const rest = 15 * 96000;
  for (const ch of [track.left, track.right]) {
    let worst = 0;
    for (let i = rest - 2000; i < rest + 2; i++) worst = Math.max(worst, Math.abs(ch[i] - ch[i - 1]));
    assert.ok(worst < 0.02, `largest step ${worst}`);          // a cut from -0.06 to 0 is a step of 0.06
    assert.ok(Math.abs(ch[rest - 1]) < 1e-3, `last sample before the rest ${ch[rest - 1]}`);
  }
});
