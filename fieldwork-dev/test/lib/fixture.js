// The committed reference: what the host's analyzer made of the demo track (see make-reference.mjs).
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";

export const FIXTURE_URL = new URL("../../fixtures/track-reference.json.gz", import.meta.url);
export const BAND_EVERY = 4;

const f32 = (b64) => { const b = Buffer.from(b64, "base64"); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
const f64 = (b64) => { const b = Buffer.from(b64, "base64"); return new Float64Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
const u8 = (b64) => new Uint8Array(Buffer.from(b64, "base64"));

export function loadFixture() {
  const j = JSON.parse(gunzipSync(readFileSync(FIXTURE_URL)).toString("utf8"));
  return { ...j, scalars: f32(j.scalars), flags: u8(j.flags), digest: f64(j.digest), bands: f32(j.bands), spectrum: f32(j.spectrum) };
}
