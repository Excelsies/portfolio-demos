import { test } from "node:test";
import assert from "node:assert/strict";
import { simulate } from "./lib/sim.js";
import { renderTrack } from "../../fieldwork/host/track/synth.js";
import { createStriker, STRIKE } from "../../fieldwork/pkg/src/lib/strike.js";
import { createHarmonicChroma, harmonicChromaUpdate } from "../../fieldwork/pkg/src/lib/harmonic-chroma.js";
import { intervalRatio } from "../../fieldwork/pkg/src/lib/interval.js";
import { createMeter } from "../../fieldwork/pkg/src/lib/meter.js";
import { createSheet, sheetStep, EV_START } from "../../fieldwork/pkg/src/lib/sheet.js";
import { createChroma } from "../../fieldwork/pkg/src/lib/chroma.js";
import { createRelayoutClock } from "../../fieldwork/pkg/src/lib/layout.js";
import { createPlumes } from "../../fieldwork/pkg/src/soapfilm/plumes.js";
import { createRedip } from "../../fieldwork/pkg/src/soapfilm/redip.js";
import { createBeatClock } from "../../fieldwork/pkg/src/lib/beatclock.js";
import { createStereo, stereoFrame } from "../../fieldwork/pkg/src/lib/stereo.js";
import { createPressure, stepPressure } from "../../fieldwork/pkg/src/isobar/pressure.js";
import { createParams as isobarParams, resolveParams as isobarResolve } from "../../fieldwork/pkg/src/isobar/isobar-params.js";
import { createStage, PUPPET_REST } from "../../fieldwork/pkg/src/kelir/lib/stage.js";
import { resolveParams as kelirResolve } from "../../fieldwork/pkg/src/kelir/lib/kelir-params.js";

const LOOP = 32, track = renderTrack();
track.length = track.left.length;
const pass2 = (audio) => audio.hostTime > LOOP;
const run = (onFrame) => simulate({ track, seconds: 2 * LOOP, onFrame });

test("Murmuration: the falcon strikes at least twice in the second pass", async () => {
  const striker = createStriker(); let strikes = 0;
  await run((audio, time) => { if (striker.step(audio.onset, audio.onsetStrength, time.now, true) === STRIKE && pass2(audio)) strikes++; });
  console.log("falcon strikes in pass 2:", strikes);
  assert.ok(strikes >= 2);
});

test("Plotter: its four phrases of pass 2 start with four different intervals", async () => {
  const chroma = createHarmonicChroma(), sheet = createSheet(), meter = createMeter(), cfg = { cells: 12, phraseBars: 4, feedDur: 1 };
  const ratios = [];
  await run((audio, time) => {
    if (!audio.silent) harmonicChromaUpdate(chroma, audio.spectrum, audio.sampleRate, time.dt);
    const beat = !audio.silent && meter.step(audio.bpm || 0, audio.beatPhase || 0, time.dt);
    const ev = sheetStep(sheet, cfg, audio.silent, audio.bpm || 0, beat, meter.beats, time.dt);
    if (ev & EV_START && pass2(audio)) ratios.push(intervalRatio(chroma.pcs));
  });
  console.log("phrase intervals in pass 2:", ratios.map((r) => r.toFixed(3)).join(" "));
  assert.ok(new Set(ratios.map((r) => r.toFixed(3))).size >= 4, `only ${new Set(ratios).size} different`);
});

test("Misregister: the strongest pitch class changes at least 3 times in a pass and the re-layout clock fires", async () => {
  const chroma = createChroma(), clock = createRelayoutClock(); let last = -1, changes = 0, relayouts = 0, next = LOOP;
  await run((audio, time) => {
    const c = chroma.update(audio.spectrum, audio.sampleRate, audio.silent);
    if (clock.step(audio.bpm, audio.beatPhase, time.dt, 8)) relayouts++;
    if (!pass2(audio) || audio.hostTime < next) return;
    next += 0.5;
    let best = 0; for (let i = 1; i < 12; i++) if (c[i] > c[best]) best = i;
    if (c[best] > 0.2) { if (last >= 0 && best !== last) changes++; last = best; }
  });
  console.log("pitch-class changes in pass 2:", changes, "re-layouts in both passes:", relayouts);
  assert.ok(changes >= 3 && relayouts >= 1);
});

test("Soapfilm: plumes rise left of 0.4 and right of 0.6, and the film is re-dipped", async () => {
  const plumes = createPlumes(), redip = createRedip(12), beats = createBeatClock(), xs = []; let dips = 0;
  await run((audio, time) => {
    const slot = plumes.step(audio, time.now, 0);
    if (slot >= 0 && pass2(audio)) xs.push(plumes.x[slot]);
    const b = beats.step ? beats.step(audio.bpm, audio.beatPhase, time.dt) : 0;
    if (redip.step(time.dt, 1, beats.beats ?? b, audio.bpm, 0)) dips++;
  });
  const left = xs.filter((x) => x < 0.4).length, right = xs.filter((x) => x > 0.6).length;
  console.log(`plumes in pass 2: ${xs.length}, left ${left}, right ${right}, re-dips ${dips}`);
  assert.ok(left >= 2 && right >= 2 && dips >= 1);
});

test("Miura: strong onsets arrive on both sides of the center", async () => {
  const stereo = createStereo(); let l = 0, r = 0;
  await run((audio) => {
    stereoFrame(audio.left, audio.right, stereo);
    if (pass2(audio) && audio.onset && audio.onsetStrength > 0.15) { if (stereo.balance < -0.15) l++; else if (stereo.balance > 0.15) r++; }
  });
  console.log("onsets above 0.15 with balance < -0.15:", l, "> 0.15:", r);
  assert.ok(l >= 2 && r >= 2);
});

test("Isobar: at least 2 lows are born in the second pass", async () => {
  const st = createPressure(16 / 9), prm = isobarResolve({}, false, isobarParams()); let at = 0;
  await run((audio, time) => { if (audio.hostTime <= LOOP) at = st.nextId; stepPressure(st, audio, time.dt, prm); });
  console.log("lows born in pass 2:", st.nextId - at);
  assert.ok(st.nextId - at >= 2);
});

test("Kelir: each puppet lunges, both together at least once, and they withdraw in the rest", async () => {
  const stage = createStage(), p = kelirResolve({}, false, {}); const dip = [false, false]; const n = [0, 0]; let both = 0, withdrew = false, lastBoth = -9;
  await run((audio, time) => {
    stage.step(audio, time.now, time.dt, p);
    if (!pass2(audio)) return;
    const d = stage.sil.slice(0, 2).map((s) => s.d < PUPPET_REST - 0.1);
    d.forEach((v, i) => { if (v && !dip[i]) n[i]++; dip[i] = v; });
    if (d[0] && d[1] && time.now - lastBoth > 1) { both++; lastBoth = time.now; }
    if (stage.withdrawn) withdrew = true;
  });
  console.log("lunges left/right:", n.join("/"), "both together:", both, "withdrew:", withdrew);
  assert.ok(n[0] >= 2 && n[1] >= 2 && both >= 1 && withdrew);
});

test("a frame every 100 ms (Kelir in software rendering) is delivered every onset, and Kelir still lunges", async () => {
  // Expected: the 100 ms windows that hold an onset hop, counted straight from the analyzer, one hop at a time.
  const { Analyzer, HOP } = await import("../../fieldwork/host/analysis/analyzer.js");
  const an = new Analyzer(48000), onsetHops = [];
  for (let i = 0; i < 64 * 93; i++) if (an.process(track.left.subarray((i * HOP) % track.left.length, ((i * HOP) % track.left.length) + HOP), track.right.subarray((i * HOP) % track.left.length, ((i * HOP) % track.left.length) + HOP)).onset) onsetHops.push(i);
  const windows = new Set(onsetHops.map((i) => Math.floor(((i + 1) * HOP) / 48000 / 0.1 - 1e-9)));
  const stage = createStage(), p = kelirResolve({}, false, {}); let flagged = 0; const lunged = [0, 0], dip = [false, false];
  await simulate({ track, seconds: 64, fps: 10, onFrame: (audio, time) => {
    if (audio.onset) flagged++;
    stage.step(audio, time.now, time.dt, p);
    stage.sil.slice(0, 2).forEach((s, i) => { const d = s.d < PUPPET_REST - 0.1; if (d && !dip[i]) lunged[i]++; dip[i] = d; });
  } });
  console.log(`onset windows ${windows.size}, frames flagged ${flagged}, lunges ${lunged.join("/")}`);
  assert.ok(Math.abs(flagged - windows.size) <= 2, `flagged ${flagged} of ${windows.size}`);
  assert.ok(lunged[0] + lunged[1] >= 2, "Kelir still lunges at 10 frames a second");
});
