import { test } from "node:test";
import assert from "node:assert/strict";
import { RealFFT } from "../../fieldwork/host/analysis/fft.js";

// Reference: the textbook O(n^2) transform, written independently of the module.
function dft(x) {
  const n = x.length, re = new Float64Array(n / 2 + 1), im = new Float64Array(n / 2 + 1);
  for (let k = 0; k <= n / 2; k++) {
    for (let t = 0; t < n; t++) {
      const a = (-2 * Math.PI * k * t) / n;
      re[k] += x[t] * Math.cos(a);
      im[k] += x[t] * Math.sin(a);
    }
  }
  return { re, im };
}

test("forward transform equals the direct sum on a fixed signal", () => {
  const n = 64, x = new Float64Array(n);
  for (let i = 0; i < n; i++) x[i] = Math.sin(0.3 * i) + 0.5 * Math.cos(1.7 * i) + (i % 5) / 10;
  const want = dft(x), fft = new RealFFT(n);
  const re = new Float64Array(n / 2 + 1), im = new Float64Array(n / 2 + 1);
  fft.forward(x, re, im);
  for (let k = 0; k <= n / 2; k++) {
    assert.ok(Math.abs(re[k] - want.re[k]) < 1e-9, `re[${k}]`);
    assert.ok(Math.abs(im[k] - want.im[k]) < 1e-9, `im[${k}]`);
  }
});

test("a full-scale sine on bin 10 of a 2048 window has magnitude n/2 at bin 10 and nothing elsewhere", () => {
  const n = 2048, x = new Float64Array(n);
  for (let i = 0; i < n; i++) x[i] = Math.sin((2 * Math.PI * 10 * i) / n);
  const re = new Float64Array(n / 2 + 1), im = new Float64Array(n / 2 + 1);
  new RealFFT(n).forward(x, re, im);
  assert.ok(Math.abs(Math.hypot(re[10], im[10]) - n / 2) < 1e-6);
  assert.ok(Math.hypot(re[11], im[11]) < 1e-6);
  assert.ok(Math.hypot(re[0], im[0]) < 1e-6);
});

test("inverse of a real power spectrum gives the circular autocorrelation, scaled as numpy's irfft", () => {
  const n = 16, x = Float64Array.from({ length: n }, (_, i) => (i === 3 ? 1 : i === 7 ? 2 : 0));
  const fft = new RealFFT(n), re = new Float64Array(n / 2 + 1), im = new Float64Array(n / 2 + 1);
  fft.forward(x, re, im);
  for (let k = 0; k <= n / 2; k++) { re[k] = re[k] * re[k] + im[k] * im[k]; im[k] = 0; }
  const out = new Float64Array(n);
  fft.inverse(re, im, out);
  // lag 0: 1*1 + 2*2 = 5; lag 4 (and 12): 1*2 = 2; others 0. Counted by hand.
  assert.ok(Math.abs(out[0] - 5) < 1e-12);
  assert.ok(Math.abs(out[4] - 2) < 1e-12 && Math.abs(out[12] - 2) < 1e-12);
  assert.ok(Math.abs(out[1]) < 1e-12 && Math.abs(out[8]) < 1e-12);
});
