// Sound: off until enable() (which a click calls: browsers want a gesture). The track is played from
// an AudioBufferSourceNode started on a hop boundary of the analysis clock, so what is heard and what
// is analyzed are the same samples; while sound is on, the analysis clock is the audio clock less the
// output latency. Turning sound off hands the clock back to the wall clock at the same position.

const LEAD = 0.03;  // seconds of headroom when scheduling a start

export function createAudio({ track, transport, wallNow, makeContext = () => new AudioContext({ sampleRate: track.sampleRate }) }) {
  let ctx = null, buffer = null, source = null, on = false;
  const latency = () => ctx.outputLatency || ctx.baseLatency || 0;

  function start() {
    stop();
    const s = transport.scheduleAudio(LEAD + latency());
    source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.connect(ctx.destination);
    source.start(ctx.currentTime - latency() + s.wait, s.offsetSamples / track.sampleRate);
  }

  function stop() {
    if (!source) return;
    source.stop();
    source = null;
  }

  return {
    get on() { return on; },

    async enable() {
      if (on) return;
      if (!ctx) {
        ctx = makeContext();
        buffer = ctx.createBuffer(2, track.length, track.sampleRate);
        buffer.copyToChannel(track.left, 0);
        buffer.copyToChannel(track.right, 1);
      }
      await ctx.resume();
      transport.useClock(() => ctx.currentTime - latency());
      on = true;
      if (transport.playing) start();
    },

    async disable() {
      if (!on) return;
      on = false;
      stop();
      transport.useClock(wallNow);
      await ctx.suspend();
    },

    setPlaying(playing) {
      transport.setPlaying(playing);
      if (!on) return;
      if (playing) start(); else stop();
    },

    async hide() { if (on) await ctx.suspend(); },
    async show() { if (on) await ctx.resume(); },
  };
}
