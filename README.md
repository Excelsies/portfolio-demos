# portfolio-demos

Unity WebGL builds that run inside project pages of my portfolio
(https://excelsies.github.io/portfolio/): The Labyrinth, the 3D model viewer
and Project RTSS. Each folder holds Unity's `Build/` output as built and a
small generated host page. The portfolio's own source lives in a separate
repository; this one only serves the builds beside it.

## Fieldwork

`fieldwork/` runs the eight Fieldwork music visualizers (a plug-in package for the Cosmic Peanut
visualizer app) in a plain static page that a project page shows in an iframe. There is no build
step and no dependency: the page serves ES modules as they are.

What runs, and where it comes from:

- The eight visualizer modules, their shaders and manifest (`pkg/`), seven files of the host's plugin
  SDK (`sdk/`) and three.js (`lib/three/`) are copied byte for byte from their
  sources at commits recorded in `fieldwork-dev/lock.json`, with a SHA-256 for every file.
  `python fieldwork-dev/scripts/assemble.py copy` re-copies them; `verify` (and `verify --sources`)
  checks them. Licenses: `NOTICES.txt` (written by `fieldwork-dev/scripts/notices.py`).
- `host/analysis/` is a JavaScript port of the host's audio analysis (spectrum, bands, bass/mid/treble,
  centroid, flux, onsets, tempo, beat phase), run in the page on the track's own samples, 512-sample
  hops. It matches the host's Python analyzer hop by hop at the host's own tolerance.
- `host/track/` synthesizes the demo track in the page: 48 kHz stereo, 120 BPM, 16 bars (32 s) with a
  2 s rest at the end. The score is one data file (`host/track/score.js`). Every sample comes from
  `+ - * /` and square root only, so the track is the same in every browser.
- The page starts silent. "Sound on" plays the track in sync with the picture; Pause stops the music
  and the visualizers show their silence behavior. Hiding the tab suspends both.

The page tells the frame it is in how loading is going through `window.demoProgress` (0 to 1),
`window.demoReady` and `window.demoFailed`, as the Unity host pages do. Its content-security policy
is a `<meta>` tag: same-origin scripts, styles and fetches only, no images, plus one hash that admits the
inline import map the visualizers' `import "three"` needs. The page carries no icon link, because it is shown
in a frame; opened as a top-level page it asks for `/favicon.ico` and the policy refuses it.

Test and capture hooks (not part of the page's controls): `?viz=<id>` opens that visualizer first,
`?quality=high|balanced|battery|auto` pins the runtime's quality, `?clock=manual` stops all clocks until
`window.demoAdvance(n)` runs n frames of 1/60 s, and `window.demoStats` holds the runtime's reports.

Limits:

- Six of the eight visualizers (all but Plotter and Isobar) need WebGL2. Where it is missing the page
  opens Plotter, marks the six as unavailable and says why.
- Cost per frame at a 960 x 445 canvas, quality `high`, in Chromium 156 with software WebGL (the worst
  case a visitor can have), measured with other load on the machine, so upper bounds: Plotter 0.2 ms,
  Isobar 0.5, Soapfilm 24, Misregister 35, Miura 37, Murmuration 39, Chladni 51, Kelir 75.
  The page shows "Running slowly on this device." under the chooser while the runtime's own reports
  stay under 30 frames a second for two reports in a row, and removes it when they recover (thresholds in
  `host/exposed.js`).
- The analysis keeps up with the track: every due 512-sample hop is analyzed (about 0.06 ms each in
  Node), up to a stall of 2 seconds. A longer stall means the page was away, and only the newest 4 hops
  are analyzed after it (`STALL_SECONDS` in `host/clock.js`).
- An error thrown inside a visualizer module is reported with that module's own file and line.
- Reduced flashing is always on. Reduced motion follows the system setting.
- The first start renders the 32-second track (about a second) before the first picture.

Stills and clips come from `bash fieldwork-dev/scripts/capture_all.sh stills|clips`, which drives the page
on its manual clock (1600 x 900 stills, 960 x 540 clips at 30 fps, quality high, device pixel ratio 1,
canvas only). `fieldwork-dev/scripts/moments.mjs` lists where the demo track makes each visualizer react.

This work uses ports 8191-8199 and displays :191-:199 only: the capture scripts take 8191 and :191, the test
suite 8194 and :194 (a port or display already in use is an error).

Tests live in `fieldwork-dev/` and run with `node --test fieldwork-dev/test/`. Browser tests drive
Firefox over WebDriver BiDi and the VM's Chromium over the DevTools protocol (skipped with a reason
when absent); the host comparison needs the host checkout and is skipped without it.
