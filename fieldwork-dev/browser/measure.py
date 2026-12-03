"""Frame times of one visualizer in one browser at one size, from the runtime's own perf reports.

    python measure.py --browser firefox --display :191 --viz chladni --size 960x582 --quality high \
        --base http://127.0.0.1:8191
Run it only while no timing-sensitive suite or recorder is running. Prints one JSON line.
"""

import json
import statistics
import sys

from chromium import Chromium
from firefox import Firefox


def measure(browser, base, viz, size, quality, display=None, warm=5, window=12):
    url = f"{base}/fieldwork/index.html?viz={viz}&quality={quality}"
    ctx = Firefox(display=display) if browser == "firefox" else Chromium()
    with ctx as b:
        if browser == "firefox":
            b.command("browsingContext.setViewport", {"context": b.context, "viewport": {"width": size[0], "height": size[1]}})
        else:
            b.set_viewport(*size)
        b.goto(url)
        b.wait_for("window.demoReady === true || typeof window.demoFailed === 'string'", timeout=240)
        b.pump(warm)
        b.js("window.demoStats.perfHistory.length = 0")
        b.pump(window)
        r = b.js("({failed: window.demoFailed ?? null, canvas: (() => { const c = document.querySelector('#stage canvas'); return c && [c.width, c.height, c.clientWidth, c.clientHeight]; })(), history: window.demoStats.perfHistory.filter((p) => p.fps), errors: window.demoStats.errors})")
    h = r["history"]
    if not h:
        return {"browser": browser, "viz": viz, "failed": r["failed"], "errors": r["errors"]}
    return {
        "browser": browser, "viz": viz, "size": f"{size[0]}x{size[1]}", "quality": quality, "canvas": r["canvas"], "reports": len(h),
        "fps": round(statistics.median(p["fps"] for p in h), 1), "frameMsP50": round(statistics.median(p["frameMsP50"] for p in h), 1),
        "frameMsP99": round(max(p["frameMsP99"] for p in h), 1), "pluginMsP50": round(statistics.median(p["pluginMsP50"] for p in h), 2),
        "renderScale": round(statistics.median(p["renderScale"] for p in h), 2), "errors": len(r["errors"]),
    }


if __name__ == "__main__":
    a = sys.argv[1:]
    opt = lambda k, d=None: a[a.index(k) + 1] if k in a else d
    size = tuple(int(x) for x in opt("--size", "960x582").split("x"))
    print(json.dumps(measure(opt("--browser", "firefox"), opt("--base", "http://127.0.0.1:8191"), opt("--viz", "chladni"), size, opt("--quality", "high"), opt("--display"))))
