// Real-input FFT for power-of-two sizes: radix-2, iterative, with tables built once.
// forward() returns bins 0..n/2 like numpy.fft.rfft; inverse() is numpy.fft.irfft
// (backward normalization, 1/n) for a Hermitian half spectrum.

export class RealFFT {
  constructor(n) {
    if (n < 2 || (n & (n - 1)) !== 0) throw new RangeError(`FFT size must be a power of two, got ${n}`);
    this.n = n;
    this.cos = new Float64Array(n / 2);
    this.sin = new Float64Array(n / 2);
    for (let i = 0; i < n / 2; i++) {
      this.cos[i] = Math.cos((2 * Math.PI * i) / n);
      this.sin[i] = Math.sin((2 * Math.PI * i) / n);
    }
    this.rev = new Uint32Array(n);
    const bits = Math.log2(n);
    for (let i = 0; i < n; i++) {
      let r = 0;
      for (let b = 0; b < bits; b++) if (i & (1 << b)) r |= 1 << (bits - 1 - b);
      this.rev[i] = r;
    }
    this.re = new Float64Array(n);
    this.im = new Float64Array(n);
  }

  // In place on this.re / this.im; sign -1 forward, +1 inverse (no scaling).
  #transform(sign) {
    const { n, re, im, cos, sin, rev } = this;
    for (let i = 0; i < n; i++) {
      const j = rev[i];
      if (j > i) {
        let t = re[i]; re[i] = re[j]; re[j] = t;
        t = im[i]; im[i] = im[j]; im[j] = t;
      }
    }
    for (let size = 2; size <= n; size <<= 1) {
      const half = size >> 1, step = n / size;
      for (let start = 0; start < n; start += size) {
        for (let k = 0, t = 0; k < half; k++, t += step) {
          const wr = cos[t], wi = sign * sin[t];
          const a = start + k, b = a + half;
          const xr = re[b] * wr - im[b] * wi;
          const xi = re[b] * wi + im[b] * wr;
          re[b] = re[a] - xr; im[b] = im[a] - xi;
          re[a] += xr; im[a] += xi;
        }
      }
    }
  }

  // x: n real samples. outRe/outIm: n/2 + 1 bins.
  forward(x, outRe, outIm) {
    this.re.set(x);
    this.im.fill(0);
    this.#transform(-1);
    const h = this.n / 2;
    for (let k = 0; k <= h; k++) { outRe[k] = this.re[k]; outIm[k] = this.im[k]; }
  }

  // inRe/inIm: n/2 + 1 bins of a Hermitian spectrum; out: n real samples.
  inverse(inRe, inIm, out) {
    const { n, re, im } = this, h = n / 2;
    for (let k = 0; k <= h; k++) { re[k] = inRe[k]; im[k] = inIm[k]; }
    for (let k = 1; k < h; k++) { re[n - k] = inRe[k]; im[n - k] = -inIm[k]; }
    this.#transform(1);
    for (let i = 0; i < n; i++) out[i] = re[i] / n;
  }
}
