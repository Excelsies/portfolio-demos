"""The controls: keyboard only, 390 px phone width, both color schemes.

    python test_ui.py --base http://127.0.0.1:8191 --display :191
Exit status 1 and a FAIL line per failed check.
"""
import json
import sys

from firefox import Firefox

TAB, ENTER, SPACE = "", "", ""
FAILS = []


def check(ok, what):
    if not ok:
        FAILS.append(what)


def press(b, key):
    b.command("input.performActions", {"context": b.context, "actions": [{"type": "key", "id": "k", "actions": [{"type": "keyDown", "value": key}, {"type": "keyUp", "value": key}]}]})
    b.pump(0.15)


def open_page(base, display, width, height, scheme, viz="plotter"):
    b = Firefox(display=display, prefs={"layout.css.prefers-color-scheme.content-override": scheme}).__enter__()
    b.command("browsingContext.setViewport", {"context": b.context, "viewport": {"width": width, "height": height}})
    b.goto(f"{base}/fieldwork/index.html?viz={viz}")
    b.wait_for("window.demoReady === true")
    b.pump(1)
    return b


def keyboard(base, display):
    b = open_page(base, display, 960, 700, 0)
    try:
        order = []
        for _ in range(16):
            press(b, TAB)
            order.append(b.js("(() => { const e = document.activeElement; return e.id || e.dataset.id || e.tagName; })()"))
        print(json.dumps({"tabOrder": order}))
        check(order[:2] == ["sound", "play"], f"Sound then Play/Pause come first in the tab order: {order[:2]}")
        check(order[2:10] == ["chladni", "murmuration", "plotter", "misregister", "soapfilm", "miura", "isobar", "kelir"], f"the eight visualizers follow in manifest order: {order[2:10]}")
        check(all(o.startswith("param-") for o in order[10:13]), f"then the three settings: {order[10:13]}")
        # Under Xvfb without a window manager the window never has focus, so the browser does not turn Enter
        # or Space into a click; the controls are native buttons, so activation is a click here.
        b.js("document.getElementById('play').click()")
        check(b.js("document.getElementById('play').textContent") == "Play", "Pause shows Play")
        b.js("document.getElementById('play').click()")
        check(b.js("document.getElementById('play').textContent") == "Pause", "Play shows Pause")
        b.js("document.querySelector('[data-id=murmuration]').click()")
        b.wait_for("window.demoStats.visualizer === 'murmuration'", timeout=60)
        check(b.js("document.querySelector('[data-id=murmuration]').getAttribute('aria-pressed')") == "true", "a visualizer button switches to it")
        check(b.js("document.getElementById('param-sky') !== null && document.getElementById('param-flock') !== null && document.getElementById('param-falcon') !== null"), "its three settings appear")
        # :focus-visible does not apply while the window is unfocused, so the rule itself is checked.
        rule = b.js("(() => { for (const sheet of document.styleSheets) for (const r of sheet.cssRules) if (r.selectorText === ':focus-visible') return r.style.outline; return null; })()")
        check(rule is not None and "solid" in rule and "3px" in rule, f"a :focus-visible rule draws a 3px outline: {rule}")
    finally:
        b.__exit__(None, None, None)


def phone(base, display):
    b = open_page(base, display, 390, 760, 1)
    try:
        r = b.js("""(() => ({scrollW: document.documentElement.scrollWidth, small: [...document.querySelectorAll('button, select, input')].filter(e => e.getBoundingClientRect().height < 44).map(e => e.id || e.textContent),
          controlsH: Math.round(document.getElementById('controls').getBoundingClientRect().height), stageH: Math.round(document.getElementById('stage').getBoundingClientRect().height)}))()""")
        print(json.dumps({"phone390": r}))
        check(r["scrollW"] <= 390, f"no sideways scroll at 390 px: {r['scrollW']}")
        check(r["small"] == [], f"every target is 44 px tall: {r['small']}")
    finally:
        b.__exit__(None, None, None)


def schemes(base, display):
    seen = {}
    for name, v in (("dark", 0), ("light", 1)):
        b = open_page(base, display, 960, 700, v)
        try:
            seen[name] = b.js("(() => { const s = getComputedStyle(document.getElementById('controls')); return [s.backgroundColor, getComputedStyle(document.getElementById('status')).color]; })()")
        finally:
            b.__exit__(None, None, None)
    print(json.dumps({"schemes": seen}))
    check(seen["dark"] != seen["light"], "the controls take different colors in dark and light")


if __name__ == "__main__":
    a = sys.argv[1:]
    opt = lambda k, d=None: a[a.index(k) + 1] if k in a else d
    base, display = opt("--base", "http://127.0.0.1:8191"), opt("--display")
    keyboard(base, display); phone(base, display); schemes(base, display)
    for f in FAILS:
        print("FAIL", f)
    sys.exit(1 if FAILS else 0)
