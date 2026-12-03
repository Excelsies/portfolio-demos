"""Real key activation in the VM's Chromium through the DevTools protocol: Enter and Space on Play/Pause, Sound
and a visualizer button, where the page has focus (Emulation.setFocusEmulationEnabled).
    python test_keys_chromium.py --base http://10.0.2.2:8191
"""
import sys
import time

from chromium import Chromium

a = sys.argv[1:]
base = a[a.index("--base") + 1] if "--base" in a else "http://10.0.2.2:8191"
KEYS = {"Enter": (13, "Enter", "\r"), " ": (32, "Space", " ")}
fails = []


def key(b, k):
    vk, code, text = KEYS[k]
    d = {"key": k, "code": code, "windowsVirtualKeyCode": vk, "nativeVirtualKeyCode": vk}
    b.command("Input.dispatchKeyEvent", {**d, "type": "rawKeyDown"})
    b.command("Input.dispatchKeyEvent", {**d, "type": "char", "text": text})
    b.command("Input.dispatchKeyEvent", {**d, "type": "keyUp"})
    b.pump(0.3)


with Chromium() as b:
    b.command("Emulation.setFocusEmulationEnabled", {"enabled": True})
    b.set_viewport(960, 700)
    b.goto(f"{base}/fieldwork/index.html?viz=plotter")
    b.wait_for("window.demoReady === true", timeout=60)
    b.js("document.getElementById('play').focus()")
    for k in ("Enter", " "):
        before = b.js("document.getElementById('play').textContent")
        key(b, k)
        after = b.js("document.getElementById('play').textContent")
        if before == after:
            fails.append(f"{k!r} on Play/Pause did not change {before!r}")
    b.js("document.getElementById('sound').focus()")
    for k in ("Enter", " "):
        before = b.js("document.getElementById('sound').textContent")
        key(b, k)
        b.pump(1.5)
        after = b.js("document.getElementById('sound').textContent")
        if before == after:
            fails.append(f"{k!r} on Sound did not change {before!r}")
    for k, target in (("Enter", "isobar"), (" ", "plotter")):
        b.js(f"document.querySelector('[data-id={target}]').focus()")
        key(b, k)
        b.wait_for(f"window.demoStats.visualizer === '{target}'", timeout=30)
    print("keys ok" if not fails else "keys failed")
for f in fails:
    print("FAIL", f)
sys.exit(1 if fails else 0)
