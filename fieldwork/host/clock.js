// The transport: which hops of the track are due now, and where in the track each one reads.
//
// Analysis time A = clock() - epoch, in seconds, advances with whichever clock is in use (the
// wall clock, the audio clock, or a manual one for captures). A hop is due when A has passed
// its end: hop h ends at (h + 1) * hop / sampleRate. The track position advances one hop for
// every hop fed while playing and stands still while paused (the analyzer is then fed silence).
//
//   const t = new Transport({ sampleRate, hop, loopSamples, now });
//   for (let h = t.next(); h; h = t.next()) analyze(h.silent ? zeros : track.subarray(h.offset, h.offset + hop));

const SHED_KEEP = 4;  // hops kept after a stall: they refill the analyzer's 2048-sample window
// Every due hop is analyzed (the track is known and a hop costs well under a millisecond) unless the
// stall lasted this many seconds, which means the page was away rather than slow.
export const STALL_SECONDS = 2;

export class Transport {
  constructor({ sampleRate, hop, loopSamples, now, maxBehind = Math.ceil((STALL_SECONDS * sampleRate) / hop) }) {
    if (loopSamples % hop !== 0) throw new RangeError("the loop must hold a whole number of hops");
    Object.assign(this, { sampleRate, hop, loopSamples, maxBehind });
    this.hopSeconds = hop / sampleRate;
    this.hopsFed = 0;
    this.trackPos = 0;
    this.playing = true;
    this.skipped = 0;
    this.clock = now;
    this.epoch = now();
  }

  // Seconds of analysis time.
  time() { return this.frozenAt ?? this.clock() - this.epoch; }

  // Take another clock without moving analysis time.
  useClock(now) {
    const a = this.time();
    this.clock = now;
    this.epoch = now() - a;
  }

  setPlaying(playing) { this.playing = playing; }

  // Analysis time stands still between freeze() and thaw() (a hidden tab).
  freeze() { if (this.frozenAt === undefined) this.frozenAt = this.time(); }
  thaw() {
    if (this.frozenAt === undefined) return;
    this.epoch = this.clock() - this.frozenAt;
    this.frozenAt = undefined;
  }

  // Analysis time and the track position begin here (the first frame of the first visualizer).
  start() {
    this.hopsFed = 0;
    this.trackPos = 0;
    this.skipped = 0;
    this.frozenAt = undefined;
    this.epoch = this.clock();
  }

  // The next due hop as {index, offset, silent}, or null. A stall of more than maxBehind hops
  // is followed as the host does: the older hops are dropped and the newest few analyzed.
  next() {
    const now = this.time();
    if (!Number.isFinite(now)) throw new RangeError(`the clock gave ${now}`);
    let due = Math.floor((now * this.sampleRate) / this.hop) - this.hopsFed;
    if (due > this.maxBehind) {
      const skip = due - SHED_KEEP;
      this.hopsFed += skip;
      if (this.playing) this.trackPos = (this.trackPos + skip * this.hop) % this.loopSamples;
      this.skipped += skip;
      due = SHED_KEEP;
    }
    if (due <= 0) return null;
    const hop = { index: this.hopsFed, offset: this.trackPos, silent: !this.playing };
    this.hopsFed += 1;
    if (this.playing) this.trackPos = (this.trackPos + this.hop) % this.loopSamples;
    return hop;
  }

  // Where to start the audio so that it plays the track exactly under the analysis: on the first
  // hop boundary at least minLead seconds ahead. {hop, wait: seconds from now, offsetSamples}.
  scheduleAudio(minLead) {
    const hop = Math.floor((this.time() + minLead) / this.hopSeconds) + 1;
    const ahead = hop - this.hopsFed;
    const pos = this.playing ? (this.trackPos + ahead * this.hop) % this.loopSamples : this.trackPos;
    return { hop, wait: hop * this.hopSeconds - this.time(), offsetSamples: pos };
  }
}
