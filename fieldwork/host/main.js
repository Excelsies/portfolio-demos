// Start-up and the page's behavior: render the track, open the first visualizer, switch, pause,
// sound. Reports to the frame the page is in through window.demoProgress (0 to 1), window.demoReady
// and window.demoFailed, the three names the site's tests read from the Unity host pages.
//
// Test and capture hooks: ?viz=<id> opens that visualizer first, ?quality=high|balanced|battery|auto
// pins the runtime's quality, window.demoStats holds the runtime's reports.

import { Transport } from "./clock.js";
import { createFeed } from "./feed.js";
import { createAudio } from "./audio.js";
import { openVisualizer } from "./boot.js";
import { createChooser } from "./chooser.js";
import { PHONE_NOTE, PHONE_QUERY, needsWebGL2 } from "./exposed.js";
import { loadTrack } from "./track/load.js";

const $ = (id) => document.getElementById(id);
const base = new URL("pkg/", location.href).href;
const query = new URLSearchParams(location.search);
const stats = window.demoStats = { perf: null, perfHistory: [], errors: [], logs: [], onsets: 0, contextLost: 0, visualizer: null, hops: 0 };
window.demoProgress = 0;

const app = { manifest: null, track: null, transport: null, feed: null, audio: null, chooser: null, current: null, id: null, params: {}, everReady: false, webgl2: false, playing: true, token: 0 };
// ?clock=manual: nothing advances by itself; window.demoAdvance(n) runs n frames of exactly 1/60 s
// (transport, analysis and the runtime's tick), so a capture does not depend on how fast the machine is.
const manual = query.get("clock") === "manual";
const mclock = { ms: 0, pending: null };
const env = manual ? { raf: (cb) => { mclock.pending = cb; return 1; }, caf: () => { mclock.pending = null; }, now: () => mclock.ms } : {};
if (manual) {
  window.demoAdvance = (n) => {
    for (let i = 0; i < n; i++) {
      mclock.ms += 1000 / 60;
      const cb = mclock.pending;
      mclock.pending = null;
      cb?.(mclock.ms);
    }
  };
}
const wall = manual ? () => mclock.ms / 1000 : () => performance.now() / 1000;

function setProgress(p) {
  window.demoProgress = p;
  $("bar-full").style.width = `${100 * p}%`;
  $("loading-text").textContent = `Loading ${Math.round(100 * p)}%`;
}

function fail(text) {
  $("loading").hidden = true;
  $("message").textContent = text;
  $("message").hidden = false;
  window.demoFailed = text;
}

function webgl2Available() {
  const gl = document.createElement("canvas").getContext("webgl2");
  gl?.getExtension("WEBGL_lose_context")?.loseContext();
  return Boolean(gl);
}

const firstClause = (text) => text.split(/[,:;]/)[0];

function statusFor(entry) {
  const phone = matchMedia(PHONE_QUERY).matches ? ` ${PHONE_NOTE}` : "";
  const note = app.chooser.note(entry.id);
  const gl = app.webgl2 ? "" : " Most of these need WebGL2, which this browser does not have; Plotter and Isobar do not.";
  return `${entry.name}: ${firstClause(entry.description)}.${note ? ` ${note}` : ""}${phone}${gl}`.trim();
}

function onRuntimeMessage(entry, token) {
  return (m) => {
    if (token !== app.token) return;
    switch (m.type) {
      case "ready":
        $("loading").hidden = true;
        app.everReady = true;
        stats.visualizer = entry.id;
        app.chooser.setStatus(statusFor(entry));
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
          app.chooser.setStatus(text);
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
  const token = ++app.token;
  app.current?.close();
  app.current = null;
  app.id = id;
  app.params = Object.fromEntries((entry.params ?? []).map((p) => [p.id, p.default]));
  app.chooser.setCurrent(id, app.params);
  app.chooser.setStatus(`Starting ${entry.name}...`);
  stats.visualizer = null;
  try {
    const opened = await openVisualizer({
      entry, base, container: $("stage"), params: { ...app.params }, onMessage: onRuntimeMessage(entry, token),
      quality: query.get("quality") ?? "auto", env,
      beforeFrame: () => { stats.hops += app.feed.pump((buf) => app.current?.rt.handleMessage(buf)); },
    });
    if (token !== app.token) opened.close(); else app.current = opened;
  } catch (err) {
    app.chooser.setStatus(`${entry.name} could not start here: ${err.message}`);
    if (!app.everReady) fail(`${entry.name} could not start here: ${err.message}`);
  }
}

function onParam(id, value) {
  app.params[id] = value;
  app.current?.rt.handleMessage({ type: "params", changed: { [id]: value } });
}

function setPlaying(playing) {
  app.playing = playing;
  app.audio.setPlaying(playing);
  app.chooser.setPlaying(playing);
}

async function toggleSound() {
  try {
    if (app.audio.on) await app.audio.disable(); else await app.audio.enable();
  } catch (err) {
    app.chooser.setStatus(`Sound could not start: ${err.message}`);
  }
  app.chooser.setSound(app.audio.on);
}

async function main() {
  app.manifest = await (await fetch(new URL("tidalviz.json", base))).json();
  app.webgl2 = webgl2Available();
  app.chooser = createChooser({
    manifest: app.manifest, webgl2: app.webgl2, root: $("controls"),
    onSelect: (id) => { show(id); }, onParam, onPlay: () => setPlaying(!app.playing), onSound: toggleSound,
  });
  app.chooser.setPlaying(true);
  app.chooser.setSound(false);
  app.track = await loadTrack((p) => setProgress(0.8 * p));
  app.transport = new Transport({ sampleRate: app.track.sampleRate, hop: 512, loopSamples: app.track.length, now: wall });
  app.feed = createFeed({ track: app.track, transport: app.transport });
  app.audio = createAudio({ track: app.track, transport: app.transport, wallNow: wall });
  const wanted = query.get("viz");
  const entry = app.manifest.visualizers.find((v) => v.id === wanted && (app.webgl2 || !needsWebGL2(v)));
  await show(entry?.id ?? (app.webgl2 ? app.manifest.visualizers[0].id : "plotter"));
  setProgress(1);
}

window.addEventListener("error", (e) => app.current?.rt.reportError(e.error ?? e.message));
window.addEventListener("unhandledrejection", (e) => app.current?.rt.reportError(e.reason));
document.addEventListener("visibilitychange", () => {
  if (!app.transport) return;
  if (document.hidden) { app.transport.freeze(); app.audio.hide(); } else { app.transport.thaw(); app.audio.show(); }
  app.current?.rt.handleMessage({ type: "visibility", visible: !document.hidden });
});
window.addEventListener("pagehide", () => app.current?.close());

main().catch((err) => fail(`The demo could not start: ${err.message}`));
