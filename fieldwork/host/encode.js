// Binary frame v1 (the host's docs/protocols.md section 1) written into one reusable buffer:
// 32-byte header, then scalars, bands, spectrum, waveform, left, right as little-endian float32.
// The runtime keeps the buffer it was handed until its next tick, so one buffer serves every hop.

import { N_BANDS, N_SCALARS, N_SPECTRUM, N_WAVEFORM } from "./analysis/util.js";

const MAGIC = 0x315a5654, VERSION = 1, HEADER = 32;
const FLAG_ONSET = 1, FLAG_SILENT = 2, FLAG_STEREO = 4;
export const FRAME_BYTES_STEREO = HEADER + 4 * (N_SCALARS + N_BANDS + N_SPECTRUM + 3 * N_WAVEFORM);

export function createFrameEncoder() {
  if (new Uint8Array(new Uint32Array([1]).buffer)[0] !== 1) throw new Error("the frame format is little endian; this machine is not");
  const buf = new ArrayBuffer(FRAME_BYTES_STEREO), dv = new DataView(buf);
  dv.setUint32(0, MAGIC, true);
  dv.setUint16(4, VERSION, true);
  dv.setUint16(24, N_BANDS, true);
  dv.setUint16(26, N_SPECTRUM, true);
  dv.setUint16(28, N_WAVEFORM, true);
  dv.setUint16(30, N_SCALARS, true);
  let off = HEADER;
  const take = (n) => { const a = new Float32Array(buf, off, n); off += 4 * n; return a; };
  const scalars = take(N_SCALARS), bands = take(N_BANDS), spectrum = take(N_SPECTRUM);
  const waveform = take(N_WAVEFORM), left = take(N_WAVEFORM), right = take(N_WAVEFORM);
  return {
    // frame: an analyzer frame (stereo). Returns the shared buffer.
    encode(frame) {
      dv.setUint16(6, (frame.onset ? FLAG_ONSET : 0) | (frame.silent ? FLAG_SILENT : 0) | FLAG_STEREO, true);
      dv.setUint32(8, frame.index, true);
      dv.setFloat32(12, frame.sampleRate, true);
      dv.setFloat64(16, frame.hostTime, true);
      scalars.set(frame.scalars); bands.set(frame.bands); spectrum.set(frame.spectrum);
      waveform.set(frame.waveform); left.set(frame.left); right.set(frame.right);
      return buf;
    },
  };
}
