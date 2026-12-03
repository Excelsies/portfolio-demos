// Runs the host's own runtime (fieldwork/sdk/runtime.js, unmodified) in Node with a manual clock
// and a stand-in visualizer, feeding it the analysis of the demo track exactly as the page does.
// The stand-in's frame(audio, time) is whatever the test wants to watch, so a module's pure logic
// sees what it would see in the page: the runtime's onset latch, the decoded frame, the clock.

import { createRuntime } from "../../../fieldwork/sdk/runtime.js";
import { Transport } from "../../../fieldwork/host/clock.js";
import { createFeed } from "../../../fieldwork/host/feed.js";

// track: {left, right, sampleRate, length}. Returns the runtime's messages when done.
export async function simulate({ track, seconds, fps = 60, params = {}, onFrame, renderer = "2d" }) {
  let nowMs = 0, pending = null;
  const messages = [];
  const transport = new Transport({ sampleRate: track.sampleRate, hop: 512, loopSamples: track.length, now: () => nowMs / 1000 });
  const feed = createFeed({ track, transport });
  const rt = createRuntime({
    port: { postMessage: (m) => messages.push(m) },
    init: { params, quality: "high", maxDpr: 1, reduceFlashing: true, visible: true },
    manifest: { id: "sim", name: "sim", renderer, entry: "sim.js", params: [] },
    base: "http://sim.invalid/", canvas: { width: 1, height: 1 }, cssSize: { width: 960, height: 540 },
    loadEntry: async () => ({ default: (ctx) => ({ frame: (audio, time) => onFrame(audio, time, ctx) }) }),
    createContext: async () => ({ ctx2d: {}, gl: null, gpu: null, three: null }),
    raf: (cb) => { pending = cb; return 1; }, caf: () => { pending = null; },
    now: () => nowMs, devicePixelRatio: () => 1, fetch: async () => { throw new Error("no network in the simulation"); },
  });
  await rt.start();
  const frames = Math.round(seconds * fps);
  for (let k = 0; k < frames; k++) {
    nowMs += 1000 / fps;
    feed.pump((buf) => rt.handleMessage(buf));
    const cb = pending; pending = null;
    if (!cb) throw new Error("the runtime stopped asking for frames");
    cb(nowMs);
  }
  return { messages, feed, rt };
}
