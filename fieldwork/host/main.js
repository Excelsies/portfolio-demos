// Start-up: render the track, open the first visualizer, and report to the frame the page is in
// through window.demoProgress (0 to 1), window.demoReady and window.demoFailed, the three names
// the site's tests read from the Unity host pages.

import { Transport } from "./clock.js";
import { createFeed } from "./feed.js";
import { openVisualizer } from "./boot.js";
import { loadTrack } from "./track/load.js";

const $ = (id) => document.getElementById(id);
const base = new URL("pkg/", location.href).href;
const stats = window.demoStats = { perf: null, perfHistory: [], errors: [], logs: [], onsets: 0, contextLost: 0, visualizer: null, hops: 0 };
window.demoProgress = 0;

const app = { manifest: null, track: null, transport: null, feed: null, current: null, everReady: false };

function setProgress(p) {
  window.demoProgress = p;
  $("bar-full").style.width = `${100 * p}%`;
  $("loading-text").textContent = `Loading ${Math.round(100 * p)}%`;
}

function say(text) { $("status").textContent = text; }

function fail(text) {
  $("loading").hidden = true;
  $("message").textContent = text;
  $("message").hidden = false;
  window.demoFailed = text;
}

function webgl2Available() {
  const c = document.createElement("canvas"), gl = c.getContext("webgl2");
  gl?.getExtension("WEBGL_lose_context")?.loseContext();
  return Boolean(gl);
}

function onRuntimeMessage(entry) {
  return (m) => {
    switch (m.type) {
      case "ready":
        $("loading").hidden = true;
        app.everReady = true;
        stats.visualizer = entry.id;
        say(`${entry.name}: ${entry.description.split(",")[0]}`);
        window.demoReady = true;
        break;
      case "perf": stats.perf = m; stats.perfHistory.push(m); if (stats.perfHistory.length > 60) stats.perfHistory.shift(); break;
      case "onsetSeen": stats.onsets += 1; break;
      case "contextLost": stats.contextLost += 1; break;
      case "log": stats.logs.push(m.text); break;
      case "error":
        stats.errors.push(m);
        if (m.fatal) {
          const text = `${entry.name} could not start here: ${m.message}`;
          say(text);
          if (!app.everReady) fail(text);
        }
        break;
      default: break;
    }
  };
}

async function show(id) {
  const entry = app.manifest.visualizers.find((v) => v.id === id);
  if (!entry) throw new Error(`no visualizer called ${id}`);
  app.current?.close();
  const params = Object.fromEntries((entry.params ?? []).map((p) => [p.id, p.default]));
  app.current = await openVisualizer({
    entry, base, container: $("stage"), params, onMessage: onRuntimeMessage(entry), quality: new URLSearchParams(location.search).get("quality") ?? "auto",
    beforeFrame: () => { stats.hops += app.feed.pump((buf) => app.current?.rt.handleMessage(buf)); },
  });
}

async function main() {
  app.manifest = await (await fetch(new URL("tidalviz.json", base))).json();
  app.track = await loadTrack((p) => setProgress(0.8 * p));
  app.transport = new Transport({ sampleRate: app.track.sampleRate, hop: 512, loopSamples: app.track.length, now: () => performance.now() / 1000 });
  app.feed = createFeed({ track: app.track, transport: app.transport });
  const gl2 = webgl2Available();
  const wanted = new URLSearchParams(location.search).get("viz");
  await show(wanted ?? (gl2 ? "chladni" : "plotter"));
  setProgress(1);
  if (!gl2) say("WebGL2 is not available here, so only Plotter and Isobar can run.");
}

window.addEventListener("error", (e) => app.current?.rt.reportError(e.error ?? e.message));
window.addEventListener("unhandledrejection", (e) => app.current?.rt.reportError(e.reason));
document.addEventListener("visibilitychange", () => {
  if (!app.transport) return;
  if (document.hidden) app.transport.freeze(); else app.transport.thaw();
  app.current?.rt.handleMessage({ type: "visibility", visible: !document.hidden });
});
window.addEventListener("pagehide", () => app.current?.close());

main().catch((err) => fail(`The demo could not start: ${err.message}`));
