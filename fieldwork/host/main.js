// Start-up and the page's behavior: render the track, open the first visualizer, switch, pause,
// sound. Reports to the frame the page is in through window.demoProgress (0 to 1), window.demoReady
// and window.demoFailed, the three names the site's tests read from the Unity host pages.
// demoFailed is set only while nothing can run and is removed as soon as a visualizer is running.
//
// Test and capture hooks: ?viz=<id> opens that visualizer first, ?quality=high|balanced|battery|auto
// pins the runtime's quality, ?clock=manual stops every clock until window.demoAdvance(n) runs n
// frames of 1/60 s, window.demoStats holds the runtime's reports.

import { Transport } from "./clock.js";
import { createFeed } from "./feed.js";
import { createAudio } from "./audio.js";
import { openVisualizer } from "./boot.js";
import { createChooser } from "./chooser.js";
import { createSlowWatch } from "./slow.js";
import { DESCRIPTIONS, PHONE_NOTE, PHONE_QUERY, SLOW, SLOW_NOTE, needsWebGL2 } from "./exposed.js";
import { loadTrack } from "./track/load.js";

const $ = (id) => document.getElementById(id);
const base = new URL("pkg/", location.href).href;
const query = new URLSearchParams(location.search);
const KEEP = 100;  // entries kept in each demoStats list
const stats = window.demoStats = { perf: null, perfHistory: [], errors: [], logs: [], onsets: 0, contextLost: 0, visualizer: null, hops: 0 };
const keep = (list, item) => { list.push(item); if (list.length > KEEP) list.shift(); };
window.demoProgress = 0;

// ?clock=manual: nothing advances by itself; demoAdvance(n) runs n frames of exactly 1/60 s while the
// runtime is asking for frames, so a capture does not depend on how fast the machine is.
const manual = query.get("clock") === "manual";
const mclock = { ms: 0, pending: null };
const env = manual ? { raf: (cb) => { mclock.pending = cb; return 1; }, caf: () => { mclock.pending = null; }, now: () => mclock.ms } : {};
if (manual) {
  window.demoAdvance = (n) => {
    for (let i = 0; i < n && mclock.pending; i++) {
      mclock.ms += 1000 / 60;
      const cb = mclock.pending;
      mclock.pending = null;
      cb(mclock.ms);
    }
  };
}
const wall = manual ? () => mclock.ms / 1000 : () => performance.now() / 1000;

const app = { manifest: null, track: null, transport: null, feed: null, audio: null, chooser: null, current: null, id: null, params: {}, defaults: {}, everReady: false, webgl2: false, playing: true, token: 0, began: false, slow: createSlowWatch(SLOW), lost: false, errorsSeen: new Set() };

function setProgress(p) {
  window.demoProgress = p;
  $("bar-full").style.width = `${100 * p}%`;
  $("loading-text").textContent = `Loading ${Math.round(100 * p)}%`;
}

function stageMessage(text) {
  $("message").textContent = text;
  $("message").hidden = text === "";
}

function webgl2Available() {
  const gl = document.createElement("canvas").getContext("webgl2");
  gl?.getExtension("WEBGL_lose_context")?.loseContext();
  return Boolean(gl);
}

function statusFor(entry) {
  const phone = matchMedia(PHONE_QUERY).matches ? ` ${PHONE_NOTE}` : "";
  const gl = app.webgl2 ? "" : " Most of these need WebGL2, which this browser does not have; Plotter and Isobar do not.";
  const slow = app.slow.slow ? ` ${SLOW_NOTE}` : "";
  return `${entry.name}: ${DESCRIPTIONS[entry.id]}${phone}${gl}${slow}`;
}

// A visualizer that cannot start: plain words for the visitor, the raw error for the console. The page
// is only "failed" while nothing has run.
function visualizerFailed(entry, error) {
  console.error(`${entry.name} could not start:`, error);
  const text = `${entry.name} could not start here. The others still work: pick one below.`;
  stageMessage(text);
  app.chooser.setStatus(text);
  $("loading").hidden = true;
  if (!app.everReady) window.demoFailed = text;
}

function onRuntimeMessage(entry, token) {
  return (m) => {
    if (token !== app.token) return;
    switch (m.type) {
      case "ready":
        $("loading").hidden = true;
        stageMessage("");
        app.everReady = true;
        setProgress(1);
        delete window.demoFailed;
        stats.visualizer = entry.id;
        app.chooser.setStatus(statusFor(entry));
        window.demoReady = true;
        break;
      case "perf": {
        stats.perf = m;
        keep(stats.perfHistory, m);
        const was = app.slow.slow;
        if (app.slow.step(m) !== was) app.chooser.setStatus(statusFor(entry));
        break;
      }
      case "onsetSeen": stats.onsets += 1; break;
      case "contextLost": stats.contextLost += 1; break;
      case "log": keep(stats.logs, m.text); console.log(`${entry.name}: ${m.text}`); break;
      case "error":
        keep(stats.errors, m);
        if (!app.errorsSeen.has(m.message)) { app.errorsSeen.add(m.message); console.error(`${entry.name}: ${m.message}${m.file ? ` (${m.file}:${m.line})` : ""}`); }
        if (m.fatal) visualizerFailed(entry, m.message);
        break;
      default: break;
    }
  };
}

function onContext(entry, token) {
  return (state) => {
    if (token !== app.token) return;
    if (state === "lost") stageMessage(`The graphics context for ${entry.name} was lost. It is being restored.`);
    else stageMessage("");
  };
}

async function show(id) {
  const entry = app.manifest.visualizers.find((v) => v.id === id);
  if (!entry) throw new Error(`no visualizer called ${id}`);
  const token = ++app.token;
  app.current?.close();
  app.current = null;
  app.id = id;
  app.slow.reset();
  stageMessage("");
  app.defaults = Object.fromEntries((entry.params ?? []).map((p) => [p.id, p.default]));
  app.params = { ...app.defaults };
  app.chooser.setCurrent(id, app.params);
  app.chooser.setStatus(`Starting ${entry.name}...`);
  stats.visualizer = null;
  try {
    const opened = await openVisualizer({
      entry, base, container: $("stage"), params: { ...app.params }, onMessage: onRuntimeMessage(entry, token), onContext: onContext(entry, token),
      quality: query.get("quality") ?? "auto", env,
      beforeFrame: () => {
        if (!app.began) { app.began = true; app.transport.start(); }  // the track begins at bar 1 with the first frame
        stats.hops += app.feed.pump((buf) => app.current?.rt.handleMessage(buf));
      },
    });
    if (token !== app.token) { opened.close(); return; }
    app.current = opened;
    const changed = Object.fromEntries(Object.entries(app.params).filter(([k, v]) => v !== app.defaults[k]));
    if (Object.keys(changed).length) opened.rt.handleMessage({ type: "params", changed });  // settings touched while it started
  } catch (err) {
    if (token === app.token) visualizerFailed(entry, err);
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
}

window.addEventListener("error", (e) => app.current?.rt.reportError(e.error ?? e.message));
window.addEventListener("unhandledrejection", (e) => app.current?.rt.reportError(e.reason));
document.addEventListener("visibilitychange", () => {
  if (!app.transport) return;
  if (document.hidden) { app.transport.freeze(); app.audio.hide(); } else { app.transport.thaw(); app.audio.show(); }
  app.current?.rt.handleMessage({ type: "visibility", visible: !document.hidden });
});
window.addEventListener("pagehide", () => { app.current?.close(); app.current = null; });
window.addEventListener("pageshow", (e) => { if (e.persisted && app.id && !app.current) show(app.id); });  // back/forward cache

main().catch((err) => {
  console.error("The demo could not start:", err);
  const text = "The demo could not start here.";
  $("loading").hidden = true;
  stageMessage(text);
  window.demoFailed = text;
});
