// Number helpers that match the host's Python and numpy semantics.

// Python's round() and numpy.round: halves go to the even neighbor.
export function roundHalfEven(x) {
  const f = Math.floor(x), d = x - f;
  if (d < 0.5) return f;
  if (d > 0.5) return f + 1;
  return f % 2 === 0 ? f : f + 1;
}

// Python's float %: the result takes the sign of the divisor.
export function posMod(a, m) {
  const r = a % m;
  return r !== 0 && (r < 0) !== (m < 0) ? r + m : r;
}

// features.smoothing: the one-pole coefficient that reaches 63% of a step after tau seconds.
export function smoothing(dt, tau) {
  return 1 - Math.exp(-dt / tau);
}

export const SCALAR_NAMES = [
  "rms", "peak", "bass", "mid", "treb", "bassAtt", "midAtt", "trebAtt",
  "onsetStrength", "bpm", "beatPhase", "centroid", "flux", "onsetAge", "reserved14", "reserved15",
];
export const SCALAR_INDEX = Object.fromEntries(SCALAR_NAMES.map((n, i) => [n, i]));
export const N_SCALARS = 16, N_BANDS = 64, N_SPECTRUM = 1024, N_WAVEFORM = 2048;
