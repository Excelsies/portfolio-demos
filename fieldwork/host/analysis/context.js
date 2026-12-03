// The per-hop inputs every feature shares. Translated from the host's analyzer.py
// (src/tidalviz/analysis/analyzer.py, AnalysisContext), host commit 82a2345.
// Float32 storage points follow the host's arrays; arithmetic between them is float64.

import { RealFFT } from "./fft.js";

export const FFT_SIZE = 2048, HOP = 512, N_BINS = FFT_SIZE / 2 + 1;
export const BASS_MID_TREB_HZ = [[20, 250], [250, 4000], [4000, 16000]];
export const SUM_MAG = 0, SUM_FREQ = 1, SUM_BASS = 2, SUM_MID = 3, SUM_TREB = 4;

export class AnalysisContext {
  constructor(sampleRate) {
    this.sampleRate = sampleRate;
    this.dt = HOP / sampleRate;
    this.binHz = sampleRate / FFT_SIZE;
    const freqs = new Float32Array(N_BINS);
    for (let k = 0; k < N_BINS; k++) freqs[k] = k / (FFT_SIZE * (1 / sampleRate));
    // Hann window with the magnitude scale folded in: a full-scale sine reads 1.0 at its peak bin.
    const hann = new Float64Array(FFT_SIZE);
    let total = 0;
    for (let i = 0; i < FFT_SIZE; i++) { hann[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (FFT_SIZE - 1)); total += hann[i]; }
    this.window = new Float32Array(FFT_SIZE);
    for (let i = 0; i < FFT_SIZE; i++) this.window[i] = hann[i] * (2 / total);
    // Rows of columns, as the host's (5, bins) matrix: ones, frequency / Nyquist, three masks.
    this.cols = [new Float32Array(N_BINS).fill(1), new Float32Array(N_BINS)];
    for (let k = 0; k < N_BINS; k++) this.cols[1][k] = freqs[k] / (sampleRate / 2);
    for (const [lo, hi] of BASS_MID_TREB_HZ) {
      const col = new Float32Array(N_BINS);
      for (let k = Math.ceil(lo / this.binHz); k < Math.min(Math.ceil(hi / this.binHz), N_BINS); k++) col[k] = 1;
      this.cols.push(col);
    }
    this.fft = new RealFFT(FFT_SIZE);
    this.pcm = [new Float32Array(FFT_SIZE), new Float32Array(FFT_SIZE)];
    this.mono = new Float32Array(FFT_SIZE);
    this.windowed = new Float64Array(FFT_SIZE);
    this.re = new Float64Array(N_BINS);
    this.im = new Float64Array(N_BINS);
    this.mags = [new Float32Array(N_BINS), new Float32Array(N_BINS)];
    this.sumRows = [new Float32Array(5), new Float32Array(5)];
    this.mag = this.mags[0]; this.prevMag = this.mags[1];
    this.sums = this.sumRows[0]; this.prevSums = this.sumRows[1];
    this.sumMin = 0;
    this.peak = 0;
    this.gain = 1;
    this.silent = true;
    this.bandLevel = new Float32Array(64);
    this.prevBandLevel = new Float32Array(64);
    this.hopMs = 0;
    this.odf = 0;
    this.onset = false;
    this.onsetTime = 0;
    this.index = 0;
    this.hostTime = 0;
  }

  // Slide the newest HOP samples of each channel into the window, then analyze it.
  load(left, right, hostTime) {
    this.hostTime = hostTime;
    let peak = 0;
    for (let c = 0; c < 2; c++) {
      const w = this.pcm[c], block = c === 0 ? left : right;
      w.copyWithin(0, HOP);
      w.set(block, FFT_SIZE - HOP);
      for (let i = 0; i < HOP; i++) peak = Math.max(peak, Math.abs(block[i]));
    }
    this.peak = peak;
    const [l, r] = this.pcm;
    for (let i = 0; i < FFT_SIZE; i++) this.mono[i] = l[i] * 0.5 + r[i] * 0.5;
    const cur = this.index & 1;
    this.mag = this.mags[cur]; this.prevMag = this.mags[cur ^ 1];
    this.sums = this.sumRows[cur]; this.prevSums = this.sumRows[cur ^ 1];
    for (let i = 0; i < FFT_SIZE; i++) this.windowed[i] = Math.fround(this.mono[i] * this.window[i]);
    this.fft.forward(this.windowed, this.re, this.im);
    let sumMin = 0;
    for (let k = 0; k < N_BINS; k++) {
      this.mag[k] = Math.sqrt(this.re[k] * this.re[k] + this.im[k] * this.im[k]);
      sumMin += Math.min(this.mag[k], this.prevMag[k]);
    }
    this.sumMin = Math.fround(sumMin);
    for (let s = 0; s < 5; s++) {
      const col = this.cols[s];
      let acc = 0;
      for (let k = 0; k < N_BINS; k++) acc += this.mag[k] * col[k];
      this.sums[s] = acc;
    }
  }
}
