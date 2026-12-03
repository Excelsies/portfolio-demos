"""Browser checks of the page itself: the frame's contract, the policy, that it draws, that it
survives losing its WebGL context.

    python test_page.py --browser firefox --base http://127.0.0.1:8191 --viz chladni [--display :191]
Prints one JSON object of measurements and one line per failed check; exit status 1 on any.
"""

import json
import sys
import time

from chromium import Chromium
from firefox import Firefox
from images import change, load, spread
from probe import PRELOAD
import base64


def shot(b, clip) -> bytes:
    if isinstance(b, Firefox):
        r = b.command("browsingContext.captureScreenshot", {"context": b.context, "origin": "viewport", "clip": {"type": "box", **clip}})
        return base64.b64decode(r["data"])
    return base64.b64decode(b.command("Page.captureScreenshot", {"format": "png", "clip": {**clip, "scale": 1}})["data"])


def check(browser: str, base: str, viz: str, display: str | None) -> tuple[dict, list[str]]:
    failures, out = [], {}
    url = f"{base}/fieldwork/index.html?viz={viz}"
    origin = "/".join(url.split("/")[:3])
    ctx = Firefox(display=display) if browser == "firefox" else Chromium()
    with ctx as b:
        if browser == "firefox":
            b.command("script.addPreloadScript", {"functionDeclaration": f"() => {{ {PRELOAD} }}"})
            b.command("browsingContext.setViewport", {"context": b.context, "viewport": {"width": 960, "height": 620}})
        else:
            b.preload(PRELOAD)
            b.set_viewport(960, 620)
        b.goto(url)
        b.wait_for("window.demoReady === true || typeof window.demoFailed === 'string'", timeout=240)
        out["ready"] = b.js("window.demoReady === true")
        if not out["ready"]:
            failures.append(f"not ready: {b.js('window.demoFailed')}")
            return out, failures
        if b.js("window.demoFailed !== undefined"):
            failures.append("demoFailed is set on a page that is ready")
        if b.js("window.demoProgress") != 1:
            failures.append("demoProgress did not reach 1")
        b.pump(3)
        out["visualizer"] = b.js("window.demoStats.visualizer")
        # a page opened as the top document asks for /favicon.ico, which the policy refuses; inside the site's frame nothing asks
        out["violations"] = [v for v in b.js("window.__violations") if not v.endswith("/favicon.ico")]
        out["outside"] = [u for u in b.requests() if not u.startswith(origin) and not u.startswith(("about:", "data:"))]
        out["errors"] = b.js("window.demoStats.errors")
        out["consoleProblems"] = [l for l in (b.logs() if browser == "chromium" else [f"{x['level']}: {x['text']}" for x in b.logs()]) if l.startswith(("error", "warning", "exception")) and "favicon.ico" not in l]
        if out["violations"]:
            failures.append(f"policy violations: {out['violations']}")
        if out["outside"]:
            failures.append(f"requests left the origin: {out['outside']}")
        if out["errors"] or out["consoleProblems"]:
            failures.append(f"errors: {out['errors']} {out['consoleProblems']}")
        rect = b.js("(() => { const r = document.querySelector('#stage canvas').getBoundingClientRect(); return {x: r.x, y: r.y, width: r.width, height: r.height}; })()")
        a = load(shot(b, rect))
        b.pump(2.0)
        c = load(shot(b, rect))
        out["spread"], out["change"] = round(spread(a), 2), round(change(a, c), 3)
        if out["spread"] < 4:
            failures.append(f"the canvas is nearly one flat color (spread {out['spread']})")
        if out["change"] < 0.05:  # Plotter adds a little ink at a time
            failures.append(f"the canvas does not change over 2 s (mean change {out['change']})")
        if viz in ("chladni", "misregister", "soapfilm", "kelir", "murmuration", "miura"):
            b.js("(() => { const c = document.querySelector('#stage canvas'); window.__lose = c.getContext('webgl2').getExtension('WEBGL_lose_context'); window.__lose.loseContext(); })()")
            b.pump(1.0)
            out["contextLostSeen"] = b.js("window.demoStats.contextLost")
            lost_text = b.js("document.getElementById('message').hidden ? '' : document.getElementById('message').textContent")
            if "graphics context" not in lost_text:
                failures.append(f"the stage does not say the context is lost: {lost_text!r}")
            b.js("window.__lose.restoreContext()")
            before = b.js("window.demoStats.perfHistory.length"), b.js("window.demoStats.perf?.fps")
            deadline = time.time() + 30  # software GL recompiles every shader after a restore
            while time.time() < deadline:
                b.pump(1.0)
                rect = b.js("(() => { const r = document.querySelector('#stage canvas').getBoundingClientRect(); return {x: r.x, y: r.y, width: r.width, height: r.height}; })()")
                if spread(load(shot(b, rect))) >= 4:
                    break
            rect = b.js("(() => { const r = document.querySelector('#stage canvas').getBoundingClientRect(); return {x: r.x, y: r.y, width: r.width, height: r.height}; })()")
            d, e = load(shot(b, rect)), None
            b.pump(1.5)
            e = load(shot(b, rect))
            out["afterRestore"] = {"spread": round(spread(d), 2), "change": round(change(d, e), 3)}
            if out["contextLostSeen"] != 1:
                failures.append(f"context loss reached the runtime {out['contextLostSeen']} times")
            if out["afterRestore"]["spread"] < 4 or out["afterRestore"]["change"] < 0.2:
                failures.append(f"the picture did not come back after the context was restored {out['afterRestore']}")
            if b.js("window.demoStats.errors.length"):
                failures.append(f"errors after restore: {b.js('window.demoStats.errors')}")
    return out, failures


if __name__ == "__main__":
    a = sys.argv[1:]
    opt = lambda k, d=None: a[a.index(k) + 1] if k in a else d
    out, failures = check(opt("--browser", "firefox"), opt("--base", "http://127.0.0.1:8191"), opt("--viz", "chladni"), opt("--display"))
    print(json.dumps(out))
    for f in failures:
        print("FAIL", f)
    sys.exit(1 if failures else 0)
