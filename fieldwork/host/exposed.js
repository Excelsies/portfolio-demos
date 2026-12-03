// What the chooser offers, as data. Parameters come from the package's manifest; this says which
// three of each visualizer's parameters are shown and which option values are left out (the
// ones that draw on a transparent canvas, which in a page would only show black).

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

// Visualizers that need WebGL2 are the ones whose manifest renderer is not "2d".
export const needsWebGL2 = (entry) => entry.renderer !== "2d";

// Lines shown for a visualizer that is heavy where there is no graphics card (filled from
// fieldwork-dev measurements; empty means none).
// Measured in the VM's Chromium with software WebGL at 960x445, quality high: over 45 ms a frame.
export const HEAVY_NOTE = {
  chladni: "Needs a graphics card to run smoothly.",
  kelir: "Needs a graphics card to run smoothly.",
};

export const PHONE_NOTE = "Heavy on a phone; Plotter and Isobar are the light ones.";
export const PHONE_QUERY = "(max-width: 700px) and (pointer: coarse)";
