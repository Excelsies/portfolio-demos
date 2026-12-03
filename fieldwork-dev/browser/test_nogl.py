"""Where WebGL2 is missing (Firefox headless here has none): the page opens Plotter, marks the six that need WebGL2 as
unavailable with the reason in their names, says so in the status line, and Isobar still runs.
    python test_nogl.py --base http://127.0.0.1:8191
"""
import json
import sys

from firefox import Firefox

base = sys.argv[sys.argv.index("--base") + 1] if "--base" in sys.argv else "http://127.0.0.1:8191"
fails = []
with Firefox(display=None) as b:
    b.goto(f"{base}/fieldwork/index.html")
    b.wait_for("window.demoReady === true || typeof window.demoFailed === 'string'", timeout=60)
    r = b.js("""({gl2: !!document.createElement('canvas').getContext('webgl2'), ready: window.demoReady === true, viz: window.demoStats.visualizer,
      disabled: [...document.querySelectorAll('#chooser button[aria-disabled=true]')].map(e => e.dataset.id), labels: [...document.querySelectorAll('#chooser button[aria-disabled=true]')].map(e => document.getElementById(e.getAttribute('aria-describedby')).textContent + (e.tabIndex >= 0 ? '' : ' NOT FOCUSABLE')),
      status: document.getElementById('status').textContent})""")
    if r["gl2"]:
        fails.append("this Firefox has WebGL2, so the check proves nothing")
    if not r["ready"] or r["viz"] != "plotter":
        fails.append(f"expected Plotter ready, got {r}")
    if sorted(r["disabled"]) != sorted(["chladni", "murmuration", "misregister", "soapfilm", "miura", "kelir"]):
        fails.append(f"disabled: {r['disabled']}")
    if not all("WebGL2" in (l or "") and "NOT FOCUSABLE" not in l for l in r["labels"]):
        fails.append("a disabled button does not say why")
    if "WebGL2" not in r["status"]:
        fails.append(f"status does not mention WebGL2: {r['status']}")
    b.js("document.querySelector('[data-id=isobar]').click()")
    b.wait_for("window.demoStats.visualizer === 'isobar'", timeout=30)
    print(json.dumps(r))
for f in fails:
    print("FAIL", f)
sys.exit(1 if fails else 0)
