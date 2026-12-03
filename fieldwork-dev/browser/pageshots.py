"""Whole-page screenshots as a visitor sees the page in its frame (for looking at, not for the media folder).
    python pageshots.py OUT_DIR [--display :191]
Eight shots (960x600 and 390x844, dark and light, Chladni and Plotter), one with WebGL2 missing (headless
Firefox) and one with a fatal visualizer error in the status line (a scratch copy of the served folder in which
Plotter's frame() throws; the committed files are not touched).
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


def page(url, name, size, scheme=0, disp=display, wait=6, ready=True):
    with Firefox(display=disp, prefs={"layout.css.prefers-color-scheme.content-override": scheme}) as b:
        b.command("browsingContext.setViewport", {"context": b.context, "viewport": {"width": size[0], "height": size[1]}})
        b.goto(url)
        if ready:
            b.wait_for("window.demoReady === true || typeof window.demoFailed === 'string'", timeout=90)
        b.pump(wait)
        b.screenshot(out / name)


for viz in ("chladni", "plotter"):
    for size in ((960, 600), (390, 844)):
        for scheme, label in ((0, "dark"), (1, "light")):
            page(f"http://127.0.0.1:8191/fieldwork/index.html?viz={viz}", f"{viz}-{size[0]}x{size[1]}-{label}.png", size, scheme)
page("http://127.0.0.1:8191/fieldwork/index.html", "no-webgl2-960x600-dark.png", (960, 600), 0, disp=None)

tmp = Path(tempfile.mkdtemp(prefix="fieldwork-scratch-"))
shutil.copytree(ROOT / "fieldwork", tmp / "fieldwork")
plotter = tmp / "fieldwork/pkg/src/plotter.js"
plotter.write_text(plotter.read_text().replace("    frame(audio, time) {", "    frame(audio, time) {\n      throw new Error('scratch copy: thrown inside the module');", 1))
server = subprocess.Popen([sys.executable, "-m", "http.server", "8195", "--bind", "127.0.0.1", "--directory", str(tmp)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
try:
    time.sleep(1)
    page("http://127.0.0.1:8195/fieldwork/index.html?viz=plotter", "fatal-error-960x600-dark.png", (960, 600), 0, ready=False, wait=4)
finally:
    server.terminate(); server.wait(timeout=10); shutil.rmtree(tmp, ignore_errors=True)
print("ok")
