import { test } from "node:test";
import assert from "node:assert/strict";
import { createSlowWatch } from "../../fieldwork/host/slow.js";

// perf reports arrive about once a second; slow means under `fps` for `reports` in a row, recovered means the same count at or above it
const watch = () => createSlowWatch({ fps: 30, reports: 2 });

test("two slow reports in a row make it slow; one does not", () => {
  const w = watch();
  assert.equal(w.step({ fps: 20 }), false);
  assert.equal(w.step({ fps: 20 }), true);
});

test("a single dip is forgotten", () => {
  const w = watch();
  w.step({ fps: 20 });
  assert.equal(w.step({ fps: 60 }), false);
  assert.equal(w.step({ fps: 20 }), false);
});

test("slow is taken away after two reports at or above the threshold", () => {
  const w = watch();
  w.step({ fps: 10 }); w.step({ fps: 10 });
  assert.equal(w.step({ fps: 45 }), true, "one good report is not recovery");
  assert.equal(w.step({ fps: 30 }), false);
});

test("reset forgets everything (a new visualizer starts clean)", () => {
  const w = watch();
  w.step({ fps: 5 }); w.step({ fps: 5 });
  w.reset();
  assert.equal(w.slow, false);
});
