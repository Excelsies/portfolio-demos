import { test } from "node:test";
import assert from "node:assert/strict";
import { Transport } from "../../fieldwork/host/clock.js";
import { createAudio } from "../../fieldwork/host/audio.js";

const SR = 48000, LOOP = 1536000;

// The browser's audio engine is the boundary; this stand-in keeps the one rule that matters here:
// a source started for audio time `when` is heard when the context's clock reads when + outputLatency.
function fakeContext(latency) {
  const ctx = {
    currentTime: 10, outputLatency: latency, baseLatency: 0.01, sampleRate: SR, state: "suspended", sources: [],
    destination: {}, resumed: 0, suspended: 0,
    async resume() { ctx.state = "running"; ctx.resumed++; },
    async suspend() { ctx.state = "suspended"; ctx.suspended++; },
    createBuffer(ch, len, rate) { return { numberOfChannels: ch, length: len, sampleRate: rate, copyToChannel(a, i) { this["c" + i] = a; } }; },
    createBufferSource() { const s = { loop: false, connect() {}, start(when, off) { s.when = when; s.offset = off; }, stop() { s.stopped = true; } }; ctx.sources.push(s); return s; },
  };
  return ctx;
}
const setup = (latency = 0.04) => {
  let wall = 100;
  const tr = new Transport({ sampleRate: SR, hop: 512, loopSamples: LOOP, now: () => wall });
  const ctx = fakeContext(latency);
  const track = { left: new Float32Array(LOOP), right: new Float32Array(LOOP), sampleRate: SR, length: LOOP };
  const audio = createAudio({ track, transport: tr, wallNow: () => wall, makeContext: () => ctx });
  return { tr, ctx, audio, advance: (s) => { wall += s; ctx.currentTime += s; } };
};

test("nothing is created or started until enable() is called", () => {
  const { ctx } = setup();
  assert.equal(ctx.sources.length, 0);
});

test("enable() starts the track on a hop boundary, at the offset the visuals will have there", async () => {
  const { tr, ctx, audio, advance } = setup();
  advance(0.5); while (tr.next());                      // 46 hops shown silently so far
  await audio.enable();
  const s = ctx.sources[0];
  assert.equal(s.loop, true);
  assert.ok(s.when > ctx.currentTime, "scheduled ahead");
  // heard when the clock reads when + latency; by then the transport must be at the offset passed
  const heardAt = s.when - (ctx.currentTime - ctx.outputLatency);  // analysis seconds from now
  const hopsFed = tr.hopsFed, hop = Math.round((tr.time() + heardAt) * SR / 512);
  assert.ok(Math.abs(s.offset * SR - ((hop) * 512) % LOOP) < 1e-6);
  assert.ok(hop > hopsFed);
  assert.equal(audio.on, true);
});

test("after enable the analysis follows the audio clock, minus the output latency", async () => {
  const { tr, ctx, audio } = setup(0.04);
  await audio.enable();
  const before = tr.time();
  ctx.currentTime += 1.0;                               // the audio clock moves, the wall clock does not
  assert.ok(Math.abs(tr.time() - before - 1.0) < 1e-9);
});

test("disable() goes back to the wall clock at the same position and suspends the context", async () => {
  const { tr, ctx, audio, advance } = setup();
  await audio.enable(); advance(0.3);
  const a = tr.time();
  await audio.disable();
  assert.ok(Math.abs(tr.time() - a) < 1e-9);
  assert.equal(ctx.suspended, 1); assert.equal(ctx.sources.at(-1).stopped, true);
  assert.equal(audio.on, false);
  ctx.currentTime += 5;                                 // audio clock no longer matters
  assert.ok(Math.abs(tr.time() - a) < 1e-9);
});

test("pause stops the source; play starts a new one at the paused position", async () => {
  const { tr, ctx, audio, advance } = setup();
  await audio.enable(); advance(1);
  while (tr.next());
  audio.setPlaying(false);
  assert.equal(ctx.sources[0].stopped, true);
  advance(0.5); while (tr.next());
  const pos = tr.trackPos;
  audio.setPlaying(true);
  const s = ctx.sources[1];
  assert.ok(s.offset * SR >= pos && s.offset * SR - pos < 8 * 512);
});

test("a hidden tab suspends the context and coming back resumes it", async () => {
  const { ctx, audio } = setup();
  await audio.enable();
  await audio.hide(); assert.equal(ctx.state, "suspended");
  await audio.show(); assert.equal(ctx.state, "running");
});
