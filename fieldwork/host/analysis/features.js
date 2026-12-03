// Feature extractors. Translated from the host's features.py
// (src/tidalviz/analysis/features.py), host commit 82a2345. Each class writes into the frame.

import { HOP, N_BINS, SUM_BASS, SUM_FREQ, SUM_MAG } from "./context.js";
import { N_BANDS, N_SPECTRUM, N_WAVEFORM, SCALAR_INDEX, smoothing } from "./util.js";

const fr = Math.fround;
const SILENCE_RMS = 10 ** (-70 / 20);

export class Level {
  process(ctx, out) {
    let dot = 0;
    for (let i = ctx.mono.length - HOP; i < ctx.mono.length; i++) dot += ctx.mono[i] * ctx.mono[i];
    ctx.hopMs = fr(dot) / HOP;
    const rms = Math.sqrt(ctx.hopMs);
    out.scalars[SCALAR_INDEX.rms] = rms;
    out.scalars[SCALAR_INDEX.peak] = ctx.peak;
    ctx.silent = out.silent = rms < SILENCE_RMS;
  }
}

// Slow loudness normalization toward -20 dBFS; held during silence.
export class AutoGain {
  constructor(ctx) {
    this.kSlow = smoothing(ctx.dt, 5);
    this.kFast = smoothing(ctx.dt, 0.3);
    this.ms = 0;
    this.frames = 0;
    this.warmup = Math.trunc(2 / ctx.dt);
  }

  process(ctx) {
    if (ctx.silent) return;
    const k = this.frames < this.warmup ? this.kFast : this.kSlow;
    this.ms = this.frames === 0 ? ctx.hopMs : this.ms + (ctx.hopMs - this.ms) * k;
    this.frames += 1;
    const g = 0.1 / Math.max(Math.sqrt(this.ms), 1e-9);
    ctx.gain = Math.min(Math.max(g, 0.1), 30);
  }
}

export class Waveform {
  process(ctx, out) {
    out.waveform = ctx.mono.subarray(ctx.mono.length - N_WAVEFORM);
    out.left = ctx.pcm[0].subarray(ctx.pcm[0].length - N_WAVEFORM);
    out.right = ctx.pcm[1].subarray(ctx.pcm[1].length - N_WAVEFORM);
  }
}

// 1024-bin linear magnitude, gained, clipped to 1.
export class Spectrum {
  process(ctx, out) {
    const gain = fr(ctx.gain);
    for (let k = 0; k < N_SPECTRUM; k++) out.spectrum[k] = Math.min(fr(ctx.mag[k] * gain), 1);
  }
}

// 64 log-spaced bands: power density to dB with a pink tilt, 0 to 1, instant attack, 0.3 s release.
export class Bands {
  constructor(ctx) {
    const nb = N_BINS, binHz = ctx.binHz;
    const edges = geomspace(30, 16000, N_BANDS + 1);
    this.idx = []; this.wts = []; this.c = new Float64Array(N_BANDS);
    for (let b = 0; b < N_BANDS; b++) {
      const w = new Float64Array(nb);
      let sum = 0;
      for (let k = 0; k < nb; k++) {
        const lo = (k - 0.5) * binHz, hi = lo + binHz;
        w[k] = Math.max(Math.min(hi, edges[b + 1]) - Math.max(lo, edges[b]), 0);
        sum += w[k];
      }
      const center = Math.sqrt(edges[b] * edges[b + 1]);
      const tilt = 3 * Math.log2(center / 1000);
      const c = 10 ** ((tilt + 70) / 10);
      const ks = [], ws = [];
      for (let k = 0; k < nb; k++) if (w[k] !== 0) { ks.push(k); ws.push(fr((w[k] / sum) * c)); }
      this.idx.push(Int32Array.from(ks));
      this.wts.push(Float32Array.from(ws));
      this.c[b] = fr(1e-12 * c);  // the constant term that carries the 1e-12 floor into the sum
    }
    this.scale = fr(10 / 60);
    this.levelFloor = fr(-10 / 60);
    this.decay = fr(Math.exp(-ctx.dt / 0.3));
    this.levels = [new Float32Array(N_BANDS), new Float32Array(N_BANDS)];
    this.power = new Float32Array(nb);
  }

  process(ctx, out) {
    const cur = ctx.index & 1;
    const level = ctx.bandLevel = this.levels[cur];
    ctx.prevBandLevel = this.levels[cur ^ 1];
    const gain = fr(ctx.gain), power = this.power;
    for (let k = 0; k < N_BINS; k++) { const g = fr(ctx.mag[k] * gain); power[k] = g * g; }
    const bands = out.bands;
    for (let b = 0; b < N_BANDS; b++) {
      const idx = this.idx[b], wts = this.wts[b];
      let acc = this.c[b];
      for (let j = 0; j < idx.length; j++) acc += fr(power[idx[j]] * wts[j]);
      const x = fr(fr(Math.log10(fr(acc))) * this.scale);
      level[b] = Math.max(x, this.levelFloor);
      let v = fr(bands[b] * this.decay);
      if (ctx.silent && v < 1e-9) v = 0;
      bands[b] = Math.max(v, Math.min(x, 1));
    }
  }
}

function geomspace(lo, hi, n) {
  const out = new Float64Array(n), a = Math.log10(lo), b = Math.log10(hi);
  for (let i = 0; i < n; i++) out[i] = 10 ** (a + ((b - a) * i) / (n - 1));
  out[0] = lo; out[n - 1] = hi;
  return out;
}

// bass / mid / treb against their own 4 s average, and the 0.15 s smoothed versions.
export class BassMidTreb {
  constructor(ctx) {
    this.long = [0, 0, 0];
    this.att = [0, 0, 0];
    this.frames = 0;
    this.kLong = smoothing(ctx.dt, 4);
    this.kAtt = smoothing(ctx.dt, 0.15);
    this.index = ["bass", "mid", "treb", "bassAtt", "midAtt", "trebAtt"].map((n) => SCALAR_INDEX[n]);
  }

  process(ctx, out) {
    const sc = out.scalars;
    if (ctx.silent) {
      for (const i of this.index) sc[i] = 0;
      this.att = [0, 0, 0];
      return;
    }
    this.frames += 1;
    const kLong = Math.max(1 / this.frames, this.kLong);
    for (let r = 0; r < 3; r++) {
      const imm = ctx.sums[SUM_BASS + r];
      const long = this.long[r] + (imm - this.long[r]) * kLong;
      const att = this.att[r] + (imm - this.att[r]) * this.kAtt;
      this.long[r] = long; this.att[r] = att;
      const denom = Math.max(long, 1e-9);
      sc[this.index[r]] = Math.min(imm / denom, 10);
      sc[this.index[r + 3]] = Math.min(att / denom, 10);
    }
  }
}

export class Centroid {
  process(ctx, out) {
    const total = ctx.sums[SUM_MAG];
    const c = total > 1e-9 ? ctx.sums[SUM_FREQ] / total : 0;
    out.scalars[SCALAR_INDEX.centroid] = ctx.silent ? 0 : c;
  }
}

export class Flux {
  process(ctx, out) {
    const denom = ctx.sums[SUM_MAG] + ctx.prevSums[SUM_MAG];
    const diff = Math.max(denom - 2 * ctx.sumMin, 0);
    out.scalars[SCALAR_INDEX.flux] = denom > 1e-9 ? diff / denom : 0;
  }
}
