"""Does each visualizer react to the track? Manual clock, so two runs are frame for frame identical
until they differ. Run A plays on through a stretch of the groove (counting the onsets the runtime
delivers); run B presses Pause at the same frame, so the same stretch is silence. The two pictures
must differ.

    python test_react.py --viz chladni [--display :191] [--base http://127.0.0.1:8191] [--before 500] [--span 30]
Prints one JSON line; exit status 1 on failure.
"""

import base64
import json
import sys

from firefox import Firefox
from images import change, load


def run_one(base, viz, display, before, span, pause):
    with Firefox(display=display) as b:
        b.command("browsingContext.setViewport", {"context": b.context, "viewport": {"width": 960, "height": 620}})
        b.goto(f"{base}/fieldwork/index.html?viz={viz}&quality=high&clock=manual")
        b.wait_for("typeof window.demoAdvance === 'function'", timeout=60)
        for _ in range(400):  # demoAdvance only moves the clock while the runtime is asking for frames
            b.js("window.demoAdvance(1)")
            if b.js("window.demoReady === true"):
                break
            b.pump(0.1)
        done = 0
        while done < before:
            n = min(60, before - done)
            b.js(f"window.demoAdvance({n})")
            done += n
        if pause:
            b.js("document.getElementById('play').click()")
        onsets = b.js("window.demoStats.onsets")
        b.js(f"window.demoAdvance({span})")
        b.js("new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))")
        b.pump(0.3)
        rect = b.js("(() => { const r = document.querySelector('#stage canvas').getBoundingClientRect(); return {x: r.x, y: r.y, width: r.width, height: r.height}; })()")
        png = base64.b64decode(b.command("browsingContext.captureScreenshot", {"context": b.context, "origin": "viewport", "clip": {"type": "box", **rect}})["data"])
        return load(png), b.js("window.demoStats.onsets") - onsets


def main():
    a = sys.argv[1:]
    opt = lambda k, d=None: a[a.index(k) + 1] if k in a else d
    viz, base, display = opt("--viz"), opt("--base", "http://127.0.0.1:8191"), opt("--display")
    before, span = int(opt("--before", 500)), int(opt("--span", 120))
    played, onsets = run_one(base, viz, display, before, span, False)
    silent, _ = run_one(base, viz, display, before, span, True)
    again, _ = run_one(base, viz, display, before, span, False)
    d, d0 = change(played, silent), change(played, again)  # d0: the same run twice, how much runs differ by themselves
    print(json.dumps({"viz": viz, "onsetsInSpan": onsets, "differenceFromSilence": round(d, 3), "differenceBetweenIdenticalRuns": round(d0, 3)}))
    ok = onsets >= 1 and d0 < 0.01 and d > 0.05  # identical runs must be identical
    if not ok:
        print("FAIL: onsets", onsets, "difference", d, "between identical runs", d0)
    sys.exit(0 if ok else 1)


main()
