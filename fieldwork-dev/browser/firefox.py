"""Drive the installed Firefox over WebDriver BiDi with a throwaway profile.

One instance per Firefox object: its own profile and TMPDIR, no network except 127.0.0.1 (a dead
proxy catches everything else), stopped by its exact PID. Headless by default; pass `display`
(":191" .. ":199", an Xvfb of your own) to run headed there, where WebGL needs it.
"""

import base64
import json
import os
import re
import shutil
import subprocess
import tempfile
import threading
import time
from pathlib import Path

from ws import Socket

FIREFOX = "/usr/bin/firefox"
PREFS = {
    "app.update.auto": False, "app.update.enabled": False, "browser.shell.checkDefaultBrowser": False,
    "browser.startup.page": 0, "browser.tabs.warnOnClose": False, "datareporting.healthreport.uploadEnabled": False,
    "datareporting.policy.dataSubmissionEnabled": False, "toolkit.telemetry.enabled": False,
    "toolkit.telemetry.unified": False, "network.captive-portal-service.enabled": False,
    "network.connectivity-service.enabled": False, "network.prefetch-next": False, "network.dns.disablePrefetch": True,
    "browser.safebrowsing.malware.enabled": False, "browser.safebrowsing.phishing.enabled": False,
    "extensions.update.enabled": False, "network.proxy.type": 1, "network.proxy.http": "127.0.0.1",
    "network.proxy.http_port": 9, "network.proxy.ssl": "127.0.0.1", "network.proxy.ssl_port": 9,
    "network.proxy.no_proxies_on": "127.0.0.1,localhost", "network.proxy.allow_hijacking_localhost": False,
    "ui.prefersReducedMotion": 0, "webgl.disabled": False, "webgl.force-enabled": True,
    "layout.css.devPixelsPerPx": "1.0", "media.autoplay.default": 0, "dom.webdriver.enabled": True,
}


class Firefox:
    def __init__(self, display: str | None = None, prefs: dict | None = None, size=(1000, 700)) -> None:
        self.display, self.prefs, self.size = display, {**PREFS, **(prefs or {})}, size
        self.events: list[dict] = []
        self.next_id = 0
        self.proc: subprocess.Popen | None = None
        self.ws: Socket | None = None
        self.profile: str | None = None

    def __enter__(self) -> "Firefox":
        try:
            self.profile = tempfile.mkdtemp(prefix="fieldwork-ff-")
            Path(self.profile, "user.js").write_text("".join(f"user_pref({json.dumps(k)}, {json.dumps(v)});\n" for k, v in self.prefs.items()))
            tmp = Path(self.profile, "tmp")
            tmp.mkdir()
            env = {**os.environ, "TMPDIR": str(tmp), "MOZ_CRASHREPORTER_DISABLE": "1"}
            if self.display:
                env["DISPLAY"] = self.display
            else:
                env.pop("DISPLAY", None)
                env.pop("WAYLAND_DISPLAY", None)
            args = [FIREFOX, "--no-remote", "--profile", self.profile, "--remote-debugging-port=0", "--width", str(self.size[0]), "--height", str(self.size[1]), "about:blank"]
            if not self.display:
                args.insert(1, "--headless")
            self.proc = subprocess.Popen(args, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, env=env)
            port = self._find_port()
            self.ws = Socket("127.0.0.1", port, "/session")
            self.command("session.new", {"capabilities": {}})
            self.command("session.subscribe", {"events": ["log.entryAdded", "network.beforeRequestSent", "network.fetchError", "browsingContext.load"]})
            self.context = self.command("browsingContext.getTree", {})["contexts"][0]["context"]
        except BaseException:
            self.__exit__(None, None, None)
            raise
        return self

    def _find_port(self) -> int:
        deadline, seen = time.time() + 60, ""
        while time.time() < deadline:
            line = self.proc.stderr.readline().decode(errors="replace")
            seen += line
            m = re.search(r"ws://127\.0\.0\.1:(\d+)", line)
            if m:
                threading.Thread(target=lambda: [None for _ in iter(self.proc.stderr.readline, b"")], daemon=True).start()
                return int(m.group(1))
            if not line and self.proc.poll() is not None:
                break
        raise RuntimeError(f"Firefox did not report a BiDi address: {seen[-400:]}")

    @property
    def pid(self) -> int:
        return self.proc.pid

    def __exit__(self, *exc) -> None:
        if self.ws:
            self.ws.close()
        if self.proc is not None and self.proc.poll() is None:
            self.proc.terminate()
            try:
                self.proc.wait(timeout=15)
            except subprocess.TimeoutExpired:
                self.proc.kill()
                self.proc.wait(timeout=15)
        if self.profile:
            shutil.rmtree(self.profile, ignore_errors=True)

    def command(self, method: str, params: dict, timeout: float = 60.0) -> dict:
        self.next_id += 1
        mid = self.next_id
        self.ws.send({"id": mid, "method": method, "params": params})
        deadline = time.time() + timeout
        while time.time() < deadline:
            msg = self.ws.receive()
            if msg.get("id") == mid:
                if msg.get("type") == "error":
                    raise RuntimeError(f"{method}: {msg.get('error')}: {msg.get('message')}")
                return msg["result"]
            if "method" in msg:
                self.events.append(msg)
        raise TimeoutError(method)

    def pump(self, seconds: float) -> None:
        """Collect events for a while (the connection has a timeout, so use short reads)."""
        end = time.time() + seconds
        self.ws.sock.settimeout(0.25)
        try:
            while time.time() < end:
                try:
                    msg = self.ws.receive()
                except (TimeoutError, OSError):
                    continue
                if "method" in msg:
                    self.events.append(msg)
        finally:
            self.ws.sock.settimeout(60.0)

    def goto(self, url: str) -> None:
        self.command("browsingContext.navigate", {"context": self.context, "url": url, "wait": "complete"})

    def js(self, expression: str, timeout: float = 60.0):
        """Evaluate an expression (awaiting promises) and return its value as plain data."""
        r = self.command("script.evaluate", {"expression": expression, "target": {"context": self.context}, "awaitPromise": True, "resultOwnership": "none", "serializationOptions": {"maxObjectDepth": 8}}, timeout)
        if r["type"] == "exception":
            raise RuntimeError(f"script error: {r['exceptionDetails']['text']}")
        return decode(r["result"])

    def wait_for(self, expression: str, timeout: float = 90.0, every: float = 0.5):
        end = time.time() + timeout
        while time.time() < end:
            v = self.js(expression)
            if v:
                return v
            self.pump(every)
        raise TimeoutError(f"never true: {expression}")

    def screenshot(self, path: Path, clip: dict | None = None) -> None:
        params = {"context": self.context, "origin": "viewport"}
        if clip:
            params["clip"] = {"type": "box", **clip}
        data = self.command("browsingContext.captureScreenshot", params)["data"]
        Path(path).write_bytes(base64.b64decode(data))

    def logs(self) -> list[dict]:
        return [e["params"] for e in self.events if e["method"] == "log.entryAdded"]

    def requests(self) -> list[str]:
        return [e["params"]["request"]["url"] for e in self.events if e["method"] == "network.beforeRequestSent"]


def decode(v):
    """BiDi RemoteValue to plain Python."""
    t = v.get("type")
    if t in ("undefined", "null"):
        return None
    if t in ("string", "number", "boolean", "bigint"):
        val = v.get("value")
        return {"NaN": float("nan"), "Infinity": float("inf"), "-Infinity": float("-inf")}.get(val, val) if t == "number" else val
    if t in ("array", "set"):
        return [decode(x) for x in v.get("value", [])]
    if t in ("object", "map"):
        return {(k if isinstance(k, str) else decode(k)): decode(x) for k, x in v.get("value", [])}
    return v.get("value")
