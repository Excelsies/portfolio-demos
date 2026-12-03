"""Lose and restore a visualizer's WebGL context many times; time how long the picture takes to come back.
    python repeat_restore.py --browser firefox|chromium --viz chladni --times 20 [--base ...] [--display :191]
Prints one JSON line: seconds to a drawn picture for each cycle, and the cycles that never came back within 40 s.
"""
import base64
import json
import sys
import time

from chromium import Chromium
from firefox import Firefox
from images import load, spread

a = sys.argv[1:]
opt = lambda k, d=None: a[a.index(k) + 1] if k in a else d
browser, viz, times = opt("--browser", "firefox"), opt("--viz", "chladni"), int(opt("--times", 20))
base = opt("--base", "http://127.0.0.1:8191" if browser == "firefox" else "http://10.0.2.2:8191")
RECT = "(() => { const r = document.querySelector('#stage canvas').getBoundingClientRect(); return {x: r.x, y: r.y, width: r.width, height: r.height}; })()"


def shot(b):
    clip = b.js(RECT)
    if browser == "firefox":
        r = b.command("browsingContext.captureScreenshot", {"context": b.context, "origin": "viewport", "clip": {"type": "box", **clip}})
        return load(base64.b64decode(r["data"]))
    return load(base64.b64decode(b.command("Page.captureScreenshot", {"format": "png", "clip": {**clip, "scale": 1}})["data"]))


ctx = Firefox(display=opt("--display", ":191")) if browser == "firefox" else Chromium()
with ctx as b:
    if browser == "firefox":
        b.command("browsingContext.setViewport", {"context": b.context, "viewport": {"width": 960, "height": 620}})
    else:
        b.set_viewport(960, 620)
    b.goto(f"{base}/fieldwork/index.html?viz={viz}")
    b.wait_for("window.demoReady === true", timeout=240)
    b.pump(2)
    times_s, never = [], []
    for i in range(times):
        b.js("(() => { const c = document.querySelector('#stage canvas'); window.__lose = c.getContext('webgl2').getExtension('WEBGL_lose_context'); window.__lose.loseContext(); })()")
        b.pump(0.6)
        t0 = time.time()
        b.js("window.__lose.restoreContext()")
        back = None
        while time.time() - t0 < 40:
            b.pump(0.25)
            if spread(shot(b)) >= 4:
                back = round(time.time() - t0, 2)
                break
        (times_s.append(back) if back is not None else never.append(i))
    errors = b.js("window.demoStats.errors.length")
print(json.dumps({"browser": browser, "viz": viz, "cycles": times, "secondsToPicture": times_s, "neverBack": never, "errors": errors}))
