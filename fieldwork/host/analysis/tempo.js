// Tempo from the autocorrelation of the onset envelope; beat phase from a cumulative beat
// score. Translated from the host's rhythm.py (src/tidalviz/analysis/rhythm.py, class Tempo),
// host commit 82a2345.

import { RealFFT } from "./fft.js";
import { SCALAR_INDEX, posMod, roundHalfEven } from "./util.js";

const HISTORY = 512, UPDATE = 8;
const MIN_BPM = 60, MAX_BPM = 180, PRIOR_BPM = 120, CONFIDENCE = 0.2, AGREE = 0.02, AGREE_COUNT = 3;
const THRESH_FRAMES = 16, ALPHA = 0.9, TIGHTNESS = 5, PULL = 0.5, PEAK_GUARD = 2;

export class Tempo {
  constructor(ctx) {
    const h = HISTORY;
    this.fps = 1 / ctx.dt;
    this.fft = new RealFFT(2 * h);
    this.env = new Float32Array(h);
    this.pos = 0;
    this.frames = 0;
    this.lin = new Float64Array(2 * h);
    this.re = new Float64Array(h + 1);
    this.im = new Float64Array(h + 1);
    this.acf = new Float64Array(2 * h);
    const lo = Math.ceil((this.fps * 60) / MAX_BPM), hi = Math.floor((this.fps * 60) / MIN_BPM);
    this.lags = Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);
    this.prior = this.lags.map((l) => Math.exp(-0.5 * Math.log2(((60 * this.fps) / l) / PRIOR_BPM) ** 2));
    this.cum = new Float64Array(h + 1);
    this.mm = new Float64Array(h);
    this.mmHi = Int32Array.from({ length: h }, (_, i) => Math.min(i + THRESH_FRAMES + 1, h));
    this.mmLo = Int32Array.from({ length: h }, (_, i) => Math.max(i - THRESH_FRAMES, 0));
    this.periodS = 0;
    this.candidate = 0;
    this.agree = 0;
    this.silentRun = 0;
    this.lose = roundHalfEven(this.fps);
    this.ref = 0;
    this.cs = new Float64Array(2 * h);
    this.w = new Float64Array(h);
    this.wlo = 0; this.whi = 0; this.wPeriod = 0;
    this.sincePull = 0;
  }

  process(ctx, out) {
    const h = HISTORY, p = this.pos;
    this.env[p] = ctx.odf;
    let c = ctx.odf;
    if (this.periodS > 0) c = (1 - ALPHA) * c + ALPHA * this.#scorePast();
    this.cs[p] = this.cs[p + h] = c;
    this.pos = (p + 1) % h;
    this.frames += 1;
    this.silentRun = ctx.silent ? this.silentRun + 1 : 0;
    if (this.silentRun >= this.lose) {
      this.periodS = 0; this.candidate = 0; this.agree = 0;
    } else if (!ctx.silent && this.frames >= h / 2 && this.frames % UPDATE === 0) {
      this.#estimate(ctx);
    }
    if (this.periodS > 0) {
      this.sincePull += 1;
      if (this.sincePull * ctx.dt >= this.periodS) this.#pullPhase(ctx);
      out.scalars[SCALAR_INDEX.bpm] = 60 / this.periodS;
      out.scalars[SCALAR_INDEX.beatPhase] = posMod((ctx.hostTime - this.ref) / this.periodS, 1);
    } else {
      out.scalars[SCALAR_INDEX.bpm] = 0;
      out.scalars[SCALAR_INDEX.beatPhase] = 0;
    }
  }

  // max over v from half to two periods of W(v) * C(now - v)
  #scorePast() {
    if (this.periodS !== this.wPeriod) this.#setWindow();
    const lo = this.wlo, hi = this.whi, end = this.pos + HISTORY;
    let best = -Infinity;
    for (let i = 0, n = hi - lo + 1; i < n; i++) best = Math.max(best, this.cs[end - hi + i] * this.w[i]);
    return best;
  }

  #setWindow() {
    const period = this.periodS * this.fps;
    this.wlo = Math.max(1, roundHalfEven(period / 2));
    this.whi = Math.min(HISTORY - 1, roundHalfEven(2 * period));
    for (let i = 0, v = this.whi; v >= this.wlo; i++, v--) {
      this.w[i] = Math.exp(-0.5 * TIGHTNESS ** 2 * Math.log(v / period) ** 2);
    }
    this.wPeriod = this.periodS;
  }

  // Envelope oldest first into lin[:H]; the moving mean taken off, half-wave rectified, mean removed.
  #ordered() {
    const h = HISTORY, p = this.pos, lin = this.lin;
    for (let i = 0; i < h - p; i++) lin[i] = this.env[p + i];
    for (let i = 0; i < p; i++) lin[h - p + i] = this.env[i];
    for (let i = h; i < 2 * h; i++) lin[i] = 0;
    for (let i = 0; i < h; i++) this.cum[i + 1] = this.cum[i] + lin[i];
    const mm = this.mm;
    for (let i = 0; i < h; i++) mm[i] = (this.cum[this.mmHi[i]] - this.cum[this.mmLo[i]]) / (this.mmHi[i] - this.mmLo[i]);
    let sum = 0;
    for (let i = 0; i < h; i++) { lin[i] = Math.max(lin[i] - mm[i], 0); sum += lin[i]; }
    const mean = sum / h;
    for (let i = 0; i < h; i++) lin[i] -= mean;
  }

  #estimate(ctx) {
    this.#ordered();
    this.fft.forward(this.lin, this.re, this.im);
    for (let k = 0; k <= HISTORY; k++) { this.re[k] = this.re[k] ** 2 + this.im[k] ** 2; this.im[k] = 0; }
    this.fft.inverse(this.re, this.im, this.acf);
    const acf = this.acf, zero = acf[0];
    if (zero <= 1e-12) return this.#miss();
    // score(L): sum over 4 multiples of the ACF's maximum within +-a of a*L, times the prior.
    let best = this.lags[0], bestScore = -Infinity;
    for (let i = 0; i < this.lags.length; i++) {
      const lag = this.lags[i];
      let score = 0;
      for (let a = 1; a <= 4; a++) {
        let m = -Infinity;
        for (let b = -a; b <= a; b++) m = Math.max(m, acf[Math.min(Math.max(a * lag + b, 0), 2 * HISTORY - 1)]);
        score += m;
      }
      score *= this.prior[i];
      if (score > bestScore) { bestScore = score; best = lag; }
    }
    const peak = Math.max(acf[best - 1], acf[best], acf[best + 1]);
    if (peak / zero < CONFIDENCE) return this.#miss();
    const period = this.#refine(best);
    const bpm = (60 * this.fps) / period;
    if (!(bpm >= MIN_BPM && bpm <= MAX_BPM)) return this.#miss();
    if (this.candidate && Math.abs(period - this.candidate) / this.candidate < AGREE) {
      this.agree += 1;
      this.candidate += 0.5 * (period - this.candidate);
    } else {
      this.candidate = period; this.agree = 1;
    }
    if (this.agree >= AGREE_COUNT) {
      const first = this.periodS === 0;
      this.periodS = this.candidate / this.fps;
      if (first) this.ref = this.#combPhase(ctx);
    }
  }

  // Fractional period (frames) from parabolic peaks at lag, 2*lag, ... weighted by multiple.
  #refine(lag) {
    const acf = this.acf;
    let total = 0, weight = 0;
    for (let m = 1; (m + 1) * lag < HISTORY && m <= 4; m++) {
      const c = m * lag, lo = Math.max(1, c - m), hi = c + m;
      let k = lo;
      for (let i = lo + 1; i <= hi; i++) if (acf[i] > acf[k]) k = i;
      const a = acf[k - 1], b = acf[k], d = acf[k + 1];
      const den = a - 2 * b + d;
      total += k + (den < 0 ? (0.5 * (a - d)) / den : 0);
      weight += m;
    }
    return weight ? total / weight : lag;
  }

  // Host time of the most recent beat, from a comb over the onset envelope.
  #combPhase(ctx) {
    const period = this.periodS * this.fps, h = HISTORY, env = this.lin;
    const nBeats = Math.floor((h - period) / period);
    let best = 0, bestScore = -1;
    for (let phi = 0; phi < Math.ceil(period); phi++) {
      let score = 0;
      for (let q = 0; q < nBeats; q++) score += env[h - 1 - phi - roundHalfEven(q * period)];
      if (score > bestScore) { best = phi; bestScore = score; }
    }
    return ctx.hostTime - (best + 0.5) * ctx.dt;
  }

  // Pull the reference beat toward the cumulative score's peak over the last period.
  #pullPhase(ctx) {
    this.sincePull = 0;
    const g = PEAK_GUARD, n = roundHalfEven(this.periodS * this.fps);
    const end = this.pos + HISTORY - g;
    let k = 0;
    for (let i = 1; i < n; i++) if (this.cs[end - n + i] > this.cs[end - n + k]) k = i;
    const age = g + n - 1 - k;
    const beat = ctx.hostTime - (age + 0.5) * ctx.dt;
    const err = posMod((beat - this.ref) / this.periodS + 0.5, 1) - 0.5;
    this.ref += PULL * err * this.periodS;
  }

  #miss() { this.agree = 0; this.candidate = 0; }
}
