// Runs the host application's own analyzer (fieldwork-dev/scripts/host_reference.py) and reads
// what it wrote. Available only where the host checkout and its Python environment exist.

import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
export const HOST = process.env.FIELDWORK_HOST || resolve(here, "../../../../cosmic-peanut");
const PYTHON = join(HOST, ".venv/bin/python");
const SCRIPT = resolve(here, "../../scripts/host_reference.py");

// Returns a reason string when the host cannot be used, else null.
export function hostMissing() {
  if (!existsSync(join(HOST, ".git"))) return `host checkout not found at ${HOST}`;
  if (!existsSync(PYTHON)) return `host Python environment not found at ${PYTHON}`;
  return null;
}

const f32 = (file) => { const b = readFileSync(file); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
const f64 = (file) => { const b = readFileSync(file); return new Float64Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
const u8 = (file) => new Uint8Array(readFileSync(file));

function readDir(dir) {
  const meta = JSON.parse(readFileSync(join(dir, "meta.json"), "utf8"));
  return {
    meta, hops: meta.hops, scalars: f32(join(dir, "scalars.f32")), bands: f32(join(dir, "bands.f32")),
    flags: u8(join(dir, "flags.u8")), digest: f64(join(dir, "digest.f64")), spectrum: f32(join(dir, "spectrum.f32")),
  };
}

function run(args) {
  const r = spawnSync(PYTHON, ["-I", SCRIPT, ...args], { encoding: "utf8", cwd: dirname(SCRIPT) });
  if (r.status !== 0) throw new Error(`host reference failed: ${r.stderr || r.stdout}`);
}

// The host analyzes the given planar PCM (left then right, float32).
export function hostAnalyze(left, right) {
  const dir = mkdtempSync(join(tmpdir(), "fieldwork-ref-"));
  try {
    const pcm = new Float32Array(left.length + right.length);
    pcm.set(left); pcm.set(right, left.length);
    writeFileSync(join(dir, "pcm.f32"), Buffer.from(pcm.buffer));
    run(["track", join(dir, "pcm.f32"), join(dir, "out")]);
    return readDir(join(dir, "out"));
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

// The host's SyntheticSource("demo") PCM and its stored golden values for the stereo case.
export function hostGolden() {
  const dir = mkdtempSync(join(tmpdir(), "fieldwork-gold-"));
  try {
    run(["golden", dir]);
    const pcm = f32(join(dir, "pcm.f32")), n = pcm.length / 2;
    return {
      left: pcm.slice(0, n), right: pcm.slice(n), ref: readDir(dir),
      golden: { scalars: f32(join(dir, "golden_scalars.f32")), bands: f32(join(dir, "golden_bands.f32")), flags: u8(join(dir, "golden_flags.u8")), full: f32(join(dir, "golden_full.f32")) },
    };
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
