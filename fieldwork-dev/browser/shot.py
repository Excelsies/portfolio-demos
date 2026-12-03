"""Open a page in Firefox, wait for demoReady, wait a while, save a screenshot.
    python shot.py URL OUT.png [--display :191] [--wait 8]
"""
import sys
from pathlib import Path
from firefox import Firefox

url, out = sys.argv[1], Path(sys.argv[2])
display = sys.argv[sys.argv.index("--display") + 1] if "--display" in sys.argv else None
wait = float(sys.argv[sys.argv.index("--wait") + 1]) if "--wait" in sys.argv else 8
with Firefox(display=display) as ff:
    ff.goto(url)
    ff.wait_for("window.demoReady === true || typeof window.demoFailed === 'string'")
    ff.pump(wait)
    ff.screenshot(out)
    print(ff.js("JSON.stringify({failed: window.demoFailed, perf: window.demoStats?.perf, errors: window.demoStats?.errors})"))
