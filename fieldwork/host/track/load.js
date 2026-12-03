// Renders the demo track a bar at a time, giving the page a turn between bars so it can draw a
// progress bar. A timer yields, not an animation frame: a tab opened in the background gets none.

import { TrackRenderer } from "./synth.js";

export async function loadTrack(onProgress) {
  const r = new TrackRenderer();
  const turn = () => new Promise((resolve) => setTimeout(resolve, 0));
  while (!r.done) {
    r.step();
    onProgress(r.bar / r.bars);
    await turn();
  }
  return { left: r.left, right: r.right, sampleRate: r.sr, length: r.length };
}
