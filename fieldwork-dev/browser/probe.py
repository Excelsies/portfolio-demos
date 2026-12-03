"""Open a page, wait for the frame's contract, and report what happened.

    python probe.py URL [--browser firefox|chromium] [--display :191] [--seconds 8] [--size 960x620]
Prints one JSON object: ready/failed, the page's own stats, console output, policy violations and
every request that left the page's origin. Firefox runs here; Chromium runs in the VM (its URL is
the one the guest uses, http://10.0.2.2:PORT/...).
"""

import json
import sys
import time

from chromium import Chromium
from firefox import Firefox

PRELOAD = "window.__violations = []; document.addEventListener('securitypolicyviolation', (e) => window.__violations.push(e.violatedDirective + ' ' + e.blockedURI));"
STATE = "({ready: window.demoReady === true, failed: window.demoFailed ?? null, progress: window.demoProgress, stats: window.demoStats ?? null, violations: window.__violations})"


def run(url: str, browser: str = "firefox", display: str | None = None, seconds: float = 8, size=None, prefs=None, ready_timeout: float = 180) -> dict:
    origin = "/".join(url.split("/")[:3])
    if browser == "firefox":
        ctx = Firefox(display=display, prefs=prefs)
    else:
        ctx = Chromium()
    with ctx as b:
        if browser == "firefox":
            b.command("script.addPreloadScript", {"functionDeclaration": f"() => {{ {PRELOAD} }}"})
            if size:
                b.command("browsingContext.setViewport", {"context": b.context, "viewport": {"width": size[0], "height": size[1]}})
        else:
            b.preload(PRELOAD)
            if size:
                b.set_viewport(*size)
        started = time.time()
        b.goto(url)
        b.wait_for("window.demoReady === true || typeof window.demoFailed === 'string'", timeout=ready_timeout)
        ready_after = time.time() - started
        b.pump(seconds)
        info = b.js(STATE)
        outside = [u for u in b.requests() if not u.startswith(origin) and not u.startswith(("about:", "data:"))]
        logs = b.logs()
        logs = [f"{l['level']}: {l['text']}" for l in logs] if browser == "firefox" else logs
        return {"readyAfterSeconds": round(ready_after, 2), **info, "outsideRequests": outside, "console": logs, "requestCount": len(b.requests())}


if __name__ == "__main__":
    a = sys.argv[1:]
    opt = lambda k, d=None: a[a.index(k) + 1] if k in a else d
    size = tuple(int(x) for x in opt("--size").split("x")) if opt("--size") else None
    print(json.dumps(run(a[0], opt("--browser", "firefox"), opt("--display"), float(opt("--seconds", 8)), size), indent=1))
