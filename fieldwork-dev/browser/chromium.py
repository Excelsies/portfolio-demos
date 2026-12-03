"""Drive the Chromium that lives in the browser-check VM over the DevTools protocol.

The guest's debugging port reaches this machine through an ssh tunnel (started by `vm.py`), so
the browser object talks to 127.0.0.1:PORT. Pages are served by this machine and fetched by the
guest at http://10.0.2.2:<port>/ . Same small interface as firefox.Firefox.
"""

import base64
import json
import time
import urllib.request
from pathlib import Path

from ws import Socket

PORT = 8193


class Chromium:
    def __init__(self, port: int = PORT) -> None:
        self.port = port
        self.events: list[dict] = []
        self.next_id = 0

    def __enter__(self) -> "Chromium":
        req = urllib.request.Request(f"http://127.0.0.1:{self.port}/json/new?about:blank", method="PUT")
        info = json.loads(urllib.request.urlopen(req, timeout=15).read())
        self.target = info["id"]
        self.ws = Socket("127.0.0.1", self.port, info["webSocketDebuggerUrl"].split(str(self.port), 1)[1])
        for domain in ("Page", "Runtime", "Log", "Network"):
            self.command(f"{domain}.enable")
        return self

    def __exit__(self, *exc) -> None:
        try:
            urllib.request.urlopen(f"http://127.0.0.1:{self.port}/json/close/{self.target}", timeout=10).read()
        except OSError:
            pass
        self.ws.close()

    def command(self, method: str, params: dict | None = None, timeout: float = 60.0) -> dict:
        self.next_id += 1
        mid = self.next_id
        self.ws.send({"id": mid, "method": method, "params": params or {}})
        deadline = time.time() + timeout
        self.ws.sock.settimeout(timeout)
        while time.time() < deadline:
            msg = self.ws.receive()
            if msg.get("id") == mid:
                if "error" in msg:
                    raise RuntimeError(f"{method}: {msg['error']}")
                return msg.get("result", {})
            if "method" in msg:
                self.events.append(msg)
        raise TimeoutError(method)

    def pump(self, seconds: float) -> None:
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

    def preload(self, source: str) -> None:
        self.command("Page.addScriptToEvaluateOnNewDocument", {"source": source})

    def goto(self, url: str) -> None:
        self.command("Page.navigate", {"url": url})
        self.wait_for("document.readyState === 'complete'", 60)

    def js(self, expression: str, timeout: float = 60.0):
        r = self.command("Runtime.evaluate", {"expression": expression, "returnByValue": True, "awaitPromise": True}, timeout)
        if "exceptionDetails" in r:
            raise RuntimeError(json.dumps(r["exceptionDetails"])[:600])
        return r["result"].get("value")

    def wait_for(self, expression: str, timeout: float = 90.0, every: float = 0.4):
        end = time.time() + timeout
        while time.time() < end:
            v = self.js(expression)
            if v:
                return v
            self.pump(every)
        raise TimeoutError(f"never true: {expression}")

    def set_viewport(self, width: int, height: int, dpr: float = 1) -> None:
        self.command("Emulation.setDeviceMetricsOverride", {"width": width, "height": height, "deviceScaleFactor": dpr, "mobile": False})

    def screenshot(self, path: Path, clip: dict | None = None) -> None:
        params = {"format": "png"}
        if clip:
            params["clip"] = {**clip, "scale": 1}
        Path(path).write_bytes(base64.b64decode(self.command("Page.captureScreenshot", params)["data"]))

    def logs(self) -> list[str]:
        out = []
        for e in self.events:
            if e["method"] == "Log.entryAdded":
                out.append(f"{e['params']['entry']['level']}: {e['params']['entry']['text']}")
            elif e["method"] == "Runtime.consoleAPICalled":
                out.append(f"{e['params']['type']}: " + " ".join(str(a.get("value", a.get("description", ""))) for a in e["params"]["args"]))
            elif e["method"] == "Runtime.exceptionThrown":
                out.append("exception: " + e["params"]["exceptionDetails"].get("text", ""))
        return out

    def requests(self) -> list[str]:
        return [e["params"]["request"]["url"] for e in self.events if e["method"] == "Network.requestWillBeSent"]
