"""Copy the unmodified third-party files into fieldwork/ and check them against a lock.

    python fieldwork-dev/scripts/assemble.py copy            # re-copy from the pinned commits, rewrite the lock
    python fieldwork-dev/scripts/assemble.py copy --head     # pin to the sources' current HEAD first
    python fieldwork-dev/scripts/assemble.py verify          # the files on disk against the lock
    python fieldwork-dev/scripts/assemble.py verify --sources  # and against the sources at the pinned commits

Sources are read from their committed state with `git show`, never from a working tree:
  package  the Fieldwork visualizer package   -> fieldwork/pkg/
  host     the host application's plugin SDK  -> fieldwork/sdk/
  three    three.js, from the package's node_modules (identical to the host's committed copy,
           which is checked) -> fieldwork/lib/three/
Nothing in the sources is written to; the page serves these copies, never links.
"""

import hashlib
import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "fieldwork"
LOCK = ROOT / "fieldwork-dev" / "lock.json"
PROJECTS = ROOT.parent
REPOS = {"package": PROJECTS / "cosmic-peanut-plugins", "host": PROJECTS / "cosmic-peanut"}
SDK_FILES = ["runtime.js", "frame.js", "renderer.js", "perf.js", "quality.js", "diagnostics.js", "assets.js"]
THREE_FILES = {  # published name -> path inside node_modules/three
    "three.module.js": "build/three.module.js",
    "three.core.js": "build/three.core.js",
    "addons/environments/RoomEnvironment.js": "examples/jsm/environments/RoomEnvironment.js",
    "LICENSE": "LICENSE",
}
HOST_THREE = {  # published name -> path in the host's committed vendor copy
    "three.module.js": "web/vendor/three/three.module.js", "three.core.js": "web/vendor/three/three.core.js",
    "addons/environments/RoomEnvironment.js": "web/vendor/three/addons/environments/RoomEnvironment.js",
    "LICENSE": "web/vendor/three/LICENSE",
}


def git(repo: Path, *args: str) -> bytes:
    return subprocess.run(["git", "-C", str(repo), *args], capture_output=True, check=True).stdout


def head(repo: Path) -> str:
    return git(repo, "rev-parse", "HEAD").decode().strip()


def show(repo: Path, commit: str, path: str) -> bytes:
    return git(repo, "show", f"{commit}:{path}")


def package_paths(commit: str) -> list[str]:
    names = git(REPOS["package"], "ls-tree", "-r", commit, "--name-only").decode().splitlines()
    keep = []
    for n in names:
        is_src = n.startswith("src/") and n.endswith(".js") and not n.endswith((".test.js", ".test-helper.js"))
        if is_src or n.startswith(("shaders/", "thumbs/")) or n in ("tidalviz.json", "LICENSE"):
            keep.append(n)
    return sorted(keep)


def sources(commits: dict[str, str]) -> dict[str, tuple[str, bytes]]:
    """published path (under fieldwork/) -> (origin, bytes)."""
    out: dict[str, tuple[str, bytes]] = {}
    for p in package_paths(commits["package"]):
        out[f"pkg/{p}"] = ("package", show(REPOS["package"], commits["package"], p))
    for f in SDK_FILES:
        out[f"sdk/{f}"] = ("host", show(REPOS["host"], commits["host"], f"web/sdk/{f}"))
    three = REPOS["package"] / "node_modules" / "three"
    for name, rel in THREE_FILES.items():
        data = (three / rel).read_bytes()
        if show(REPOS["host"], commits["host"], HOST_THREE[name]) != data:
            raise SystemExit(f"three.js {name}: the package's node_modules copy differs from the host's committed copy")
        out[f"lib/three/{name}"] = ("three", data)
    return out


def sha(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def read_lock() -> dict | None:
    return json.loads(LOCK.read_text()) if LOCK.exists() else None


def copy(use_head: bool) -> None:
    lock = read_lock()
    commits = {k: head(r) for k, r in REPOS.items()} if use_head or not lock else lock["commits"]
    version = json.loads((REPOS["package"] / "node_modules/three/package.json").read_text())["version"]
    files = sources(commits)
    for stale in [p for d in ("pkg", "sdk", "lib/three") for p in (OUT / d).rglob("*") if p.is_file()] if OUT.exists() else []:
        if stale.relative_to(OUT).as_posix() not in files:
            stale.unlink()
    entries = []
    for path, (origin, data) in sorted(files.items()):
        target = OUT / path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
        entries.append({"path": path, "source": origin, "sha256": sha(data), "bytes": len(data)})
    LOCK.write_text(json.dumps({"commits": commits, "three": version, "files": entries}, indent=1) + "\n")
    print(f"copied {len(entries)} files, {sum(e['bytes'] for e in entries)} bytes; package {commits['package'][:7]}, host {commits['host'][:7]}, three {version}")


def verify(against_sources: bool) -> int:
    lock = read_lock()
    if not lock:
        print("no lock file")
        return 1
    bad = []
    listed = {e["path"] for e in lock["files"]}
    for e in lock["files"]:
        f = OUT / e["path"]
        if not f.is_file() or sha(f.read_bytes()) != e["sha256"]:
            bad.append(f"{e['path']}: differs from the lock or is missing")
    for d in ("pkg", "sdk", "lib/three"):
        for f in (OUT / d).rglob("*"):
            if f.is_file() and f.relative_to(OUT).as_posix() not in listed:
                bad.append(f"{f.relative_to(OUT).as_posix()}: not in the lock")
    if against_sources:
        for path, (_, data) in sources(lock["commits"]).items():
            entry = next((e for e in lock["files"] if e["path"] == path), None)
            if not entry or entry["sha256"] != sha(data):
                bad.append(f"{path}: differs from its source at the pinned commit")
    for line in bad:
        print(line)
    print("verified" if not bad else f"{len(bad)} problems", f"({len(lock['files'])} files)")
    return 1 if bad else 0


if __name__ == "__main__":
    cmd, flags = (sys.argv[1] if len(sys.argv) > 1 else ""), sys.argv[2:]
    if cmd == "copy":
        copy("--head" in flags)
    elif cmd == "verify":
        sys.exit(verify("--sources" in flags))
    else:
        sys.exit(__doc__)
