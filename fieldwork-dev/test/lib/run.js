// Runs the port over planar PCM and compares its output with a reference at the host's own
// tolerance (tests/test_analysis_golden.py: rtol 1e-3, atol 2e-4, flags exactly).

import { Analyzer, HOP } from "../../../fieldwork/host/analysis/analyzer.js";
import { N_BANDS, N_SPECTRUM, N_SCALARS, SCALAR_NAMES } from "../../../fieldwork/host/analysis/util.js";

// What the host reference keeps for every hop besides the scalars (host_reference.py digest()).
export const DIGEST = ["bandsSum", "spectrumSum", "waveformEnergy", "waveformWeighted", "leftEnergy", "leftWeighted", "rightEnergy", "rightWeighted", "hostTime", "index"];

function digestOf(f) {
  const row = [f.bands.reduce((a, b) => a + b, 0), f.spectrum.reduce((a, b) => a + b, 0)];
  for (const plane of [f.waveform, f.left, f.right]) {
    let e = 0, w = 0;
    for (let i = 0; i < plane.length; i++) { e += plane[i] * plane[i]; w += (plane[i] * (i + 1)) / 2048; }
    row.push(e, w);
  }
  row.push(f.hostTime, f.index);
  return row;
}

export const RTOL = 1e-3, ATOL = 2e-4, SPECTRUM_EVERY = 75;

// left, right: Float32Array. silence: optional [startSeconds, endSeconds) zeroed as the host's test does.
export function analyzePcm(left, right, sampleRate = 48000, silence = null) {
  const hops = Math.floor(left.length / HOP), an = new Analyzer(sampleRate);
  const run = {
    hops, scalars: new Float32Array(hops * N_SCALARS), bands: new Float32Array(hops * N_BANDS),
    flags: new Uint8Array(hops * 2), digest: new Float64Array(hops * DIGEST.length),
    spectrum: new Float32Array(Math.ceil(hops / SPECTRUM_EVERY) * N_SPECTRUM),
  };
  const zero = new Float32Array(HOP);
  for (let i = 0; i < hops; i++) {
    const t = (i * HOP) / sampleRate;
    const mute = silence && silence[0] <= t && t < silence[1];
    const f = an.process(mute ? zero : left.subarray(i * HOP, (i + 1) * HOP), mute ? zero : right.subarray(i * HOP, (i + 1) * HOP));
    run.scalars.set(f.scalars, i * N_SCALARS);
    run.bands.set(f.bands, i * N_BANDS);
    run.flags[2 * i] = f.onset ? 1 : 0;
    run.flags[2 * i + 1] = f.silent ? 1 : 0;
    run.digest.set(digestOf(f), i * DIGEST.length);
    if (i % SPECTRUM_EVERY === 0) run.spectrum.set(f.spectrum, (i / SPECTRUM_EVERY) * N_SPECTRUM);
  }
  return run;
}

// Worst deviation of `got` from `want` as a multiple of the allowed one (<= 1 passes) and the
// largest absolute difference, over elements whose index satisfies `pick`.
export function deviation(got, want, pick = () => true) {
  let ratio = 0, abs = 0, at = -1;
  for (let i = 0; i < want.length; i++) {
    if (!pick(i)) continue;
    const d = Math.abs(got[i] - want[i]), r = d / (ATOL + RTOL * Math.abs(want[i]));
    if (!(r <= ratio)) { ratio = r; at = i; }
    if (d > abs) abs = d;
  }
  return { ratio, abs, at };
}

// Compare a run with a reference (same layout). Returns { flagMismatches, worst: {name: {...}} }.
export function compareRuns(got, want) {
  const worst = {};
  SCALAR_NAMES.forEach((name, s) => {
    worst[name] = deviation(got.scalars, want.scalars, (i) => i % N_SCALARS === s);
    worst[name].at = Math.floor(worst[name].at / N_SCALARS);
  });
  worst.bands = deviation(got.bands, want.bands);
  DIGEST.forEach((name, c) => { worst[name] = deviation(got.digest, want.digest, (i) => i % DIGEST.length === c); worst[name].at = Math.floor(worst[name].at / DIGEST.length); });
  if (want.spectrum) worst.spectrum = deviation(got.spectrum, want.spectrum);
  const flagMismatches = [];
  for (let i = 0; i < want.flags.length; i++) if (got.flags[i] !== want.flags[i]) flagMismatches.push({ hop: i >> 1, flag: i & 1 ? "silent" : "onset" });
  return { flagMismatches, worst };
}

export function summarize(result) {
  return Object.entries(result.worst).map(([k, v]) => `${k}: ${v.ratio.toFixed(3)}x allowed (abs ${v.abs.toExponential(2)})`).join("\n");
}

// The track played `n` times in a row, as the page loops it (the loop point and the rest are part of the test).
export function passes(track, n = 2) {
  const left = new Float32Array(track.left.length * n), right = new Float32Array(track.right.length * n);
  for (let k = 0; k < n; k++) { left.set(track.left, k * track.left.length); right.set(track.right, k * track.right.length); }
  return { left, right };
}
