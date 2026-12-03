// Moves analysis frames from the track to the visualizer: for every hop the transport says is
// due, analyze it and hand the encoded frame to the runtime.

import { Analyzer, HOP } from "./analysis/analyzer.js";
import { createFrameEncoder } from "./encode.js";

export function createFeed({ track, transport }) {
  const analyzer = new Analyzer(track.sampleRate);
  const encoder = createFrameEncoder();
  const zeros = new Float32Array(HOP);
  return {
    // Analyze every due hop and deliver it to `deliver(buffer)`. Returns how many ran.
    pump(deliver) {
      let n = 0;
      for (let h = transport.next(); h; h = transport.next()) {
        const l = h.silent ? zeros : track.left.subarray(h.offset, h.offset + HOP);
        const r = h.silent ? zeros : track.right.subarray(h.offset, h.offset + HOP);
        deliver(encoder.encode(analyzer.process(l, r)));
        n += 1;
      }
      return n;
    },
  };
}
