// Arithmetic the synth needs, built from + - * / and sqrt only. IEEE-754 makes those exact and
// the same in every JavaScript engine, so the track is the same samples everywhere. (Math.sin,
// Math.exp and Math.tanh are allowed to differ in the last bit between engines.)

const TWO_PI = 6.283185307179586;

// sin(2 pi p) for any p, odd Taylor polynomial of degree 15 on [-1/4, 1/4] turns after folding.
export function sinTurns(p) {
  let x = p - Math.floor(p);            // [0, 1)
  if (x > 0.5) x -= 1;                  // (-0.5, 0.5]
  if (x > 0.25) x = 0.5 - x; else if (x < -0.25) x = -0.5 - x;  // sin(pi - a) = sin(a)
  const a = x * TWO_PI, a2 = a * a;
  return a * (1 + a2 * (-1 / 6 + a2 * (1 / 120 + a2 * (-1 / 5040 + a2 * (1 / 362880 + a2 * (-1 / 39916800 + a2 * (1 / 6227020800 + a2 * (-1 / 1307674368000))))))));
}

export function cosTurns(p) { return sinTurns(p + 0.25); }

// e^x for |x| up to about 60: argument scaled by 1/1024, Taylor to degree 9, squared ten times.
export function exp(x) {
  if (x < -700) return 0;
  const r = x / 1024;
  let y = 1 + r * (1 + r / 2 * (1 + r / 3 * (1 + r / 4 * (1 + r / 5 * (1 + r / 6 * (1 + r / 7 * (1 + r / 8 * (1 + r / 9))))))));
  for (let i = 0; i < 10; i++) y *= y;
  return y;
}

// A tanh-shaped soft clip: the rational form x (27 + x^2) / (27 + 9 x^2), flat beyond |x| = 3.
export function softClip(x) {
  if (x >= 3) return 1;
  if (x <= -3) return -1;
  const x2 = x * x;
  return (x * (27 + x2)) / (27 + 9 * x2);
}

// A seeded integer noise generator (xorshift32) returning floats in [-1, 1).
export function noise(seed) {
  let s = (seed | 0) || 0x9e3779b9;
  return () => {
    s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
    return (s >>> 0) / 2147483648 - 1;
  };
}
