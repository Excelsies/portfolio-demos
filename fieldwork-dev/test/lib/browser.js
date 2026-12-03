// Starts what a browser test needs, each by its own pid and stopped by that pid: a static server
// for the repository on 127.0.0.1 and an Xvfb of this suite's own. Ports 8191-8199 and displays
// :191-:199 are this work's; the suite uses 8194 and :194.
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
  const server = spawn("python", ["-m", "http.server", String(PORT), "--bind", "127.0.0.1", "--directory", ROOT], { stdio: "ignore" });
  const xvfb = spawn("Xvfb", [DISPLAY, "-screen", "0", "1700x1100x24", "-nolisten", "tcp", "-nocursor"], { stdio: "ignore" });
  try {
    await sleep(1500);
    return await fn({ base: `http://127.0.0.1:${PORT}`, display: DISPLAY });
  } finally {
    server.kill("SIGTERM");
    xvfb.kill("SIGTERM");
  }
}

// Runs a python script in fieldwork-dev/browser; returns {status, stdout, stderr}.
export function py(script, args) {
  return spawnSync("python", [resolve(ROOT, "fieldwork-dev/browser", script), ...args], { encoding: "utf8", cwd: resolve(ROOT, "fieldwork-dev/browser"), timeout: 400000 });
}
