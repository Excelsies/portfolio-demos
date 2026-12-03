"""Sound: no audio context exists before the Sound button is pressed; pressing it creates one that runs,
Pause stops the source, Sound off suspends the context. A preload script wraps AudioContext to see this.
    python test_sound.py --base http://127.0.0.1:8191 --display :191
"""
import json
import sys

from firefox import Firefox

PRELOAD = """() => { window.__ac = []; const Orig = window.AudioContext;
  window.AudioContext = function (...a) { const c = new Orig(...a); window.__ac.push(c); const s = c.createBufferSource.bind(c);
    c.__sources = []; c.createBufferSource = () => { const n = s(); n.__started = false; const st = n.start.bind(n); n.start = (...x) => { n.__started = x; return st(...x); }; const sp = n.stop.bind(n); n.stop = (...x) => { n.__stopped = true; return sp(...x); }; c.__sources.push(n); return n; }; return c; };
  window.AudioContext.prototype = Orig.prototype; }"""
a = sys.argv[1:]
opt = lambda k, d=None: a[a.index(k) + 1] if k in a else d
base, display = opt("--base", "http://127.0.0.1:8191"), opt("--display")
fails = []
with Firefox(display=display) as b:
    b.command("script.addPreloadScript", {"functionDeclaration": PRELOAD})
    b.goto(f"{base}/fieldwork/index.html?viz=plotter")
    b.wait_for("window.demoReady === true")
    b.pump(2)
    if b.js("window.__ac.length") != 0:
        fails.append("an audio context exists before the button was pressed")
    b.js("document.getElementById('sound').click()")
    b.wait_for("window.__ac.length === 1 && window.__ac[0].__sources.length === 1 && window.__ac[0].__sources[0].__started", timeout=20)
    b.pump(1.5)
    info = b.js("({state: __ac[0].state, t: __ac[0].currentTime, loop: __ac[0].__sources[0].loop, start: __ac[0].__sources[0].__started, label: document.getElementById('sound').textContent, errors: window.demoStats.errors.length})")
    print(json.dumps(info))
    if info["state"] != "running" or info["t"] <= 0:
        fails.append(f"the context is not running: {info}")
    if info["label"] != "Sound off" or info["errors"]:
        fails.append(f"label or errors: {info}")
    b.js("document.getElementById('play').click()")
    if not b.js("__ac[0].__sources[0].__stopped === true"):
        fails.append("Pause did not stop the source")
    b.js("document.getElementById('play').click()")
    b.pump(0.5)
    if b.js("__ac[0].__sources.length") != 2:
        fails.append("Play did not start a new source")
    b.js("document.getElementById('sound').click()")
    b.pump(1)
    if b.js("__ac[0].state") != "suspended" or b.js("document.getElementById('sound').textContent") != "Sound on":
        fails.append("Sound off did not suspend the context")
for f in fails:
    print("FAIL", f)
sys.exit(1 if fails else 0)
