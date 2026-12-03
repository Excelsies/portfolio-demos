"""Find the smallest content-security policy that runs the page: take each directive out in turn.

    python policy_search.py [--display :191] [--viz chladni,murmuration,plotter]
For every variant of fieldwork/index.html (a temporary copy, served by a server of this script's
own on port 8192), open each visualizer in Firefox and report whether the page reached ready and
how many policy violations were reported. A directive whose removal changes nothing is not needed
to run the page; it may still be there as hardening, and the report says which.
"""

import json
import re
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

from probe import run

ROOT = Path(__file__).resolve().parents[2]
PORT = 8192


def policy_of(html: str) -> list[str]:
    m = re.search(r'http-equiv="Content-Security-Policy" content="([^"]*)"', html)
    return [d.strip() for d in m.group(1).split(";") if d.strip()]


def variant(html: str, directives: list[str]) -> str:
    return re.sub(r'(http-equiv="Content-Security-Policy" content=")[^"]*(")', lambda m: m.group(1) + "; ".join(directives) + m.group(2), html)


def main() -> None:
    a = sys.argv[1:]
    display = a[a.index("--display") + 1] if "--display" in a else None
    vizs = (a[a.index("--viz") + 1] if "--viz" in a else "chladni,murmuration,plotter").split(",")
    html = (ROOT / "fieldwork/index.html").read_text()
    full = policy_of(html)
    tmp = Path(tempfile.mkdtemp(prefix="fieldwork-policy-"))
    (tmp / "fieldwork").mkdir()
    for child in (ROOT / "fieldwork").iterdir():
        if child.name != "index.html":
            (tmp / "fieldwork" / child.name).symlink_to(child)
    server = subprocess.Popen([sys.executable, "-m", "http.server", str(PORT), "--bind", "127.0.0.1", "--directory", str(tmp)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    print(f"server pid {server.pid} on {PORT}", file=sys.stderr)
    try:
        time.sleep(1)
        rows = []
        for drop in [None] + full:
            kept = [d for d in full if d != drop]
            (tmp / "fieldwork/index.html").write_text(variant(html, kept))
            for v in vizs:
                try:
                    r = run(f"http://127.0.0.1:{PORT}/fieldwork/index.html?viz={v}", "firefox", display, seconds=2, ready_timeout=25)
                    row = {"removed": drop.split(" ")[0] if drop else "(none)", "viz": v, "ready": r["ready"], "violations": len(r["violations"] or []), "outside": len(r["outsideRequests"])}
                except Exception as e:  # a page that cannot even reach demoReady times out
                    row = {"removed": drop.split(" ")[0] if drop else "(none)", "viz": v, "ready": False, "violations": None, "error": str(e)[:80]}
                rows.append(row)
                print(json.dumps(row), flush=True)
    finally:
        server.terminate()
        server.wait(timeout=10)
        shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    main()
