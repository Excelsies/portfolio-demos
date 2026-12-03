import { test } from "node:test";
import assert from "node:assert/strict";
import { Transport } from "../../fieldwork/host/clock.js";

const SR = 48000, HOP = 512, LOOP = 1536000;
const make = (extra = {}) => {
  let t = 0;
  const clock = { now: () => t, set: (v) => { t = v; } };
  const tr = new Transport({ sampleRate: SR, hop: HOP, loopSamples: LOOP, now: clock.now, maxBehind: Infinity, ...extra });
  return { tr, clock };
};
const drain = (tr) => { const hops = []; for (let h = tr.next(); h; h = tr.next()) hops.push(h); return hops; };

test("hops come due every 512/48000 s = 10.667 ms: none at 10.6 ms, one at 10.7 ms, 93 in the first second", () => {
  const { tr, clock } = make();
  clock.set(0.0106); assert.equal(drain(tr).length, 0);
  clock.set(0.0107); assert.equal(drain(tr).length, 1);
  clock.set(1.0); assert.equal(drain(tr).length, 92); // 93 hops by 1.0 s (floor(93.75)), one already taken
});

test("each hop reads the next 512 samples of the track and wraps at the loop end", () => {
  const { tr, clock } = make();
  clock.set(0.05);
  const hops = drain(tr);
  assert.deepEqual(hops.map((h) => h.offset), [0, 512, 1024, 1536]);
  assert.ok(hops.every((h) => !h.silent));
  clock.set((LOOP / SR) + 0.0107); // 32.0107 s: 3001 hops in all
  const rest = drain(tr);
  assert.equal(rest.length, 2997);
  assert.equal(rest.at(-1).offset, 0, "hop 3000 is the first hop of the second pass");
  assert.equal(rest.at(-2).offset, LOOP - HOP);
});

test("pause feeds silent hops and freezes the track position; play resumes where it stopped", () => {
  const { tr, clock } = make();
  clock.set(0.05); drain(tr);                       // 4 hops played
  tr.setPlaying(false);
  clock.set(0.1);
  const paused = drain(tr);
  assert.ok(paused.length >= 4 && paused.every((h) => h.silent));
  tr.setPlaying(true);
  clock.set(0.12);
  assert.equal(drain(tr)[0].offset, 4 * HOP);
});

test("more than 8 hops behind: only the newest 4 hops run, enough to refill the 2048-sample window", () => {
  const { tr, clock } = make({ maxBehind: 8 });
  clock.set(5.0);                                    // 468 hops due
  const hops = drain(tr);
  assert.equal(hops.length, 4);
  assert.equal(tr.skipped, 464);
  assert.equal(hops[0].offset, 464 * HOP, "the track position moves with the skipped hops");
});

test("switching the clock keeps the analysis time: no hop is lost or repeated", () => {
  const { tr, clock } = make();
  clock.set(1.0); drain(tr);
  const fed = tr.hopsFed;
  let audio = 100.0;                                 // another clock, far from the first
  tr.useClock(() => audio);
  assert.equal(drain(tr).length, 0);
  audio += 0.0108;
  assert.equal(drain(tr).length, 1);
  assert.equal(tr.hopsFed, fed + 1);
});

test("an audio start is scheduled on a hop boundary, with the offset the track will have there", () => {
  const { tr, clock } = make();
  clock.set(1.0); drain(tr);                         // 93 hops taken
  const s = tr.scheduleAudio(0.025);                 // at least 25 ms ahead
  // next hop boundary at least 25 ms after A = 1.0: hop 94.. -> floor(1.025*93.75)+1 = 97 (96.09 -> 97)
  assert.equal(s.hop, 97);
  assert.ok(Math.abs(s.wait - (97 * HOP) / SR + 1.0) < 1e-9);
  assert.equal(s.offsetSamples, 97 * HOP, "hops 93..96 are played silently first, so the track is at hop 97");
});

test("freezing stops analysis time (a hidden tab) and thawing continues from the same moment", () => {
  const { tr, clock } = make();
  clock.set(0.1); drain(tr);
  const fed = tr.hopsFed, pos = tr.trackPos;
  tr.freeze();
  clock.set(60);                                     // a minute hidden
  assert.equal(drain(tr).length, 0);
  tr.thaw();
  assert.equal(drain(tr).length, 0);
  assert.equal(tr.hopsFed, fed);
  clock.set(60.0108);
  const h = drain(tr);
  assert.equal(h.length, 1);
  assert.equal(h[0].offset, pos);
});

test("start() puts analysis time and the track position at zero when called: a late first frame still begins at bar 1", () => {
  const { tr, clock } = make({ maxBehind: 8 });
  clock.set(1.5);                                    // the page took 1.5 s to get its first visualizer going
  tr.start();
  assert.equal(drain(tr).length, 0);
  clock.set(0.0107 + 1.5);
  const h = drain(tr);
  assert.equal(h.length, 1);
  assert.equal(h[0].offset, 0);
  assert.equal(h[0].index, 0);
});

test("a time that is not a number is an error, not an endless loop", () => {
  const { tr, clock } = make();
  clock.set(NaN);
  assert.throws(() => tr.next(), RangeError);
});

test("a stall under two seconds is followed hop by hop: 100 ms frames lose no hop", () => {
  const { tr, clock } = make({ maxBehind: undefined });
  const seen = [];
  for (let k = 1; k <= 100; k++) { clock.set(k * 0.1); for (let h = tr.next(); h; h = tr.next()) seen.push(h.index); }
  assert.deepEqual(seen, Array.from({ length: seen.length }, (_, i) => i), "every hop, in order, none skipped");
  assert.equal(seen.length, Math.floor(10 * 93.75));
  assert.equal(tr.skipped, 0);
});
