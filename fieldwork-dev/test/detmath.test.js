import { test } from "node:test";
import assert from "node:assert/strict";
import { cosTurns, exp, noise, sinTurns, softClip } from "../../fieldwork/host/track/detmath.js";

test("sinTurns agrees with Math.sin over many turns to 1e-9", () => {
  let worst = 0;
  for (let i = -4000; i <= 4000; i++) {
    const p = i / 777.7;
    worst = Math.max(worst, Math.abs(sinTurns(p) - Math.sin(2 * Math.PI * p)));
  }
  assert.ok(worst < 1e-9, `worst ${worst}`);
  assert.equal(sinTurns(0), 0);
  assert.ok(Math.abs(cosTurns(0) - 1) < 1e-10);
});

test("exp agrees with Math.exp to a relative 1e-10 from -50 to 5", () => {
  for (let x = -50; x <= 5; x += 0.37) assert.ok(Math.abs(exp(x) / Math.exp(x) - 1) < 1e-10, `x=${x}`);
  assert.equal(exp(-800), 0);
});

test("softClip is odd, monotonic, bounded by 1 and within 0.025 of tanh", () => {
  let last = -2;
  for (let x = -4; x <= 4; x += 0.01) {
    const y = softClip(x);
    assert.ok(y >= last && Math.abs(y) <= 1);
    assert.ok(Math.abs(y - Math.tanh(x)) < 0.025, `x=${x}`);
    assert.equal(softClip(-x), -y);
    last = y;
  }
});

test("noise is xorshift32: seed 1 gives state 270369 first, and the same stream every time", () => {
  const a = noise(1);
  assert.equal(Math.round((a() + 1) * 2147483648), 270369);
  const x = noise(7), y = noise(7);
  for (let i = 0; i < 100; i++) assert.equal(x(), y());
  const z = noise(7);
  assert.notEqual(z(), noise(8)());
});
