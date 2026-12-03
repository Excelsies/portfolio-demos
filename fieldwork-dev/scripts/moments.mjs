// Where the demo track makes each visualizer do something visible (seconds on the manual clock, first pass),
// so a capture can pick its moment. node fieldwork-dev/scripts/moments.mjs
import { simulate } from "../test/lib/sim.js";
import { renderTrack } from "../../fieldwork/host/track/synth.js";
import { createStriker, STRIKE } from "../../fieldwork/pkg/src/lib/strike.js";
import { createPressure, stepPressure } from "../../fieldwork/pkg/src/isobar/pressure.js";
import { createParams, resolveParams } from "../../fieldwork/pkg/src/isobar/isobar-params.js";

const track = renderTrack(); track.length = track.left.length;
const striker = createStriker(), st = createPressure(16 / 9), prm = resolveParams({}, false, createParams());
const out = { strikes: [], strong: [], bassLed: [], lows: [] };
let ids = st.nextId;
await simulate({ track, seconds: 40, onFrame: (a, t) => {
  const s = a.hostTime;
  if (striker.step(a.onset, a.onsetStrength, t.now, true) === STRIKE) out.strikes.push(+s.toFixed(2));
  if (a.onset && a.onsetStrength > 0.6) out.strong.push(+s.toFixed(2));
  if (a.onset && a.onsetStrength > 0.25 && a.onsetStrength <= 0.6 && a.bassAtt >= a.midAtt) out.bassLed.push(+s.toFixed(2));
  stepPressure(st, a, t.dt, prm);
  if (st.nextId !== ids) { out.lows.push(+s.toFixed(2)); ids = st.nextId; }
} });
for (const [k, v] of Object.entries(out)) console.log(k, v.slice(0, 40).join(" "));
