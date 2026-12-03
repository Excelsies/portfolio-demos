"""Cost of one frame of one visualizer, measured without the browser's frame pacing: the page's manual
clock runs N frames back to back and the WebGL pipeline is drained after them, so the time is the
work (script, driver, software rasterizer) and not the display's rhythm. Run it with `uptime` noted:
other load on the machine makes the figures upper bounds.

    python cost.py --browser firefox --display :191 --viz chladni [--size 960x582] [--quality high] [--base http://127.0.0.1:8191]
Prints one JSON line: milliseconds per frame (median of 5 runs of 40 frames) and the canvas size.
"""
import json
import statistics
import sys

from chromium import Chromium
from firefox import Firefox

DRAIN = "(() => { const c = document.querySelector('#stage canvas'); const gl = c.getContext('webgl2'); if (gl) { const px = new Uint8Array(4); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); } })()"


def cost(browser, base, viz, size, quality, display=None):
    ctx = Firefox(display=display) if browser == "firefox" else Chromium()
    with ctx as b:
        if browser == "firefox":
            b.command("browsingContext.setViewport", {"context": b.context, "viewport": {"width": size[0], "height": size[1]}, })
        else:
            b.set_viewport(*size)
        b.goto(f"{base}/fieldwork/index.html?viz={viz}&quality={quality}&clock=manual")
        b.wait_for("typeof window.demoAdvance === 'function'", timeout=120)
        for _ in range(400):
            b.js("window.demoAdvance(1)")
            if b.js("window.demoReady === true"):
                break
            b.pump(0.1)
        b.js("window.demoAdvance(60)"); b.js(DRAIN)
        runs = []
        for _ in range(5):
            runs.append(b.js(f"(() => {{ const t = performance.now(); window.demoAdvance(40); {DRAIN}; return (performance.now() - t) / 40; }})()", timeout=300))
        canvas = b.js("(() => { const c = document.querySelector('#stage canvas'); return [c.width, c.height, c.clientWidth, c.clientHeight]; })()")
        errors = b.js("window.demoStats.errors.length")
    return {"browser": browser, "viz": viz, "quality": quality, "canvas": canvas, "msPerFrame": round(statistics.median(runs), 1), "min": round(min(runs), 1), "max": round(max(runs), 1), "errors": errors}


if __name__ == "__main__":
    a = sys.argv[1:]
    opt = lambda k, d=None: a[a.index(k) + 1] if k in a else d
    size = tuple(int(x) for x in opt("--size", "960x582").split("x"))
    print(json.dumps(cost(opt("--browser", "firefox"), opt("--base", "http://127.0.0.1:8191"), opt("--viz", "chladni"), size, opt("--quality", "high"), opt("--display"))))
