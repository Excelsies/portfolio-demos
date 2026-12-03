import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../../fieldwork/index.html", import.meta.url), "utf8");
const csp = /http-equiv="Content-Security-Policy" content="([^"]*)"/.exec(html)[1];
const directives = Object.fromEntries(csp.split(";").map((d) => d.trim().split(/\s+/)).map(([name, ...v]) => [name, v]));

test("the policy is the pinned one: nothing from another origin, no unsafe source, no wildcard", () => {
  assert.deepEqual(directives, {
    "default-src": ["'none'"],
    "script-src": ["'self'", directives["script-src"][1]],
    "style-src": ["'self'"],
    "img-src": ["'self'"],
    "connect-src": ["'self'"],
    "base-uri": ["'none'"],
    "form-action": ["'none'"],
  });
  assert.ok(!/unsafe|\*|blob:|data:|https?:/.test(csp), csp);
});

test("the one hash in script-src is the sha256 of the import map's exact text", () => {
  const map = /<script type="importmap">([^<]*)<\/script>/.exec(html)[1];
  const want = `'sha256-${createHash("sha256").update(map).digest("base64")}'`;
  assert.equal(directives["script-src"][1], want);
  assert.deepEqual(JSON.parse(map), { imports: { three: "./lib/three/three.module.js", "three/addons/": "./lib/three/addons/" } });
});

test("the page has no inline script or style and loads only its own files", () => {
  assert.equal((html.match(/<script(?![^>]*src=)(?![^>]*importmap)/g) ?? []).length, 0);
  assert.ok(!/<style|style="/.test(html));
  assert.ok(!/(src|href)="(https?:)?\/\//.test(html));
});
