// The demo track as data: 120 BPM, 16 bars of 4 beats (32 s), four sections of four bars.
// A pattern is one string per bar of 16 steps (a step is a sixteenth note):
//   drums  "." nothing, "s" soft hit, "x" hit, "X" accent
//   toms   "." nothing, "L" or "R" a tom panned hard to that side
// A lead step names a note: R or P (the section's root or partner pitch class) and an octave
// offset, "R0", "P1", "R-1"; "." is nothing. A two-bar lead pattern repeats through the section.
//
// Replace this file to change the music; nothing else needs to know what is in it.

export const SAMPLE_RATE = 48000;
export const BPM = 120;
export const BEATS_PER_BAR = 4;
export const BARS = 16;
// Bars from this one on are silent: the rest that shows each visualizer's silence behavior.
export const REST_FROM_BAR = 15;

const REST = "................";
const every = (pattern, bars = 4) => Array.from({ length: bars }, () => pattern);
const lead = (line) => line.split(" ").map((s) => (s === "." ? null : s));
const LEAD_REST = lead(". . . . . . . . . . . . . . . .");

export const SECTIONS = [
  { // bars 1-4: a fifth; a soft kick, hats, the lead alone over the pad
    name: "dawn", root: 57, partner: 64, bassRoot: 33, padLevel: 1,
    kick: every("s...s...s...s..."), snare: every(REST), hat: every("..x...x...x...x."),
    bass: every(REST), tom: every(REST), crash: [false, false, false, false],
    lead: [lead("R0 . . . P0 . . . R1 . . . P1 . . ."), lead("R2 . P2 . R2 . P1 . R1 . . . P0 . . .")],
  },
  { // bars 5-8: a fourth; the full groove
    name: "groove", root: 62, partner: 67, bassRoot: 38, padLevel: 1,
    kick: every("x...x...x...x..."), snare: every("....x.......x..."), hat: every("..x...x...x...x."),
    bass: every("x.....x.x.....x."), tom: every(REST), crash: [false, false, false, false],
    lead: [lead("R1 . . P1 . . R2 . . P1 . . R1 . . ."), lead("P1 . R2 . P2 . R2 . P1 . R1 . P0 . . .")],
  },
  { // bars 9-12: a major third; a breakdown with a few panned drums and no kick
    name: "breakdown", root: 60, partner: 64, bassRoot: 36, padLevel: 1.2,
    kick: every(REST), snare: every(REST), hat: every(REST), bass: every(REST),
    tom: ["L...............", "........R.......", "....L.......R...", "L...R...L...R..."],
    crash: [false, false, false, false],
    lead: [lead("R1 . . . P1 . . . R2 . . . P2 . . ."), lead("P2 . R2 . P1 . R1 . P0 . . . R0 . . .")],
  },
  { // bars 13-16: a tritone; the loudest, an accent every 2 bars; the last bar is the rest
    name: "peak", root: 59, partner: 65, bassRoot: 35, padLevel: 1,
    kick: ["X...x...x...x...", "x...x...x...x..x", "X...x...x...x...", REST],
    snare: ["....x.......x...", "....x.......x..x", "....x.......x...", REST],
    hat: ["x.x.x.x.x.x.x.x.", "x.x.x.x.x.x.x.x.", "x.x.x.x.x.x.x.x.", REST],
    bass: ["x.....x.x.....x.", "x.....x.x.....x.", "x.....x.x.....x.", REST],
    tom: every(REST), crash: [true, false, true, false],
    lead: [lead("R2 . P2 . R2 . P1 . R1 . P1 . R2 . . ."), lead("P2 . . R2 . . P2 . R3 . . P2 . . R2 ."),
      lead("R2 . P2 . R3 . P2 . R2 . P1 . R1 . . ."), LEAD_REST],
  },
];
