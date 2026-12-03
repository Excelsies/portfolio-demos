"""Page behavior around starting, failing, switching and leaving (Firefox, headless: Plotter and Isobar need no WebGL2).
    python test_lifecycle.py --base http://127.0.0.1:8191
A scratch copy of the served folder, served on 8196, holds a Plotter whose frame() throws; the committed files are not touched.
"""
import base64
import json
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

from firefox import Firefox
from images import load

ROOT = Path(__file__).resolve().parents[2]
a = sys.argv[1:]
base = a[a.index("--base") + 1] if "--base" in a else "http://127.0.0.1:8191"
fails = []


def check(ok, what):
    if not ok:
        fails.append(what)


def ready(b):
    b.wait_for("window.demoReady === true || typeof window.demoFailed === 'string'", timeout=60)


def errors(b):
    return [f"{l['level']}: {l['text']}" for l in b.logs()]


# --- the track begins at bar 1 with the first frame, and a manual clock is reproducible
with Firefox() as b:
    b.goto(f"{base}/fieldwork/index.html?viz=isobar&clock=manual")
    b.wait_for("typeof window.demoAdvance === 'function'")
    for _ in range(400):
        b.js("window.demoAdvance(1)")
        if b.js("window.demoReady === true"):
            break
        b.pump(0.1)
    check(b.js("window.demoStats.hops") == 0, "the first frame must find the track at its start (no hop analyzed yet)")
    b.js("window.demoAdvance(60)")
    hops = b.js("window.demoStats.hops")
    check(hops == 93, f"60 frames of 1/60 s are 93 hops (1 s of the track), got {hops}")

# --- nothing stays registered when visualizers are switched; 20 switches
PRELOAD = """() => { window.__mq = 0; const A = MediaQueryList.prototype.addEventListener, R = MediaQueryList.prototype.removeEventListener;
  MediaQueryList.prototype.addEventListener = function (t, f, o) { window.__mq += 1; return A.call(this, t, f, o); };
  MediaQueryList.prototype.removeEventListener = function (t, f, o) { window.__mq -= 1; return R.call(this, t, f, o); }; }"""
with Firefox() as b:
    b.command("script.addPreloadScript", {"functionDeclaration": PRELOAD})
    b.goto(f"{base}/fieldwork/index.html?viz=plotter")
    ready(b)
    start = b.js("window.__mq")
    for i in range(20):
        target = "isobar" if i % 2 == 0 else "plotter"
        b.js(f"document.querySelector('[data-id={target}]').click()")
        b.wait_for(f"window.demoStats.visualizer === '{target}'", timeout=30)
    end = b.js("window.__mq")
    print(json.dumps({"mediaQueryListenersAtStart": start, "after20Switches": end, "canvases": b.js("document.querySelectorAll('#stage canvas').length")}))
    check(end <= start + 1, f"listeners grow with switches: {start} -> {end}")
    check(b.js("document.querySelectorAll('#stage canvas').length") == 1, "one canvas after 20 switches")
    # errors reaching the window are bounded in demoStats and reach the console
    b.js("for (let i = 0; i < 300; i++) window.dispatchEvent(new ErrorEvent('error', {error: new Error('probe ' + i)}))")
    b.pump(1)
    check(b.js("window.demoStats.errors.length") <= 100, "demoStats.errors is bounded")
    check(any("probe 299" in l for l in errors(b)), "a runtime error reaches the console")
    # back/forward cache: the page comes back running
    b.js("window.dispatchEvent(new PageTransitionEvent('pagehide', {persisted: true}))")
    check(b.js("document.querySelectorAll('#stage canvas').length") == 0, "pagehide closes the visualizer")
    b.js("window.dispatchEvent(new PageTransitionEvent('pageshow', {persisted: true}))")
    b.wait_for("document.querySelectorAll('#stage canvas').length === 1", timeout=20)

# --- layout: a short frame is scrolled, never clipped; every button's text fits at narrow widths; the checkbox row is one target
with Firefox() as b:
    b.command("browsingContext.setViewport", {"context": b.context, "viewport": {"width": 960, "height": 300}})
    b.goto(f"{base}/fieldwork/index.html?viz=isobar")
    ready(b)
    r = b.js("""(() => { const s = document.scrollingElement; s.scrollTo(0, s.scrollHeight); return {scrollable: s.scrollHeight > innerHeight, statusBottom: document.getElementById('status').getBoundingClientRect().bottom, h: innerHeight}; })()""")
    check(r["scrollable"] and r["statusBottom"] <= r["h"] + 1, f"a 300 px frame can be scrolled to the last control: {r}")
    for width in (320, 360, 390, 560):
        b.command("browsingContext.setViewport", {"context": b.context, "viewport": {"width": width, "height": 800}})
        b.pump(0.3)
        cut = b.js("""(() => { document.querySelectorAll('#chooser button').forEach((e) => e.setAttribute('aria-pressed', 'true'));
          return [...document.querySelectorAll('#transport button, #chooser button')].filter((e) => e.scrollWidth > e.clientWidth).map((e) => e.textContent + ' ' + e.scrollWidth + '>' + e.clientWidth); })()""")
        check(cut == [], f"text cut off at {width} px: {cut}")
        check(b.js("document.documentElement.scrollWidth") <= width, f"sideways overflow at {width} px")
# the checkbox row, on Isobar's own checkboxes
with Firefox() as b:
    b.command("browsingContext.setViewport", {"context": b.context, "viewport": {"width": 960, "height": 700}})
    b.goto(f"{base}/fieldwork/index.html?viz=isobar")
    ready(b)
    r = b.js("(() => { const l = document.querySelector('label.param.check'); const r = l.getBoundingClientRect(); const i = l.querySelector('input'); const before = i.checked; l.querySelector('span').click(); return {w: r.width, h: r.height, toggled: i.checked !== before}; })()")
    check(r["h"] >= 44 and r["w"] >= 44 and r["toggled"], f"checkbox and label are one 44 px target: {r}")

# --- a failing visualizer, from a scratch copy
tmp = Path(tempfile.mkdtemp(prefix="fieldwork-scratch-"))
shutil.copytree(ROOT / "fieldwork", tmp / "fieldwork")
f = tmp / "fieldwork/pkg/src/plotter.js"
f.write_text(f.read_text().replace("    frame(audio, time) {", "    frame(audio, time) {\n      throw new Error('scratch copy: raw failure text');", 1))
server = subprocess.Popen([sys.executable, "-m", "http.server", "8196", "--bind", "127.0.0.1", "--directory", str(tmp)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
try:
    time.sleep(1.2)
    scratch = "http://127.0.0.1:8196"
    # first visualizer fails: failed while nothing runs, then cleared when another runs
    with Firefox() as b:
        b.goto(f"{scratch}/fieldwork/index.html?viz=plotter")
        b.wait_for("typeof window.demoFailed === 'string'", timeout=30)
        msg = b.js("document.getElementById('message').textContent")
        check("Plotter could not start here" in msg and "others still work" in msg and "Error" not in msg and "scratch copy" not in msg, f"plain words on the stage: {msg!r}")
        check(any("raw failure text" in l for l in errors(b)), "the raw error is in the console")
        check(b.js("window.demoProgress") < 1, "progress is not 1 after a failure")
        b.js("document.querySelector('[data-id=isobar]').click()")
        b.wait_for("window.demoStats.visualizer === 'isobar'", timeout=30)
        check(b.js("window.demoFailed === undefined && document.getElementById('message').hidden"), "demoFailed and the stage message are cleared once another visualizer runs")
        # a later failure: said on the stage, not a failed page; a setting changed while it starts is applied afterwards
        b.js("document.querySelector('[data-id=plotter]').click()")
        b.wait_for("!document.getElementById('message').hidden", timeout=30)
        check(b.js("window.demoFailed === undefined"), "a later failure does not make the page failed")
    # a setting changed while a visualizer starts is applied once it is up
    with Firefox() as b:
        b.goto(f"{base}/fieldwork/index.html?viz=isobar")
        ready(b)
        b.js("document.querySelector('[data-id=plotter]').click(); const s = document.getElementById('param-paper'); s.value = 'cream'; s.dispatchEvent(new Event('change', {bubbles: true}));")
        b.wait_for("window.demoStats.visualizer === 'plotter'", timeout=30)
        b.pump(1)
        rect = b.js("(() => { const r = document.querySelector('#stage canvas').getBoundingClientRect(); return {x: r.x, y: r.y, width: r.width, height: r.height}; })()")
        shot = base64.b64decode(b.command("browsingContext.captureScreenshot", {"context": b.context, "origin": "viewport", "clip": {"type": "box", **rect}})["data"])
        brightness = float(load(shot).mean())
        check(brightness > 150, f"Plotter drew on cream paper (mean brightness {brightness:.0f}); blueprint paper would be dark")
finally:
    server.terminate(); server.wait(timeout=10); shutil.rmtree(tmp, ignore_errors=True)

for x in fails:
    print("FAIL", x)
sys.exit(1 if fails else 0)
