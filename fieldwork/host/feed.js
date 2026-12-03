// Moves analysis frames from the track to the visualizer: for every hop the transport says is
// due, analyze it and hand the encoded frame to the runtime.

import { Analyzer, HOP } from "./analysis/analyzer.js";
import { createFrameEncoder } from "./encode.js";

export function createFeed({ track, transport }) {
  const analyzer = new Analyzer(track.sampleRate);
  const encoder = createFrameEncoder();
  const zeros = new Float32Array(HOP);
  let last = null;
  return {
    analyzer,
    // The newest analysis frame (reused by the next pump), or null before the first.
    get frame() { return last; },
    // Analyze every due hop and deliver it to `deliver(buffer)`. Returns how many ran.
    pump(deliver) {
      let n = 0;
      for (let h = transport.next(); h; h = transport.next()) {
        const l = h.silent ? zeros : track.left.subarray(h.offset, h.offset + HOP);
        const r = h.silent ? zeros : track.right.subarray(h.offset, h.offset + HOP);
        last = analyzer.process(l, r);
        deliver(encoder.encode(last));
        n += 1;
      }
      return n;
    },
  };
}
