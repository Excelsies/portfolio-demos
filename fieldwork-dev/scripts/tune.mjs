// Tuning view of the track: renders it, analyzes it two passes through (the loop), and prints
// what the host's onset detector and tempo tracker made of each event kind.
//   node fieldwork-dev/scripts/tune.mjs
import { renderTrack, buildEvents } from "../../fieldwork/host/track/synth.js";
import { Analyzer, HOP } from "../../fieldwork/host/analysis/analyzer.js";
import { SCALAR_INDEX } from "../../fieldwork/host/analysis/util.js";

const t = renderTrack(), n = t.left.length / HOP, passes = 3;
const an = new Analyzer(48000), frames = [];
for (let p = 0; p < passes; p++) for (let i = 0; i < n; i++) {
  const f = an.process(t.left.subarray(i * HOP, (i + 1) * HOP), t.right.subarray(i * HOP, (i + 1) * HOP));
  frames.push({ time: f.hostTime, onset: f.onset, strength: f.scalars[SCALAR_INDEX.onsetStrength], bpm: f.scalars[SCALAR_INDEX.bpm], silent: f.silent, age: f.scalars[SCALAR_INDEX.onsetAge] });
}
const stepS = 0.125, events = buildEvents();
const kinds = {};
for (const e of events) {
  const at = (e.bar * 16 + e.step) * stepS + n * HOP / 48000;  // second pass
  const hit = frames.filter((f) => f.onset && f.time - 0.0107 >= at - 0.03 && f.time - 0.0107 <= at + 0.05)[0];
  (kinds[e.kind] ??= []).push(hit ? hit.strength : null);
}
const q = (a, p) => a.sort((x, y) => x - y)[Math.floor(p * (a.length - 1))];
for (const [k, v] of Object.entries(kinds)) {
  const got = v.filter((x) => x !== null);
  console.log(k.padEnd(7), `events ${v.length}`, `detected ${got.length}`, got.length ? `strength min ${q([...got], 0).toFixed(2)} med ${q([...got], 0.5).toFixed(2)} max ${q([...got], 1).toFixed(2)}` : "");
}
const bpmAt = (s) => frames.find((f) => f.time >= s)?.bpm.toFixed(1);
console.log("bpm at 3,4,6,10,30,33,36,40,64,70 s:", [3, 4, 6, 10, 30, 33, 36, 40, 64, 70].map(bpmAt).join(" "));
const nonSilent = frames.filter((f) => f.time > 32 && f.time < 96 && !f.silent);
console.log("bpm within 1% of 120 for", (100 * nonSilent.filter((f) => Math.abs(f.bpm - 120) < 1.2).length / nonSilent.length).toFixed(0), "% of non-silent hops in passes 2-3");
