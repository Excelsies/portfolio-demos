// Writes fieldwork-dev/fixtures/track-reference.json.gz and track-sha256.json.
// The demo track, played twice in a row, is rendered here, the host application's own analyzer runs over it (its
// committed HEAD, via host_reference.py and the host's existing Python), and a compact reference
// is kept. Needs the host checkout; the tests do not.
//   node fieldwork-dev/scripts/make-reference.mjs
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { renderTrack } from "../../fieldwork/host/track/synth.js";
import { hostAnalyze, hostMissing } from "../test/lib/host.js";
import { passes } from "../test/lib/run.js";
import { BAND_EVERY } from "../test/lib/fixture.js";
import { N_BANDS } from "../../fieldwork/host/analysis/util.js";

const missing = hostMissing();
if (missing) { console.error(missing); process.exit(1); }
const t = renderTrack(), pcm = passes(t, 2), host = hostAnalyze(pcm.left, pcm.right);
const b64 = (a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString("base64");
const sha = (a) => createHash("sha256").update(Buffer.from(a.buffer, a.byteOffset, a.byteLength)).digest("hex");

const bands = new Float32Array(Math.ceil(host.hops / BAND_EVERY) * N_BANDS);
for (let k = 0; k * BAND_EVERY < host.hops; k++) bands.set(host.bands.subarray(k * BAND_EVERY * N_BANDS, (k * BAND_EVERY + 1) * N_BANDS), k * N_BANDS);

const fixture = {
  about: "The host application's analyzer run over the demo track (fieldwork/host/track). Scalars, flags and digests for every hop; bands for every 4th hop; the spectrum for every 75th.",
  hostCommit: host.meta.hostCommit, sampleRate: host.meta.sampleRate, hops: host.hops,
  bandEvery: BAND_EVERY, spectrumEvery: 75,
  scalars: b64(host.scalars), flags: b64(host.flags), digest: b64(host.digest), bands: b64(bands), spectrum: b64(host.spectrum),
};
mkdirSync(new URL("../fixtures/", import.meta.url), { recursive: true });
const gz = gzipSync(JSON.stringify(fixture), { level: 9 });
writeFileSync(new URL("../fixtures/track-reference.json.gz", import.meta.url), gz);
writeFileSync(new URL("../fixtures/track-sha256.json", import.meta.url), JSON.stringify({ about: "sha256 of the track's float32 samples, left and right", left: sha(t.left), right: sha(t.right) }, null, 2) + "\n");
console.log(`fixture ${gz.length} bytes, host ${host.meta.hostCommit}, ${host.hops} hops`);
