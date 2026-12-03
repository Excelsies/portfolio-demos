import { test } from "node:test";
import assert from "node:assert/strict";
import { simulate } from "./lib/sim.js";
import { createHits } from "../../fieldwork/pkg/src/lib/hits.js";
import { createModeGate, createPitch } from "../../fieldwork/pkg/src/lib/pitch.js";
import { START_MODE } from "../../fieldwork/pkg/src/lib/modes.js";
import { buildEvents, renderTrack } from "../../fieldwork/host/track/synth.js";

const STEP = 0.125, LOOP = 32;

// Chladni's beat detector (the module's own lib/hits.js) driven by the runtime on the demo track:
// the second pass of the loop, once the analysis has settled.
test("Chladni's hit detector fires on kicks and snares of the demo track and not on a hat by itself", async () => {
  const track = renderTrack();
  track.length = track.left.length;
  const hits = createHits(), pitch = createPitch(), gate = createModeGate(START_MODE), fires = [], modes = new Set();
  await simulate({ track, seconds: 2 * LOOP, onFrame: (audio, time) => {
    const h = hits.step(audio, time.dt);
    pitch.setSampleRate(audio.sampleRate);
    const mode = gate.step(audio.silent ? NaN : pitch.midi(audio.spectrum), audio.onset, time.dt, 1);
    if (audio.hostTime > LOOP) modes.add(mode);
    if (h.fire) fires.push({ t: audio.hostTime, soft: false, weight: h.weight });
    else if (h.soft) fires.push({ t: audio.hostTime, soft: true, weight: h.weight });
  } });
  const events = buildEvents().map((e) => ({ ...e, t: LOOP + (e.bar * 16 + e.step) * STEP }));
  const hard = fires.filter((f) => !f.soft);
  const hit = (t) => hard.some((f) => f.t >= t - 0.01 && f.t <= t + 0.06);
  const kicks = events.filter((e) => e.kind === "kick"), snares = events.filter((e) => e.kind === "snare");
  const kickRate = kicks.filter((e) => hit(e.t)).length / kicks.length;
  const snareRate = snares.filter((e) => hit(e.t)).length / snares.length;
  const lonelyHats = events.filter((e) => e.kind === "hat" && !events.some((o) => o !== e && o.kind !== "hat" && o.kind !== "pad" && Math.abs(o.t - e.t) < 0.09));
  const hatFires = lonelyHats.filter((e) => hit(e.t)).length;
  console.log(`kicks ${kicks.length} hit ${(100 * kickRate).toFixed(0)}%, snares ${snares.length} hit ${(100 * snareRate).toFixed(0)}%, lonely hats ${lonelyHats.length} fired ${hatFires}, hard fires in pass 2: ${hard.filter((f) => f.t > LOOP).length}`);
  console.log(`mode indexes in pass 2: ${[...modes].sort((a, b) => a - b).join(" ")}`);
  assert.ok(modes.size >= 6, `the figure takes ${modes.size} different modes`);
  assert.ok(kickRate >= 0.9, `kick rate ${kickRate}`);
  assert.equal(snareRate, 1, "every snare");
  assert.equal(hatFires, 0, "no hat on its own");
});
