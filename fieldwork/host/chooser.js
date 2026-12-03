// The page's controls, built from the package manifest: Sound, Play/Pause, one button per
// visualizer and up to three parameters of the current one. Native elements only, no key handler.

import { EXPOSED, HIDDEN_OPTIONS, needsWebGL2 } from "./exposed.js";

const el = (tag, attrs = {}, text) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (text !== undefined) e.textContent = text;
  return e;
};

export function createChooser({ manifest, webgl2, root, onSelect, onParam, onPlay, onSound }) {
  const sound = root.querySelector("#sound"), play = root.querySelector("#play");
  const group = root.querySelector("#chooser"), params = root.querySelector("#params"), status = root.querySelector("#status");
  sound.addEventListener("click", () => onSound());
  play.addEventListener("click", () => onPlay());
  const buttons = new Map();
  for (const entry of manifest.visualizers) {
    const unavailable = needsWebGL2(entry) && !webgl2;
    const b = el("button", { type: "button", "aria-pressed": "false", "data-id": entry.id }, entry.name);
    if (unavailable) {
      // Focusable, so the reason is reachable from the button itself.
      b.setAttribute("aria-disabled", "true");
      b.setAttribute("aria-describedby", `why-${entry.id}`);
      group.appendChild(el("span", { id: `why-${entry.id}`, hidden: "hidden" }, "Not available: it needs WebGL2, which this browser does not have."));
    }
    b.addEventListener("click", () => { if (!unavailable) onSelect(entry.id); });
    group.appendChild(b);
    buttons.set(entry.id, b);
  }

  function control(spec, value) {
    const id = `param-${spec.id}`, wrap = el(spec.type === "boolean" ? "label" : "div", { class: spec.type === "boolean" ? "param check" : "param" });
    if (spec.type === "boolean") {
      const input = el("input", { id, type: "checkbox" });
      input.checked = Boolean(value);
      input.addEventListener("change", () => onParam(spec.id, input.checked));
      wrap.append(input, el("span", {}, spec.label));
      return wrap;
    }
    const label = el("label", { for: id }, spec.label);
    if (spec.type === "number") {
      const input = el("input", { id, type: "range", min: spec.min, max: spec.max, step: spec.step, value });
      const out = el("output", { for: id }, String(value));
      input.addEventListener("input", () => { out.textContent = input.value; onParam(spec.id, Number(input.value)); });
      wrap.append(label, input, out);
      return wrap;
    }
    const input = el("select", { id });
    for (const o of spec.options.filter((o) => !HIDDEN_OPTIONS.includes(o))) {
      const opt = el("option", { value: o }, o);
      if (o === value) opt.selected = true;
      input.appendChild(opt);
    }
    input.addEventListener("change", () => onParam(spec.id, input.value));
    wrap.append(label, input);
    return wrap;
  }

  return {
    setCurrent(id, values) {
      for (const [k, b] of buttons) b.setAttribute("aria-pressed", String(k === id));
      const entry = manifest.visualizers.find((v) => v.id === id);
      params.replaceChildren(...EXPOSED[id].map((pid) => control(entry.params.find((p) => p.id === pid), values[pid])));
    },
    setPlaying(playing) { play.textContent = playing ? "Pause" : "Play"; },
    setSound(on) { sound.textContent = on ? "Sound off" : "Sound on"; },
    setStatus(text) { status.textContent = text; },
  };
}
