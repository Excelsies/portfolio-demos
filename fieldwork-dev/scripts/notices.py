"""Write fieldwork/NOTICES.txt: what is taken from where, with each license text as it is.

    python fieldwork-dev/scripts/notices.py
Reads the package's LICENSE and three.js's LICENSE from the copies in fieldwork/ and the host's
LICENSE from its committed state at the commit in fieldwork-dev/lock.json.
"""

import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
LOCK = json.loads((ROOT / "fieldwork-dev/lock.json").read_text())
HOST = ROOT.parent / "cosmic-peanut"


def host_license() -> str:
    return subprocess.run(["git", "-C", str(HOST), "show", f"{LOCK['commits']['host']}:LICENSE"], capture_output=True, check=True, text=True).stdout


SECTIONS = [
    ("Fieldwork", "The eight visualizers (JavaScript modules, shaders, manifest and thumbnails) in pkg/ are the Fieldwork package, unmodified.",
     (ROOT / "fieldwork/pkg/LICENSE").read_text()),
    ("Cosmic Peanut", "Seven files of its plugin SDK in sdk/ are copied unmodified. The audio analysis in host/analysis/ is a JavaScript translation of its src/tidalviz/analysis/*.py (analyzer, features, rhythm), so it is a derivative work under the same notice. The drum recipes of the demo track (kick, snare and hat) follow its synthetic source.",
     host_license()),
    ("three.js", f"three.module.js, three.core.js and addons/environments/RoomEnvironment.js in lib/three/ are three.js {LOCK['three']}, unmodified.",
     (ROOT / "fieldwork/lib/three/LICENSE").read_text()),
]

out = ["Notices for the Fieldwork demo. Each section says what is taken and gives the license text it comes with.\n"]
for name, what, text in SECTIONS:
    out.append(f"\n{'=' * 72}\n{name}\n{'=' * 72}\n\n{what}\n\n{text}")
(ROOT / "fieldwork/NOTICES.txt").write_text("".join(out))
print("wrote fieldwork/NOTICES.txt")
