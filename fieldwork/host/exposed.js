// What the chooser offers, as data. Parameters come from the package's manifest; this says which
// three of each visualizer's parameters are shown, which option values are left out (the ones that
// draw on a transparent canvas, which in a page would only show black), and the words under the chooser.

export const EXPOSED = {
  chladni: ["palette", "grains", "hop"],
  murmuration: ["sky", "flock", "falcon"],
  plotter: ["grid", "paper", "inks"],
  misregister: ["palette", "paper", "misregister"],
  soapfilm: ["light", "backdrop", "swirl"],
  miura: ["paper", "pleat", "shadows"],
  isobar: ["chart", "barbs", "labels"],
  kelir: ["screen", "cast", "lace"],
};

export const HIDDEN_OPTIONS = ["none"];

// What each one is and what the music does to it, shown under the chooser.
export const DESCRIPTIONS = {
  chladni: "Sand on a ringing brass plate settles into the standing-wave figure of each note. Kicks and snares make the sand hop, and hats make it fizz.",
  murmuration: "Thousands of starlings wheel as one silhouette over a dusk sky. Bass squeezes the flock dark and dense, and strong hits send a falcon diving through it.",
  plotter: "A pen plotter draws one decaying harmonograph per four-bar phrase on blueprint paper. The harmony picks the shape, and the beat and the loudness steer the pen.",
  misregister: "A risograph poster of halftone shapes on a Swiss grid, one shape for each pitch class. Chords swell the shapes, every hit knocks the colored plates out of register, and every eight bars the layout slides.",
  soapfilm: "A draining soap film in thin-film interference colors. Bass slides the color bands, hits shoot plumes up from the bottom edge, and the film is dipped fresh every 16 bars.",
  miura: "One sheet of folded paper fills the screen under a low raking light. Bass folds it deeper, and each hit sends a fold wave across it.",
  isobar: "A live weather chart of pressure systems, fronts and wind barbs. Heavy bass deepens the lows, kicks snap their rings inward, and a strong bass hit can start a new low.",
  kelir: "Shadow-puppet theater on a lamp-lit cotton screen. Each hit makes a puppet lunge at the screen and its shadow snap sharp, and a long silence sends the puppets away until the next hit.",
};

// Visualizers that need WebGL2 are the ones whose manifest renderer is not "2d".
export const needsWebGL2 = (entry) => entry.renderer !== "2d";

// Slow means under this many frames a second in this many consecutive runtime reports (about a second apiece).
export const SLOW = { fps: 30, reports: 2 };
export const SLOW_NOTE = "Running slowly on this device.";

export const PHONE_NOTE = "Heavy on a phone; Plotter and Isobar are the light ones.";
export const PHONE_QUERY = "(max-width: 700px) and (pointer: coarse)";
