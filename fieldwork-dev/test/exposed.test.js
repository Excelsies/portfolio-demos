import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DESCRIPTIONS, EXPOSED, SLOW } from "../../fieldwork/host/exposed.js";

const manifest = JSON.parse(readFileSync(new URL("../../fieldwork/pkg/tidalviz.json", import.meta.url), "utf8"));

test("every visualizer has a description of one or two sentences, in American English, from the page's own data", () => {
  assert.deepEqual(Object.keys(DESCRIPTIONS).sort(), manifest.visualizers.map((v) => v.id).sort());
  for (const [id, text] of Object.entries(DESCRIPTIONS)) {
    const sentences = text.split(/(?<=\.)\s+/);
    assert.ok(sentences.length >= 1 && sentences.length <= 2, `${id}: ${sentences.length} sentences`);
    assert.ok(!/colour|centre|theatre|grey|behaviour|neighbour|favour|-ise\b|isation/i.test(text), `${id}: British spelling in "${text}"`);
    assert.notEqual(text, manifest.visualizers.find((v) => v.id === id).description, "the manifest's own text is not reused");
  }
});

test("the three settings of each visualizer exist in the manifest", () => {
  for (const [id, params] of Object.entries(EXPOSED)) {
    const ids = manifest.visualizers.find((v) => v.id === id).params.map((p) => p.id);
    for (const p of params) assert.ok(ids.includes(p), `${id}.${p}`);
  }
});

test("the slowness thresholds are data: under 30 frames a second for 2 reports", () => {
  assert.deepEqual(SLOW, { fps: 30, reports: 2 });
});
