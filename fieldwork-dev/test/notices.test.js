import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL(`../../fieldwork/${p}`, import.meta.url), "utf8");
const notices = read("NOTICES.txt");

test("NOTICES.txt carries the package's and three.js's license texts exactly, and the host's (the same MIT text)", () => {
  assert.ok(notices.includes(read("pkg/LICENSE")));
  assert.ok(notices.includes(read("lib/three/LICENSE")));
  const copyrights = notices.match(/^Copyright.*$/gm);
  assert.ok(copyrights.length >= 3, copyrights.join("|"));
  assert.equal(notices.split(read("pkg/LICENSE")).length - 1, 2, "the host's license is the same text as the package's, so it appears twice");
});

test("NOTICES.txt names what each section covers", () => {
  for (const s of ["Fieldwork", "Cosmic Peanut", "three.js", "sdk/", "host/analysis/", "lib/three/", "pkg/"]) assert.ok(notices.includes(s), s);
});
