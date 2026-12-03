// Turns the score into 48 kHz stereo samples, one bar at a time so a page can show progress.
//
//   const r = new TrackRenderer(score);
//   while (!r.done) r.step();         // a bar per call
//   r.left, r.right                   // Float32Array, bars * samples per bar long
//
// Every sample is a function of the score alone: the same in Node and in every browser.

import * as defaultScore from "./score.js";
import { softClip } from "./detmath.js";
import { bass, crash, hat, kick, lead, pad, snare, tom } from "./voices.js";

const RELEASE = 480;
const KICK_VEL ={ s: 0.55, x: 0.85, X: 1.15 };
const SNARE_VEL = { s: 0.5, x: 0.85, X: 1.1 };
const HAT_VEL = { s: 0.6, x: 0.9, X: 1.2 };

// The events of the score in bar order: {bar, step, kind, ...}.
export function buildEvents(score = defaultScore) {
  const events = [];
  let bar = 0;
  for (const section of score.SECTIONS) {
    for (let j = 0; j < 4; j++, bar++) {
      if (bar >= score.REST_FROM_BAR) continue;
      for (let step = 0; step < 16; step++) {
        const at = { bar, step };
        const kv = KICK_VEL[section.kick[j][step]];
        if (kv) events.push({ ...at, kind: "kick", vel: kv });
        const sv = SNARE_VEL[section.snare[j][step]];
        if (sv) events.push({ ...at, kind: "snare", vel: sv });
        const hv = HAT_VEL[section.hat[j][step]];
        if (hv) events.push({ ...at, kind: "hat", vel: hv, pan: (bar * 16 + step) % 4 === 0 ? -0.4 : 0.4 });
        if (section.bass[j][step] === "x") events.push({ ...at, kind: "bass", midi: section.bassRoot, vel: 0.9 });
        const t = section.tom[j][step];
        if (t === "L" || t === "R") events.push({ ...at, kind: "tom", vel: 1, pan: t === "L" ? -0.9 : 0.9 });
        const note = section.lead[j % section.lead.length][step];
        if (note) {
          const base = note[0] === "R" ? section.root : section.partner;
          events.push({ ...at, kind: "lead", midi: base + 12 * Number(note.slice(1)), vel: 1, pan: step % 8 === 0 ? -0.35 : 0.35 });
        }
      }
      if (section.crash[j]) events.push({ bar, step: 0, kind: "crash", vel: 1 });
    }
    const first = bar - 4;
    const padEnd = Math.min(bar, score.REST_FROM_BAR);
    // The root is the louder of the two, so the interval Plotter reads runs from the root up to the partner.
    for (const [midi, share] of [[section.root, 1], [section.partner, 0.55]]) events.push({ bar: first, step: 0, kind: "pad", midi, level: section.padLevel * share, endBar: padEnd });
  }
  return events;
}

export class TrackRenderer {
  constructor(score = defaultScore) {
    this.score = score;
    this.sr = score.SAMPLE_RATE;
    this.stepSamples = (this.sr * 60) / score.BPM / 4;
    this.barSamples = this.stepSamples * 16;
    this.length = this.barSamples * score.BARS;
    this.left = new Float32Array(this.length);
    this.right = new Float32Array(this.length);
    this.rest = this.barSamples * score.REST_FROM_BAR;
    this.events = buildEvents(score);
    this.bar = 0;
    this.done = false;
  }

  get bars() { return this.score.BARS; }

  // Renders every event that starts in the next bar; the last call also applies the soft clip.
  step() {
    if (this.done) return;
    const out = { l: this.left, r: this.right }, { sr, bar } = this;
    this.events.forEach((e, index) => {
      if (e.bar !== bar) return;
      const start = (e.bar * 16 + e.step) * this.stepSamples, seed = 1000 + index * 7;
      switch (e.kind) {
        case "kick": kick(out, start, this.rest, e.vel, sr); break;
        case "snare": snare(out, start, this.rest, e.vel, sr, seed); break;
        case "hat": hat(out, start, this.rest, e.vel, sr, seed, e.pan); break;
        case "crash": crash(out, start, this.rest, e.vel, sr, seed); break;
        case "bass": bass(out, start, this.rest, e.midi, e.vel, sr); break;
        case "lead": lead(out, start, this.rest, e.midi, e.vel, sr, e.pan); break;
        case "tom": tom(out, start, this.rest, e.vel, sr, e.pan); break;
        case "pad": pad(out, start, Math.min(e.endBar * this.barSamples, this.rest), e.midi, e.level, sr, 0.5, 0.15); break;
        default: throw new Error(`unknown event kind ${e.kind}`);
      }
    });
    this.bar += 1;
    if (this.bar === this.score.BARS) { this.#finish(); this.done = true; }
  }

  // 0.9 * soft clip of the sum, as the host's synthetic source does with tanh.
  // Notes still sounding when the rest begins are released over RELEASE samples (10 ms) instead of cut.
  #finish() {
    for (const ch of [this.left, this.right]) {
      for (let i = 0; i < ch.length; i++) ch[i] = 0.9 * softClip(ch[i]);
      for (let i = 0; i < RELEASE; i++) ch[this.rest - RELEASE + i] *= 1 - (i + 1) / RELEASE;
    }
  }
}

export function renderTrack(score = defaultScore) {
  const r = new TrackRenderer(score);
  while (!r.done) r.step();
  return { left: r.left, right: r.right, sampleRate: r.sr };
}

