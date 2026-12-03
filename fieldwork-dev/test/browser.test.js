import { test } from "node:test";
import assert from "node:assert/strict";
import { browserMissing, py, withBrowserEnv } from "./lib/browser.js";

const skip = browserMissing() ?? false;

// Real Firefox, real WebGL (software), the page as the site's frame will load it.
test("Chladni runs in the page: ready, no policy violation, nothing leaves the origin, it draws and changes", { skip }, async () => {
  await withBrowserEnv(async ({ base, display }) => {
    const r = py("test_page.py", ["--browser", "firefox", "--base", base, "--viz", "chladni", "--display", display]);
    console.log(r.stdout.trim().split("\n")[0].slice(0, 600));
    assert.equal(r.status, 0, r.stdout + r.stderr);
  });
});
