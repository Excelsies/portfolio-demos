import { test } from "node:test";
import assert from "node:assert/strict";
import { PORT, browserMissing, py, withBrowserEnv } from "./lib/browser.js";

const skip = browserMissing() ?? false;
const IDS = ["chladni", "murmuration", "plotter", "misregister", "soapfilm", "miura", "isobar", "kelir"];

// Real Firefox, real WebGL (software), the page as the site's frame will load it.
for (const id of IDS) {
  test(`${id} runs in the page: ready, no policy violation, nothing leaves the origin, it draws and changes`, { skip }, async () => {
    await withBrowserEnv(async ({ base, display }) => {
      const r = py("test_page.py", ["--browser", "firefox", "--base", base, "--viz", id, "--display", display]);
      console.log(r.stdout.trim().split("\n")[0].slice(0, 400));
      assert.equal(r.status, 0, r.stdout + r.stderr);
    });
  });

  test(`${id} reacts to the track: the same frames with Pause pressed look different, identical runs do not`, { skip }, async () => {
    await withBrowserEnv(async ({ base, display }) => {
      const r = py("test_react.py", ["--viz", id, "--base", base, "--display", display]);
      console.log(r.stdout.trim().split("\n")[0]);
      assert.equal(r.status, 0, r.stdout + r.stderr);
    });
  });
}

// Chromium lives in the browser-check VM. The test never starts or stops the VM: it needs the VM up,
// Chromium listening in it and the tunnel to its debugging port on 127.0.0.1:8193.
async function chromiumUp() {
  try { return (await fetch("http://127.0.0.1:8193/json/version", { signal: AbortSignal.timeout(2000) })).ok; } catch { return false; }
}
const chromiumSkip = skip || ((await chromiumUp()) ? false : "the VM's Chromium is not reachable on 127.0.0.1:8193 (start the VM, Chromium and the tunnel first)");
for (const id of IDS) {
  test(`${id} runs in the VM's Chromium: ready, no policy violation, nothing leaves the origin, it draws and changes`, { skip: chromiumSkip }, async () => {
    await withBrowserEnv(async ({ base }) => {
      const r = py("test_page.py", ["--browser", "chromium", "--base", base.replace("127.0.0.1", "10.0.2.2"), "--viz", id]);
      console.log(r.stdout.trim().split("\n")[0].slice(0, 400));
      assert.equal(r.status, 0, r.stdout + r.stderr);
    });
  });
}

for (const [name, script, extra, needsDisplay] of [
  ["the controls: tab order, targets and layout at 390 px, both color schemes", "test_ui.py", [], true],
  ["sound: no audio context before the button; it starts on a hop boundary; Pause and Sound off stop it", "test_sound.py", [], true],
  ["without WebGL2 the page opens Plotter and marks the six that need it", "test_nogl.py", [], false],
  ["start-up, failure, switching and leaving: bar 1 first, plain failure words, nothing left registered, text fits, short frames scroll", "test_lifecycle.py", [], false],
]) {
  test(name, { skip }, async () => {
    await withBrowserEnv(async ({ base, display }) => {
      const r = py(script, ["--base", base, ...(needsDisplay ? ["--display", display] : []), ...extra]);
      console.log(r.stdout.trim().split("\n").slice(0, 3).join("\n").slice(0, 500));
      assert.equal(r.status, 0, r.stdout + r.stderr);
    });
  });
}

test("real Enter and Space activate Play/Pause, Sound and the visualizer buttons in the VM's Chromium", { skip: chromiumSkip }, async () => {
  await withBrowserEnv(async ({ base }) => {
    const r = py("test_keys_chromium.py", ["--base", base.replace("127.0.0.1", "10.0.2.2")]);
    console.log(r.stdout.trim());
    assert.equal(r.status, 0, r.stdout + r.stderr);
  });
});
