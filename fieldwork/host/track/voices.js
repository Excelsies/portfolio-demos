// The instruments. Each adds one note into the stereo output at a sample index and never
// writes past `end` (the start of the rest). All arithmetic is + - * / and detmath, so the
// samples are identical in every engine.

import { cosTurns, exp, noise, sinTurns } from "./detmath.js";

export function midiHz(m) { return 440 * exp(0.05776226504666211 * (m - 69)); }

// Equal-power pan, p in [-1, 1].
function gains(p) { return [Math.sqrt((1 - p) / 2), Math.sqrt((1 + p) / 2)]; }

function put(out, i, v, gl, gr) { out.l[i] += v * gl; out.r[i] += v * gr; }

// A sine sweeping 150 to 50 Hz with a 30 ms time constant, decaying with 0.12 s (the host's
// synthetic kick); centered.
export function kick(out, start, end, vel, sr) {
  const n = Math.min(Math.floor(0.3 * sr), end - start);
  const dSweep = exp(-1 / (0.03 * sr)), dEnv = exp(-1 / (0.12 * sr));
  let phase = 0, sweep = 1, env = 1;
  for (let i = 0; i < n; i++) {
    phase += (50 + 100 * sweep) / sr;
    sweep *= dSweep;
    const v = 0.8 * vel * env * sinTurns(phase);
    env *= dEnv;
    put(out, start + i, v, 0.7071067811865476, 0.7071067811865476);
  }
}

// Noise through two one-pole low-passes near 4 kHz, with a body tone near 190 Hz.
export function snare(out, start, end, vel, sr, seed) {
  const n = Math.min(Math.floor(0.25 * sr), end - start), rand = noise(seed);
  const k = 1 - exp((-6.283185307179586 * 4000) / sr);
  const dNoise = exp(-1 / (0.07 * sr)), dTone = exp(-1 / (0.09 * sr));
  const [gl, gr] = gains(-0.12);
  let a = 0, b = 0, eN = 1, eT = 1, phase = 0;
  for (let i = 0; i < n; i++) {
    a += (rand() - a) * k;
    b += (a - b) * k;
    phase += (170 + 40 * eT * eT) / sr;
    put(out, start + i, vel * (1.1 * eN * b + 0.3 * eT * sinTurns(phase)), gl, gr);
    eN *= dNoise; eT *= dTone;
  }
}

// Differentiated noise (a high-passed tick), 12 ms time constant.
export function hat(out, start, end, vel, sr, seed, pan) {
  const n = Math.min(Math.floor(0.06 * sr), end - start), rand = noise(seed);
  const d = exp(-1 / (0.012 * sr)), [gl, gr] = gains(pan);
  let prev = rand(), env = 1;
  for (let i = 0; i < n; i++) {
    const x = rand();
    put(out, start + i, 0.28 * vel * env * (x - prev), gl, gr);
    prev = x; env *= d;
  }
}

// A crash: differentiated noise with a long tail.
export function crash(out, start, end, vel, sr, seed) {
  const n = Math.min(Math.floor(1.4 * sr), end - start), rand = noise(seed);
  const d = exp(-1 / (0.4 * sr)), [gl, gr] = gains(0.2);
  let prev = rand(), env = 1;
  for (let i = 0; i < n; i++) {
    const x = rand();
    put(out, start + i, 0.12 * vel * env * (x - prev), gl, gr);
    prev = x; env *= d;
  }
}

// A low-passed saw, plucked.
export function bass(out, start, end, midi, vel, sr) {
  const n = Math.min(Math.floor(0.42 * sr), end - start), f = midiHz(midi) / sr;
  const k = 1 - exp((-6.283185307179586 * 320) / sr), d = exp(-1 / (0.22 * sr));
  const [gl, gr] = gains(0);
  let phase = 0, lp = 0, env = 1;
  for (let i = 0; i < n; i++) {
    phase += f; phase -= Math.floor(phase);
    lp += ((2 * phase - 1) - lp) * k;
    const attack = i < 240 ? i / 240 : 1;
    put(out, start + i, 0.55 * vel * attack * env * lp, gl, gr);
    env *= d;
  }
}

// A sine with a quiet octave, plucked: one clear partial above the pad.
export function lead(out, start, end, midi, vel, sr, pan) {
  const n = Math.min(Math.floor(1.0 * sr), end - start), f = midiHz(midi) / sr;
  const d = exp(-1 / (0.3 * sr)), [gl, gr] = gains(pan);
  let p1 = 0, p2 = 0, env = 1;
  for (let i = 0; i < n; i++) {
    p1 += f; p2 += 2 * f;
    const attack = i < 144 ? i / 144 : 1;
    put(out, start + i, 0.32 * vel * attack * env * (sinTurns(p1) + 0.22 * sinTurns(p2)), gl, gr);
    env *= d;
  }
}

// A tom falling from about 190 to 110 Hz, hard to one side.
export function tom(out, start, end, vel, sr, pan) {
  const n = Math.min(Math.floor(0.4 * sr), end - start);
  const dSweep = exp(-1 / (0.05 * sr)), dEnv = exp(-1 / (0.16 * sr)), [gl, gr] = gains(pan);
  let phase = 0, sweep = 1, env = 1;
  for (let i = 0; i < n; i++) {
    phase += (110 + 80 * sweep) / sr;
    sweep *= dSweep;
    put(out, start + i, 0.55 * vel * env * sinTurns(phase), gl, gr);
    env *= dEnv;
  }
}

// One pad tone, fading in over `fadeIn` seconds and out over the last `fadeOut`: two
// slightly detuned copies, one leaning left and one right, each with three partials.
export function pad(out, start, end, midi, level, sr, fadeIn, fadeOut) {
  const n = end - start, f = midiHz(midi) / sr;
  const copies = [[1 - 0.0009, -0.6], [1 + 0.0009, 0.6]];
  const partials = [[1, 1], [2, 0.4], [3, 0.2]];
  const osc = [];
  for (const [detune, pan] of copies) {
    const [gl, gr] = gains(pan);
    for (const [mult, amp] of partials) {
      const turns = f * detune * mult;
      osc.push({ s: 0, c: 1, sw: sinTurns(turns), cw: cosTurns(turns), amp: amp * 0.05 * level, gl, gr });
    }
  }
  const inN = Math.floor(fadeIn * sr), outN = Math.floor(fadeOut * sr);
  for (let i = 0; i < n; i++) {
    const g = Math.min(i < inN ? i / inN : 1, i > n - outN ? (n - i) / outN : 1);
    let l = 0, r = 0;
    for (const o of osc) {
      const s = o.s * o.cw + o.c * o.sw;
      o.c = o.c * o.cw - o.s * o.sw;
      o.s = s;
      l += s * o.amp * o.gl; r += s * o.amp * o.gr;
    }
    out.l[start + i] += l * g; out.r[start + i] += r * g;
  }
}
