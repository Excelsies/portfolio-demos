// Runs one visualizer in the page: the host's own runtime (sdk/runtime.js, unmodified) wired to
// this document the way the host's sdk.js wires it, minus the parent-window handshake. Each
// visualizer gets a new canvas, because a canvas keeps the type of its first context.

import { createRuntime } from "../sdk/runtime.js";
import { createRendererContext } from "../sdk/renderer.js";

const defaults = {
  raf: (cb) => requestAnimationFrame(cb),
  caf: (id) => cancelAnimationFrame(id),
  now: () => performance.now(),
};

// entry: the manifest entry; base: absolute URL of the package folder (ends in "/");
// params: starting parameter values; onMessage: the runtime's messages (ready, error, perf, log, ...);
// beforeFrame: called once before each runtime tick (the page feeds analysis frames there).
export async function openVisualizer({ entry, base, container, params = {}, onMessage, beforeFrame, env = {}, quality = "auto" }) {
  const { raf, caf, now } = { ...defaults, ...env };
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  container.appendChild(canvas);
  const cssSize = { width: canvas.clientWidth || container.clientWidth || 1, height: canvas.clientHeight || container.clientHeight || 1 };
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const rt = createRuntime({
    port: { postMessage: (m) => onMessage(m) },
    init: { params, quality, maxDpr: 2, reduceFlashing: true, visible: !document.hidden },
    manifest: entry,
    base,
    canvas,
    cssSize,
    loadEntry: () => import(new URL(entry.entry, base).href),
    createContext: (kind, c) => createRendererContext(kind, c, { importThree: () => import("three"), fallback: entry.fallback, depth: entry.depth }),
    raf: (cb) => raf((ts) => { beforeFrame?.(ts); cb(ts); }),
    caf,
    now,
    devicePixelRatio: () => window.devicePixelRatio || 1,
    fetch: (url) => fetch(url),
    createImageBitmap: (b) => createImageBitmap(b),
    reduceMotion: () => motion.matches,
  });

  const onLost = (e) => { e.preventDefault(); rt.contextLost(); };
  const onRestored = () => void rt.contextRestored();
  canvas.addEventListener("webglcontextlost", onLost);
  canvas.addEventListener("webglcontextrestored", onRestored);
  const observer = new ResizeObserver((entries) => {
    const r = entries[entries.length - 1].contentRect;
    rt.setCssSize(r.width, r.height);
  });
  observer.observe(canvas);
  let watching = true;
  const watchDpr = () => matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`).addEventListener("change", () => {
    if (!watching) return;
    rt.dprChanged();
    watchDpr();
  }, { once: true });
  watchDpr();

  await rt.start();
  return {
    rt,
    canvas,
    // Stop and remove it, and release its WebGL context at once so switching never runs into the
    // browser's limit on live contexts.
    close() {
      watching = false;
      observer.disconnect();
      canvas.removeEventListener("webglcontextlost", onLost);
      canvas.removeEventListener("webglcontextrestored", onRestored);
      rt.handleMessage({ type: "dispose" });
      const gl = entry.renderer === "2d" ? null : canvas.getContext("webgl2");
      gl?.getExtension("WEBGL_lose_context")?.loseContext();
      canvas.remove();
    },
  };
}
