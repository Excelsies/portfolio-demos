"""Run the host application's own audio analyzer over PCM and write what it produced.

Dev-time only. Run with the host's existing environment, nothing installed, nothing written
into the host checkout:

    <host>/.venv/bin/python -I host_reference.py track PCM_FILE OUT_DIR
    <host>/.venv/bin/python -I host_reference.py golden OUT_DIR

PCM_FILE is planar float32, little endian: all left samples, then all right samples, 48 kHz.
The analyzer is taken from the host's committed HEAD (git archive into a temporary directory),
never from its working tree.

Output files in OUT_DIR (all little endian):
  scalars.f32   hops x 16     the frame's scalar block
  bands.f32     hops x 64     the frame's bands
  flags.u8      hops x 2      onset, silent
  digest.f64    hops x 10     sum of bands, sum of spectrum, then for the waveform, left and right planes the
                              sum of squares and the position-weighted sum, then host time and frame index
  spectrum.f32  every 75th hop x 1024 (hop 0, 75, 150, ...)
  meta.json     host commit, hop count, sample rate
golden mode also writes pcm.f32 (the host's SyntheticSource("demo"), stereo, 8 s with the
second from 4 s to 5 s zeroed) and the stored golden arrays as golden_*.f32 / golden_flags.u8.
"""

import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

HOP, SR, EVERY = 512, 48000.0, 75


def host_dir() -> Path:
    env = os.environ.get("FIELDWORK_HOST")
    if env:
        if not (Path(env) / ".git").exists():
            raise SystemExit(f"host checkout not found at FIELDWORK_HOST={env}")
        return Path(env)
    here = Path(sys.argv[0]).resolve()
    for parent in here.parents:
        if (parent / "cosmic-peanut" / ".git").exists():
            return parent / "cosmic-peanut"
    raise SystemExit("host checkout not found next to the portfolio-demos checkout")


def extract_host(host: Path, into: Path) -> str:
    commit = subprocess.run(["git", "-C", str(host), "rev-parse", "HEAD"], capture_output=True, text=True, check=True).stdout.strip()
    archive = subprocess.run(["git", "-C", str(host), "archive", "HEAD", "src/tidalviz"], capture_output=True, check=True).stdout
    subprocess.run(["tar", "-x", "-C", str(into)], input=archive, check=True)
    return commit


def digest(f, np):
    row = [f.bands.sum(dtype=np.float64), f.spectrum.sum(dtype=np.float64)]
    w = (np.arange(1, 2049, dtype=np.float64)) / 2048.0
    for plane in (f.waveform, f.left, f.right):
        x = plane.astype(np.float64)
        row += [float((x * x).sum()), float((x * w).sum())]
    return np.array(row + [f.host_time, float(f.index)], dtype=np.float64)


def analyze(planar, np, Analyzer, RingBuffer, silence=None):
    n_hops = planar.shape[1] // HOP
    ring, an = RingBuffer(16384, 2), Analyzer(SR, 2)
    out = {k: [] for k in ("scalars", "bands", "flags", "digest", "spectrum")}
    for i in range(n_hops):
        block = np.ascontiguousarray(planar[:, i * HOP:(i + 1) * HOP].T)
        if silence and silence[0] <= ring.written / SR < silence[1]:
            block = np.zeros_like(block)
        ring.write(block, 0.0)
        f = an.process(ring, ring.written / SR)
        out["scalars"].append(f.scalars.copy())
        out["bands"].append(f.bands.copy())
        out["flags"].append(np.array([f.onset, f.silent], dtype=np.uint8))
        out["digest"].append(digest(f, np))
        if i % EVERY == 0:
            out["spectrum"].append(f.spectrum.copy())
    return n_hops, {k: np.array(v) for k, v in out.items()}


def write(out_dir: Path, arrays, np):
    out_dir.mkdir(parents=True, exist_ok=True)
    suffix = {"scalars": "f32", "bands": "f32", "flags": "u8", "digest": "f64", "spectrum": "f32"}
    for key, arr in arrays.items():
        arr.tofile(out_dir / f"{key}.{suffix[key]}")


def main() -> None:
    mode = sys.argv[1]
    host = host_dir()
    sys.dont_write_bytecode = True
    with tempfile.TemporaryDirectory(prefix="fieldwork-host-") as tmp:
        commit = extract_host(host, Path(tmp))
        sys.path.insert(0, str(Path(tmp) / "src"))
        import numpy as np
        from tidalviz.analysis import Analyzer
        from tidalviz.capture.ring import RingBuffer

        if mode == "track":
            pcm_file, out_dir = Path(sys.argv[2]), Path(sys.argv[3])
            raw = np.fromfile(pcm_file, dtype="<f4")
            planar = raw.reshape(2, -1)
            n_hops, arrays = analyze(planar, np, Analyzer, RingBuffer)
            write(out_dir, arrays, np)
        elif mode == "golden":
            from tidalviz.capture.synthetic import SyntheticSource

            out_dir = Path(sys.argv[2])
            src = SyntheticSource("demo", sample_rate=SR, channels=2)
            blocks = [src.render(HOP) for _ in range(int(8.0 * SR / HOP))]
            planar = np.ascontiguousarray(np.concatenate(blocks).T.astype(np.float32))
            n_hops, arrays = analyze(planar, np, Analyzer, RingBuffer, silence=(4.0, 5.0))
            write(out_dir, arrays, np)
            planar.astype("<f4").tofile(out_dir / "pcm.f32")
            golden = subprocess.run(["git", "-C", str(host), "show", "HEAD:tests/fixtures/analysis_golden.npz"], capture_output=True, check=True).stdout
            gz = Path(tmp) / "golden.npz"
            gz.write_bytes(golden)
            g = np.load(gz)
            g["stereo2048.scalars"].astype("<f4").tofile(out_dir / "golden_scalars.f32")
            g["stereo2048.bands"].astype("<f4").tofile(out_dir / "golden_bands.f32")
            g["stereo2048.flags"].astype(np.uint8).tofile(out_dir / "golden_flags.u8")
            g["stereo2048.full"].astype("<f4").tofile(out_dir / "golden_full.f32")
        else:
            raise SystemExit(f"unknown mode {mode!r}")
        (out_dir / "meta.json").write_text(json.dumps({"hostCommit": commit, "hops": int(n_hops), "sampleRate": SR, "mode": mode}))


main()
