// The analyzer: one frame per hop of 512 samples, from a list of extractors run in the host's
// order. Translated from analyzer.py (src/tidalviz/analysis/analyzer.py), host commit 82a2345.
//
//   const an = new Analyzer(48000);
//   const frame = an.process(left512, right512);   // hostTime = samples fed / sampleRate
//
// The returned frame object is reused: its arrays are overwritten by the next call.

import { AnalysisContext, HOP } from "./context.js";
import { AutoGain, Bands, BassMidTreb, Centroid, Flux, Level, Spectrum, Waveform } from "./features.js";
import { Onset } from "./onset.js";
import { Tempo } from "./tempo.js";
import { N_BANDS, N_SCALARS, N_SPECTRUM } from "./util.js";

export { HOP };

export class Analyzer {
  constructor(sampleRate) {
    this.ctx = new AnalysisContext(sampleRate);
    this.extractors = [
      new Level(), new AutoGain(this.ctx), new Waveform(), new Spectrum(), new Bands(this.ctx),
      new BassMidTreb(this.ctx), new Onset(this.ctx), new Tempo(this.ctx), new Centroid(), new Flux(),
    ];
    this.frame = {
      index: 0, sampleRate, hostTime: 0, onset: false, silent: true,
      scalars: new Float32Array(N_SCALARS), bands: new Float32Array(N_BANDS),
      spectrum: new Float32Array(N_SPECTRUM), waveform: null, left: null, right: null,
    };
    this.fed = 0;
  }

  process(left, right) {
    if (left.length !== HOP || right.length !== HOP) throw new RangeError(`a hop is ${HOP} samples per channel`);
    const { ctx, frame } = this;
    this.fed += HOP;
    const hostTime = this.fed / ctx.sampleRate;
    ctx.load(left, right, hostTime);
    frame.hostTime = hostTime;
    frame.index = ctx.index;
    for (const ex of this.extractors) ex.process(ctx, frame);
    ctx.index += 1;
    return frame;
  }
}
