"""Stills and clips of one visualizer on the page's manual clock, so nothing depends on how fast the machine is.

    python capture.py still VIZ SECONDS OUT.png [--size 1600x900] [--param id=value ...] [--display :191]
    python capture.py clip  VIZ START_SECONDS DURATION OUT_DIR [--size 960x540] [--param ...]
The canvas is sized exactly (the viewport is the picture plus the controls strip), quality high, device pixel
ratio 1, and only the canvas is captured. A clip advances every 1/60 s frame and keeps every second one: 30 fps.
Prints the WebGL renderer that drew it.
"""
import base64
import json
import sys
from pathlib import Path

from firefox import Firefox

a = sys.argv[1:]
mode, viz = a[0], a[1]
opt = lambda k, d=None: a[a.index(k) + 1] if k in a else d
W, H = (int(x) for x in opt("--size", "1600x900" if mode == "still" else "960x540").split("x"))
params = [a[i + 1].split("=", 1) for i, x in enumerate(a) if x == "--param"]
RECT = "(() => { const r = document.querySelector('#stage canvas').getBoundingClientRect(); return {x: r.x, y: r.y, width: r.width, height: r.height}; })()"


def advance_to(b, frame, at):
    while at < frame:
        n = min(60, frame - at)
        b.js(f"window.demoAdvance({n})", timeout=600)
        at += n
    return at


def shot(b, path):
    b.js("new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))")
    box = b.js(RECT)  # the canvas is W x H; the strip above it may have a fractional height, so the box is rounded to whole pixels
    r = b.command("browsingContext.captureScreenshot", {"context": b.context, "origin": "viewport", "clip": {"type": "box", "x": round(box["x"]), "y": round(box["y"]), "width": W, "height": H}})
    Path(path).write_bytes(base64.b64decode(r["data"]))


with Firefox(display=opt("--display", ":191")) as b:
    b.command("browsingContext.setViewport", {"context": b.context, "viewport": {"width": W, "height": H + 150}})
    b.goto(f"http://127.0.0.1:8191/fieldwork/index.html?viz={viz}&quality=high&clock=manual")
    b.wait_for("typeof window.demoAdvance === 'function'", timeout=120)
    for _ in range(400):
        b.js("window.demoAdvance(1)")
        if b.js("window.demoReady === true"):
            break
        b.pump(0.1)
    controls = b.js("Math.round(document.getElementById('controls').getBoundingClientRect().height)")
    b.command("browsingContext.setViewport", {"context": b.context, "viewport": {"width": W, "height": H + controls}})
    b.pump(0.5)
    for pid, value in params:
        b.js(f"(() => {{ const e = document.getElementById('param-{pid}'); if (e.type === 'checkbox') e.checked = {json.dumps(value == 'true')}; else e.value = {json.dumps(value)}; e.dispatchEvent(new Event(e.type === 'range' ? 'input' : 'change', {{bubbles: true}})); }})()")
    b.js("window.demoAdvance(2)")
    size = b.js("(() => { const c = document.querySelector('#stage canvas'); return [c.width, c.height, c.clientWidth, c.clientHeight, window.devicePixelRatio]; })()")
    if size[:4] != [W, H, W, H] or size[4] != 1:
        sys.exit(f"canvas is {size}, wanted {W}x{H} at ratio 1")
    renderer = b.js("(() => { const g = document.createElement('canvas').getContext('webgl2'); const e = g && g.getExtension('WEBGL_debug_renderer_info'); return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'n/a'; })()")
    at = 2  # frames run since the first one: the track's clock started with that first frame
    if mode == "still":
        advance_to(b, round(float(a[2]) * 60), at)
        shot(b, a[3])
    else:
        out = Path(a[4]); out.mkdir(parents=True, exist_ok=True)
        at = advance_to(b, round(float(a[2]) * 60), at)
        for i in range(round(float(a[3]) * 30)):
            shot(b, out / f"{i:04d}.png")
            at = advance_to(b, at + 2, at)
    err = b.js("window.demoStats.errors.length")
    print(json.dumps({"viz": viz, "mode": mode, "renderer": renderer, "canvas": size, "errors": err}))
