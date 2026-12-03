// Starts what a browser test needs, each by its own pid and stopped by that pid: a static server
// for the repository on 127.0.0.1 and an Xvfb of this suite's own. This work uses ports 8191-8199 and
// displays :191-:199 and nothing else: the suite takes 8194 and :194, the capture scripts 8191 and :191.
// A port or display already in use is an error.
import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
export const ROOT = resolve(here, "../../..");
export const PORT = 8194, DISPLAY = ":194";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function browserMissing() {
  if (!existsSync("/usr/bin/firefox")) return "Firefox is not installed";
  if (!existsSync("/usr/bin/Xvfb")) return "Xvfb is not installed";
  return null;
}

export async function withBrowserEnv(fn) {
  const server = spawn("python", ["-m", "http.server", String(PORT), "--bind", "127.0.0.1", "--directory", ROOT], { stdio: ["ignore", "ignore", "inherit"] });
  const xvfb = spawn("Xvfb", [DISPLAY, "-screen", "0", "1700x1100x24", "-nolisten", "tcp", "-nocursor"], { stdio: ["ignore", "ignore", "inherit"] });
  let early = null;
  for (const [name, child] of [["server", server], ["Xvfb", xvfb]]) child.on("exit", (code) => { early ??= `${name} exited with ${code}: is port ${PORT} or display ${DISPLAY} already in use?`; });
  try {
    for (let i = 0; i < 50 && !early; i++) {
      await sleep(100);
      if (existsSync(`/tmp/.X11-unix/X${DISPLAY.slice(1)}`) && (await fetch(`http://127.0.0.1:${PORT}/`).then((r) => r.ok, () => false))) break;
    }
    if (early) throw new Error(early);
    return await fn({ base: `http://127.0.0.1:${PORT}`, display: DISPLAY });
  } finally {
    // wait for both to be gone, so the next test finds the port and the display free
    const gone = (c) => new Promise((r) => (c.exitCode !== null ? r() : c.once("exit", r)));
    server.kill("SIGTERM");
    xvfb.kill("SIGTERM");
    await Promise.all([gone(server), gone(xvfb)]);
  }
}

// Runs a python script in fieldwork-dev/browser; returns {status, stdout, stderr}.
export function py(script, args) {
  return spawnSync("python", [resolve(ROOT, "fieldwork-dev/browser", script), ...args], { encoding: "utf8", cwd: resolve(ROOT, "fieldwork-dev/browser"), timeout: 400000 });
}
