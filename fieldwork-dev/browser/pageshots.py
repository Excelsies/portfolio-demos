"""Whole-page screenshots as a visitor sees the page in its frame (for looking at, not for the media folder).
    python pageshots.py OUT_DIR [--display :191]
Files: Chladni and Plotter at 960x600 and 390x844 in dark and light (8); Chladni dark and Plotter light at 320x640
(2); the selected button hovered in both schemes (2); WebGL2 missing, headless Firefox (1); a visualizer that fails
to start as the first one and as a later one, from a scratch copy of the served folder in which Plotter's frame()
throws, the committed files untouched (2).
"""
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

from firefox import Firefox

out = Path(sys.argv[1]); out.mkdir(parents=True, exist_ok=True)
display = sys.argv[sys.argv.index("--display") + 1] if "--display" in sys.argv else ":191"
ROOT = Path(__file__).resolve().parents[2]
LIVE = "http://127.0.0.1:8191/fieldwork/index.html"


def page(url, name, size, scheme=0, disp=display, wait=6, ready=True, act=None):
    with Firefox(display=disp, prefs={"layout.css.prefers-color-scheme.content-override": scheme}) as b:
        b.command("browsingContext.setViewport", {"context": b.context, "viewport": {"width": size[0], "height": size[1]}})
        b.goto(url)
        if ready:
            b.wait_for("window.demoReady === true || typeof window.demoFailed === 'string'", timeout=90)
        if act:
            act(b)
        b.pump(wait)
        b.screenshot(out / name)


def hover_selected(b):
    box = b.js("(() => { const r = document.querySelector('#chooser [aria-pressed=true]').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()")
    b.command("input.performActions", {"context": b.context, "actions": [{"type": "pointer", "id": "m", "parameters": {"pointerType": "mouse"}, "actions": [{"type": "pointerMove", "x": int(box[0]), "y": int(box[1])}]}]})


for viz in ("chladni", "plotter"):
    for size in ((960, 600), (390, 844)):
        for scheme, label in ((0, "dark"), (1, "light")):
            page(f"{LIVE}?viz={viz}", f"{viz}-{size[0]}x{size[1]}-{label}.png", size, scheme)
page(f"{LIVE}?viz=chladni", "chladni-320x640-dark.png", (320, 640), 0)
page(f"{LIVE}?viz=plotter", "plotter-320x640-light.png", (320, 640), 1)
for scheme, label in ((0, "dark"), (1, "light")):
    page(f"{LIVE}?viz=chladni", f"selected-hover-960x600-{label}.png", (960, 600), scheme, act=hover_selected)
page(LIVE, "no-webgl2-960x600-dark.png", (960, 600), 0, disp=None)

tmp = Path(tempfile.mkdtemp(prefix="fieldwork-scratch-"))
shutil.copytree(ROOT / "fieldwork", tmp / "fieldwork")
plotter = tmp / "fieldwork/pkg/src/plotter.js"
plotter.write_text(plotter.read_text().replace("    frame(audio, time) {", "    frame(audio, time) {\n      throw new Error('scratch copy: thrown inside the module');", 1))
server = subprocess.Popen([sys.executable, "-m", "http.server", "8195", "--bind", "127.0.0.1", "--directory", str(tmp)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
try:
    time.sleep(1)
    scratch = "http://127.0.0.1:8195/fieldwork/index.html"
    page(f"{scratch}?viz=plotter", "failed-first-960x600-dark.png", (960, 600), 0, ready=False, wait=4)

    def later(b):
        b.js("document.querySelector('[data-id=plotter]').click()")
        b.wait_for("!document.getElementById('message').hidden", timeout=30)

    page(f"{scratch}?viz=isobar", "failed-later-960x600-dark.png", (960, 600), 0, act=later, wait=2)
finally:
    server.terminate(); server.wait(timeout=10); shutil.rmtree(tmp, ignore_errors=True)
print("ok")
