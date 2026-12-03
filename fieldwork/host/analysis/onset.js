// Onset detection: spectral flux against an adaptive threshold. Translated from the host's
// rhythm.py (src/tidalviz/analysis/rhythm.py, class Onset), host commit 82a2345.

import { FFT_SIZE } from "./context.js";
import { N_BANDS, SCALAR_INDEX, roundHalfEven } from "./util.js";

const fr = Math.fround;
const BLOCK = 64, LOOKBACK = 8, MAX_AGE_S = 10;
const THRESHOLD_RATIO = 1.5, THRESHOLD_FLOOR = 0.08;

export class Onset {
  constructor(ctx) {
    this.hist = new Float64Array(Math.max(2, roundHalfEven(0.25 / ctx.dt)));
    this.histSum = 0;
    this.hi = 0;
    this.peak = 1e-6;
    this.peakDecay = Math.exp(-ctx.dt / 3);
    this.refractory = roundHalfEven(0.05 / ctx.dt);
    this.since = 1 << 30;
    this.above = false;
    this.lastTime = null;
    this.energy = new Float32Array(FFT_SIZE / BLOCK);
  }

  process(ctx, out) {
    let diff = 0;
    for (let b = 0; b < N_BANDS; b++) diff += Math.max(ctx.bandLevel[b] - ctx.prevBandLevel[b], 0);
    const odf = ctx.silent ? 0 : fr(diff) / N_BANDS;
    const hist = this.hist;
    let threshold = (THRESHOLD_RATIO * Math.max(this.histSum, 0)) / hist.length;
    threshold += THRESHOLD_FLOOR * this.peak;
    this.histSum += odf - hist[this.hi];
    hist[this.hi] = odf;
    this.hi = (this.hi + 1) % hist.length;
    if (this.hi === 0) { let s = 0; for (const v of hist) s += v; this.histSum = s; }
    this.peak = Math.max(odf, this.peak * this.peakDecay, 1e-6);

    const above = odf > threshold;
    this.since += 1;
    const onset = above && !this.above && this.since > this.refractory;
    this.above = above;
    if (onset) {
      this.since = 0;
      this.lastTime = ctx.hostTime - this.#localize(ctx);
    }
    ctx.odf = odf;
    ctx.onset = out.onset = onset;
    if (this.lastTime !== null) ctx.onsetTime = this.lastTime;
    out.scalars[SCALAR_INDEX.onsetStrength] = Math.min(odf / this.peak, 1);
    const age = this.lastTime === null ? MAX_AGE_S : ctx.hostTime - this.lastTime;
    out.scalars[SCALAR_INDEX.onsetAge] = Math.min(age, MAX_AGE_S);
  }

  // Seconds from the onset to the end of the newest sample: the 64-sample block whose energy
  // most exceeds the maximum of the 8 blocks before it.
  #localize(ctx) {
    const e = this.energy, mono = ctx.mono, base = mono.length - FFT_SIZE;
    for (let blk = 0; blk < e.length; blk++) {
      let s = 0;
      for (let i = 0; i < BLOCK; i++) { const v = mono[base + blk * BLOCK + i]; s += fr(v * v); }
      e[blk] = s;
    }
    let best = -Infinity, k = LOOKBACK;
    for (let j = 0; j < e.length - 1 - LOOKBACK + 1; j++) {
      let m = -Infinity;
      for (let q = j; q < j + LOOKBACK; q++) m = Math.max(m, e[q]);
      const rise = e[LOOKBACK + j] - m;
      if (rise > best) { best = rise; k = LOOKBACK + j; }
    }
    return (FFT_SIZE - k * BLOCK) / ctx.sampleRate;
  }
}
