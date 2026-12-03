import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { hostMissing } from "./lib/host.js";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../.."), out = join(root, "fieldwork");
const lock = JSON.parse(readFileSync(join(root, "fieldwork-dev/lock.json"), "utf8"));
const walk = (d) => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : [join(d, n)]));

test("every copied file is the bytes the lock records, and nothing else sits in the copied folders", () => {
  for (const e of lock.files) {
    const data = readFileSync(join(out, e.path));
    assert.equal(data.length, e.bytes, e.path);
    assert.equal(createHash("sha256").update(data).digest("hex"), e.sha256, e.path);
  }
  const listed = new Set(lock.files.map((e) => e.path));
  for (const dir of ["pkg", "sdk", "lib/three"]) for (const f of walk(join(out, dir))) assert.ok(listed.has(relative(out, f)), `${f} is not in the lock`);
});

test("the lock names the sources: both commits, three.js 0.186.1, 7 SDK files, the licenses", () => {
  assert.match(lock.commits.package, /^[0-9a-f]{40}$/);
  assert.match(lock.commits.host, /^[0-9a-f]{40}$/);
  assert.equal(lock.three, "0.186.1");
  assert.equal(lock.files.filter((e) => e.path.startsWith("sdk/")).length, 7);
  for (const p of ["pkg/LICENSE", "lib/three/LICENSE", "pkg/tidalviz.json", "lib/three/three.module.js", "lib/three/three.core.js", "lib/three/addons/environments/RoomEnvironment.js"]) assert.ok(lock.files.some((e) => e.path === p), p);
  assert.equal(lock.files.filter((e) => e.path.startsWith("pkg/src/")).length, 72);
  assert.equal(lock.files.filter((e) => e.path.startsWith("pkg/shaders/")).length, 23);
  assert.equal(lock.files.filter((e) => e.path.startsWith("pkg/thumbs/")).length, 8);
});

test("the copies are the sources at the pinned commits (assemble.py verify --sources)", { skip: hostMissing() ?? (existsSync(resolve(root, "../cosmic-peanut-plugins/.git")) ? false : "package checkout not found") }, () => {
  const r = spawnSync("python", [join(root, "fieldwork-dev/scripts/assemble.py"), "verify", "--sources"], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stdout + r.stderr);
});
